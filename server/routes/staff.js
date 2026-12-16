import express from "express";
import { googleLogin } from "../views/staff/googleLogin.js";
import {
  getTalents,
  deleteTalent,
  getTalentPerm,
  deletePerm,
  getTalent,
  postTalent,
  getTalentProgress,
} from "../views/staff/talents.js";
import { tokenMiddleware } from "../core/middleware.js";
import { authenticate, can, requirePermission } from "../core/auth.js";
import { wrap } from "../core/wrap.js";
import { getTalentRole, editTalentRole } from "../views/staff/core.js";

const staffRouter = express.Router();

staffRouter.route("/login/").post(googleLogin);
staffRouter.route("/talents").get(tokenMiddleware, getTalents);
staffRouter.route("/talents/progress").get(tokenMiddleware, getTalentProgress);
staffRouter.route("/talents/perms").get(tokenMiddleware, getTalentPerm);
// Listing users is for staff and admin; changing anyone's flags is admin only.
const staffOrAdmin = (req, res, next) =>
  can(req, "roles:manage") || req.principal.roles.includes("staff")
    ? next()
    : res.status(403).json({ error: "Forbidden" });
staffRouter
  .route("/talent/roles")
  .get(wrap(authenticate()), staffOrAdmin, getTalentRole);
staffRouter
  .route("/talent/roles")
  .post(wrap(authenticate()), requirePermission("roles:manage"), editTalentRole);

staffRouter
  .route("/delete/talent/perm/:talentPermId")
  .get(tokenMiddleware, deletePerm);
staffRouter
  .route("/delete/talent/:talentId")
  .get(tokenMiddleware, deleteTalent);
staffRouter.route("/get/talent/:talentId").get(tokenMiddleware, getTalent);
staffRouter.route("/post/talent/:talentId").post(tokenMiddleware, postTalent);

export default staffRouter;
