import { expect, test } from "@playwright/test";

test("distinguishes partial coastal monitoring, a regional outage and unknown corridors", async ({ page }) => {
  const fresh = new Date(Date.now() + 86400000).toISOString();
  await page.route("**/monitor.json", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    for (const source of data.feeds.sources) {
      if (source.id === "nga") Object.assign(source, { status: "unavailable", expiresAt: null });
      if (source.id === "martinique") Object.assign(source, { status: "ok", expiresAt: fresh });
    }
    await route.fulfill({ json: data });
  });
  await page.goto("./");
  await page.getByText(/^Intelligence coverage/).click();
  await page.getByText("Navigational warnings by region").click();
  await expect(page.getByText(/^NAVAREA IV · United States/)).toContainText("partial");
  await expect(page.getByText(/^NAVAREA XII · United States/)).toContainText("unavailable");
  await page.getByLabel("Country coverage").selectOption("Kenya");
  await expect(page.getByText(/^Truck waits:/)).toContainText("unmonitored");
  await page.getByText(/^Corridor coverage/).click();
  await expect(page.getByText(/^Suez Canal · traffic/)).toContainText("IX unmonitored");
  await page.getByLabel("From", { exact: true }).selectOption("shanghai");
  await page.getByLabel("To", { exact: true }).selectOption("rotterdam");
  await expect(page.locator(".route-card").first()).toContainText("Not clearance");
});

test("keeps inferred signals separate from closures and remembers outcome reviews", async ({ page }) => {
  const firstSeen = "2026-01-01T10:00:00Z";
  const episode = { id: "warning-a", label: "Possible diversion via the Cape", firstSeen };
  await page.route("**/signals.json", (r) => r.fulfill({ json: {
    collectedAt: firstSeen, observations: 2, corrections: 0, sources: [], pilot: [], episodes: [episode],
    warnings: [{ ...episode, mode: "sea", key: "suez_canal", target: "zone", kind: "flow", at: firstSeen,
      until: "2100-01-01T00:00:00Z", alternative: "Holiday demand", next: "Check next week",
      evidence: [{ source: "Operator", url: "https://example.org/update", at: firstSeen, collectedAt: firstSeen, detail: "Fewer calls" }] }],
  } }));
  await page.goto("./");
  await page.getByText(/^What changed\?/).click();
  await page.getByRole("button", { name: /^Early warnings/ }).click();
  await page.getByRole("button", { name: "Evidence", exact: true }).click();
  await expect(page.locator(".monitor article")).toContainText("Holiday demand");
  await expect(page.locator(".monitor article")).toContainText("not a closure");
  await page.getByText(/^Warning outcomes/).click();
  await page.getByRole("button", { name: "False alarm" }).click();
  await page.reload();
  await page.getByText(/^What changed\?/).click();
  await page.getByText(/^Warning outcomes/).click();
  await expect(page.getByText(/1 false alarm/)).toBeVisible();
});

test("finds towns, watches a port, reroutes and alerts on reopening", async ({ page }) => {
  const now = Date.now();
  const notice = {
    id: "terminal", label: "Test terminal closed", source: "Test port authority", url: "https://example.org/test",
    mode: "sea", target: "node", key: "shanghai", verifiedAt: new Date(now - 60000).toISOString(),
    effectiveAt: new Date(now - 60000).toISOString(), expiresAt: new Date(now + 86400000).toISOString(), status: "closed",
  };
  let status = "closed";
  await page.route("**/operations.json", (r) => r.fulfill({ json: status === "closed" ? [notice] : [
    { ...notice, label: "Terminal reopened", verifiedAt: new Date(now).toISOString(), status },
  ] }));
  await page.route("**/4.5_week.geojson", (r) => r.fulfill({ json: { features: [] } }));
  await page.route("https://www.gdacs.org/**", (r) => r.fulfill({ json: { features: [] } }));
  await page.goto("./");
  await page.getByText(/^What changed\?/).click();
  await page.getByLabel("Find a town").fill("Zilina");
  await page.getByRole("button", { name: /^Žilina, .*SK$/ }).first().click();
  await expect(page.getByText(/Nearest hubs by distance/)).toBeVisible();
  await page.getByRole("button", { name: "Back to world" }).click();
  await page.getByLabel("From", { exact: true }).selectOption("shanghai");
  await page.getByLabel("To", { exact: true }).selectOption("rotterdam");
  await page.getByRole("button", { name: "Watch Shanghai", exact: true }).click();
  await page.getByLabel("Report status").selectOption("closed");
  await page.getByRole("button", { name: "Evidence", exact: true }).click();
  await expect(page.getByText("Test port authority", { exact: true })).toBeVisible();
  await expect(page.locator(".monitor-warn").filter({ hasText: "Excluded: Test terminal closed" })).toBeVisible();
  status = "reopened";
  await page.getByRole("button", { name: "Refresh reports" }).click();
  await expect(page.locator(".monitor [role=status]")).toContainText("Terminal reopened");
  await expect(page.locator(".monitor-warn").filter({ hasText: "Excluded:" })).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".monitor [role=status]")).toContainText("Terminal reopened");
  await page.getByText(/^What changed\?/).click();
  await page.getByLabel("Report status").selectOption("reopened");
  await page.getByRole("button", { name: "Evidence", exact: true }).click();
  await expect(page.locator(".monitor article")).toContainText("Test terminal closed");
});

test("a new live report can be inspected on a pin without closing the route", async ({ page }) => {
  await page.route("**/4.5_week.geojson", (r) => r.fulfill({ json: { features: [{
    id: "test", properties: { time: Date.now(), mag: 6.5, place: "Shanghai test" },
    geometry: { coordinates: [121.47, 31.23] },
  }] } }));
  await page.route("https://www.gdacs.org/**", (r) => r.fulfill({ json: { features: [] } }));
  await page.goto("./");
  await expect(page.locator(".maplibregl-ctrl-terrain")).toBeVisible();
  await page.getByText(/^What changed\?/).click();
  await page.getByLabel("Filter reports").fill("Shanghai test");
  await page.getByRole("button", { name: "Locate", exact: true }).click();
  await expect(page.getByText(/Exposure only, not a confirmed closure/)).toBeVisible();
  await page.getByRole("button", { name: "Drop pin on map" }).click();
  const canvas = page.locator(".maplibregl-canvas");
  const box = (await canvas.boundingBox())!;
  await canvas.click({ position: { x: box.width * 0.52, y: box.height * 0.52 } });
  await expect(page.getByRole("button", { name: "Drop pin on map" })).toBeVisible();
  await page.getByLabel("From", { exact: true }).selectOption("shanghai");
  await page.getByLabel("To", { exact: true }).selectOption("rotterdam");
  await expect(page.getByRole("button", { name: /^Cheapest/ })).toBeVisible();
  await page.getByRole("button", { name: "Compare bypass" }).click();
  await expect(page.getByText(/No verified alternative/)).toBeVisible();
});
