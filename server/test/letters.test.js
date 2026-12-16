import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import app from "../app.js";
import { Notification } from "../models/letter.js";
import { resetDb, makeUser, tokenFor, AGENT, closeDb } from "./helpers.js";
import { offerFields, certificateFields } from "./fixtures.js";

let admin, staff, staff2, intern, both, plain;
before(async () => {
  await resetDb();
  admin = await makeUser(["admin"], { email: "admin@hitalent.in" });
  staff = await makeUser(["staff"]);
  staff2 = await makeUser(["staff"]);
  intern = await makeUser(["intern"]);
  both = await makeUser(["staff", "intern"]);
  plain = await makeUser([]);
});
after(closeDb);

const auth = (user) => ({ Authorization: `Bearer ${tokenFor(user)}` });

const createAndSubmit = async (user, body) => {
  const created = await request(app).post("/letters").set(auth(user)).send(body);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const submitted = await request(app)
    .post(`/letters/${created.body.id}/submit`)
    .set(auth(user));
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
  return submitted.body;
};

test("non-staff can't create letters", async () => {
  for (const user of [intern, plain, admin]) {
    const res = await request(app)
      .post("/letters")
      .set(auth(user))
      .send({ type: "offer", fields: offerFields });
    assert.equal(res.status, 403, `user ${user.email}`);
  }
  const anon = await request(app).post("/letters").send({ type: "offer" });
  assert.equal(anon.status, 401);
});

test("staff fill, preview (no signature) and submit; admin is notified", async () => {
  const created = await request(app)
    .post("/letters")
    .set(auth(staff))
    .send({ type: "offer", fields: { fullName: "Asha Example" } });
  assert.equal(created.status, 201);
  assert.equal(created.body.status, "draft");

  const early = await request(app).post(`/letters/${created.body.id}/submit`).set(auth(staff));
  assert.equal(early.status, 400, "incomplete letter can't be submitted");

  await request(app)
    .patch(`/letters/${created.body.id}`)
    .set(auth(staff))
    .send({ fields: offerFields })
    .expect(200);

  const preview = await request(app).get(`/letters/${created.body.id}/preview`).set(auth(staff));
  assert.equal(preview.status, 200);
  assert.match(preview.text, /Offer of Internship: Web Development/);
  assert.match(preview.text, /Rupees Five Thousand only/);
  assert.match(preview.text, /Signature is applied after approval/);
  assert.doesNotMatch(preview.text, /<img/);

  const sub = await request(app).post(`/letters/${created.body.id}/submit`).set(auth(staff));
  assert.equal(sub.status, 200);
  assert.equal(sub.body.status, "pending");
  const notes = await Notification.findAll({ where: { userId: admin.id } });
  assert.ok(notes.some((n) => n.letterId === created.body.id));
});

test("staff can't approve, including their own letter", async () => {
  const letter = await createAndSubmit(staff, { type: "certificate", fields: certificateFields });
  for (const user of [staff, staff2, both, intern]) {
    const res = await request(app).post(`/letters/${letter.id}/approve`).set(auth(user));
    assert.equal(res.status, 403);
    const rej = await request(app)
      .post(`/letters/${letter.id}/reject`)
      .set(auth(user))
      .send({ note: "no" });
    assert.equal(rej.status, 403);
  }
  const agent = await request(app).post(`/letters/${letter.id}/approve`).set(AGENT);
  assert.equal(agent.status, 401);
  const still = await request(app).get(`/letters/${letter.id}`).set(auth(admin));
  assert.equal(still.body.status, "pending");
});

test("admin approves; reference numbers are per type and year", async () => {
  const a = await createAndSubmit(staff, { type: "offer", fields: offerFields });
  const b = await createAndSubmit(staff, { type: "offer", fields: offerFields });
  const c = await createAndSubmit(staff, { type: "certificate", fields: certificateFields });
  const year = new Date().getFullYear();
  const refs = [];
  for (const l of [a, b, c]) {
    const res = await request(app).post(`/letters/${l.id}/approve`).set(auth(admin)).send({ note: "ok" });
    assert.equal(res.status, 200);
    assert.equal(res.body.status, "approved");
    assert.ok(res.body.issueDate);
    refs.push(res.body.reference);
  }
  assert.match(refs[0], new RegExp(`^HT/OL/(${year}|${year + 1})/\\d{2}$`));
  assert.notEqual(refs[0], refs[1]);
  assert.match(refs[2], /^HT\/IC\/\d{4}\/01$/);
  const again = await request(app).post(`/letters/${a.id}/approve`).set(auth(admin));
  assert.equal(again.status, 409);
  const edit = await request(app).patch(`/letters/${a.id}`).set(auth(staff)).send({ fields: offerFields });
  assert.equal(edit.status, 409, "approved letters are frozen");
});

