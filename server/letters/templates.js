// The two letter templates. Wording is from krantikaridev/self#3541 (first
// comment). Every value is HTML-escaped. [SIGNATURE] is filled only on an
// approved letter; previews never carry the signature.
import { rupeesInWords, formatRupees } from "./words.js";

const PRONOUNS = {
  he: { subject: "he", object: "him" },
  she: { subject: "she", object: "her" },
  they: { subject: "they", object: "them" },
};

const common = [
  { name: "fullName", label: "Full name", required: true },
  { name: "firstName", label: "First name (defaults to the first word of the full name)" },
  { name: "pronoun", label: "Pronouns", type: "choice", options: ["he", "she", "they"], required: true },
  { name: "role", label: "Role", required: true },
  { name: "startDate", label: "Start date", type: "date", required: true },
];

export const TEMPLATES = {
  offer: {
    title: "Internship offer letter",
    refCode: "OL",
    fields: [
      ...common,
      { name: "endDate", label: "End date or duration (e.g. 2027-06-30 or \"six months\")", required: true },
      { name: "city", label: "City", required: true },
      { name: "workLocation", label: "Where (\"remote\" or a location)", required: true },
      { name: "stipendAmount", label: "Monthly stipend in ₹ (leave empty if unpaid)", type: "number" },
      { name: "project", label: "Project / area", required: true },
      { name: "mentorName", label: "Mentor name", required: true },
    ],
  },
  certificate: {
    title: "Internship / experience certificate",
    refCode: "IC",
    fields: [
      ...common,
      { name: "endDate", label: "End date", type: "date", required: true },
      { name: "college", label: "Student of (e.g. \"student of Example College, B.Tech\")", required: true },
      { name: "project", label: "Project / area", required: true },
      { name: "contributions", label: "Work summary: 2–3 key contributions", type: "text", required: true },
    ],
  },
};

const MONTHS = [
  "January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December",
];

// "2026-12-18" -> "18 December 2026"; anything else is shown as typed.
export const formatDate = (value) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
  if (!m) return String(value || "");
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
};

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const cleanFields = (type, input = {}) => {
  const template = TEMPLATES[type];
  const out = {};
  for (const field of template.fields) {
    const raw = input[field.name];
    if (raw === undefined || raw === null) continue;
    const value = String(raw).trim().slice(0, 2000);
    if (value !== "") out[field.name] = value;
  }
  return out;
};

export const missingFields = (type, fields) =>
  TEMPLATES[type].fields
    .filter((f) => f.required && !fields[f.name])
    .map((f) => f.name);

export const validateFields = (type, fields) => {
  const errors = [];
  for (const name of missingFields(type, fields)) errors.push(`${name} is required`);
  if (fields.pronoun && !PRONOUNS[fields.pronoun]) errors.push("pronoun must be he, she or they");
  if (fields.stipendAmount !== undefined) {
    const n = Number(fields.stipendAmount);
    if (!Number.isFinite(n) || n <= 0) errors.push("stipendAmount must be a positive number");
  }
  return errors;
};

const bodies = {
  offer: (v, f) => `
    <p class="to">To,<br>${v("fullName")}<br>${v("city")}</p>
    <p class="subject"><strong>Subject: Offer of Internship: ${v("role")}</strong></p>
    <p>Dear ${v("firstName")},</p>
    <p>We are pleased to offer you the position of ${v("role")} intern at HiTalent. Your internship will begin on ${v("startDate")} and run until ${v("endDate")}, working ${v("workLocation")}.</p>
    ${f.stipendAmount ? `<p>You will receive a monthly stipend of ₹${v("stipendAmount")} (${v("stipendWords")} only) for the duration of the internship.</p>` : ""}
    <p>During the internship you will work on ${v("project")} under the guidance of ${v("mentorName")}. On successful completion you will receive an internship certificate, and you may be considered for a full-time role subject to performance.</p>
    <p>Please confirm your acceptance by replying to this letter.</p>
    <p>We look forward to working with you.</p>`,
  certificate: (v) => `
    <p class="concern"><strong>TO WHOM IT MAY CONCERN</strong></p>
    <p>This is to certify that ${v("fullName")}, ${v("college")}, completed an internship at HiTalent as ${v("role")} from ${v("startDate")} to ${v("endDate")}.</p>
    <p>During this period ${v("pronounSubject")} worked on ${v("project")}, including ${v("contributions")}.</p>
    <p>${v("firstName")} was sincere, hard-working and a quick learner. We wish ${v("pronounObject")} every success in the future.</p>`,
};

