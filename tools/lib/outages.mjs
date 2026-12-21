const DAY_MS = 24 * 3600 * 1000;
export const OUTAGE_DAYS = 3;
const TITLE = "Hazard feed down: ";

/**
 * Which outage issues to open and close. A feed that misses a run or two is
 * weather; one that has answered nothing for days (NGA was gone for seven weeks
 * before anyone looked) needs a person.
 *
 * `openIssues` is `[{ number, title }]`, already limited to the bot's own.
 */
export function outageActions(status, openIssues, now) {
  const known = new Map(openIssues.filter((i) => i.title.startsWith(TITLE)).map((i) => [i.title.slice(TITLE.length), i.number]));
  const open = [];
  const close = [];
  for (const source of status.sources) {
    const working = source.status === "ok" || source.status === "partial";
    if (working && known.has(source.label)) close.push({ number: known.get(source.label), comment: `${source.label} answered again at ${source.lastSuccessAt}.` });
    if (working || known.has(source.label)) continue;
    const days = (now - Date.parse(source.lastSuccessAt ?? "")) / DAY_MS;
    if (days < OUTAGE_DAYS) continue;
    open.push({
      title: `${TITLE}${source.label}`,
      body: `No successful refresh since ${source.lastSuccessAt ?? "it was added"}, so the map has no current data from this feed.\n\nLast error:\n\n\`\`\`\n${(source.error ?? "none recorded").replaceAll("`", "'")}\n\`\`\`\n\nThis issue closes itself once the feed answers.`,
    });
  }
  return { open, close };
}
