import { useMemo, useState } from "react";
import { ENGINE_VERSION, judgeOffer, priceQuote, type QuoteInput, type Trip, type Verdict } from "../cost/engine";
import { excluded, isUnknown } from "../cost/figure";
import { CURRENCIES, toCents, type Currency } from "../cost/money";
import { currentCosts, keysOf, latestRates, predictionOf, type SavedQuote, type Vehicle } from "../data/model";
import { quoteSheets } from "../data/workbooks";
import { workbook } from "../data/xlsx";
import { MAX_TRIP_DAYS, MAX_WORK_HOURS, scheduleTrip } from "../hours/hours";
import { applicable, type Decision } from "../learn/learn";
import { CheckField, NumberField, SelectField, TextField } from "./fields";
import { download, XLSX_TYPE } from "./files";
import { useText, type Text, type TextKey } from "./i18n";
import { isBad, numberIn, typed } from "./parse";

const EMPTY = {
  from: "", to: "", customer: "", emptyKm: "", loadedKm: "", driving: "", loading: "", waiting: "0", days: "",
  tolls: "", ferry: "0", parking: "0", other: "0",
  altKm: "", altLoadedKm: "0", altHours: "", altDays: "1", altTolls: "", altIncome: "",
  returnIncome: "", margin: "10", offer: "",
};
type Numbers = Exclude<keyof typeof EMPTY, "from" | "to" | "customer">;
const VERDICT: Record<Verdict, TextKey> = {
  "below-walk-away": "belowWalkAway", "below-full-cost": "belowFullCost", "below-target": "belowTarget", "at-target": "atTarget",
};

/** Names from the engine, such as "alternative.tolls" or "CZK/EUR", in the user's words. */
function missingLabel({ t, has }: Text, name: string): string {
  if (name.startsWith("alternative.")) return `${missingLabel({ t, has } as Text, name.slice(12))} (${t("withoutJob")})`;
  if (name.includes("/")) return t("noRate", { pair: name });
  return has(name) ? t(name) : name;
}

