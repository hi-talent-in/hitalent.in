import fs from "fs";
// Test settings. Fake values only; the database is a throwaway test database.
process.env.NODE_ENV = "test";
process.env.TOKEN_SECRET ||= "test-secret";
process.env.LETTERS_AGENT_TOKEN ||= "test-agent-token";
process.env.DBHOST ||= "localhost";
process.env.DBPORT ||= "5433";
process.env.DBUSER ||= "postgres";
process.env.DBPASS ||= "postgres";
process.env.DBNAME ||= "letters_test";
// Use a local Chromium for PDF tests if one is installed here.
if (!process.env.PUPPETEER_EXECUTABLE_PATH && fs.existsSync("/opt/pw-browsers/chromium")) {
  process.env.PUPPETEER_EXECUTABLE_PATH = "/opt/pw-browsers/chromium";
}
// Never a real signature in tests: pdf.test.js generates a placeholder.
delete process.env.LETTER_SIGNATURE_PATH;
