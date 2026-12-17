import { sequelize } from "../core/dbconnector.js";
import { Letter, LetterEvent, Notification, LETTER_TYPES } from "../models/letter.js";
import {
  TEMPLATES,
  cleanFields,
  validateFields,
  renderLetterHtml,
} from "../letters/templates.js";
import { renderPdf } from "../letters/pdf.js";
import {
  audit,
  canDownload,
  isAuthor,
  canView,
  visibleWhere,
  notifyAdmins,
  todayInIndia,
  allocateReference,
} from "../letters/service.js";

const EDITABLE = ["draft", "rejected"];

const publicLetter = (letter) => ({
  id: letter.id,
  type: letter.type,
  title: TEMPLATES[letter.type].title,
  status: letter.status,
  fields: letter.fields,
  recipientEmail: letter.recipientEmail,
  createdById: letter.createdById,
  createdByAgent: letter.createdByAgent,
  submittedAt: letter.submittedAt,
  decidedById: letter.decidedById,
  decidedAt: letter.decidedAt,
  decisionNote: letter.decisionNote,
  reference: letter.reference,
  issueDate: letter.issueDate,
  createdAt: letter.createdAt,
  updatedAt: letter.updatedAt,
});

const cleanEmail = (value) => {
  if (value === undefined) return undefined;
  const email = String(value || "").trim().toLowerCase();
  if (!email) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : false;
};

// Loads :id and checks the caller may see it. 404 either way, so letters
// the caller may not see are not revealed.
const loadVisible = async (req, res) => {
  const letter = await Letter.findByPk(Number(req.params.id) || 0);
  const agentOwn = req.principal.kind === "agent" && letter && isAuthor(letter, req.principal);
  if (!letter || !(canView(letter, req.principal) || agentOwn)) {
    res.status(404).json({ error: "Letter not found" });
    return null;
  }
  return letter;
};

export const listTemplates = (req, res) =>
  res.status(200).json(
    Object.entries(TEMPLATES).map(([type, t]) => ({
      type,
      title: t.title,
      fields: t.fields,
    }))
  );

export const createLetter = async (req, res) => {
  const { type, fields, recipientEmail } = req.body || {};
  if (!LETTER_TYPES.includes(type)) {
    return res.status(400).json({ error: `type must be one of ${LETTER_TYPES.join(", ")}` });
  }
  const email = cleanEmail(recipientEmail);
  if (email === false) return res.status(400).json({ error: "recipientEmail is not valid" });
  const letter = await sequelize.transaction(async (transaction) => {
    const created = await Letter.create(
      {
        type,
        fields: cleanFields(type, fields),
        recipientEmail: email || null,
        createdById: req.principal.userId,
        createdByAgent: req.principal.kind === "agent",
      },
      { transaction }
    );
    await audit(created, req.principal, "created", null, transaction);
    return created;
  });
  return res.status(201).json(publicLetter(letter));
};

export const listLetters = async (req, res) => {
  const where = visibleWhere(req.principal);
  if (where === null) return res.status(403).json({ error: "Forbidden" });
  const letters = await Letter.findAll({ where, order: [["id", "DESC"]] });
  return res.status(200).json(letters.map(publicLetter));
};

export const getLetter = async (req, res) => {
  const letter = await loadVisible(req, res);
  if (letter) return res.status(200).json(publicLetter(letter));
};

export const updateLetter = async (req, res) => {
  const letter = await loadVisible(req, res);
  if (!letter) return;
  if (!isAuthor(letter, req.principal)) return res.status(403).json({ error: "Only the author can edit a letter" });
  if (!EDITABLE.includes(letter.status)) {
    return res.status(409).json({ error: `A ${letter.status} letter can't be edited` });
  }
  const { fields, recipientEmail } = req.body || {};
  const email = cleanEmail(recipientEmail);
  if (email === false) return res.status(400).json({ error: "recipientEmail is not valid" });
  await sequelize.transaction(async (transaction) => {
    if (fields) letter.fields = cleanFields(letter.type, fields);
    if (email !== undefined) letter.recipientEmail = email;
    await letter.save({ transaction });
    await audit(letter, req.principal, "updated", null, transaction);
  });
  return res.status(200).json(publicLetter(letter));
};

// HTML preview. Never carries the signature, whatever the letter's status.
export const previewLetter = async (req, res) => {
  const letter = await loadVisible(req, res);
  if (!letter) return;
  if (req.principal.kind === "agent") return res.status(403).json({ error: "Forbidden" });
  res.set("Content-Type", "text/html; charset=utf-8");
  return res.status(200).send(renderLetterHtml(letter, { signature: { mode: "preview" } }));
};

