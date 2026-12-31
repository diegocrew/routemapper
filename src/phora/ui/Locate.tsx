import { useState } from "react";
import { CURRENCIES } from "../cost/money";
import { siteSheets } from "../data/workbooks";
import { workbook } from "../data/xlsx";
import { LANE_TEMPLATE, readLanes, type CsvProblem } from "../locate/csv";
import { compareSites, type RequirementStatus, type SiteProject } from "../locate/locate";
import { CheckField, NumberField, SelectField, TextField } from "./fields";
import { download, XLSX_TYPE } from "./files";
import { useText, type TextKey } from "./i18n";
import { statusKey, type LocateForm } from "./locateForm";
import { numberIn } from "./parse";

const PROBLEM: Record<CsvProblem["code"], TextKey> = { columns: "csvColumns", units: "csvUnits", number: "csvNumber", duplicate: "csvDuplicate" };

export function Locate({ form, onChange }: { form: LocateForm; onChange: (form: LocateForm) => void }) {
  const text = useText();
  const { t, wholeMoney, number } = text;
  const [problems, setProblems] = useState<CsvProblem[]>([]);
  const set = (change: Partial<LocateForm>) => onChange({ ...form, ...change });

  const siteNames = [...new Set(form.lanes.map((lane) => lane.site))];
  const zoneNames = [...new Set(form.lanes.map((lane) => lane.zone))];
  const requirementText = form.requirements ?? t("requirementsDefault");
  const requirements = [...new Set(requirementText.split(",").map((r) => r.trim()).filter(Boolean))];
  const statusOf = (site: string, requirement: string) => form.statuses[statusKey(site, requirement)] ?? "unverified";
  const required = { perKm: form.perKm, perHour: form.perHour, spread: form.spread, tieShare: form.tieShare } as const;
  const unfilled = [
    ...(Object.keys(required) as (keyof typeof required)[]).filter((key) => numberIn(required[key]) === null).map((key) => t(key)),
    ...(form.countsAre === "drops" && numberIn(form.dropsPerTour) === null ? [t("dropsPerTour")] : []),
    ...zoneNames.filter((zone) => numberIn(form.counts[zone] ?? "") === null).map((zone) => `${t("count")}: ${zone}`),
  ];
  const project: SiteProject = {
    sites: siteNames.map((name) => ({
      name, annualRent: numberIn(form.rents[name] ?? ""), requirements: requirements.map((r) => ({ name: r, status: statusOf(name, r) })),
    })),
    zones: zoneNames.map((name) => ({ name, count: numberIn(form.counts[name] ?? "") ?? 0 })),
    lanes: form.lanes, perKm: numberIn(form.perKm) ?? 0, perHour: numberIn(form.perHour) ?? 0, tollsInRate: form.tollsInRate,
    countsAre: form.countsAre, dropsPerTour: numberIn(form.dropsPerTour) ?? 0, lanesAre: form.lanesAre,
    spread: (numberIn(form.spread) ?? 0) / 100, tieShare: (numberIn(form.tieShare) ?? 0) / 100, maxLaneHours: numberIn(form.maxLaneHours),
  };
  const comparison = compareSites(project);
  const { outcome, results } = comparison;
  const money = (amount: number) => wholeMoney(amount, form.currency);

  return (
    <section>
      <p>{t("locateIntro")} {t("netOfVat")}</p>
      <h2>{t("lanes")}</h2>
      <p className="muted">{t("lanesHelp")}</p>
      <div className="actions">
        <label className="button">
          {t("importCsv")}
          <input type="file" accept=".csv,text/csv" onChange={async (event) => {
            const input = event.target;
            const file = input.files?.[0];
            if (!file) return;
            const read = readLanes(await file.text());
            input.value = "";
            setProblems(read.problems);
            if (read.problems.length === 0) set({ lanes: read.lanes });
          }} />
        </label>
        <button onClick={() => download("phora-lanes.csv", LANE_TEMPLATE, "text/csv")}>{t("template")}</button>
        {form.lanes.length > 0 && <span>{t("lanesLoaded", { n: form.lanes.length })}</span>}
      </div>
      {problems.length > 0 && (
        <div className="warn" role="alert">
          {t("importFailed")}
          <ul>{problems.slice(0, 10).map((p, i) => <li key={i}>{t(PROBLEM[p.code], { detail: p.detail, line: "line" in p ? p.line : "" })}</li>)}</ul>
        </div>
      )}

      {form.lanes.length > 0 && (
        <>
          <div className="grid">
            {siteNames.map((name) => (
              <NumberField key={name} label={`${t("rent")}: ${name}`} value={form.rents[name] ?? ""} suffix={form.currency}
                onChange={(value) => set({ rents: { ...form.rents, [name]: value } })} />
            ))}
            {zoneNames.map((name) => (
              <NumberField key={name} label={`${t("count")}: ${name}`} value={form.counts[name] ?? ""}
                onChange={(value) => set({ counts: { ...form.counts, [name]: value } })} />
            ))}
          </div>
          <div className="grid">
            <SelectField label={t("currency")} value={form.currency} options={CURRENCIES.map((c) => [c, c] as const)} onChange={(currency) => set({ currency })} />
            <NumberField label={t("perKm")} value={form.perKm} suffix={form.currency} onChange={(perKm) => set({ perKm })} />
            <NumberField label={t("perHour")} value={form.perHour} suffix={form.currency} onChange={(perHour) => set({ perHour })} />
            <SelectField label={t("countsAre")} value={form.countsAre} options={[["round-trips", t("roundTrips")], ["drops", t("drops")]]} onChange={(countsAre) => set({ countsAre })} />
            {form.countsAre === "drops" && <NumberField label={t("dropsPerTour")} value={form.dropsPerTour} onChange={(dropsPerTour) => set({ dropsPerTour })} />}
            <SelectField label={t("lanesAre")} value={form.lanesAre} options={[["round-trip", t("laneRound")], ["one-way", t("laneOneWay")]]} onChange={(lanesAre) => set({ lanesAre })} />
            <NumberField label={t("spread")} value={form.spread} suffix="%" onChange={(spread) => set({ spread })} />
            <NumberField label={t("tieShare")} value={form.tieShare} suffix="%" onChange={(tieShare) => set({ tieShare })} />
            <NumberField label={t("maxLaneHours")} value={form.maxLaneHours} suffix="h" onChange={(maxLaneHours) => set({ maxLaneHours })} />
          </div>
          <CheckField label={t("tollsInRate")} checked={form.tollsInRate} onChange={(tollsInRate) => set({ tollsInRate })} />

          <h2>{t("requirements")}</h2>
          <TextField label={t("requirementsHelp")} value={requirementText} onChange={(value) => set({ requirements: value })} />
          <div className="scroll">
            <table>
              <thead><tr><th>{t("site")}</th>{requirements.map((r) => <th key={r}>{r}</th>)}</tr></thead>
              <tbody>
                {siteNames.map((site) => (
                  <tr key={site}>
                    <th>{site}</th>
                    {requirements.map((r) => (
                      <td key={r}>
                        <select aria-label={`${site}: ${r}`} value={statusOf(site, r)}
                          onChange={(e) => set({ statuses: { ...form.statuses, [statusKey(site, r)]: e.target.value as RequirementStatus } })}>
                          {(["unverified", "pass", "fail"] as const).map((s) => <option key={s} value={s}>{t(s)}</option>)}
                        </select>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <section className="card result" aria-live="polite" data-testid="site-result">
            {unfilled.length > 0 ? <p className="warn">{t("incomplete", { list: unfilled.join(", ") })}</p> : (
              <>
                {outcome.kind === "invalid" && <p className="warn">{t("invalidProject", { detail: outcome.problems.join("; ") })}</p>}
                {outcome.kind === "incomplete" && (
                  <div className="warn">
                    {t("noWinner", { share: number(outcome.demandShare * 100) })}
                    <ul>
                      {outcome.missingRent.map((site) => <li key={site}>{t("rent")}: {site}</li>)}
                      {outcome.missing.slice(0, 20).map((m) => <li key={`${m.site}|${m.zone}`}>{m.site} – {m.zone}: {m.what.map((w) => (w === "lane" ? t("lanes") : w === "toll" ? t("tolls") : w === "hours" ? "h" : "km")).join(", ")}</li>)}
                    </ul>
                  </div>
                )}
                {(outcome.kind === "lead" || outcome.kind === "tie") && (
                  <>
                    <p className="headline">{t(outcome.kind, { leader: outcome.leader, runnerUp: outcome.runnerUp, value: money(outcome.difference) })}</p>
                    <p>{t("breakEven")}</p>
                    <ul>
                      <li>{outcome.breakEven.runnerUpRent >= 0
                        ? t("evenRent", { runnerUp: outcome.runnerUp, value: money(outcome.breakEven.runnerUpRent) })
                        : t("evenRentNone", { runnerUp: outcome.runnerUp })}</li>
                      {outcome.breakEven.trips !== null && <li>{t("evenTrips", { n: number(outcome.breakEven.trips, 0) })}</li>}
                      {outcome.breakEven.minutes !== null && (
                        <li>{t(outcome.breakEven.minutes >= 0 ? "evenMinutes" : "evenMinutesLess", {
                          runnerUp: outcome.runnerUp, leader: outcome.leader, n: number(Math.abs(outcome.breakEven.minutes), 2),
                        })}</li>
                      )}
                    </ul>
                  </>
                )}
                {results.length > 0 && (
                  <div className="scroll">
                    <table>
                      <thead><tr>{(["site", "rent", "transport", "total", "low", "high"] as const).map((k) => <th key={k}>{t(k)}</th>)}{project.maxLaneHours !== null && <th>{t("onTime")}</th>}</tr></thead>
                      <tbody>
                        {results.map((r) => (
                          <tr key={r.name}>
                            <th>{r.name}</th>
                            {[r.rent, r.transport, r.total, r.low, r.high].map((v, i) => <td key={i}>{money(v)}</td>)}
                            {r.onTime !== null && <td>{number(r.onTime * 100)} %</td>}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {outcome.kind !== "invalid" && (
                  <>
                    <h3>{t("checklist")}</h3>
                    <ul>
                      {comparison.failed.map((f) => <li key={f.site} className="bad">{f.site} – {t("fail")}: {f.names.join(", ")}</li>)}
                      {comparison.unverified.map((u) => <li key={u.site}>{u.site} – {t("unverified")}: {u.names.join(", ")}</li>)}
                      <li>{t("checkLandlord")}</li>
                      <li>{t("checkCarrier")}</li>
                    </ul>
                  </>
                )}
                <button disabled={outcome.kind !== "lead" && outcome.kind !== "tie"} onClick={() =>
                  download("phora-sites.xlsx", workbook(siteSheets(project, comparison, form.currency, (key) => (text.has(key) ? t(key) : key))), XLSX_TYPE)
                }>{t("excel")}</button>
              </>
            )}
          </section>
        </>
      )}
    </section>
  );
}