// signature: { mode: "preview" } | { mode: "final", dataUri: string|null }
export const renderLetterHtml = (letter, { signature = { mode: "preview" } } = {}) => {
  const f = { ...letter.fields };
  if (!f.firstName && f.fullName) f.firstName = f.fullName.split(/\s+/)[0];
  const p = PRONOUNS[f.pronoun] || PRONOUNS.they;
  const values = {
    ...f,
    startDate: formatDate(f.startDate),
    endDate: formatDate(f.endDate),
    workLocation:
      !f.workLocation ? undefined
      : /^remote(ly)?$/i.test(f.workLocation) ? "remotely"
      : `from ${f.workLocation}`,
    stipendAmount: f.stipendAmount ? formatRupees(f.stipendAmount) : undefined,
    stipendWords: f.stipendAmount ? rupeesInWords(f.stipendAmount) : undefined,
    pronounSubject: p.subject,
    pronounObject: p.object,
  };
  const v = (name) =>
    values[name] ? escapeHtml(values[name]) : `<span class="missing">[${escapeHtml(name)}]</span>`;

  const final = signature.mode === "final";
  const date = final && letter.issueDate ? formatDate(letter.issueDate) : "[issued on approval]";
  const ref = final && letter.reference ? letter.reference : "[allocated on approval]";
  let signatureBlock;
  if (!final) {
    signatureBlock = `<div class="sig-box">Signature is applied after approval</div>`;
  } else if (signature.dataUri) {
    signatureBlock = `<img class="sig" alt="Signature" src="${signature.dataUri}">`;
  } else {
    signatureBlock = `<div class="sig-box">[signature not configured]</div>`;
  }

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<title>${escapeHtml(TEMPLATES[letter.type].title)}</title>
<style>
  @page { size: A4; margin: 0; }
  body { margin: 0; font-family: Georgia, "Times New Roman", serif; color: #1f2328; }
  .page { box-sizing: border-box; width: 210mm; min-height: 297mm; padding: 22mm 24mm 18mm; position: relative; }
  .brand { font-family: Helvetica, Arial, sans-serif; font-size: 26pt; font-weight: 700; letter-spacing: .5px; color: #0b4f8a; border-bottom: 2px solid #0b4f8a; padding-bottom: 6mm; margin-bottom: 8mm; }
  ${final ? "" : `.page::before { content: "PREVIEW · NOT APPROVED"; position: absolute; top: 120mm; left: 0; right: 0; text-align: center; font: 700 34pt Helvetica, Arial, sans-serif; color: rgba(200,0,0,.12); transform: rotate(-24deg); }`}
  .meta { font-size: 11pt; margin-bottom: 6mm; line-height: 1.5; }
  p { font-size: 11.5pt; line-height: 1.6; margin: 0 0 4mm; text-align: justify; }
  .concern { text-align: center; margin: 4mm 0 6mm; }
  .sign { margin-top: 10mm; font-size: 11.5pt; line-height: 1.5; }
  .sig { display: block; height: 18mm; margin: 3mm 0; }
  .sig-box { width: 60mm; height: 16mm; margin: 3mm 0; border: 1px dashed #8c959f; color: #57606a; font: 9pt Helvetica, Arial, sans-serif; display: flex; align-items: center; justify-content: center; }
  .missing { color: #b00020; }
  .footer { position: absolute; left: 24mm; right: 24mm; bottom: 12mm; border-top: 1px solid #d0d7de; padding-top: 3mm; font: 9pt Helvetica, Arial, sans-serif; color: #57606a; text-align: center; }
</style></head>
<body><div class="page">
  <div class="brand">HiTalent</div>
  <div class="meta">Date: ${escapeHtml(date)}<br>Ref: ${escapeHtml(ref)}</div>
  ${bodies[letter.type](v, f)}
  <div class="sign">For HiTalent
    ${signatureBlock}
    Madan Mohan Meena<br>Acting CEO
  </div>
  <div class="footer">Regd. Office: HiTalent, Rajgarh, Alwar, Rajasthan 301408</div>
</div></body></html>`;
};
