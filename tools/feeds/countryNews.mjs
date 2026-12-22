import { setTimeout as delay } from "node:timers/promises";
import countries from "../../src/data/cyberCountries.json" with { type: "json" };
import { fetchText } from "../lib/http.mjs";
import { parseNews } from "./cyber.mjs";

const regions = new Intl.DisplayNames(["en"], { type: "region" });

export function countryFeeds(codes) {
  return Object.entries(countries.sectors).flatMap(([sector, sources]) =>
    Object.entries(sources).map(([publisher, prefix]) => ({
      sector, publisher,
      searches: codes.map((code) => {
        if (!countries.codes.includes(code)) throw new Error(`Unknown cyber country: ${code}`);
        const name = countries.names[code] ?? regions.of(code);
        return { code, url: prefix + encodeURIComponent(name) };
      }),
    })),
  );
}

export function scheduledCodes(slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot > 3) throw new Error(`Invalid country refresh slot: ${slot}`);
  return countries.codes.filter((_, index) => index % 4 === slot);
}

// Each publisher gets one serial queue. Back off for the rest of this run
// on throttling or a sustained outage rather than retrying every country.
export async function collectCountryNews({ publisher, searches }) {
  const articles = [];
  let successes = 0;
  let failures = 0;
  for (const { code, url } of searches) {
    try {
      const xml = await fetchText(url, { attempts: 1, timeoutMs: 12000 });
      articles.push(...parseNews(xml, { allowEmpty: true }));
      successes++;
      failures = 0;
    } catch (error) {
      console.warn(`${publisher} (${code}): ${error.message}`);
      if (++failures >= 3 || /^(403|429)\b/.test(error.message)) break;
    }
    if (searches.length > 1) await delay(2000);
  }
  const summary = `${publisher}: ${successes}/${searches.length} country feeds responded, ${articles.length} articles`;
  if (!successes) throw new Error(summary);
  if (successes < searches.length) console.warn(`::warning::${summary}`);
  else console.log(summary);
  return articles;
}
