import { expect, it } from "vitest";
import { mergeReports, parseNews } from "./cyber.mjs";
import { countryFeeds, scheduledCodes } from "./countryNews.mjs";
import countries from "../../src/data/cyberCountries.json" with { type: "json" };

const date = "2026-12-20T10:00:00Z";
const now = Date.parse(date);
const article = (title) => ({ date, title, url: "https://news.example/story" });

it("schedules every country once daily with independent publishers in both sectors", () => {
  const codes = [0, 1, 2, 3].flatMap(scheduledCodes);
  expect(codes.sort()).toEqual([...countries.codes].sort());
  expect(new Set(codes).size).toBe(250);
  const queues = countryFeeds(codes);
  const urls = new Set();
  for (const code of codes) {
    const domains = new Set();
    const sectors = new Set();
    for (const queue of queues) {
      const { url } = queue.searches.find((search) => search.code === code);
      const parsed = new URL(url);
      expect(parsed.searchParams.get("s")).toBeTruthy();
      expect(urls.has(url)).toBe(false);
      urls.add(url);
      domains.add(parsed.hostname);
      sectors.add(queue.sector);
    }
    expect(domains.size).toBeGreaterThanOrEqual(2);
    expect(sectors.size).toBe(2);
  }
});

it("distinguishes empty country feeds from invalid responses", () => {
  const options = { allowEmpty: true };
  expect(parseNews("<rss><channel><title>Tuvalu</title></channel></rss>", options)).toEqual([]);
  expect(() => parseNews("<html>Unavailable</html>", options)).toThrow();
  expect(() => parseNews("<rss><channel><title>Partial</title>", options)).toThrow();
});

it("keeps a city outside the network and does not renew a report on re-fetch", () => {
  const items = parseNews(`<rss><channel><item>
    <title><![CDATA[Oxnard hospital hit by ransomware]]></title>
    <pubDate>${date}</pubDate><link>https://news.example/story?utm_source=rss</link>
  </item></channel></rss>`);
  const archive = mergeReports([], items, now);
  expect(archive).toMatchObject([{ city: "Oxnard, US", basis: "City mention", url: "https://news.example/story" }]);
  expect(mergeReports(archive, [{ ...items[0], date: "2026-12-21" }], now + 86400000)).toEqual(archive);
  expect(mergeReports(archive, [], now + 400 * 86400000)).toEqual(archive);
});

it("distinguishes Slovak and Czech headquarters from an explicit city", () => {
  const match = (title) => mergeReports([], [article(title)], now)[0];
  expect(match("Muziker: kybernetický útok")).toMatchObject({ city: "Bratislava, SK", basis: "Organization HQ" });
  expect(match("Kybernetický útok na Fio banku")).toMatchObject({ city: "Prague, CZ", basis: "Organization HQ" });
  expect(match("Hackeri ukradli peniaze z účtov vo Fio")).toMatchObject({ city: "Prague, CZ", basis: "Organization HQ" });
  expect(match("Hackeri zneužili nástroj fio")).toBeUndefined();
  expect(match("Fio banka: kyberútok v Brne")).toMatchObject({ city: "Brno, CZ", basis: "City mention" });
});

it("skips ambiguous locations, advisories, unsafe links and future articles", () => {
  expect(mergeReports([], [
    article("Cyberattack in Paris and in Berlin"),
    article("How to prevent a cyberattack in Berlin"),
    article("Most data breaches go unnoticed"),
    { ...article("Cyberattack hits Berlin"), url: "javascript:alert(1)" },
    { ...article("Cyberattack hits Berlin"), date: "2026-12-21" },
  ], now)).toEqual([]);
});
