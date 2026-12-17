import { User } from "../../models/user.js";
import { UserRole } from "../../models/userRole.js";

// Old per-user flags used by the learning dashboard. Only the admin may
// change them (route guarded by roles:manage). Letter permissions come from
// user_roles, not from these flags.
const EDITABLE_FLAGS = [
  "isActive",
  "isIntern",
  "isApprentice",
  "isMentor",
  "isTalent",
  "isStaff",
  "talentType",
];

export const getTalentRole = async (req, res) => {
  try {
    const users = await User.findAll({
      order: [["id", "ASC"]],
      include: [{ model: UserRole, as: "roles" }],
    });
    return res.status(200).json(
      users.map((user) => {
        const roles = user.roles.map((r) => r.role).sort();
        const {
          id,
          name,
          email,
          isActive,
          isIntern,
          isApprentice,
          isMentor,
          isTalent,
          isStaff,
          longestStreak,
          currentStreak,
          lastLogin,
          dateOfJoin,
          lang,
          track,
        } = user;
        return {
          key: id,
          name,
          email,
          isActive,
          isIntern,
          isApprentice,
          isMentor,
          isTalent,
          isStaff,
          isAdmin: roles.includes("admin"),
          roles,
          longestStreak,
          currentStreak,
          lastLogin,
          dateOfJoin,
          lang,
          track,
        };
      })
    );
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};

export const editTalentRole = async (req, res) => {
  const { id } = req.body;
  const data = Object.fromEntries(
    Object.entries(req.body).filter(
      ([k, v]) => EDITABLE_FLAGS.includes(k) && v != null && v !== ""
    )
  );
  try {
    const user = await User.findOne({ where: { id } });
    if (!user) return res.status(404).json({ message: "User not found" });
    await user.update(data);
    return res.status(200).json({ message: "Success" });
  } catch (error) {
    return res.status(400).json({ message: error.message });
  }
};
