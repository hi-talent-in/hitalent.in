import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import { QueryTypes } from "sequelize";
import app from "../app.js";
import { sequelize } from "../core/dbconnector.js";
import { migrateRoles } from "../core/migrations.js";
import { getRoles } from "../models/userRole.js";
import { resetDb, makeUser, tokenFor, AGENT, closeDb } from "./helpers.js";

let admin, staff, intern, plain;
before(async () => {
  await resetDb();
  admin = await makeUser(["admin"], { email: "admin@hitalent.in" });
  staff = await makeUser(["staff"]);
  intern = await makeUser(["intern"]);
  plain = await makeUser([]);
});
after(closeDb);

const auth = (user) => ({ Authorization: tokenFor(user) });

test("only admin can list users and change roles", async () => {
  const ok = await request(app).get("/admin/users").set(auth(admin));
  assert.equal(ok.status, 200);
  const put = await request(app)
    .put(`/admin/users/${plain.id}/roles`)
    .set(auth(admin))
    .send({ roles: ["staff", "intern"] });
  assert.equal(put.status, 200);
  assert.deepEqual(put.body.roles, ["intern", "staff"]);
  // and back
  await request(app)
    .put(`/admin/users/${plain.id}/roles`)
    .set(auth(admin))
    .send({ roles: [] });
  assert.deepEqual(await getRoles(plain.id), []);
});

test("a non-admin can't assign roles, not even to themselves", async () => {
  for (const user of [staff, intern, plain]) {
    const res = await request(app)
      .put(`/admin/users/${user.id}/roles`)
      .set(auth(user))
      .send({ roles: ["staff", "intern"] });
    assert.equal(res.status, 403);
    const list = await request(app).get("/admin/users").set(auth(user));
    assert.equal(list.status, 403);
  }
  assert.deepEqual(await getRoles(plain.id), []);
});

test("a non-admin can't change the old user flags either", async () => {
  const res = await request(app)
    .post("/staff/talent/roles")
    .set(auth(staff))
    .send({ id: staff.id, isStaff: true, isAdmin: true });
  assert.equal(res.status, 403);
});

test("admin role can't be granted or removed through the API", async () => {
  const grant = await request(app)
    .put(`/admin/users/${staff.id}/roles`)
    .set(auth(admin))
    .send({ roles: ["admin"] });
  assert.equal(grant.status, 400);
  const own = await request(app)
    .put(`/admin/users/${admin.id}/roles`)
    .set(auth(admin))
    .send({ roles: [] });
  assert.equal(own.status, 200);
  assert.deepEqual(own.body.roles, ["admin"]);
});

test("the agent token can't reach user or role routes", async () => {
  for (const [method, path] of [
    ["get", "/admin/me"],
    ["get", "/admin/users"],
    ["put", `/admin/users/${plain.id}/roles`],
    ["get", "/staff/talent/roles"],
    ["post", "/staff/talent/roles"],
    ["get", "/profile/"],
  ]) {
    const res = await request(app)[method](path).set(AGENT).send({ roles: ["staff"] });
    assert.ok([401, 403].includes(res.status), `${method} ${path} -> ${res.status}`);
  }
});

test("one user with staff + intern gets the combined permissions", async () => {
  const both = await makeUser(["staff", "intern"]);
  const res = await request(app).get("/admin/me").set(auth(both));
  assert.equal(res.status, 200);
  assert.deepEqual(res.body.roles, ["intern", "staff"]);
  for (const p of ["letters:create", "letters:submit", "letters:read_own"]) {
    assert.ok(res.body.permissions.includes(p), p);
  }
  assert.ok(!res.body.permissions.includes("letters:approve"));
  assert.ok(!res.body.permissions.includes("roles:manage"));
});

test("migration: isAdmin replaced; only admin@hitalent.in becomes admin", async () => {
  await resetDb();
  await sequelize.query('DROP TABLE IF EXISTS user_roles');
  await sequelize.query('ALTER TABLE users ADD COLUMN "isAdmin" BOOLEAN DEFAULT false');
  await sequelize.query(
    `INSERT INTO users (name, email, "isAdmin", "createdAt", "updatedAt") VALUES
     ('Old Admin A', 'old-admin@example.test', true, now(), now()),
     ('Main Admin', 'admin@hitalent.in', true, now(), now()),
     ('Someone', 'someone@example.test', false, now(), now())`
  );
  await migrateRoles({ log: () => {} });
  await migrateRoles({ log: () => {} }); // idempotent
  const rows = await sequelize.query(
    'SELECT u.email, r.role FROM user_roles r JOIN users u ON u.id = r."userId"',
    { type: QueryTypes.SELECT }
  );
  assert.deepEqual(rows, [{ email: "admin@hitalent.in", role: "admin" }]);
  const cols = await sequelize.getQueryInterface().describeTable("users");
  assert.equal(cols.isAdmin, undefined);
});
