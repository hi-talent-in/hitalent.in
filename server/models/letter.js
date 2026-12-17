import { Model, DataTypes } from "sequelize";
import { sequelize } from "../core/dbconnector.js";

export const LETTER_TYPES = ["offer", "certificate"];
export const LETTER_STATUSES = ["draft", "pending", "approved", "rejected"];

export class Letter extends Model {}
Letter.init(
  {
    type: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: { isIn: [LETTER_TYPES] },
    },
    status: {
      type: DataTypes.STRING,
      allowNull: false,
      defaultValue: "draft",
      validate: { isIn: [LETTER_STATUSES] },
    },
    fields: { type: DataTypes.JSONB, allowNull: false, defaultValue: {} },
    // Who the letter is for; an intern sees letters addressed to them.
    recipientEmail: { type: DataTypes.STRING, allowNull: true },
    createdById: { type: DataTypes.INTEGER, allowNull: true },
    createdByAgent: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    submittedAt: { type: DataTypes.DATE, allowNull: true },
    decidedById: { type: DataTypes.INTEGER, allowNull: true },
    decidedAt: { type: DataTypes.DATE, allowNull: true },
    decisionNote: { type: DataTypes.TEXT, allowNull: true },
    // Set on approval only: HT/OL/YYYY/NN or HT/IC/YYYY/NN.
    reference: { type: DataTypes.STRING, allowNull: true, unique: true },
    referencePrefix: { type: DataTypes.STRING, allowNull: true },
    referenceYear: { type: DataTypes.INTEGER, allowNull: true },
    referenceSeq: { type: DataTypes.INTEGER, allowNull: true },
    issueDate: { type: DataTypes.DATEONLY, allowNull: true },
  },
  {
    sequelize,
    modelName: "Letter",
    tableName: "letters",
    indexes: [
      {
        unique: true,
        fields: ["referencePrefix", "referenceYear", "referenceSeq"],
      },
    ],
  }
);

// Audit log: one row per action on a letter.
export class LetterEvent extends Model {}
LetterEvent.init(
  {
    letterId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: { model: "letters", key: "id" },
      onDelete: "CASCADE",
    },
    action: { type: DataTypes.STRING, allowNull: false },
    actorUserId: { type: DataTypes.INTEGER, allowNull: true },
    actorKind: { type: DataTypes.STRING, allowNull: false },
    note: { type: DataTypes.TEXT, allowNull: true },
  },
  {
    sequelize,
    modelName: "LetterEvent",
    tableName: "letter_events",
    updatedAt: false,
  }
);

// In-app notifications (the admin hears about letters awaiting approval;
// the author hears about the decision).
export class Notification extends Model {}
Notification.init(
  {
    userId: { type: DataTypes.INTEGER, allowNull: false },
    letterId: { type: DataTypes.INTEGER, allowNull: true },
    message: { type: DataTypes.TEXT, allowNull: false },
    readAt: { type: DataTypes.DATE, allowNull: true },
  },
  { sequelize, modelName: "Notification", tableName: "notifications" }
);

Letter.hasMany(LetterEvent, { foreignKey: "letterId", as: "events" });