export function Quote({ vehicles, quotes, decisions, onSave }: {
  vehicles: Vehicle[];
  quotes: SavedQuote[];
  decisions: Decision[];
  onSave: (quote: SavedQuote) => Promise<boolean>;
}) {
  const text = useText();
  const { t, money, number, date } = text;
  const [form, setForm] = useState(EMPTY);
  const [vehicleId, setVehicleId] = useState(vehicles[0].id);
  const [currency, setCurrency] = useState<Currency>(vehicles[0].currency);
  const [tollCurrency, setTollCurrency] = useState<Currency>(vehicles[0].currency);
  const [alternative, setAlternative] = useState<"empty" | "wait" | "other">("empty");
  const [returnBooked, setReturnBooked] = useState(false);
  const [saved, setSaved] = useState(false);
  const vehicle = vehicles.find((v) => v.id === vehicleId) ?? vehicles[0];

  const set = (key: keyof typeof EMPTY) => (value: string) => {
    setSaved(false);
    setForm((prev) => ({ ...prev, [key]: value }));
  };
  const field = (key: Numbers, label: TextKey, extra: { suffix?: string; hint?: string; placeholder?: string } = {}) => (
    <NumberField label={t(label)} value={form[key]} onChange={set(key)} {...extra} />
  );

  const [driving, loading, waiting] = [form.driving, form.loading, form.waiting].map(numberIn);
  const hoursKnown = driving !== null && loading !== null && waiting !== null;
  const work = hoursKnown ? { before: loading / 2, driving, after: loading / 2 + waiting } : null;
  const tooLong = work !== null && work.before + work.driving + work.after > MAX_WORK_HOURS;
  const margin = numberIn(form.margin);
  const targetMargin = margin !== null && margin < 100 ? margin / 100 : null;
  // Half the handling at each end; waiting happens at the customer's.
  const schedule = work && !tooLong ? scheduleTrip(work, vehicle.rules) : null;
  const workHours = schedule?.workHours;
  const wholeDays = (value: string) => {
    const days = numberIn(value);
    return days !== null && Number.isInteger(days) && days <= MAX_TRIP_DAYS ? days : null;
  };
  const days = form.days.trim() === "" ? (schedule?.days ?? null) : wholeDays(form.days);
  const altDays = wholeDays(form.altDays);

  const { input, result, corrections } = useMemo(() => {
    const cash = (value: string, unit = currency) => typed(value, "money", unit);
    const job: Trip = {
      emptyKm: typed(form.emptyKm, "km"), loadedKm: typed(form.loadedKm, "km"),
      paidHours: workHours !== undefined ? { ...typed("0", "h"), value: workHours } : typed("", "h"),
      daysUsed: days ?? 0, tolls: cash(form.tolls, tollCurrency), ferry: cash(form.ferry), parking: cash(form.parking), other: cash(form.other),
    };
    const waits = alternative === "wait";
    const none = excluded("money", currency);
    const without: Trip = {
      emptyKm: typed(waits ? "0" : form.altKm, "km"), loadedKm: typed(alternative === "other" ? form.altLoadedKm : "0", "km"),
      paidHours: typed(form.altHours, "h"), daysUsed: altDays ?? 0,
      tolls: waits ? none : cash(form.altTolls, tollCurrency), ferry: none, parking: none, other: none,
    };
    const base: QuoteInput = {
      vehicle: currentCosts(vehicle), job, alternative: without,
      alternativeIncome: alternative === "other" ? cash(form.altIncome) : none,
      returnIncome: cash(form.returnIncome), returnBooked, adjustmentsCents: 0,
      targetMargin: targetMargin ?? 0, currency, rates: latestRates,
    };
    const fuel = priceQuote(base).job.lines.find((line) => line.key === "fuel")!.cents;
    const corrections = applicable(decisions, { ...keysOf({ ...form, vehicleId: vehicle.id }), currency }, fuel ?? 0);
    const input = { ...base, adjustmentsCents: corrections.reduce((sum, c) => sum + c.cents, 0) };
    return { input, result: priceQuote(input), corrections };
  }, [form, vehicle, currency, tollCurrency, alternative, returnBooked, decisions, workHours, targetMargin, days, altDays]);

  const missing = [
    ...result.missing.map((name) => missingLabel(text, name)),
    ...(days === null ? [t("daysUsed")] : []),
    ...(altDays === null ? [`${t("daysUsed")} (${t("withoutJob")})`] : []),
    ...(targetMargin === null ? [t("margin")] : []),
  ];
  const complete = missing.length === 0;
  const offer = numberIn(form.offer);
  const offerCents = offer === null ? null : toCents(offer);
  const booked = returnBooked && result.fullCents !== null && result.targetCents !== null
    ? priceQuote({ ...input, returnBooked: false }).targetCents! - result.targetCents : 0;
  const verdict = complete && offerCents !== null ? judgeOffer(offerCents, result, booked) : null;
  const plan = complete ? predictionOf(input, waiting ?? 0, offerCents) : null;
  const shown = (cents: number | null) => (complete && cents !== null ? money(cents, currency) : "–");
  const currencyPicker = (
    <select aria-label={`${t("tolls")}: ${t("currency")}`} value={tollCurrency} onChange={(e) => { setSaved(false); setTollCurrency(e.target.value as Currency); }}>
      {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
    </select>
  );
  const usesRates = tollCurrency !== currency || vehicle.currency !== currency || vehicle.fuelCountry !== null && vehicle.currency !== "EUR";

  return (
    <div className="quote">
      <form onSubmit={(e) => e.preventDefault()}>
        <p className="muted">{t("unknownHint")} {t("netOfVat")}</p>
        <div className="grid">
          <SelectField label={t("vehicle")} value={vehicle.id} options={vehicles.map((v) => [v.id, v.name] as const)}
            onChange={(id) => { setSaved(false); setVehicleId(id); }} />
          <SelectField label={t("currency")} value={currency} options={CURRENCIES.map((c) => [c, c] as const)} onChange={(c) => { setSaved(false); setCurrency(c); }} />
          <TextField label={t("customer")} value={form.customer} onChange={set("customer")} list={[...new Set(quotes.map((q) => q.customer).filter(Boolean))]} />
          <TextField label={t("from")} value={form.from} onChange={set("from")} />
          <TextField label={t("to")} value={form.to} onChange={set("to")} />
        </div>
        <fieldset>
          <legend>{t("job")}</legend>
          <div className="grid">
            {field("emptyKm", "emptyKm")}
            {field("loadedKm", "loadedKm")}
            {field("driving", "drivingHours")}
            {field("loading", "loadingHours")}
            {field("waiting", "waitingHours")}
            {field("days", "daysUsed", schedule ? { placeholder: String(schedule.days), hint: t("daysSuggested", { n: schedule.days }) } : {})}
            <NumberField label={t("tolls")} value={form.tolls} onChange={set("tolls")} suffix={currencyPicker} />
            {field("ferry", "ferry", { suffix: currency })}
            {field("parking", "parking", { suffix: currency })}
            {field("other", "other", { suffix: currency })}
          </div>
          {tooLong && <p className="warn" role="alert">{t("hoursLimit")}</p>}
          {schedule && vehicle.rules === "eu-561" && (
            <p className="muted">
              {t("schedule", { hours: number(schedule.elapsedHours), breaks: schedule.breaks, rests: schedule.dailyRests })}
              {schedule.overWeeklyLimit && <strong> {t("overWeek")}</strong>}
            </p>
          )}
        </fieldset>
        <fieldset>
          <legend>{t("alternative")}</legend>
          <div className="grid">
            <SelectField label={t("alternative")} value={alternative} options={[["empty", t("altEmpty")], ["wait", t("altWait")], ["other", t("altOther")]]}
              onChange={(a) => { setSaved(false); setAlternative(a); }} />
            {alternative !== "wait" && field("altKm", "emptyKm")}
            {alternative === "other" && field("altLoadedKm", "loadedKm")}
            {field("altHours", "paidHours")}
            {field("altDays", "daysUsed")}
            {alternative !== "wait" && field("altTolls", "tolls", { suffix: tollCurrency })}
            {alternative === "other" && field("altIncome", "alternativeIncome", { suffix: currency })}
          </div>
        </fieldset>
        <div className="grid">
          {field("margin", "margin", { suffix: "%" })}
          {field("offer", "offer", { suffix: currency })}
          {field("returnIncome", "returnIncome", { suffix: currency, hint: form.returnIncome.trim() && !returnBooked ? t("returnNotCounted") : undefined })}
        </div>
        <CheckField label={t("returnBooked")} checked={returnBooked} onChange={(checked) => { setSaved(false); setReturnBooked(checked); }} />
      </form>

      <section className="card result" aria-live="polite">
        <div className="prices">
          <div>
            <span>{t("walkAway")}</span>
            <strong data-testid="walk-away">{shown(result.walkAwayCents === null ? null : Math.max(0, result.walkAwayCents))}</strong>
            <small>{t("walkAwayHelp")}</small>
          </div>
          <div>
            <span>{t("target")}</span>
            <strong data-testid="target">{shown(result.targetCents === null ? null : Math.max(0, result.targetCents))}</strong>
            <small>{t("targetHelp")}</small>
          </div>
        </div>
        {complete && result.walkAwayWithDaysCents !== result.walkAwayCents && (
          <p>{t("walkAwayDays")}: <strong data-testid="walk-away-days">{shown(Math.max(0, result.walkAwayWithDaysCents!))}</strong></p>
        )}
        {!complete && <p className="warn">{t("incomplete", { list: [...new Set(missing)].join(", ") })}</p>}
        {verdict && <p className={`verdict ${verdict}`}>{t(VERDICT[verdict])}</p>}
        <details>
          <summary>{t("breakdown")}</summary>
          <table>
            <tbody>
              {result.job.lines.filter((line) => line.cents !== 0).map((line) => (
                <tr key={line.key}><th>{t(line.key)}</th><td>{line.cents === null ? "?" : money(line.cents, currency)}</td></tr>
              ))}
              {corrections.length > 0 && <tr><th>{t("corrections")}</th><td>{money(input.adjustmentsCents, currency)}</td></tr>}
              <tr><th>{t("cash")}</th><td>{shown(result.cashCents)}</td></tr>
              <tr><th>{t("full")}</th><td>{shown(result.fullCents)}</td></tr>
            </tbody>
          </table>
          {!isUnknown(input.vehicle.fuelPrice) && input.vehicle.fuelPrice.status === "modelled" && (
            <p className="muted">{t("fuelPrice")}: {money(input.vehicle.fuelPrice.value! * 100, vehicle.currency)} · {input.vehicle.fuelPrice.source}, {date(input.vehicle.fuelPrice.observedAt)}</p>
          )}
          {usesRates && (
            <p className="muted">{t("ratesUsed", { source: latestRates.source, date: date(latestRates.observedAt), czk: number(latestRates.perEur.CZK!, 3), pln: number(latestRates.perEur.PLN!, 3) })}</p>
          )}
        </details>
        <div className="actions">
          <button className="primary" disabled={!plan || saved || isBad(form.offer) || isBad(form.returnIncome)} onClick={async () => {
            const quote: SavedQuote = {
              id: crypto.randomUUID(), createdAt: new Date().toISOString(), engineVersion: ENGINE_VERSION,
              from: form.from.trim(), to: form.to.trim(), customer: form.customer.trim(), vehicleId: vehicle.id, vehicleName: vehicle.name,
              input, waitingHours: waiting!, walkAwayCents: result.walkAwayCents!, targetCents: result.targetCents!, plan: plan!, actual: null,
            };
            setSaved(await onSave(quote));
          }}>{t("saveQuote")}</button>
          <button disabled={!complete} onClick={() =>
            download("phora.xlsx", workbook(quoteSheets(input, result, (key) => (text.has(key) ? t(key) : key))), XLSX_TYPE)
          }>{t("excel")}</button>
        </div>
        {saved && <p role="status">{t("savedQuote")}</p>}
      </section>
    </div>
  );
}
