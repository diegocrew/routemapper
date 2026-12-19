/**
 * Whether a place Wikidata calls a military base still is one, judged from its
 * Wikipedia article.
 *
 * Wikidata's class says what a site *was*; it rarely gains an end date when the
 * site closes. That let through UK flying clubs on old RAF airfields, Georgian
 * dockyards, drill halls, and most of the US camps of the Vietnam war. The
 * article is kept current where the data is not: closure shows in its opening
 * sentence or its categories.
 */
import { fetchJson } from "./http.mjs";

const API = "https://en.wikipedia.org/w/api.php";
const BATCH = 20; // the API's limit for extracts
const CONCURRENCY = 3;

const CLOSED_CATEGORY =
  /\b(closed in|disestablish|disestablishments|demolished|defunct|former|ruins|archaeological|abandoned|ghost towns?|decommissioned)\b|in South Vietnam|of the Vietnam War|Military installations of the (United States|United Kingdom|Soviet Union) in (Afghanistan|Iraq|Vietnam)/i;
const CLOSED_PHRASE =
  /\b(former|formerly used|disused|abandoned|defunct|decommissioned|derelict|demolished|closed|inactive|deactivated|no longer)\b/i;
const MILITARY =
  /\b(military|air ?force|air ?base|airbase|naval|navy|army|armed forces|marines?|marine corps|defen[cs]e|coast guard|garrison|national guard|joint base|royal air force|RAF|luftwaffe|bundeswehr|squadrons?|troops|submarine|missile|ordnance|munitions|arsenal)\b/i;

/** The article's first statement about its subject, without the bracketed names, codes and dates that precede it. */
function opening(extract) {
  let text = extract;
  for (let previous = ""; previous !== text; ) {
    previous = text;
    text = text.replace(/\s*\([^()]*\)/g, "");
  }
  return text.slice(0, 350);
}

/** Why a site does not belong among working bases, or null if it does. */
export function notABase({ extract = "", categories = [] }) {
  const start = opening(extract);
  const verb = /\b(is|are|was|were)\b/i.exec(start);
  const past = verb !== null && /^w/i.test(verb[0]);
  const statement = verb ? start.slice(verb.index) : "";

  // "is a Royal Navy base" settles it. Categories often describe an earlier life
  // of the same ground: RAF Wattisham "closed in 1993" and has been an Army base since.
  if (verb && !past && MILITARY.test(statement.slice(0, 110)) && !CLOSED_PHRASE.test(statement)) return null;

  const closed = categories.find((c) => CLOSED_CATEGORY.test(c));
  if (closed) return `category "${closed}"`;
  if (past) return "described in the past tense";
  // Only straight after the verb: an active base may well mention a "former" something later on.
  if (CLOSED_PHRASE.test(statement.slice(0, 90))) return "described as closed";
  if (start && !MILITARY.test(start) && !categories.some((c) => MILITARY.test(c) && !/World War|Royal Flying Corps/i.test(c))) {
    return "not described as military";
  }
  return null;
}

/** Article title -> { extract, categories }. */
export async function fetchArticles(titles) {
  const articles = new Map();
  const batches = Array.from({ length: Math.ceil(titles.length / BATCH) }, (_, i) => titles.slice(i * BATCH, (i + 1) * BATCH));
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let batch = batches.shift(); batch; batch = batches.shift()) {
        let next = {};
        do {
          const body = await fetchJson(
            `${API}?${new URLSearchParams({
              action: "query", format: "json", formatversion: "2", redirects: "1",
              prop: "extracts|categories", exintro: "1", explaintext: "1", exsentences: "2", exlimit: String(BATCH),
              cllimit: "500", clshow: "!hidden", titles: batch.join("|"), ...next,
            })}`,
            { attempts: 4 },
          );
          if (!body.query) throw new Error(`Wikipedia query failed: ${JSON.stringify(body).slice(0, 200)}`);
          const asked = new Map([...(body.query.normalized ?? []), ...(body.query.redirects ?? [])].map((r) => [r.to, r.from]));
          for (const page of body.query.pages) {
            // A renamed article answers under its new title; file it under the one asked for.
            let title = page.title;
            for (let hop = 0; hop < 3 && asked.has(title) && !batch.includes(title); hop++) title = asked.get(title);
            const article = articles.get(title) ?? { extract: "", categories: [] };
            if (page.extract) article.extract = page.extract;
            article.categories.push(...(page.categories ?? []).map((c) => c.title.replace(/^Category:/, "")));
            articles.set(title, article);
          }
          next = body.continue;
        } while (next);
      }
    }),
  );
  return articles;
}
