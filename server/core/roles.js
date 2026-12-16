// Roles and what each one may do. A user's permissions are the union of the
// permissions of every role they hold.
export const ROLES = ["admin", "staff", "intern"];

// Roles an admin may hand out from the admin screen. "admin" is not one of
// them: the admin is the configured admin account only, never self-service.
export const ASSIGNABLE_ROLES = ["staff", "intern"];

export const ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || "admin@hitalent.in"
).toLowerCase();

const PERMISSIONS = {
  admin: [
    "letters:read_all",
    "letters:approve",
    "letters:download_any",
    "roles:manage",
    "profile:read",
  ],
  staff: [
    "letters:create",
    "letters:submit",
    "letters:read_created",
    "letters:download_created",
    "profile:read",
  ],
  intern: ["letters:read_own", "letters:download_own", "profile:read"],
  // The agent service account: create, fill and submit letters, nothing more.
  agent: ["letters:create", "letters:submit"],
};

export const permissionsFor = (roles) =>
  new Set(roles.flatMap((role) => PERMISSIONS[role] || []));

export const isConfiguredAdmin = (email) =>
  Boolean(email) && email.toLowerCase() === ADMIN_EMAIL;
