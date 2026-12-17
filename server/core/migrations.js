import { QueryTypes } from "sequelize";
import { sequelize } from "./dbconnector.js";
import { UserRole } from "../models/userRole.js";
import { ADMIN_EMAIL } from "./roles.js";

const tableColumns = async (table) => {
  try {
    return await sequelize.getQueryInterface().describeTable(table);
  } catch (error) {
    return null;
  }
};

// Replaces the bare users."isAdmin" flag with the user_roles table.
// Existing isAdmin=true users get no role until the admin assigns one; the
// configured admin account (admin@hitalent.in) becomes admin.
// Safe to run more than once. Runs before sequelize.sync() so that sync's
// alter mode never drops the column before this has run.
export const migrateRoles = async ({ log = console.log } = {}) => {
  const users = await tableColumns("users");
  if (!users) {
    log("roles migration: no users table yet, nothing to migrate");
    return { migrated: false };
  }
  await UserRole.sync();
  await sequelize.transaction(async (transaction) => {
    const admins = await sequelize.query(
      'SELECT id FROM users WHERE lower(email) = :email',
      { replacements: { email: ADMIN_EMAIL }, type: QueryTypes.SELECT, transaction }
    );
    for (const { id } of admins) {
      await UserRole.findOrCreate({
        where: { userId: id, role: "admin" },
        transaction,
      });
    }
    if (users.isAdmin) {
      await sequelize
        .getQueryInterface()
        .removeColumn("users", "isAdmin", { transaction });
      log('roles migration: dropped users."isAdmin"');
    }
  });
  log(`roles migration: ${ADMIN_EMAIL} holds the admin role if it exists`);
  return { migrated: true };
};
