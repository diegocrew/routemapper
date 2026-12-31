import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.use({ locale: "en-GB" });

/** The worked example of expansion.md, 17.4. */
async function fillExample(page: Page) {
  await page.getByRole("button", { name: "Add an example truck" }).click();
  const job = page.getByRole("group", { name: "The job" });
  const without = page.getByRole("group", { name: "Without this job" });
  await job.getByLabel("Empty km").fill("40");
  await job.getByLabel("Loaded km").fill("620");
  await job.getByLabel("Driving, hours").fill("12");
  await job.getByLabel("Loading and unloading").fill("2");
  await without.getByLabel("Empty km").fill("600");
  await without.getByLabel("Paid hours").fill("9,5");
  await without.getByLabel("Tolls").fill("120");
}

test("prices a job, says what is missing, and remembers it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("./phora/");
  await fillExample(page);
  await expect(page.getByText("Incomplete. Fill in: Tolls")).toBeVisible();
  await expect(page.getByTestId("walk-away")).toHaveText("–");
  await page.getByRole("group", { name: "The job" }).getByRole("textbox", { name: "Tolls" }).fill("132");
  await expect(page.getByTestId("walk-away")).toHaveText("€189.24");
  await expect(page.getByTestId("walk-away-days")).toHaveText("€339.24");
  await expect(page.getByTestId("target")).toHaveText("€1,199.83");
  await page.getByLabel("Offered price").fill("700");
  await expect(page.getByText("it does not pay the truck's full cost")).toBeVisible();

  const [workbook] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Excel workbook" }).click()]);
  expect((await readFile((await workbook.path())!)).subarray(0, 2).toString()).toBe("PK");

  await page.getByLabel("From", { exact: true }).fill("Žilina");
  await page.getByLabel("To", { exact: true }).fill("Brno");
  await page.getByRole("button", { name: "Save quote" }).click();
  await expect(page.getByRole("status")).toContainText("Saved.");
  await page.reload();
  await page.getByRole("button", { name: "Trips", exact: true }).click();
  await expect(page.getByText("Žilina → Brno")).toBeVisible();
  await page.getByRole("button", { name: "Enter what happened" }).click();
  for (const [label, value] of [["Kilometres driven", "660"], ["Paid hours", "16.5"], ["Of that, waiting", "2.5"], ["Tolls", "132"], ["Fuel cost", "273.84"]]) {
    await page.getByRole("listitem").getByLabel(label).fill(value);
  }
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("row", { name: "Waiting" })).toContainText("+€55.00");
  await expect(page.getByRole("row", { name: "Cost against the plan" })).toContainText("+€55.00");

  // A backup brings everything back after a full delete.
  page.on("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Data", exact: true }).click();
  const [backup] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download a backup" }).click()]);
  const file = (await backup.path())!;
  const damaged = JSON.parse(await readFile(file, "utf8"));
  damaged.quotes = [];
  damaged.projects = [{ id: "current", lanes: null }];
  await page.getByLabel("Restore from a backup").setInputFiles({
    name: "bad.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(damaged)),
  });
  await expect(page.getByRole("status")).toContainText("damaged site comparison");
  await page.reload();
  await page.getByRole("button", { name: "Trips", exact: true }).click();
  await expect(page.getByText("Žilina → Brno")).toBeVisible();
  await page.getByRole("button", { name: "Data", exact: true }).click();
  await page.getByRole("button", { name: "Delete all data" }).click();
  await page.getByRole("button", { name: "Trips", exact: true }).click();
  await expect(page.getByText("No saved quotes yet.")).toBeVisible();
  await page.getByRole("button", { name: "Data", exact: true }).click();
  await page.getByLabel("Restore from a backup").setInputFiles({ name: "b.json", mimeType: "application/json", buffer: await readFile(file) });
  await expect(page.getByRole("status")).toHaveText("Restored.");
  await page.getByRole("button", { name: "Trips", exact: true }).click();
  await expect(page.getByText("Žilina → Brno")).toBeVisible();
  expect(errors).toEqual([]);
});

test("compares two sites from a CSV file", async ({ page }) => {
  await page.goto("./phora/");
  await page.getByRole("button", { name: "Compare sites" }).click();
  const importFile = (csv: string) =>
    page.getByLabel("Import CSV").setInputFiles({ name: "lanes.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  await importFile("site;zone;km;hours;toll\nA;North;100;2;0\nA;North;1;1;0\n");
  await expect(page.getByRole("alert")).toContainText("entered twice");
  await importFile("site;zone;km;hours;toll\nA;North;100;2;0\nB;North;112;2,25;0\n");
  for (const [label, value] of [["Rent per year: A", "900000"], ["Per year: North", "12000"], ["Transport per km", "0.75"], ["Transport per hour", "32"]]) {
    await page.getByLabel(label).fill(value);
  }
  const result = page.getByTestId("site-result");
  await expect(result).toContainText("No winner yet");
  await page.getByLabel("Rent per year: B").fill("720000");
  await expect(result).toContainText("Too close to call: A is ahead of B by only €24,000");
  await expect(result).toContainText("€696,000");
  await expect(result).toContainText("10,588");
  await expect(result).toContainText("11.25 minutes");
  await expect(result).toContainText("A – not verified: Loading gates");
});

test("prices fractional margins and rejects excessive work even with manual days", async ({ page }) => {
  await page.goto("./phora/");
  await fillExample(page);
  const job = page.getByRole("group", { name: "The job" });
  await job.getByRole("textbox", { name: "Tolls" }).fill("132");
  await page.getByLabel("Target margin").fill("99.5");
  await expect(page.getByTestId("target")).toHaveText("€215,968.00");
  await page.getByLabel("Target margin").fill("100");
  await expect(page.getByTestId("target")).toHaveText("–");
  await page.getByLabel("Target margin").fill("10");
  await job.getByLabel("Days the truck is used").fill("2");
  await job.getByLabel("Driving, hours").fill("9000");
  await expect(page.getByRole("alert")).toContainText("366 days");
  await expect(page.getByRole("button", { name: "Save quote" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Excel workbook" })).toBeDisabled();
  await job.getByLabel("Driving, hours").fill("12");
  await expect(page.getByTestId("target")).toHaveText("€1,199.83");
});

test("works offline in English regardless of old language preferences", async ({ page, context }, testInfo) => {
  await page.addInitScript(() => localStorage.setItem("phora.language", "sk"));
  await page.goto("./phora/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("header select")).toHaveCount(0);
  await fillExample(page);
  await page.screenshot({ path: testInfo.outputPath("quote.png"), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