export const submitLetter = async (req, res) => {
  const letter = await loadVisible(req, res);
  if (!letter) return;
  if (!isAuthor(letter, req.principal)) return res.status(403).json({ error: "Only the author can submit a letter" });
  if (!EDITABLE.includes(letter.status)) {
    return res.status(409).json({ error: `A ${letter.status} letter can't be submitted` });
  }
  const errors = validateFields(letter.type, letter.fields);
  if (errors.length) return res.status(400).json({ error: "Letter is incomplete", details: errors });
  await sequelize.transaction(async (transaction) => {
    letter.status = "pending";
    letter.submittedAt = new Date();
    letter.decidedById = null;
    letter.decidedAt = null;
    letter.decisionNote = null;
    await letter.save({ transaction });
    await audit(letter, req.principal, "submitted", null, transaction);
    await notifyAdmins(
      letter,
      `${TEMPLATES[letter.type].title} for ${letter.fields.fullName} is waiting for approval.`,
      transaction
    );
  });
  return res.status(200).json(publicLetter(letter));
};

const decide = (decision) => async (req, res) => {
  const note = String((req.body && req.body.note) || "").trim();
  if (decision === "rejected" && !note) {
    return res.status(400).json({ error: "A note is required when rejecting" });
  }
  const id = Number(req.params.id) || 0;
  const result = await sequelize.transaction(async (transaction) => {
    const letter = await Letter.findByPk(id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!letter) return { status: 404, body: { error: "Letter not found" } };
    if (letter.status !== "pending") {
      return { status: 409, body: { error: `Only a pending letter can be ${decision}; this one is ${letter.status}` } };
    }
    letter.status = decision;
    letter.decidedById = req.principal.userId;
    letter.decidedAt = new Date();
    letter.decisionNote = note || null;
    if (decision === "approved") {
      const issueDate = todayInIndia();
      letter.issueDate = issueDate;
      Object.assign(letter, await allocateReference(letter.type, issueDate, transaction));
    }
    await letter.save({ transaction });
    await audit(letter, req.principal, decision, note || null, transaction);
    if (letter.createdById) {
      await Notification.create(
        {
          userId: letter.createdById,
          letterId: letter.id,
          message:
            decision === "approved"
              ? `${TEMPLATES[letter.type].title} for ${letter.fields.fullName} was approved (${letter.reference}).`
              : `${TEMPLATES[letter.type].title} for ${letter.fields.fullName} was rejected: ${note}`,
        },
        { transaction }
      );
    }
    return { status: 200, body: publicLetter(letter) };
  });
  return res.status(result.status).json(result.body);
};

export const approveLetter = decide("approved");
export const rejectLetter = decide("rejected");

export const letterAudit = async (req, res) => {
  const letter = await loadVisible(req, res);
  if (!letter) return;
  if (req.principal.kind === "agent") return res.status(403).json({ error: "Forbidden" });
  const events = await LetterEvent.findAll({
    where: { letterId: letter.id },
    order: [["id", "ASC"]],
  });
  return res.status(200).json(
    events.map((e) => ({
      action: e.action,
      actorUserId: e.actorUserId,
      actorKind: e.actorKind,
      note: e.note,
      at: e.createdAt,
    }))
  );
};

export const listNotifications = async (req, res) => {
  const rows = await Notification.findAll({
    where: { userId: req.principal.userId },
    order: [["id", "DESC"]],
    limit: 100,
  });
  return res.status(200).json(rows);
};

export const markNotificationRead = async (req, res) => {
  const row = await Notification.findOne({
    where: { id: Number(req.params.id) || 0, userId: req.principal.userId },
  });
  if (!row) return res.status(404).json({ error: "Not found" });
  row.readAt = row.readAt || new Date();
  await row.save();
  return res.status(200).json(row);
};


// GET /letters/:id/pdf: the signed PDF, only once approved.
export const downloadPdf = async (req, res) => {
  const letter = await loadVisible(req, res);
  if (!letter) return;
  if (!canDownload(letter, req.principal)) return res.status(403).json({ error: "Forbidden" });
  if (letter.status !== "approved") {
    return res.status(409).json({ error: "The letter isn't approved yet" });
  }
  const pdf = await renderPdf(letter);
  await audit(letter, req.principal, "downloaded");
  const filename = `${letter.reference.replace(/\//g, "-")}.pdf`;
  res.set("Content-Type", "application/pdf");
  res.set("Content-Disposition", `attachment; filename="${filename}"`);
  return res.status(200).send(Buffer.from(pdf));
};
