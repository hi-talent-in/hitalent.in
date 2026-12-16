import crypto from "crypto";
import jwt from "jsonwebtoken";
import { User } from "../models/user.js";
import { UserRole, getRoles } from "../models/userRole.js";
import { permissionsFor, isConfiguredAdmin } from "./roles.js";

const readToken = (header) => {
  if (!header) return null;
  return header.startsWith("Bearer ") ? header.slice(7) : header;
};

const agentTokenMatches = (given) => {
  const expected = process.env.LETTERS_AGENT_TOKEN;
  if (!expected || !given) return false;
  const a = Buffer.from(String(given));
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

// Resolves who is calling and what they may do. Roles are read from the
// database on every request, so a role change applies at once.
// The agent token is accepted only where allowAgent is true (letter routes).
export const authenticate =
  ({ allowAgent = false } = {}) =>
  async (req, res, next) => {
    const agentHeader = req.headers["x-agent-token"];
    if (agentHeader !== undefined) {
      if (allowAgent && agentTokenMatches(agentHeader)) {
        req.principal = {
          kind: "agent",
          userId: null,
          roles: ["agent"],
          permissions: permissionsFor(["agent"]),
        };
        return next();
      }
      return res.status(401).json({ error: "Unauthorized" });
    }
    const token = readToken(req.headers.authorization);
    if (!token) return res.status(401).json({ error: "Unauthorized" });
    let decoded;
    try {
      decoded = jwt.verify(token, process.env.TOKEN_SECRET);
    } catch (error) {
      return res.status(401).json({ error: "Invalid Token" });
    }
    const user = await User.findByPk(decoded.userId);
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    const roles = await getRoles(user.id);
    req.user = decoded;
    req.principal = {
      kind: "user",
      userId: user.id,
      email: user.email,
      name: user.name,
      roles,
      permissions: permissionsFor(roles),
    };
    return next();
  };

export const can = (req, permission) =>
  Boolean(req.principal && req.principal.permissions.has(permission));

export const requirePermission = (permission) => (req, res, next) =>
  can(req, permission)
    ? next()
    : res.status(403).json({ error: "Forbidden" });

// The configured admin account (admin@hitalent.in) holds the admin role.
// Called on login and by the migration; never grants admin to anyone else.
export const ensureConfiguredAdmin = async (user) => {
  if (!user || !isConfiguredAdmin(user.email)) return;
  await UserRole.findOrCreate({ where: { userId: user.id, role: "admin" } });
};

// Login responses: roles plus the old isAdmin flag the client still reads.
export const loginRoleFields = async (user) => {
  const roles = await getRoles(user.id);
  return { roles, isAdmin: roles.includes("admin") };
};
