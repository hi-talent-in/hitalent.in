// Profile field rules (issues #54, #55): what a user may change on their own
// profile, and how the LinkedIn and freeCodeCamp values are read and checked.
// Pure functions, so they are tested without a database or network.

// The only fields a user may set on their own profile. Anything else in the
// request body (isAdmin, isStaff, streaks, ...) is ignored.
export const EDITABLE_FIELDS = [
  "name",
  "email",
  "phoneNumber",
  "linkedinId",
  "freeCodeCampId",
];

const FCC_USERNAME = /^[A-Za-z0-9_-]{1,64}$/;
const FCC_URL =
  /^(?:https?:\/\/)?(?:www\.)?freecodecamp\.org\/(?:certification\/)?([A-Za-z0-9_-]{1,64})(?:\/[^?#]*)?\/?(?:[?#].*)?$/i;
const LINKEDIN_URL =
  /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?(?:www\.)?linkedin\.com\/in\/([A-Za-z0-9%_-]{2,100})\/?(?:[?#].*)?$/i;

// "john007", "@john007" or "https://www.freecodecamp.org/john007" -> "john007".
// Returns "" for an empty value (clears the field) and null when it is neither.
export const parseFreeCodeCampId = (input) => {
  if (input === undefined || input === null) return "";
  if (typeof input !== "string") return null;
  const s = input.trim().replace(/^@/, "");
  if (!s) return "";
  const url = s.match(FCC_URL);
  if (url) return url[1];
  return FCC_USERNAME.test(s) ? s : null;
};

// Any linkedin.com/in/<name> form -> "https://www.linkedin.com/in/<name>".
// Returns "" for an empty value and null when it is not a profile URL.
export const normalizeLinkedInUrl = (input) => {
  if (input === undefined || input === null) return "";
  if (typeof input !== "string") return null;
  const s = input.trim();
  if (!s) return "";
  const m = s.match(LINKEDIN_URL);
  return m ? `https://www.linkedin.com/in/${m[1]}` : null;
};

// What the freeCodeCamp public-profile answer means for saving the username.
export const checkFreeCodeCampProfile = (data) => {
  const users = data && data.entities && data.entities.user;
  const profile = users && Object.values(users)[0];
  if (!profile) {
    return { ok: false, message: "No freeCodeCamp account has that username." };
  }
  const ui = profile.profileUI || {};
  if (ui.isLocked === true || ui.showCerts === false) {
    return {
      ok: false,
      message:
        "Permission Issue. Check guide in detail and make fields public as shown.",
    };
  }
  return { ok: true };
};

// Build the update for a profile save. lookupFcc(username) resolves to the
// freeCodeCamp API's JSON. Returns { status, update } on success and
// { status, message } when the save must be refused.
export const buildProfileUpdate = async (body, lookupFcc) => {
  const update = {};
  for (const key of EDITABLE_FIELDS) {
    if (body && Object.prototype.hasOwnProperty.call(body, key)) {
      update[key] = body[key];
    }
  }
  // An emptied field is saved as null: "" fails the email check and is not a
  // number for the BIGINT phone column, which made the whole save fail.
  for (const key of ["name", "email", "phoneNumber"]) {
    if (key in update && typeof update[key] === "string") {
      update[key] = update[key].trim() || null;
    }
  }
  if (typeof update.phoneNumber === "string") {
    const digits = update.phoneNumber.replace(/[\s()-]/g, "");
    if (!/^\+?\d{6,15}$/.test(digits)) {
      return {
        status: 400,
        message: "Enter your phone number as digits, like +918989898989",
      };
    }
    update.phoneNumber = digits.replace(/^\+/, "");
  }
  if ("linkedinId" in update) {
    const url = normalizeLinkedInUrl(update.linkedinId);
    if (url === null) {
      return {
        status: 400,
        message:
          "Enter your LinkedIn profile URL, like https://www.linkedin.com/in/your-name",
      };
    }
    update.linkedinId = url || null;
  }
  if ("freeCodeCampId" in update) {
    const username = parseFreeCodeCampId(update.freeCodeCampId);
    if (username === null) {
      return {
        status: 400,
        message:
          "Enter your freeCodeCamp username or profile URL, like https://www.freecodecamp.org/your-name",
      };
    }
    if (username) {
      let data;
      try {
        data = await lookupFcc(username);
      } catch (err) {
        return {
          status: 502,
          message: "Could not reach freeCodeCamp to check that username. Try again.",
        };
      }
      const verdict = checkFreeCodeCampProfile(data);
      if (!verdict.ok) return { status: 400, message: verdict.message };
    }
    update.freeCodeCampId = username || null;
  }
  return { status: 200, update };
};
