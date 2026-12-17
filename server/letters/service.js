import { Op } from "sequelize";
import { sequelize } from "../core/dbconnector.js";
import { Letter, LetterEvent, Notification } from "../models/letter.js";
import { UserRole } from "../models/userRole.js";
import { TEMPLATES } from "./templates.js";

export const audit = (letter, principal, action, note = null, transaction) =>
  LetterEvent.create(
    {
      letterId: letter.id,
      action,
      actorUserId: principal.userId,
      actorKind: principal.kind,
      note,
    },
    { transaction }
  );

export const isAuthor = (letter, principal) =>
  principal.kind === "agent"
    ? letter.createdByAgent
    : !letter.createdByAgent && letter.createdById === principal.userId;

export const isRecipient = (letter, principal) =>
  principal.kind === "user" &&
  Boolean(letter.recipientEmail) &&
  Boolean(principal.email) &&
  letter.recipientEmail.toLowerCase() === principal.email.toLowerCase();

const has = (principal, perm) => principal.permissions.has(perm);

export const canView = (letter, principal) =>
  has(principal, "letters:read_all") ||
  (has(principal, "letters:read_created") && isAuthor(letter, principal)) ||
  (has(principal, "letters:read_own") && isRecipient(letter, principal));

export const canDownload = (letter, principal) =>
  has(principal, "letters:download_any") ||
  (has(principal, "letters:download_created") && isAuthor(letter, principal)) ||
  (has(principal, "letters:download_own") && isRecipient(letter, principal));

// Letters the caller may see, for the list view.
export const visibleWhere = (principal) => {
  if (has(principal, "letters:read_all")) return {};
  const or = [];
  if (has(principal, "letters:read_created") && principal.kind === "user") {
    or.push({ createdById: principal.userId, createdByAgent: false });
  }
  if (has(principal, "letters:read_own") && principal.email) {
    or.push(
      sequelize.where(
        sequelize.fn("lower", sequelize.col("recipientEmail")),
        principal.email.toLowerCase()
      )
    );
  }
  return or.length ? { [Op.or]: or } : null;
};

export const notifyAdmins = async (letter, message, transaction) => {
  const admins = await UserRole.findAll({ where: { role: "admin" }, transaction });
  for (const { userId } of admins) {
    await Notification.create({ userId, letterId: letter.id, message }, { transaction });
  }
};

// Today's date in India, as YYYY-MM-DD.
export const todayInIndia = (now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

// HT/OL/YYYY/NN or HT/IC/YYYY/NN, unique per type and year. A transaction-
// scoped advisory lock serialises allocation for one type and year; the
// unique index on (prefix, year, seq) is the backstop.
export const allocateReference = async (type, issueDate, transaction) => {
  const prefix = `HT/${TEMPLATES[type].refCode}`;
  const year = Number(issueDate.slice(0, 4));
  await sequelize.query("SELECT pg_advisory_xact_lock(hashtext(:key))", {
    replacements: { key: `letters-ref:${prefix}:${year}` },
    transaction,
  });
  const last = await Letter.max("referenceSeq", {
    where: { referencePrefix: prefix, referenceYear: year },
    transaction,
  });
  const seq = (last || 0) + 1;
  return {
    reference: `${prefix}/${year}/${String(seq).padStart(2, "0")}`,
    referencePrefix: prefix,
    referenceYear: year,
    referenceSeq: seq,
  };
};
