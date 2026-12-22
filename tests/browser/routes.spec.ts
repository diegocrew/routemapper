import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";

test("cyber reports group by city and filter independently of routes", async ({ page }, testInfo) => {
  const reports = [1, 2, 10].map((age, index) => ({
    city: "Bratislava, SK", coordinates: [15, 20], basis: index === 1 ? "Slovak branch" : "Organization HQ",
    organization: ["Muziker", "Fio banka", "Other"][index],
    additionalSources: index === 0 ? [{ title: "Report 1", url: "https://example.com/other" }] : [],
    date: new Date(Date.now() - age * 86400000).toISOString(),
    title: `Report ${age}`, url: `https://example.org/${age}`,
  }));
  await page.route("**/assets/cyberReports-*.js", (route) => route.fulfill({
    contentType: "text/javascript", body: `export default ${JSON.stringify(reports)}`,
  }));
  await page.goto("./");
  await expect(page.locator(".maplibregl-ctrl-terrain")).toBeVisible();
  const legend = page.getByRole("button", { name: "Legend", exact: true });
  const mobile = testInfo.project.name === "mobile";
  if (mobile) await legend.click();
  const period = page.getByLabel("Cyber report period");
  await expect(period).toHaveValue("7");
  await expect(page.getByText("Cyber incidents (2)")).toBeVisible();
  await period.selectOption("30");
  await expect(page.getByText("Cyber incidents (3)")).toBeVisible();
  await period.selectOption("7");
  const sources = page.getByText("Cyber news sources");
  await sources.click();
  await expect(page.getByText(/country searches responded/)).toBeVisible();
  await expect(page.getByRole("link", { name: /GDELT news search · (Unavailable|\d+)/ })).toBeVisible();
  const countries = page.getByLabel("Country searches");
  await countries.selectOption("South Africa");
  await expect(page.getByRole("link", { name: "Industrial Cyber", exact: true })).toHaveAttribute("href", /s=South%20Africa$/);
  await expect(page.getByRole("link", { name: "The Cyber Express", exact: true })).toHaveAttribute("href", /s=South%20Africa$/);
  await expect(page.getByRole("link", { name: "Forbes Slovensko" })).toHaveAttribute("href", "https://www.forbes.sk/feed/");
  await expect(page.getByRole("link", { name: "Novinky.cz" })).toHaveAttribute("href", "https://www.novinky.cz/rss");
  await sources.click();
  if (mobile) await legend.click();
  const canvas = page.locator("canvas.maplibregl-canvas");
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Map canvas is not visible");
  const clip = { x: box.x + box.width / 2 - 32, y: box.y + box.height / 2 - 32, width: 64, height: 64 };
  await expect(async () => {
    await page.screenshot({ clip, path: testInfo.outputPath("cyber-marker.png") });
    await canvas.click();
    await expect(page.locator(".cyber-reports summary")).toHaveCount(2, { timeout: 1000 });
  }).toPass({ timeout: 15000 });
  await expect(page.getByText("Fio banka · 1 source")).toBeVisible();
  await page.getByText("Muziker · 2 sources").click();
  await expect(page.locator(".cyber-reports details[open] a")).toHaveCount(2);
  const expanded = await page.locator(".cyber-reports details[open]").innerText();
  expect(expanded.match(/Report 1/g)).toHaveLength(1);
  if (mobile) await legend.click();
  await page.getByRole("button", { name: "Hide cyber reports on the map" }).click();
  await expect(page.locator(".cyber-reports")).toHaveCount(0);
});

