import { sequelize } from "../../core/dbconnector.js";
import { User } from "../../models/user.js";
import { UserRole, getRoles } from "../../models/userRole.js";
import { ASSIGNABLE_ROLES } from "../../core/roles.js";

export const listUsers = async (req, res) => {
  const users = await User.findAll({
    order: [["id", "ASC"]],
    attributes: ["id", "name", "email"],
    include: [{ model: UserRole, as: "roles", attributes: ["role"] }],
  });
  return res.status(200).json(
    users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      roles: u.roles.map((r) => r.role).sort(),
    }))
  );
};

// PUT /admin/users/:id/roles { roles: ["staff", "intern"] }
// Sets the user's assignable roles. The admin role is never granted or
// removed here: it belongs to the configured admin account only.
export const setUserRoles = async (req, res) => {
  const { roles } = req.body || {};
  if (!Array.isArray(roles)) {
    return res.status(400).json({ error: "roles must be an array" });
  }
  const wanted = [...new Set(roles)];
  const invalid = wanted.filter((r) => !ASSIGNABLE_ROLES.includes(r));
  if (invalid.length) {
    return res
      .status(400)
      .json({ error: `cannot assign: ${invalid.join(", ")}` });
  }
  const user = await User.findByPk(req.params.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  await sequelize.transaction(async (transaction) => {
    const current = await UserRole.findAll({
      where: { userId: user.id },
      transaction,
    });
    for (const row of current) {
      if (ASSIGNABLE_ROLES.includes(row.role) && !wanted.includes(row.role)) {
        await row.destroy({ transaction });
      }
    }
    const have = current.map((r) => r.role);
    for (const role of wanted) {
      if (!have.includes(role)) {
        await UserRole.create(
          { userId: user.id, role, assignedById: req.principal.userId },
          { transaction }
        );
      }
    }
  });
  return res
    .status(200)
    .json({ id: user.id, roles: await getRoles(user.id) });
};

// GET /me: the caller's own profile and roles (any logged-in user).
export const me = async (req, res) => {
  const user = await User.findByPk(req.principal.userId, {
    attributes: ["id", "name", "email"],
  });
  return res.status(200).json({
    id: user.id,
    name: user.name,
    email: user.email,
    roles: req.principal.roles,
    permissions: [...req.principal.permissions].sort(),
  });
};
