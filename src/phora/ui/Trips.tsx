import { useState } from "react";
import { toCents } from "../cost/money";
import { finishedTrips, type SavedQuote } from "../data/model";
import { CAUSES, explain, suggest, type Cause, type Correction, type Decision } from "../learn/learn";
import { NumberField } from "./fields";
import { useText, type TextKey } from "./i18n";
import { isBad, numberIn } from "./parse";

const CAUSE_TEXT: Record<Cause, TextKey> = {
  distance: "causeDistance", driving: "causeDriving", waiting: "causeWaiting", tolls: "causeTolls", fuel: "causeFuel",
};

function ActualForm({ quote, onSave, onCancel }: { quote: SavedQuote; onSave: (quote: SavedQuote) => Promise<boolean>; onCancel: () => void }) {
  const { t, number, money } = useText();
  const { plan, actual } = quote;
  const { currency } = quote.input;
  const show = (value: number | null | undefined) => (value == null ? "" : String(value));
  const [form, setForm] = useState({
    km: show(actual?.km), hours: show(actual?.hours), waiting: show(actual?.waitingHours),
    tolls: show(actual && actual.tollsCents / 100), fuel: show(actual && actual.fuelCents / 100),
    paid: show(actual?.paidCents == null ? null : actual.paidCents / 100),
  });
  const [km, hours, waiting, tolls, fuel, paid] = [form.km, form.hours, form.waiting, form.tolls, form.fuel, form.paid].map(numberIn);
  const tooLong = hours !== null && waiting !== null && waiting > hours;
  const ready = km !== null && hours !== null && waiting !== null && tolls !== null && fuel !== null && !tooLong && !isBad(form.paid);
  const field = (key: keyof typeof form, label: TextKey, planned: string | null, suffix: string) => (
    <NumberField label={t(label)} value={form[key]} suffix={suffix} hint={planned === null ? undefined : t("planned", { value: planned })}
      onChange={(value) => setForm({ ...form, [key]: value })} />
  );
  return (
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (!ready) return;
      const actual = { km, hours, waitingHours: waiting, tollsCents: toCents(tolls), fuelCents: toCents(fuel), paidCents: paid === null ? null : toCents(paid) };
      if (await onSave({ ...quote, actual })) onCancel();
    }}>
      <div className="grid">
        {field("km", "actualKm", number(plan.km), "km")}
        {field("hours", "actualHours", number(plan.hours, 2), "h")}
        {field("waiting", "actualWaiting", number(plan.waitingHours, 2), "h")}
        {field("tolls", "tolls", money(plan.tollsCents, currency), currency)}
        {field("fuel", "actualFuel", money(plan.fuelCents, currency), currency)}
        {field("paid", "actualPaid", plan.priceCents === null ? null : money(plan.priceCents, currency), currency)}
      </div>
      {tooLong && <p className="warn">{t("waitingTooLong")}</p>}
      <div className="actions">
        <button className="primary" disabled={!ready}>{t("save")}</button>
        <button type="button" onClick={onCancel}>{t("cancel")}</button>
      </div>
    </form>
  );
}

export function Trips({ quotes, decisions, onSave, onDelete, onDecide, onForget }: {
  quotes: SavedQuote[];
  decisions: Decision[];
  onSave: (quote: SavedQuote) => Promise<boolean>;
  onDelete: (id: string) => void;
  onDecide: (decision: Decision) => void;
  onForget: (id: string) => void;
}) {
  const { t, money, number, date } = useText();
  const [editing, setEditing] = useState<string | null>(null);
  const trips = finishedTrips(quotes);
  const suggestions = suggest(trips, decisions);
  const signed = (cents: number, currency: string) => `${cents > 0 ? "+" : ""}${money(cents, currency)}`;
  const who = ({ scope, key }: Correction) => (scope === "vehicle" ? (quotes.find((q) => q.vehicleId === key)?.vehicleName ?? key) : key);
  const size = (c: Correction) => (c.scope === "vehicle" ? `${c.value > 0 ? "+" : ""}${number(c.value * 100)} %` : signed(c.value, c.currency));
  const active = decisions.filter((d) => d.accepted);

  return (
    <section>
      <h2>{t("suggestions")}</h2>
      {suggestions.length === 0 && <p className="muted">{t("needTrips")}</p>}
      {suggestions.map((s) => (
        <div key={s.id} className="card suggestion">
          <p>{t("suggestion", { who: who(s), cause: t(CAUSE_TEXT[s.cause]), value: size(s), trips: s.trips, agreeing: s.agreeing })}</p>
          <div className="actions">
            <button className="primary" onClick={() => onDecide({ ...s, accepted: true })}>{t("accept")}</button>
            <button onClick={() => onDecide({ ...s, accepted: false })}>{t("refuse")}</button>
          </div>
        </div>
      ))}
      {active.length > 0 && (
        <>
          <h3>{t("active")}</h3>
          <ul className="list">
            {active.map((d) => (
              <li key={d.id} className="row">
                {who(d)}: {t(CAUSE_TEXT[d.cause])} {size(d)}
                <button onClick={() => onForget(d.id)}>{t("delete")}</button>
              </li>
            ))}
          </ul>
        </>
      )}
      <h2>{t("tabTrips")}</h2>
      {quotes.length === 0 && <p>{t("noTrips")}</p>}
      <ul className="list">
        {quotes.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)).map((quote) => {
          const { currency } = quote.input;
          const difference = quote.actual && explain(quote.plan, quote.actual);
          return (
            <li key={quote.id} className="card">
              <div className="row">
                <span>
                  <strong>{quote.from || "?"} → {quote.to || "?"}</strong> {quote.customer && `· ${quote.customer} `}· {quote.vehicleName} · {date(quote.createdAt)}
                </span>
                <span className="actions">
                  <button onClick={() => setEditing(editing === quote.id ? null : quote.id)}>{quote.actual ? t("edit") : t("enterActual")}</button>
                  <button onClick={() => confirm(t("deleteConfirm")) && onDelete(quote.id)}>{t("delete")}</button>
                </span>
              </div>
              <p className="muted">
                {t("walkAway")} {money(Math.max(0, quote.walkAwayCents), currency)} · {t("target")} {money(Math.max(0, quote.targetCents), currency)}
                {quote.plan.priceCents !== null && ` · ${t("offer")} ${money(quote.plan.priceCents, currency)}`}
              </p>
              {editing === quote.id && <ActualForm quote={quote} onSave={onSave} onCancel={() => setEditing(null)} />}
              {difference && editing !== quote.id && (
                <table>
                  <tbody>
                    {CAUSES.filter((cause) => difference.causes[cause] !== 0).map((cause) => (
                      <tr key={cause}><th>{t(CAUSE_TEXT[cause])}</th><td>{signed(difference.causes[cause], currency)}</td></tr>
                    ))}
                    <tr className="total"><th>{t("difference")}</th><td>{signed(difference.costCents, currency)}</td></tr>
                    {difference.priceCents !== null && <tr><th>{t("causePrice")}</th><td>{signed(difference.priceCents, currency)}</td></tr>}
                  </tbody>
                </table>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
