import express from "express";
import { authenticate, requirePermission } from "../core/auth.js";
import { wrap } from "../core/wrap.js";
import {
  listTemplates,
  createLetter,
  listLetters,
  getLetter,
  updateLetter,
  previewLetter,
  submitLetter,
  approveLetter,
  rejectLetter,
  letterAudit,
  listNotifications,
  markNotificationRead,
  downloadPdf,
} from "../views/letters.js";

const router = express.Router();
const anyone = wrap(authenticate({ allowAgent: true }));
const usersOnly = wrap(authenticate());

router.get("/templates", anyone, listTemplates);
router.get("/notifications", usersOnly, wrap(listNotifications));
router.post("/notifications/:id/read", usersOnly, wrap(markNotificationRead));

router.get("/", anyone, wrap(listLetters));
router.post("/", anyone, requirePermission("letters:create"), wrap(createLetter));
router.get("/:id", anyone, wrap(getLetter));
router.patch("/:id", anyone, requirePermission("letters:create"), wrap(updateLetter));
router.get("/:id/preview", anyone, wrap(previewLetter));
router.get("/:id/audit", anyone, wrap(letterAudit));
router.get("/:id/pdf", usersOnly, wrap(downloadPdf));
router.post("/:id/submit", anyone, requirePermission("letters:submit"), wrap(submitLetter));
// Approve and reject never accept the agent token, and need letters:approve,
// which only the admin role has: staff can't approve, not even their own.
router.post("/:id/approve", usersOnly, requirePermission("letters:approve"), wrap(approveLetter));
router.post("/:id/reject", usersOnly, requirePermission("letters:approve"), wrap(rejectLetter));

export default router;
