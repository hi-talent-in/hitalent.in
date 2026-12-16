import { Model, DataTypes } from "sequelize";
import { sequelize } from "../core/dbconnector.js";
import { User } from "./user.js";
import { ROLES } from "../core/roles.js";

// A user can hold several roles at once (for example staff + intern), so
// roles live in a join table instead of a single column on the user.
export class UserRole extends Model {}

UserRole.init(
  {
    userId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: "users", key: "id" },
      onDelete: "CASCADE",
    },
    role: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { isIn: [ROLES] },
    },
    assignedById: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    sequelize,
    modelName: "UserRole",
    tableName: "user_roles",
    indexes: [{ unique: true, fields: ["userId", "role"] }],
  }
);

User.hasMany(UserRole, { foreignKey: "userId", as: "roles" });
UserRole.belongsTo(User, { foreignKey: "userId" });

export const getRoles = async (userId) => {
  const rows = await UserRole.findAll({ where: { userId } });
  return rows.map((row) => row.role).sort();
};
