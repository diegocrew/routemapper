import { readFile, writeFile } from "node:fs/promises";
import { fetchJson } from "./lib/http.mjs";
import { mergeReports, fetchNews } from "./feeds/cyber.mjs";
import sources from "../src/data/cyberSources.json" with { type: "json" };
import { collectCountryNews, countryFeeds, scheduledCodes } from "./feeds/countryNews.mjs";
import countries from "../src/data/cyberCountries.json" with { type: "json" };

const archive = new URL("../src/data/cyberReports.json", import.meta.url);
const previous = JSON.parse(await readFile(archive, "utf8"));
const feeds = Object.values(sources).flatMap(Object.entries);

async function readFeed(name, url) {
  const articles = await fetchNews(url, { attempts: 2 });
  if (name === "DataBreaches" || name === "SecurityWeek") {
    const cutoff = Date.now() - 7 * 86400000;
    for (let page = 2; page <= 6 && Date.parse(articles.at(-1).date) >= cutoff; page++) {
      try {
        const more = await fetchNews(`${url}?paged=${page}`, { attempts: 1 });
        if (articles.at(-1).url === more.at(-1).url) break;
        articles.push(...more);
      } catch (error) {
        console.warn(`::warning::${name} archive page ${page}: ${error.message}`);
        break;
      }
    }
  }
  return { articles, successes: 1 };
}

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
const labels = [...feeds.map(([name]) => name), "GDELT", ...queues.map(({ publisher }) => publisher)];
const results = await Promise.allSettled([
  ...feeds.map(([name, url]) => readFeed(name, url)),
  worldwide().then((articles) => ({ articles, successes: 1 })),
  ...queues.map(collectCountryNews),
]);
const articles = [];
const status = { checkedAt: new Date().toISOString(), feeds: {}, countrySearches: 0, scheduled: queues.length * selected.length };
for (const [i, result] of results.entries()) {
  const label = i > feeds.length ? `${labels[i]} searches` : labels[i];
  if (result.status === "rejected") {
    console.warn(`::warning::${label}: ${result.reason.message}`);
    status.feeds[label] = null;
  } else {
    const batch = result.value.articles;
    if (i > feeds.length) status.countrySearches += result.value.successes;
    status.feeds[label] = batch.filter((item) => Date.parse(item.date) >= Date.now() - 7 * 86400000).length;
    articles.push(...batch);
  }
}
if (!articles.length) throw new Error("All cyber news sources unavailable; retaining archive");
const now = Date.now();
const reports = mergeReports(previous, articles, now, status);
console.log(status);
console.log(`${articles.length} articles scanned, ${reports.length} mapped incidents, ${reports.reduce((n, r) => n + 1 + r.additionalSources.length, 0)} archived articles`);
await writeFile(archive, JSON.stringify(reports, null, 2) + "\n");
await writeFile(new URL("cyberStatus.json", archive), JSON.stringify(status, null, 2) + "\n");
