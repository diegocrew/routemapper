import { useState } from "react";
import { excluded, type Figure } from "../cost/figure";
import { CURRENCIES, type Currency } from "../cost/money";
import { COUNTRIES, dieselFigure, type Country, type Vehicle } from "../data/model";
import type { DriverRules } from "../hours/hours";
import { NumberField, SelectField, TextField } from "./fields";
import { useText } from "./i18n";
import { isBad, typed } from "./parse";

const PER_KM = ["adBlue", "tyres", "maintenance"] as const;
const OWNED = ["depreciation", "interest"] as const;
const DAILY = ["insurance", "overhead"] as const;
type NumberKey = "fuelEmpty" | "fuelLoaded" | "fuelPrice" | "driver" | "lease" | (typeof PER_KM)[number] | (typeof OWNED)[number] | (typeof DAILY)[number];
const NUMBER_KEYS: NumberKey[] = ["fuelEmpty", "fuelLoaded", "fuelPrice", "driver", "lease", ...PER_KM, ...OWNED, ...DAILY];

interface Form {
  id: string;
  name: string;
  currency: Currency;
  rules: DriverRules;
  fuelFrom: Country | "own";
  ownership: "leased" | "owned";
  numbers: Record<NumberKey, string>;
}

const blank = (): Form => ({
  id: crypto.randomUUID(), name: "", currency: "EUR", rules: "eu-561", fuelFrom: "SK", ownership: "leased",
  numbers: Object.fromEntries(NUMBER_KEYS.map((key) => [key, ""])) as Record<NumberKey, string>,
});

const formOf = (vehicle: Vehicle, decimal: (figure: Figure) => string): Form => ({
  id: vehicle.id, name: vehicle.name, currency: vehicle.currency, rules: vehicle.rules, fuelFrom: vehicle.fuelCountry ?? "own",
  ownership: vehicle.costs.lease.status === "excluded" ? "owned" : "leased",
  numbers: Object.fromEntries(NUMBER_KEYS.map((key) => [key, decimal(vehicle.costs[key])])) as Record<NumberKey, string>,
});

function vehicleOf(form: Form): Vehicle {
  const { currency, numbers, ownership } = form;
  const perKm = (key: NumberKey) => typed(numbers[key], "money/km", currency);
  const perDay = (key: NumberKey, applies = true) => (applies ? typed(numbers[key], "money/day", currency) : excluded("money/day", currency));
  const fuelCountry = form.fuelFrom === "own" ? null : form.fuelFrom;
  return {
    id: form.id, name: form.name.trim(), currency, rules: form.rules, fuelCountry,
    costs: {
      fuelEmpty: typed(numbers.fuelEmpty, "l/100km"), fuelLoaded: typed(numbers.fuelLoaded, "l/100km"),
      fuelPrice: fuelCountry ? dieselFigure(fuelCountry, currency) : typed(numbers.fuelPrice, "money/l", currency),
      adBlue: perKm("adBlue"), tyres: perKm("tyres"), maintenance: perKm("maintenance"),
      driver: typed(numbers.driver, "money/h", currency),
      lease: perDay("lease", ownership === "leased"),
      depreciation: perDay("depreciation", ownership === "owned"), interest: perDay("interest", ownership === "owned"),
      insurance: perDay("insurance"), overhead: perDay("overhead"),
    },
  };
}

const EXAMPLE: Partial<Record<NumberKey, string>> = {
  fuelEmpty: "24", fuelLoaded: "30", fuelPrice: "1.4", driver: "22", lease: "150",
  adBlue: "0", tyres: "0.04", maintenance: "0.06", insurance: "0", overhead: "0",
};

export function Vehicles({ vehicles, onSave, onDelete }: { vehicles: Vehicle[]; onSave: (vehicle: Vehicle) => Promise<boolean>; onDelete: (id: string) => void }) {
  const { t, date } = useText();
  const [form, setForm] = useState<Form | null>(null);
  const decimal = (figure: Figure) => (figure.value === null ? "" : String(figure.value));

  if (!form) {
    return (
      <section>
        {vehicles.length === 0 && <p>{t("noVehicles")}</p>}
        <ul className="list">
          {vehicles.map((vehicle) => (
            <li key={vehicle.id} className="card row">
              <strong>{vehicle.name}</strong>
              <span className="actions">
                <button onClick={() => setForm(formOf(vehicle, decimal))}>{t("edit")}</button>
                <button onClick={() => confirm(t("deleteConfirm")) && onDelete(vehicle.id)}>{t("delete")}</button>
              </span>
            </li>
          ))}
        </ul>
        <div className="actions">
          <button className="primary" onClick={() => setForm(blank())}>{t("add")}</button>
          {vehicles.length === 0 && (
            <button onClick={() => {
              const example = blank();
              void onSave(vehicleOf({ ...example, name: t("exampleName"), fuelFrom: "own", numbers: { ...example.numbers, ...EXAMPLE } }));
            }}>{t("addExample")}</button>
          )}
        </div>
      </section>
    );
  }

  const set = (change: Partial<Form>) => setForm({ ...form, ...change });
  const field = (key: NumberKey, label: Parameters<typeof t>[0]) => (
    <NumberField key={key} label={t(label)} value={form.numbers[key]} suffix={key === "fuelEmpty" || key === "fuelLoaded" ? "l" : form.currency}
      onChange={(value) => set({ numbers: { ...form.numbers, [key]: value } })} />
  );
  const fuelDate = dieselFigure("SK", form.currency).observedAt;
  return (
    <form onSubmit={async (event) => {
      event.preventDefault();
      if (await onSave(vehicleOf(form))) setForm(null);
    }}>
      <p className="muted">{t("unknownHint")} {t("netOfVat")}</p>
      <div className="grid">
        <TextField label={t("vehicleName")} value={form.name} onChange={(name) => set({ name })} />
        <SelectField label={t("currency")} value={form.currency} options={CURRENCIES.map((c) => [c, c] as const)} onChange={(currency) => set({ currency })} />
        <SelectField label={t("rules")} value={form.rules} options={[["eu-561", t("rulesEu")], ["exempt", t("rulesExempt")]]} onChange={(rules) => set({ rules })} />
        {field("fuelEmpty", "fuelEmpty")}
        {field("fuelLoaded", "fuelLoaded")}
        <SelectField<Form["fuelFrom"]> label={t("fuelSource")} value={form.fuelFrom} onChange={(fuelFrom) => set({ fuelFrom })}
          options={[["own", t("fuelOwn")], ...COUNTRIES.map((country) => [country, t("fuelAverage", { country, date: date(fuelDate) })] as const)]} />
        {form.fuelFrom === "own" ? field("fuelPrice", "fuelPrice") : (
          <NumberField label={t("fuelPrice")} value={decimal(dieselFigure(form.fuelFrom, form.currency))} suffix={form.currency} disabled onChange={() => {}} />
        )}
        {PER_KM.map((key) => field(key, `${key}Rate`))}
        {field("driver", "driverRate")}
        <SelectField label={t("ownership")} value={form.ownership} options={[["leased", t("leased")], ["owned", t("owned")]]} onChange={(ownership) => set({ ownership })} />
        {form.ownership === "leased" ? field("lease", "leaseRate") : OWNED.map((key) => field(key, `${key}Rate`))}
        {DAILY.map((key) => field(key, `${key}Rate`))}
      </div>
      <div className="actions">
        <button className="primary" disabled={!form.name.trim() || Object.values(form.numbers).some(isBad)}>{t("save")}</button>
        <button type="button" onClick={() => setForm(null)}>{t("cancel")}</button>
      </div>
    </form>
  );
}
