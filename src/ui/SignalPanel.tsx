import { useState } from "react";
import { scorecard, type Review, type Signals, type Warning } from "../engine/signals";

const key = "routemapper.signal-reviews.v1";
const date = (iso: string) => new Date(iso).toLocaleString();

export function SignalEvidence({ warning }: { warning: Warning }) {
  return <>
    <p><b>Early warning, not a closure.</b> First detected {date(warning.firstSeen)}. Review by {date(warning.until)}.</p>
    {warning.evidence.map((e, i) => <p key={i}>
      <a href={e.url} target="_blank" rel="noreferrer">{e.source}</a> · {e.at.length === 10 ? `week ending ${e.at}` : date(e.at)}
      <br />{e.detail}<br /><small>Collected {date(e.collectedAt)}{e.datasetUpdatedAt && ` · dataset updated ${date(e.datasetUpdatedAt)}`}</small>
    </p>)}
    <p><b>Other explanation:</b> {warning.alternative}</p>
    <p><b>Next check:</b> {warning.next}</p>
  </>;
}

function load() {
  try {
    const saved: Record<string, Review> = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (!saved || Array.isArray(saved) || typeof saved !== "object" || Object.values(saved).some((r) =>
      r?.outcome !== "false alarm" && !(r?.outcome === "confirmed" && Number.isFinite(Date.parse(r.confirmedAt))))) {
      throw new Error("Invalid review data");
    }
    return { reviews: saved, error: "" };
  } catch (e) {
    return { reviews: null, error: `Unable to load reviews: ${e}` };
  }
}

export function SignalPanel({ data, now, show }: { data: Signals; now: number; show: () => void }) {
  const [{ reviews, error }, setState] = useState(load);
  const [id, select] = useState("");
  const [confirmed, setConfirmed] = useState("");
  const episode = data.episodes.find((e) => e.id === id) ?? data.episodes.at(-1);
  const review = episode && reviews?.[episode.id];
  const score = scorecard(data.episodes, reviews ?? {});
  const save = (value?: Review) => {
    if (!episode || !reviews) return;
    const next = { ...reviews };
    if (value) next[episode.id] = value;
    else delete next[episode.id];
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setState({ reviews: next, error: "" });
      setConfirmed("");
    } catch (e) {
      setState({ reviews, error: `Unable to save review: ${e}` });
    }
  };
  const unavailable = data.sources.filter((s) => s.failed || now - Date.parse(s.checkedAt) > (s.name.startsWith("PortWatch") ? 36 : 12) * 3600000);
  const count = data.warnings.filter((w) => Date.parse(w.until) > now).length;
  return <>
    <button onClick={show}>Early warnings · {count} current</button>
    <details>
      <summary>Source coverage · {unavailable.length} stale or unavailable</summary>
      <p>{data.observations} observations · {data.corrections} corrections · collected {date(data.collectedAt)}</p>
      <p>Missing readings are unknown, not zero. A successful check does not mean a publisher covers every disruption.</p>
      {data.sources.map((s) => <p key={s.name} className={unavailable.includes(s) ? "monitor-warn" : ""}>
        {s.name} · {s.failed ? "unavailable" : unavailable.includes(s) ? "stale" : "checked"} · last success {s.lastSuccess ? date(s.lastSuccess) : "unknown"}
      </p>)}
    </details>
    <details>
      <summary>Asia–Europe · Suez vs Cape</summary>
      <p>IMF PortWatch · container ships per day, seven-day means. Corridor transits and port calls are different measures. Both directions combined.</p>
      {data.pilot.map((p) => <details key={p.key}>
        <summary>{p.name}: {p.weeks[0]?.recent ?? "no data"} {p.weeks[0] && `· ${p.weeks[0].asOf}`}
          {p.weeks[0] && now - Date.parse(p.weeks[0].asOf) > 21 * 86400000 && <strong className="monitor-warn"> · stale</strong>}
        </summary>
        {p.weeks.map((week) => <p key={week.asOf}>
          {week.asOf} · {week.recent}/day vs {week.weekday} weekday and {week.seasonal} seasonal.
          <br /><small>Collected {date(week.collectedAt)}{week.datasetUpdatedAt && ` · dataset updated ${date(week.datasetUpdatedAt)}`}</small>
        </p>)}
      </details>)}
    </details>
    <details>
      <summary>Warning outcomes · {score.pending} unreviewed</summary>
      <p>Reviews stay in this browser. Ending a warning does not confirm recovery.</p>
      {error && <p role="alert">{error}</p>}
      {reviews && <p>{score.confirmed} confirmed · {score.falseAlarms} false alarm{score.falseAlarms === 1 ? "" : "s"} · mean lead {score.meanLead === null ? "unknown" : `${score.meanLead.toFixed(1)} h`}</p>}
      {episode && reviews && <>
        <select aria-label="Warning to review" value={episode.id} onChange={(e) => { select(e.target.value); setConfirmed(""); }}>
          {data.episodes.toReversed().map((e) => <option key={e.id} value={e.id}>{date(e.firstSeen)} · {e.label}</option>)}
        </select>
        <p>{episode.label} · first seen {date(episode.firstSeen)}{episode.endedAt && ` · ended ${date(episode.endedAt)}`}</p>
        {review ? <>
          <p>{review.outcome}{review.outcome === "confirmed" && ` ${date(review.confirmedAt)} · ${((Date.parse(review.confirmedAt) - Date.parse(episode.firstSeen)) / 3600000).toFixed(1)} h lead`}</p>
          <button onClick={() => save()}>Undo review</button>
        </> : <>
          <label>Confirmed at (local time)
            <input type="datetime-local" value={confirmed} onChange={(e) => setConfirmed(e.target.value)} />
          </label>
          <button disabled={!(Date.parse(confirmed) <= Date.now())} onClick={() => save({ outcome: "confirmed", confirmedAt: new Date(confirmed).toISOString() })}>Confirm disruption</button>
          <button onClick={() => save({ outcome: "false alarm" })}>False alarm</button>
        </>}
      </>}
    </details>
  </>;
}
