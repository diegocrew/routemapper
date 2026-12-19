import { exchangeRate, type Settings } from "./settings";

interface SettingsPanelProps {
  settings: Settings;
  onChange: (settings: Settings) => void;
}

function Choice<T extends string>({ label, options, value, onSelect }: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onSelect: (value: T) => void;
}) {
  return (
    <div className="settings-row" role="group" aria-label={label}>
      <span>{label}</span>
      <span className="settings-choice">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className={option.value === value ? "on" : ""}
            aria-pressed={option.value === value}
            onClick={() => onSelect(option.value)}
          >
            {option.label}
          </button>
        ))}
      </span>
    </div>
  );
}

export function SettingsPanel({ settings, onChange }: SettingsPanelProps) {
  return (
    <details className="info-section">
      <summary>
        Settings: {settings.currency}, {settings.units}
      </summary>
      <Choice
        label="Currency"
        options={[{ value: "EUR", label: "EUR €" }, { value: "USD", label: "USD $" }]}
        value={settings.currency}
        onSelect={(currency) => onChange({ ...settings, currency })}
      />
      <Choice
        label="Units"
        options={[{ value: "metric", label: "Metric" }, { value: "imperial", label: "Imperial" }]}
        value={settings.units}
        onSelect={(units) => onChange({ ...settings, units })}
      />
      <p className="settings-note">
        €1 = ${exchangeRate.value.toFixed(4)} (ECB, {exchangeRate.observedAt}), checked weekly
      </p>
    </details>
  );
}
