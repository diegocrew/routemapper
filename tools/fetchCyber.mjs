import { readFile, writeFile } from "node:fs/promises";
import { fetchJson, fetchText } from "./lib/http.mjs";
import { mergeReports, parseNews } from "./feeds/cyber.mjs";

const archive = new URL("../src/data/cyberReports.json", import.meta.url);
const previous = JSON.parse(await readFile(archive, "utf8"));
const feeds = [
  "https://therecord.media/feed",
  "https://www.bleepingcomputer.com/feed/",
  "https://www.securityweek.com/feed/",
  "https://databreaches.net/feed/",
  "https://databreaches.net/feed/?paged=2",
  "https://databreaches.net/feed/?paged=3",
  "https://www.infosecurity-magazine.com/rss/news/",
  "https://www.securityweek.com/category/data-breaches/feed/",
  "https://www.cybersecuritydive.com/feeds/news/",
  "https://www.root.cz/rss/clanky/",
  "https://www.lupa.cz/rss/aktuality/",
  "https://zive.aktuality.sk/rss/najnovsie/",
  "https://www.dsl.sk/export/rss_articles.php",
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

const results = await Promise.allSettled([
  ...feeds.map(async (url) => parseNews(await fetchText(url, { attempts: 2 }))),
  worldwide(),
]);
const articles = [];
for (const [i, result] of results.entries()) {
  if (result.status === "rejected") console.warn(`${feeds[i] ?? "GDELT"}: ${result.reason.message}`);
  else articles.push(...result.value);
}
if (!articles.length) throw new Error("All cyber news sources unavailable; retaining archive");
const reports = mergeReports(previous, articles, Date.now());
console.log(`${articles.length} articles, ${reports.length - previous.length} new mapped reports, ${reports.length} total`);
await writeFile(archive, JSON.stringify(reports, null, 2) + "\n");
