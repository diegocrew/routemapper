import { readFile, writeFile } from "node:fs/promises";
import { fetchJson, fetchText } from "./lib/http.mjs";
import { mergeReports, parseNews } from "./feeds/cyber.mjs";
import sources from "../src/data/cyberSources.json" with { type: "json" };
import { collectCountryNews, countryFeeds, scheduledCodes } from "./feeds/countryNews.mjs";
import countries from "../src/data/cyberCountries.json" with { type: "json" };

const archive = new URL("../src/data/cyberReports.json", import.meta.url);
const previous = JSON.parse(await readFile(archive, "utf8"));
const feeds = [
  ...Object.values(sources).flatMap(Object.values),
  ...[2, 3].map((page) => `${sources.Worldwide.DataBreaches}?paged=${page}`),
];

async function worldwide() {
  const query = encodeURIComponent('("cyberattack" OR "cyber attack" OR ransomware OR "data breach" OR ddos)');
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${query}&mode=artlist&format=json&maxrecords=250&timespan=12h&sort=datedesc`;
  const { articles } = await fetchJson(url, { attempts: 2 });
  if (!articles?.length) throw new Error("No GDELT articles");
  return articles.map(({ title, url, seendate }) => ({
    title, url, date: seendate.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/, "$1-$2-$3T$4:$5:$6Z"),
  }));
}

const codes = process.argv.slice(2);
const schedule = process.env.CYBER_SCHEDULE;
const selected = codes.length ? codes : schedule ? scheduledCodes(Number(schedule.split(" ")[1]) / 6) : countries.codes;
const queues = countryFeeds(selected);
const labels = [...feeds, "GDELT", ...queues.map(({ publisher }) => publisher)];
const results = await Promise.allSettled([
  ...feeds.map(async (url) => parseNews(await fetchText(url, { attempts: 2 }))),
  worldwide(),
  ...queues.map(collectCountryNews),
]);
const articles = [];
for (const [i, result] of results.entries()) {
  if (result.status === "rejected") console.warn(`::warning::${labels[i]}: ${result.reason.message}`);
  else articles.push(...result.value);
}
if (!articles.length) throw new Error("All cyber news sources unavailable; retaining archive");
const reports = mergeReports(previous, articles, Date.now());
console.log(`${articles.length} articles scanned, ${reports.length} mapped incidents, ${reports.reduce((n, r) => n + 1 + r.additionalSources.length, 0)} archived articles`);
await writeFile(archive, JSON.stringify(reports, null, 2) + "\n");
