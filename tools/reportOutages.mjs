/**
 * Opens a GitHub issue for each hazard feed that has been down for days, and
 * closes it once the feed is back. Run by .github/workflows/hazards.yml, where
 * `gh` is installed and GH_TOKEN is set.
 *
 * Usage: node tools/reportOutages.mjs [--dry-run]
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";

import { outageActions } from "./lib/outages.mjs";

const dryRun = process.argv.includes("--dry-run");
const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" });

const status = JSON.parse(fs.readFileSync(new URL("../src/data/feedStatus.json", import.meta.url), "utf8"));
// Anyone can open an issue with a matching title, so only the bot's own count.
const issues = dryRun ? [] : JSON.parse(gh("issue", "list", "--state", "open", "--author", "app/github-actions", "--limit", "200", "--json", "number,title"));
const { open, close } = outageActions(status, issues, Date.now());

for (const { title, body } of open) {
  console.log(`open: ${title}`);
  if (!dryRun) gh("issue", "create", "--title", title, "--body", body);
}
for (const { number, comment } of close) {
  console.log(`close: #${number}`);
  if (!dryRun) gh("issue", "close", String(number), "--comment", comment);
}
if (open.length + close.length === 0) console.log("No change in long-running feed outages.");
