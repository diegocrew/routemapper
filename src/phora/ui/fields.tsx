import { useId, type ReactNode } from "react";
import { useText } from "./i18n";
import { isBad } from "./parse";

interface NumberFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix?: ReactNode;
  hint?: string;
  placeholder?: string;
  disabled?: boolean;
}

/** Text rather than type="number", which rejects the decimal comma in some browsers and languages. */
export function NumberField({ label, value, onChange, suffix, hint, placeholder, disabled }: NumberFieldProps) {
  const { t } = useText();
  const id = useId();
  const bad = isBad(value);
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <span className="input-row">
        <input id={id} inputMode="decimal" autoComplete="off" value={value} placeholder={placeholder} disabled={disabled}
          aria-invalid={bad} aria-describedby={bad || hint ? `${id}-note` : undefined} onChange={(e) => onChange(e.target.value)} />
        {suffix && <span className="suffix">{suffix}</span>}
      </span>
      {(bad || hint) && <small id={`${id}-note`} className={bad ? "bad" : ""}>{bad ? t("invalidNumber") : hint}</small>}
    </div>
  );
}

export function TextField({ label, value, onChange, list }: { label: string; value: string; onChange: (value: string) => void; list?: string[] }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} maxLength={120} autoComplete="off" list={list ? `${id}-list` : undefined} onChange={(e) => onChange(e.target.value)} />
      {list && <datalist id={`${id}-list`}>{list.map((item) => <option key={item} value={item} />)}</datalist>}
    </div>
  );
}

export function SelectField<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: (readonly [T, string])[]; onChange: (value: T) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </div>
  );
}

export function CheckField({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
