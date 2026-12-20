// Run: cd server && npm test   (node's built-in test runner, no new packages)
// Issues #54 (LinkedIn profile URL) and #55 (profile could not be saved).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  buildProfileUpdate,
  checkFreeCodeCampProfile,
  normalizeLinkedInUrl,
  parseFreeCodeCampId,
} from "../core/profileFields.js";

const publicProfile = (name, ui = {}) => ({
  entities: { user: { [name]: { username: name, profileUI: ui } } },
  result: name,
});
const fccFound = async (u) => publicProfile(u, { isLocked: false, showCerts: true });

test("freeCodeCamp: a username, an @name and a profile URL all give the username", () => {
  assert.equal(parseFreeCodeCampId("camper-01"), "camper-01");
  assert.equal(parseFreeCodeCampId(" @camper-01 "), "camper-01");
  assert.equal(parseFreeCodeCampId("https://www.freecodecamp.org/camper-01"), "camper-01");
  assert.equal(parseFreeCodeCampId("freecodecamp.org/camper-01/"), "camper-01");
  assert.equal(
    parseFreeCodeCampId("https://www.freecodecamp.org/certification/camper-01/responsive-web-design"),
    "camper-01"
  );
  assert.equal(parseFreeCodeCampId(""), "");
  assert.equal(parseFreeCodeCampId("https://example.com/camper-01"), null);
  assert.equal(parseFreeCodeCampId("two words"), null);
});

test("LinkedIn: any linkedin.com/in/<name> form is stored as one URL", () => {
  const want = "https://www.linkedin.com/in/sample-person";
  assert.equal(normalizeLinkedInUrl("https://www.linkedin.com/in/sample-person/"), want);
  assert.equal(normalizeLinkedInUrl("linkedin.com/in/sample-person"), want);
  assert.equal(normalizeLinkedInUrl("https://in.linkedin.com/in/sample-person?trk=x"), want);
  assert.equal(normalizeLinkedInUrl(""), "");
  assert.equal(normalizeLinkedInUrl("https://linkedin.com/john-wick/"), null, "the old placeholder is not a profile URL");
  assert.equal(normalizeLinkedInUrl("https://example.com/in/sample-person"), null);
});

test("#55: saving a freeCodeCamp profile URL checks the username, not the URL", async () => {
  const asked = [];
  const r = await buildProfileUpdate(
    { freeCodeCampId: "https://www.freecodecamp.org/camper-01" },
    async (u) => (asked.push(u), fccFound(u))
  );
  assert.equal(r.status, 200);
  assert.deepEqual(asked, ["camper-01"]);
  assert.equal(r.update.freeCodeCampId, "camper-01");
});

test("#55: an unknown or private freeCodeCamp account is refused with a message", async () => {
  let r = await buildProfileUpdate({ freeCodeCampId: "nobody" }, async () => ({}));
  assert.equal(r.status, 400);
  assert.match(r.message, /No freeCodeCamp account/);
  r = await buildProfileUpdate({ freeCodeCampId: "camper-01" }, async (u) =>
    publicProfile(u, { isLocked: true })
  );
  assert.equal(r.status, 400);
  assert.match(r.message, /make fields public/);
  r = await buildProfileUpdate({ freeCodeCampId: "camper-01" }, async (u) => ({
    entities: { user: { [u]: { username: u } } },
  }));
  assert.equal(r.status, 200, "a profile with no profileUI no longer crashes the save");
  r = await buildProfileUpdate({ freeCodeCampId: "camper-01" }, async () => {
    throw new Error("network");
  });
  assert.equal(r.status, 502);
  assert.ok(r.message);
});

test("#55: emptied fields save as null instead of failing the whole save", async () => {
  const r = await buildProfileUpdate(
    { name: "Sample", email: "", phoneNumber: "", linkedinId: "", freeCodeCampId: "" },
    async () => assert.fail("no lookup for an empty username")
  );
  assert.equal(r.status, 200);
  assert.deepEqual(r.update, {
    name: "Sample",
    email: null,
    phoneNumber: null,
    linkedinId: null,
    freeCodeCampId: null,
  });
});

test("phone numbers are digits; a bad one is refused with a message", async () => {
  let r = await buildProfileUpdate({ phoneNumber: "+91 89898 98989" }, fccFound);
  assert.equal(r.update.phoneNumber, "918989898989");
  r = await buildProfileUpdate({ phoneNumber: "call me" }, fccFound);
  assert.equal(r.status, 400);
});

test("#54: a non-profile LinkedIn URL is refused; a good one is normalised", async () => {
  let r = await buildProfileUpdate({ linkedinId: "https://linkedin.com/john-wick/" }, fccFound);
  assert.equal(r.status, 400);
  assert.match(r.message, /linkedin\.com\/in\//);
  r = await buildProfileUpdate({ linkedinId: "linkedin.com/in/sample-person/" }, fccFound);
  assert.equal(r.update.linkedinId, "https://www.linkedin.com/in/sample-person");
});

test("only profile fields can be changed; role flags in the body are ignored", async () => {
  const r = await buildProfileUpdate({ name: "Sample", isAdmin: true, isStaff: true }, fccFound);
  assert.equal(r.status, 200);
  assert.deepEqual(r.update, { name: "Sample" });
});

test("checkFreeCodeCampProfile reads the API's entities shape", () => {
  assert.equal(checkFreeCodeCampProfile(publicProfile("a", { showCerts: true })).ok, true);
  assert.equal(checkFreeCodeCampProfile({ entities: {} }).ok, false);
  assert.equal(checkFreeCodeCampProfile(null).ok, false);
});
