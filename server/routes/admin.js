import express from "express";
import { authenticate, requirePermission } from "../core/auth.js";
import { wrap } from "../core/wrap.js";
import { listUsers, setUserRoles, me } from "../views/admin/roles.js";

const adminRouter = express.Router();

// User and role routes never accept the agent token.
adminRouter.get("/me", wrap(authenticate()), wrap(me));
adminRouter.get(
  "/users",
  wrap(authenticate()),
  requirePermission("roles:manage"),
  wrap(listUsers)
);
adminRouter.put(
  "/users/:id/roles",
  wrap(authenticate()),
  requirePermission("roles:manage"),
  wrap(setUserRoles)
);

export default adminRouter;
