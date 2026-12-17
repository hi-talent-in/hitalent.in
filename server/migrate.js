import "dotenv/config.js";
import { sequelize } from "./core/dbconnector.js";
import { migrateRoles } from "./core/migrations.js";

await migrateRoles();
await sequelize.close();
