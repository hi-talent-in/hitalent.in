import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import request from "supertest";
import app from "../app.js";
import { Letter } from "../models/letter.js";
import { renderApprovedHtml } from "../letters/pdf.js";
import { resetDb, makeUser, tokenFor, AGENT, closeDb } from "./helpers.js";
import { offerFields, certificateFields } from "./fixtures.js";
import { placeholderPng } from "./placeholder.js";

let admin, staff, intern, other, tmpDir, sigFile;
before(async () => {
  await resetDb();
  admin = await makeUser(["admin"], { email: "admin@hitalent.in" });
  staff = await makeUser(["staff"]);
  intern = await makeUser(["intern"]);
  other = await makeUser(["staff"]);
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "letters-test-"));
  sigFile = path.join(tmpDir, "placeholder-signature.png");
  fs.writeFileSync(sigFile, placeholderPng());
});
after(async () => {
  delete process.env.LETTER_SIGNATURE_PATH;
  fs.rmSync(tmpDir, { recursive: true, force: true });
  await closeDb();
});

const auth = (user) => ({ Authorization: tokenFor(user) });

const submitted = async (body) => {
  const c = await request(app).post("/letters").set(auth(staff)).send(body);
  await request(app).post(`/letters/${c.body.id}/submit`).set(auth(staff)).expect(200);
  return c.body;
};

const binary = (res, cb) => {
  const chunks = [];
  res.on("data", (c) => chunks.push(c));
  res.on("end", () => cb(null, Buffer.concat(chunks)));
};

test("nothing renders before approval", async () => {
  const draft = await request(app)
    .post("/letters")
    .set(auth(staff))
    .send({ type: "offer", fields: offerFields });
  const pending = await submitted({ type: "offer", fields: offerFields });
  for (const id of [draft.body.id, pending.id]) {
    for (const user of [staff, admin]) {
      const res = await request(app).get(`/letters/${id}/pdf`).set(auth(user));
      assert.equal(res.status, 409, `letter ${id}`);
    }
  }
  const rejected = await submitted({ type: "offer", fields: offerFields });
  await request(app).post(`/letters/${rejected.id}/reject`).set(auth(admin)).send({ note: "no" });
  assert.equal((await request(app).get(`/letters/${rejected.id}/pdf`).set(auth(staff))).status, 409);
  const letter = await Letter.findByPk(pending.id);
  await assert.rejects(() => renderApprovedHtml(letter));
});

test("an approved letter renders a signed PDF", async () => {
  process.env.LETTER_SIGNATURE_PATH = sigFile;
  const l = await submitted({ type: "certificate", fields: certificateFields, recipientEmail: intern.email });
  const approved = await request(app).post(`/letters/${l.id}/approve`).set(auth(admin));
  assert.equal(approved.status, 200);

  const html = await renderApprovedHtml(await Letter.findByPk(l.id));
  assert.match(html, /<img class="sig" alt="Signature" src="data:image\/png;base64,/);
  assert.ok(html.includes(approved.body.reference));
  assert.doesNotMatch(html, /PREVIEW/);

  for (const user of [admin, staff, intern]) {
    const res = await request(app).get(`/letters/${l.id}/pdf`).set(auth(user)).buffer(true).parse(binary);
    assert.equal(res.status, 200, `user ${user.email}`);
    assert.equal(res.headers["content-type"], "application/pdf");
    assert.match(res.headers["content-disposition"], /HT-IC-\d{4}-\d{2}\.pdf/);
    assert.equal(res.body.subarray(0, 5).toString(), "%PDF-");
    assert.match(res.body.toString("latin1"), /\/Subtype\s*\/Image/);
  }
  // Only those allowed may download it.
  assert.equal((await request(app).get(`/letters/${l.id}/pdf`).set(auth(other))).status, 404);
  assert.equal((await request(app).get(`/letters/${l.id}/pdf`).set(AGENT)).status, 401);

  const log = await request(app).get(`/letters/${l.id}/audit`).set(auth(admin));
  assert.ok(log.body.some((e) => e.action === "downloaded"));
});

test("without LETTER_SIGNATURE_PATH an approved letter shows a placeholder box", async () => {
  delete process.env.LETTER_SIGNATURE_PATH;
  const l = await submitted({ type: "offer", fields: { ...offerFields, stipendAmount: undefined } });
  await request(app).post(`/letters/${l.id}/approve`).set(auth(admin)).expect(200);
  const html = await renderApprovedHtml(await Letter.findByPk(l.id));
  assert.match(html, /\[signature not configured\]/);
  assert.doesNotMatch(html, /<img/);
  assert.doesNotMatch(html, /stipend/, "unpaid internship drops the stipend line");
  const res = await request(app).get(`/letters/${l.id}/pdf`).set(auth(staff)).buffer(true).parse(binary);
  assert.equal(res.status, 200);
  assert.equal(res.body.subarray(0, 5).toString(), "%PDF-");
});
