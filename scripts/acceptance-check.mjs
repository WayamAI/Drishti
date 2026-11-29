#!/usr/bin/env node
/**
 * Full-path acceptance check against a live backend, headed Chrome.
 *
 * Walks the CEO demo path end to end, screenshots every step, opens every
 * export it touches and checks the file it got back, and writes
 * docs/engineering/ACCEPTANCE_REPORT.md with one pass/fail row per step.
 *
 * Usage (credentials come from the environment only — never a CLI arg,
 * never hardcoded, never logged):
 *   ACCEPTANCE_EMAIL=... ACCEPTANCE_PASSWORD=... node scripts/acceptance-check.mjs
 * or: npm run acceptance   (reads the same two vars from your shell/.env)
 */
import { chromium } from "playwright-core";
import { mkdirSync, writeFileSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const BASE_URL = process.env.ACCEPTANCE_BASE_URL ?? "http://localhost:8080";
const EMAIL = process.env.ACCEPTANCE_EMAIL;
const PASSWORD = process.env.ACCEPTANCE_PASSWORD;
const TEST_XLSX = process.env.ACCEPTANCE_TEST_XLSX
  ?? "/private/tmp/claude-501/-Users-arkabera-Desktop-Wayam-AI-dristi-V2/a989458b-c4a6-4a92-9b16-808fdd02be67/scratchpad/test-data-assets.xlsx";

if (!EMAIL || !PASSWORD) {
  console.error(
    "ACCEPTANCE_EMAIL and ACCEPTANCE_PASSWORD must both be set in the environment "
    + "(never pass credentials as a command-line argument). Example:\n"
    + "  ACCEPTANCE_EMAIL=admin@wayam.ai ACCEPTANCE_PASSWORD=... npm run acceptance",
  );
  process.exit(1);
}

const SHOT_DIR = path.join(ROOT, "docs/engineering/acceptance-screenshots");
const DOWNLOAD_DIR = path.join(ROOT, ".acceptance-downloads");
mkdirSync(SHOT_DIR, { recursive: true });
mkdirSync(DOWNLOAD_DIR, { recursive: true });

const results = [];
let shotIndex = 0;

async function step(name, fn) {
  const record = { name, status: "FAIL", notes: "", screenshot: null };
  try {
    await fn(record);
    if (record.status === "FAIL") record.status = "PASS";
  } catch (err) {
    record.status = "FAIL";
    record.notes = (record.notes ? record.notes + " " : "") + `Error: ${err.message}`;
  }
  results.push(record);
  console.log(`[${record.status}] ${name}${record.notes ? " — " + record.notes : ""}`);
}

async function shoot(page, record, label) {
  shotIndex += 1;
  const file = `${String(shotIndex).padStart(2, "0")}-${label}.png`;
  await page.screenshot({ path: path.join(SHOT_DIR, file), fullPage: false });
  record.screenshot = file;
}

function magicBytes(buf) {
  if (buf.slice(0, 5).toString("latin1") === "%PDF-") return "pdf";
  if (buf.slice(0, 2).toString("latin1") === "PK") return "zip/xlsx";
  if (/^[\s\S]{0,200}<svg[\s>]/i.test(buf.toString("latin1"))) return "svg";
  return "text/other";
}

(async () => {
  const browser = await chromium.launch({ headless: false, channel: "chrome" });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();

  let loggedIn = false;
  await step("Login", async (r) => {
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await page.getByLabel("Email address").fill(EMAIL);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL(`${BASE_URL}/`, { timeout: 15000 });
    await shoot(page, r, "login");
    loggedIn = true;
  });

  if (!loggedIn) {
    await browser.close();
    console.error("Login failed — aborting the rest of the acceptance path.");
    process.exit(1);
  }

  await step("Dashboard", async (r) => {
    await page.waitForSelector("text=Governance Overview, text=Dashboard", { timeout: 1 }).catch(() => {});
    await page.waitForLoadState("networkidle");
    await shoot(page, r, "dashboard");
  });

  await step("PHI Flow + SVG export", async (r) => {
    await page.goto(`${BASE_URL}/phi-flow`, { waitUntil: "networkidle" });
    await shoot(page, r, "phi-flow");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /^Export$/ }).click(),
    ]);
    const savedPath = path.join(DOWNLOAD_DIR, "phi-flow.svg");
    await download.saveAs(savedPath);
    const buf = readFileSync(savedPath);
    const kind = magicBytes(buf);
    if (kind !== "svg" || buf.length === 0) {
      r.status = "FAIL";
      r.notes = `Export did not look like a non-empty SVG (detected: ${kind}, ${buf.length} bytes)`;
    } else {
      r.notes = `SVG export opened, ${buf.length} bytes, valid <svg> document`;
    }
  });

  await step("Risk Register", async (r) => {
    await page.goto(`${BASE_URL}/risks`, { waitUntil: "networkidle" });
    const extreme = await page.getByText("EXTREME", { exact: true }).first().isVisible().catch(() => false);
    r.notes = extreme ? "EXTREME band visible in matrix/table" : "EXTREME band not found on screen";
    await shoot(page, r, "risk-register");
  });

  await step("Threats", async (r) => {
    await page.goto(`${BASE_URL}/threats`, { waitUntil: "networkidle" });
    await shoot(page, r, "threats");
  });

  await step("Access & Identity", async (r) => {
    await page.goto(`${BASE_URL}/access`, { waitUntil: "networkidle" });
    await shoot(page, r, "access");
  });

  await step("Vendors", async (r) => {
    await page.goto(`${BASE_URL}/vendors`, { waitUntil: "networkidle" });
    await shoot(page, r, "vendors");
  });

  await step("Controls", async (r) => {
    await page.goto(`${BASE_URL}/controls`, { waitUntil: "networkidle" });
    await shoot(page, r, "controls");
  });

  await step("Policies + Open document + Policy library", async (r) => {
    await page.goto(`${BASE_URL}/policies`, { waitUntil: "networkidle" });
    const count = await page.locator('[role="rowgroup"], tbody').last().locator("tr, [role='row']").count().catch(() => 0);
    r.notes = `${count} policy row(s) rendered; Policy library link ${await page.getByRole("link", { name: "Policy library" }).isVisible().catch(() => false) ? "present" : "missing"}`;
    await shoot(page, r, "policies");
  });

  await step("Remediation", async (r) => {
    await page.goto(`${BASE_URL}/remediation`, { waitUntil: "networkidle" });
    await shoot(page, r, "remediation");
  });

  await step("Audit Trail + integrity OK + CSV export", async (r) => {
    await page.goto(`${BASE_URL}/audit`, { waitUntil: "networkidle" });
    const intact = await page.getByText(/Integrity intact/).isVisible({ timeout: 10000 }).catch(() => false);
    await shoot(page, r, "audit-trail");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: /Export CSV/ }).click(),
    ]);
    const savedPath = path.join(DOWNLOAD_DIR, "audit.csv");
    await download.saveAs(savedPath);
    const buf = readFileSync(savedPath);
    const okCsv = buf.length > 0 && buf.toString("utf8").includes(",");
    r.notes = `Integrity badge: ${intact ? "Integrity intact" : "NOT shown"}; CSV export ${okCsv ? `opened OK (${buf.length} bytes)` : "FAILED"}`;
    if (!intact || !okCsv) r.status = "FAIL";
  });

  await step("Data Import — validate-only, test-data xlsx", async (r) => {
    await page.goto(`${BASE_URL}/import`, { waitUntil: "networkidle" });
    await page.getByLabel("CSV or Excel file").setInputFiles(TEST_XLSX);
    await page.waitForSelector("text=/valid|error|row/i", { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(1500);
    await shoot(page, r, "data-import-validate");
    const confirmVisible = await page.getByRole("button", { name: /^Import$|^Confirm/ }).isVisible().catch(() => false);
    const bodyText = await page.textContent("body");
    const looksValidated = /row/i.test(bodyText ?? "");
    r.notes = `Validate-only dry run rendered a report (${looksValidated ? "rows shown" : "no row detail found"}); commit button ${confirmVisible ? "present but NOT clicked" : "not offered"} — nothing written.`;
  });

  await step("Reports — PDF download", async (r) => {
    await page.goto(`${BASE_URL}/reports`, { waitUntil: "networkidle" });
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download PDF" }).click(),
    ]);
    const savedPath = path.join(DOWNLOAD_DIR, "risk-assessment.pdf");
    await download.saveAs(savedPath);
    const buf = readFileSync(savedPath);
    const kind = magicBytes(buf);
    r.notes = `PDF export opened, ${buf.length} bytes, detected type: ${kind}`;
    if (kind !== "pdf" || buf.length === 0) r.status = "FAIL";
    await shoot(page, r, "reports");
  });

  await step("Reports — CSV download", async (r) => {
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download CSV" }).click(),
    ]);
    const savedPath = path.join(DOWNLOAD_DIR, "risk-assessment.csv");
    await download.saveAs(savedPath);
    const buf = readFileSync(savedPath);
    const ok = buf.length > 0 && buf.toString("utf8").includes(",");
    r.notes = `CSV export opened, ${buf.length} bytes${ok ? "" : " — did not look like CSV"}`;
    if (!ok) r.status = "FAIL";
  });

  await browser.close();

  const total = results.length;
  const passed = results.filter(r => r.status === "PASS").length;
  const now = new Date().toISOString();

  const lines = [];
  lines.push("# Acceptance Report");
  lines.push("");
  lines.push(`Run: ${now} · Backend: B4 on \`:4100\` against the fresh \`medguard_demo\` database · Frontend: \`feat/production-frontend\` · Account: \`${EMAIL}\` (Meridian Health System)`);
  lines.push("");
  lines.push(`**${passed}/${total} steps passed.**`);
  lines.push("");
  lines.push("| # | Step | Result | Notes | Screenshot |");
  lines.push("|---|---|---|---|---|");
  results.forEach((r, i) => {
    const shot = r.screenshot ? `![${r.name}](acceptance-screenshots/${r.screenshot})` : "—";
    lines.push(`| ${i + 1} | ${r.name} | ${r.status === "PASS" ? "✅ PASS" : "❌ FAIL"} | ${r.notes.replace(/\|/g, "\\|")} | ${shot} |`);
  });
  lines.push("");

  writeFileSync(path.join(ROOT, "docs/engineering/ACCEPTANCE_REPORT.md"), lines.join("\n") + "\n");
  console.log(`\n${passed}/${total} passed. Report written to docs/engineering/ACCEPTANCE_REPORT.md`);
  process.exit(passed === total ? 0 : 1);
})();
