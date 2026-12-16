import jwt from "jsonwebtoken";
import { sequelize } from "../core/dbconnector.js";
import "../models/index.js";
import { User } from "../models/user.js";
import { UserRole } from "../models/userRole.js";

export const resetDb = async () => {
  await sequelize.query('DROP TABLE IF EXISTS users CASCADE');
  await sequelize.sync({ force: true });
};

let counter = 0;
// Fake people only: example.test addresses, no real names.
export const makeUser = async (roles = [], overrides = {}) => {
  counter += 1;
  const user = await User.create({
    name: `Test User ${counter}`,
    email: `user${counter}@example.test`,
    ...overrides,
  });
  for (const role of roles) await UserRole.create({ userId: user.id, role });
  return user;
};

export const tokenFor = (user) =>
  jwt.sign({ userId: user.id }, process.env.TOKEN_SECRET, { expiresIn: "1h" });

export const AGENT = { "X-Agent-Token": process.env.LETTERS_AGENT_TOKEN };

export const closeDb = () => sequelize.close();
