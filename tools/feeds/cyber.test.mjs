import { expect, it } from "vitest";
import { mergeReports, parseNews } from "./cyber.mjs";

const date = "2026-12-20T10:00:00Z";
const now = Date.parse(date);
const article = (title) => ({ date, title, url: "https://news.example/story" });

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
