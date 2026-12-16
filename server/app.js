import "dotenv/config.js";
import express from "express";
import morgan from "morgan";
import cors from "cors";

import homeRoute from "./routes/home.js";
import contactRoute from "./routes/contact.js";
import feedbackRoute from "./routes/feedback.js";
import talent from "./routes/talent.js";
import staff from "./routes/staff.js";
import admin from "./routes/admin.js";
import letters from "./routes/letters.js";
import { updateProfile, getProfile } from "./views/profile.js";
import { tokenMiddleware } from "./core/middleware.js";
import { getJobs } from "./views/fetchJobs.js";
import { findJobs } from "./views/cronFetchJobs.js";

const app = express();
const corsOrigin = process.env.FRONTEND_URL;

const appUsage = () => {
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  if (process.env.NODE_ENV !== "test") app.use(morgan("dev"));
  app.use(
    cors({
      origin: [corsOrigin, "http://localhost:3001"],
      methods: ["GET", "POST", "DELETE", "UPDATE", "PUT", "PATCH"],
    })
  );
  // app.post("/bot", chatBot);
  app.use("/contact", contactRoute);
  app.use("/feedback", feedbackRoute);
  app.use("/talent", talent);
  app.use("/staff", staff);
  app.use("/admin", admin);
  app.use("/letters", letters);
  app.post("/profile/", tokenMiddleware, updateProfile);
  app.get("/profile/", tokenMiddleware, getProfile);
  app.get("/jobs", getJobs);
  app.get("/cron/find/jobs", findJobs);
};
appUsage();

app.get("/", (req, res) => {
  res.status(200).json({ message: "API Working.." });
});

export default app;