test("plans, selects and edits routes without losing the map", async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const longTasks: number[] = [];
    Object.assign(window, { routeMapperLongTasks: longTasks });
    new PerformanceObserver((list) => {
      longTasks.push(...list.getEntries().map((entry) => entry.duration));
    }).observe({ type: "longtask", buffered: true });
  });
  await page.goto("./");
  await expect(page.getByRole("heading", { name: "Route Mapper", exact: true })).toBeVisible();
  // The terrain control is only added once the map's style has loaded.
  await expect(page.locator(".maplibregl-ctrl-terrain")).toBeVisible();
  const startup = await page.evaluate(() => ({
    readyMs: performance.now(),
    engineMs: performance.getEntriesByName("route-engine").map((entry) => entry.duration),
    navigation: performance.getEntriesByType("navigation").map((entry) => entry.toJSON()),
    paint: performance.getEntriesByType("paint").map((entry) => entry.toJSON()),
    longTasks: (window as unknown as { routeMapperLongTasks: number[] }).routeMapperLongTasks,
    resources: performance.getEntriesByType("resource").filter((entry) => entry.name.includes("/assets/")).map((entry) => entry.toJSON()),
  }));
  await writeFile(testInfo.outputPath("startup.json"), JSON.stringify(startup, null, 2));
  await testInfo.attach("startup.json", { body: JSON.stringify(startup, null, 2), contentType: "application/json" });

  const canvas = page.locator("canvas.maplibregl-canvas");
  const box = await canvas.boundingBox();
  expect(box?.width).toBeGreaterThan(300);
  expect(box?.height).toBeGreaterThan(250);
  if (testInfo.project.name === "mobile") {
    const panel = await page.locator(".panel").boundingBox();
    expect(panel!.y + 1).toBeGreaterThanOrEqual(box!.y + box!.height);
    await expect(page.getByRole("button", { name: "Legend", exact: true })).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".maplibregl-ctrl-attrib")).not.toHaveClass(/maplibregl-compact-show/);
  }

  const mapPixels = await canvas.screenshot();
  const distinctColors = await page.evaluate(async (bytes) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: "image/png" }));
    const surface = new OffscreenCanvas(image.width, image.height);
    const context = surface.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(Math.floor(image.width * 0.45), Math.floor(image.height * 0.2), Math.floor(image.width * 0.4), Math.floor(image.height * 0.5));
    const colors = new Set<string>();
    for (let offset = 0; offset < data.length; offset += 16) {
      colors.add(`${data[offset]},${data[offset + 1]},${data[offset + 2]}`);
    }
    image.close();
    return colors.size;
  }, [...mapPixels]);
  expect(distinctColors).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect.poll(async () => (await canvas.screenshot()).equals(mapPixels)).toBe(false);

  if (testInfo.project.name !== "mobile") {
    const cables = () => page.evaluate(() => performance.getEntriesByType("resource").filter((e) => e.name.includes("submarineCables")).length);
    expect(await cables()).toBe(0);
    await page.getByRole("button", { name: "Show undersea cables on the map", exact: true }).click();
    await expect.poll(cables).toBe(1);
    await page.waitForTimeout(1000);
    await page.screenshot({ path: testInfo.outputPath("cables.png") });
    await page.getByRole("button", { name: "Hide undersea cables on the map", exact: true }).click();
    await expect(page.getByRole("button", { name: "Show undersea cables on the map", exact: true })).toBeVisible();
  }
  await page.getByText(/^Market rates:/).click();
  await expect(page.locator(".market-list li").first()).toBeVisible();
  await page.getByText(/^Chokepoints:/).click();
  await page.getByRole("button", { name: /^Strait of Hormuz/ }).click();
  await expect(page.locator(".transit-chart svg")).toBeVisible();
  await page.locator(".transit-chart svg").hover();
  await expect(page.locator(".transit-chart figcaption")).toContainText("transits");
  await page.screenshot({ path: testInfo.outputPath("corridors.png") });
  await page.getByText(/^Chokepoints:/).click();

  await page.getByLabel("Departs", { exact: true }).fill("2030-01-15");
  await page.getByLabel("From", { exact: true }).selectOption("shanghai");
  await page.getByLabel("To", { exact: true }).selectOption("rotterdam");
  await expect(page.getByRole("button", { name: /^Cheapest/ })).toBeVisible();
  const price = page.locator(".route-card-price").first();
  await expect(price).toContainText("€");
  await page.getByText(/^Settings: EUR, metric/).click();
  await page.getByRole("button", { name: "USD $", exact: true }).click();
  await page.getByRole("button", { name: "Imperial", exact: true }).click();
  await expect(price).toContainText("$");
  await expect(page.getByLabel("Weight (US tons)", { exact: true })).toHaveValue("22");
  await expect(page.locator(".market-list")).toContainText("/gal");
  if (testInfo.project.name !== "mobile") await page.locator(".leg-chip").first().hover();
  if (testInfo.project.name !== "mobile") await expect(page.locator(".leg-detail-figures")).toContainText(" mi");
  await page.screenshot({ path: testInfo.outputPath("imperial.png") });
  expect(await page.evaluate(() => localStorage.getItem("routemapper.settings"))).toBe('{"currency":"USD","units":"imperial"}');
  await page.getByRole("button", { name: "EUR €", exact: true }).click();
  await page.getByRole("button", { name: "Metric", exact: true }).click();
  await expect(price).toContainText("€");
  await expect(page.getByLabel("Weight (t)", { exact: true })).toHaveValue("20");
  await page.getByText(/^Settings:/).click();

  const fastest = page.getByRole("button", { name: /^Fastest/ });
  await fastest.click();
  await expect(fastest).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Departs", { exact: true }).fill("2030-07-15");
  await expect(page.locator(".route-card.selected")).toBeVisible();

  await page.getByLabel("Add Via", { exact: true }).selectOption("singapore");
  await expect(page.locator(".waypoint-list")).toContainText("Singapore");
  await expect(page.locator(".route-card").first()).toBeVisible();
  await page.getByRole("button", { name: "Remove Singapore", exact: true }).click();
  await expect(page.locator(".waypoint-list")).toHaveCount(0);
  await page.getByRole("button", { name: "Swap", exact: true }).click();
  await expect(page.getByLabel("From", { exact: true })).toHaveValue("rotterdam");
  await expect(page.getByLabel("To", { exact: true })).toHaveValue("shanghai");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("heading", { name: "Route Mapper", exact: true }).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("route.png"), fullPage: true });
  await page.getByRole("button", { name: "Clear", exact: true }).click();
  await expect(page.locator(".route-card")).toHaveCount(0);
  expect(errors).toEqual([]);
});