test("reject needs a note; author can fix and resubmit; audit log records it all", async () => {
  const l = await createAndSubmit(staff, { type: "offer", fields: offerFields });
  const noNote = await request(app).post(`/letters/${l.id}/reject`).set(auth(admin));
  assert.equal(noNote.status, 400);
  const rej = await request(app)
    .post(`/letters/${l.id}/reject`)
    .set(auth(admin))
    .send({ note: "Fix the mentor name" });
  assert.equal(rej.body.status, "rejected");
  assert.equal(rej.body.decisionNote, "Fix the mentor name");
  await request(app)
    .patch(`/letters/${l.id}`)
    .set(auth(staff))
    .send({ fields: { ...offerFields, mentorName: "Other Mentor" } })
    .expect(200);
  await request(app).post(`/letters/${l.id}/submit`).set(auth(staff)).expect(200);
  await request(app).post(`/letters/${l.id}/approve`).set(auth(admin)).expect(200);

  const log = await request(app).get(`/letters/${l.id}/audit`).set(auth(admin));
  assert.deepEqual(
    log.body.map((e) => e.action),
    ["created", "submitted", "rejected", "updated", "submitted", "approved"]
  );
  assert.equal(log.body[0].actorUserId, staff.id);
  assert.equal(log.body[2].actorUserId, admin.id);
  assert.equal(log.body[2].note, "Fix the mentor name");
  assert.ok(log.body.every((e) => e.at));
});

test("intern sees only letters addressed to them; staff only their own", async () => {
  const mine = await createAndSubmit(staff, {
    type: "certificate",
    fields: certificateFields,
    recipientEmail: intern.email,
  });
  const other = await createAndSubmit(staff2, { type: "certificate", fields: certificateFields });

  const internList = await request(app).get("/letters").set(auth(intern));
  assert.deepEqual(internList.body.map((l) => l.id), [mine.id]);
  assert.equal((await request(app).get(`/letters/${other.id}`).set(auth(intern))).status, 404);

  const staffList = await request(app).get("/letters").set(auth(staff));
  assert.ok(staffList.body.every((l) => l.createdById === staff.id));
  assert.equal((await request(app).get(`/letters/${other.id}`).set(auth(staff))).status, 404);
  assert.equal(
    (await request(app).patch(`/letters/${other.id}`).set(auth(staff)).send({ fields: {} })).status,
    404
  );

  const adminList = await request(app).get("/letters").set(auth(admin));
  assert.ok(adminList.body.length >= 2);
  assert.equal((await request(app).get("/letters").set(auth(plain))).status, 403);
});

test("staff + intern in one user gets both sets of permissions", async () => {
  const created = await createAndSubmit(both, { type: "offer", fields: offerFields });
  const forMe = await createAndSubmit(staff, {
    type: "offer",
    fields: offerFields,
    recipientEmail: both.email,
  });
  const list = await request(app).get("/letters").set(auth(both));
  const ids = list.body.map((l) => l.id);
  assert.ok(ids.includes(created.id), "sees letters they created (staff)");
  assert.ok(ids.includes(forMe.id), "sees letters addressed to them (intern)");
  const approve = await request(app).post(`/letters/${created.id}/approve`).set(auth(both));
  assert.equal(approve.status, 403);
});

test("agent token: create, fill and submit only", async () => {
  const created = await request(app).post("/letters").set(AGENT).send({ type: "offer", fields: { fullName: "Agent Made" } });
  assert.equal(created.status, 201);
  assert.equal(created.body.createdByAgent, true);
  await request(app)
    .patch(`/letters/${created.body.id}`)
    .set(AGENT)
    .send({ fields: { ...offerFields, fullName: "Agent Made" } })
    .expect(200);
  await request(app).post(`/letters/${created.body.id}/submit`).set(AGENT).expect(200);

  assert.equal((await request(app).get("/letters").set(AGENT)).status, 403);
  assert.equal((await request(app).get(`/letters/${created.body.id}/preview`).set(AGENT)).status, 403);
  assert.equal((await request(app).get(`/letters/${created.body.id}/audit`).set(AGENT)).status, 403);
  assert.equal((await request(app).get("/letters/notifications").set(AGENT)).status, 401);
  assert.equal(
    (await request(app).post("/letters").set({ "X-Agent-Token": "wrong" }).send({ type: "offer" })).status,
    401
  );
});

test("parallel approvals never share a reference number", async () => {
  const letters = [];
  for (let i = 0; i < 6; i++) {
    letters.push(await createAndSubmit(staff, { type: "certificate", fields: certificateFields }));
  }
  const results = await Promise.all(
    letters.map((l) => request(app).post(`/letters/${l.id}/approve`).set(auth(admin)))
  );
  const refs = results.map((r) => {
    assert.equal(r.status, 200);
    return r.body.reference;
  });
  assert.equal(new Set(refs).size, refs.length);
});
