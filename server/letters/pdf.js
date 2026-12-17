import fs from "fs/promises";
import path from "path";
import puppeteer from "puppeteer";
import { renderLetterHtml } from "./templates.js";

const MIME = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
};

// The signature image is never in the repo (it is public). It is read from
// the path in LETTER_SIGNATURE_PATH, kept outside the repo. Unset or
// unreadable: approved letters show a "[signature not configured]" box.
export const loadSignature = async () => {
  const file = process.env.LETTER_SIGNATURE_PATH;
  if (!file) return null;
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime) {
    console.warn("LETTER_SIGNATURE_PATH must be a .png, .jpg or .webp file");
    return null;
  }
  try {
    const bytes = await fs.readFile(file);
    return `data:${mime};base64,${bytes.toString("base64")}`;
  } catch (error) {
    console.warn(`signature not readable: ${error.code || error.message}`);
    return null;
  }
};

// Final HTML for an approved letter only.
export const renderApprovedHtml = async (letter) => {
  if (letter.status !== "approved") {
    throw new Error("Only an approved letter can be rendered with a signature");
  }
  const dataUri = await loadSignature();
  return renderLetterHtml(letter, { signature: { mode: "final", dataUri } });
};

export const renderPdf = async (letter) => {
  const html = await renderApprovedHtml(letter);
  const browser = await puppeteer.launch({
    headless: "new",
    // PUPPETEER_EXECUTABLE_PATH, if set, is used by puppeteer itself.
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  });
  try {
    const page = await browser.newPage();
    // No network: the letter is self-contained (signature is a data URI).
    await page.setRequestInterception(true);
    page.on("request", (req) =>
      req.url().startsWith("data:") ? req.continue() : req.abort()
    );
    await page.setContent(html, { waitUntil: "load" });
    return await page.pdf({ format: "A4", printBackground: true, preferCSSPageSize: true });
  } finally {
    await browser.close();
  }
};
