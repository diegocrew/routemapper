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

it("regroups archived HQ coverage when a Slovak branch report arrives, preserving each link", () => {
  const archived = [
    { ...article("Muziker data breach"), url: "https://a.example", city: "Bratislava, SK" },
    { ...article("Muziker: kybernetický incident"), url: "https://b.example", city: "Bratislava, SK" },
    { ...article("Kyberútok na Fio banku"), url: "https://c.example", city: "Prague, CZ" },
  ];
  const update = article("Slovákom ukradli z účtov vo Fio peniaze hackeri");
  const reports = mergeReports(archived, [update], now);
  expect(reports).toHaveLength(2);
  expect(reports).toContainEqual(expect.objectContaining({ organization: "Fio banka", city: "Bratislava, SK", basis: "Slovak branch" }));
  expect(reports.every((r) => r.additionalSources.length === 1)).toBe(true);
  expect(mergeReports(reports, [update], now)).toEqual(reports);
  const later = { ...article("Muziker data breach"), url: "https://later.example", date: "2026-12-24" };
  expect(mergeReports(reports, [later], Date.parse(later.date))).toHaveLength(3);
});

it("groups reworded headlines worldwide without combining distinct targets or attack types", () => {
  const titles = [
    "Berlin University hit by ransomware",
    "Berlin University hit by DDoS attack",
    "Berlin hospital hit by ransomware",
    "Ransomware disrupts the University in Berlin",
    "Cyberattack hits Tokyo airport",
    "Tokyo airport confirms cyber-attack",
  ];
  const items = titles.map((title, i) => ({ ...article(title), url: `https://news.example/${i}` }));
  const reports = mergeReports([], items, now);
  expect(reports).toHaveLength(4);
  expect(reports[0].additionalSources.map((s) => s.title)).toEqual([titles[3]]);
  expect(reports[3].additionalSources.map((s) => s.title)).toEqual([titles[5]]);
});

it("keeps German Yazio coverage as one incident with all original links", () => {
  const articles = [
    "Hackers Accessed Data of 26.5 Million Yazio Users",
    "Yazio data breach exposes personal data of 26.5 million users",
    "Yazio Data Breach Exposes Personal and Fitness Information of 26.5 Million Users",
    "Yazio data breach exposes personal data of 26.5 million users",
  ].map((title, i) => ({ ...article(title), url: `https://outlet${i}.example/` }));
  const reports = mergeReports([], articles, now);
  expect(reports).toMatchObject([{ city: "Erfurt, DE", organization: "Yazio" }]);
  expect([reports[0], ...reports[0].additionalSources].map((s) => s.url)).toEqual(articles.map((a) => a.url));
});

it("distinguishes attacks on public services from preventive downtime and ordinary outages", () => {
  const feed = "https://spravy.stvr.sk/";
  const stats = {};
  const reports = mergeReports([], [
    { ...article("Štát čelil sérii kyberútokov, ministerstvá obmedzujú služby"), url: feed + "attack" },
    { ...article("Bratislava dočasne vypne mestské weby, chráni sa pred kyberútokmi"), url: feed + "planned" },
    { ...article("DDoS disrupts Kenya government websites"), url: "https://example.com/kenya" },
    { ...article("Government websites offline"), url: "https://example.com/unexplained" },
    article("Health provider reports ransomware"),
  ], now, stats);
  expect(reports).toHaveLength(2);
  expect(reports.map((r) => r.city).sort()).toEqual(["Bratislava, SK", "Nairobi, KE"]);
  expect(reports.every((r) => r.basis === "National capital")).toBe(true);
  expect(stats).toMatchObject({ mapped: 2, filtered: 2, recentUnlocated: 1 });
});

it("uses a feed excerpt for missing location evidence and preserves the match on refresh", () => {
  const items = parseNews(`<rss><channel><item><title>Electronics retailer confirms cyberattack</title>
    <description>Fnac Darty disclosed an incident.</description>
    <pubDate>${date}</pubDate><link>https://example.com/breach</link></item></channel></rss>`);
  const reports = mergeReports([], items, now);
  expect(reports).toMatchObject([{ city: "Ivry-sur-Seine, FR", organization: "Fnac Darty" }]);
  expect(mergeReports(reports, [], now)).toEqual(reports);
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
