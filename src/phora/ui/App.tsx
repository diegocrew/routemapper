import { useEffect, useRef, useState } from "react";
import { readBackup, type Backup, type SavedQuote, type Vehicle } from "../data/model";
import { loadAll, put, remove, replaceAll, type StoreName } from "../data/store";
import type { Decision } from "../learn/learn";
import { download } from "./files";
import { useText, type TextKey } from "./i18n";
import { Locate } from "./Locate";
import { EMPTY_LOCATE, type LocateForm } from "./locateForm";
import { Quote } from "./Quote";
import { Trips } from "./Trips";
import { Vehicles } from "./Vehicles";

type Data = Omit<Backup, "app" | "version">;
const NOTHING: Data = { vehicles: [], quotes: [], decisions: [], projects: [] };
const TABS: { id: "quote" | "trips" | "vehicles" | "locate" | "data"; label: TextKey }[] = [
  { id: "quote", label: "tabQuote" }, { id: "trips", label: "tabTrips" }, { id: "vehicles", label: "tabVehicles" },
  { id: "locate", label: "tabLocate" }, { id: "data", label: "tabData" },
];

export function App() {
  const { t } = useText();
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("quote");
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad: boolean } | null>(null);

  useEffect(() => {
    loadAll().then(setData, () => {
      setFailed(true);
      setData(NOTHING);
    });
  }, []);

  /** The screen only changes once the browser has really stored the record. */
  const save = async (store: StoreName, record: { id: string }) => {
    try {
      await put(store, record);
      setFailed(false);
      setData((prev) => prev && { ...prev, [store]: [...(prev[store] as { id: string }[]).filter((r) => r.id !== record.id), record] });
      // Asks the browser not to clear the data when space runs low; it may say no.
      void navigator.storage?.persist?.().catch(() => false);
      return true;
    } catch {
      setFailed(true);
      return false;
    }
  };
  const drop = async (store: StoreName, id: string) => {
    try {
      await remove(store, id);
      setData((prev) => prev && { ...prev, [store]: (prev[store] as { id: string }[]).filter((r) => r.id !== id) });
    } catch {
      setFailed(true);
    }
  };
  const replace = async (next: Data) => {
    await replaceAll(next);
    setData(next);
  };

  // Typing must not wait for the disk, so the project is kept here and written once it settles.
  const [draft, setDraft] = useState<LocateForm | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const changeProject = (form: LocateForm) => {
    setDraft(form);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void save("projects", form), 400);
  };

  if (!data) return null;
  const project = draft ?? data.projects[0] ?? EMPTY_LOCATE;
  const vehicles = data.vehicles.toSorted((a, b) => a.name.localeCompare(b.name));
  const vehiclesView = <Vehicles vehicles={vehicles} onSave={(v: Vehicle) => save("vehicles", v)} onDelete={(id) => void drop("vehicles", id)} />;

  return (
    <>
      <header>
        <h1>PHORA</h1>
        <p>{t("tagline")}</p>
      </header>
      <nav>
        {TABS.map(({ id, label }) => (
          <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => { setNotice(null); setTab(id); }}>{t(label)}</button>
        ))}
      </nav>
      <main>
        {failed && <p className="warn" role="alert">{t("storageError")}</p>}
        {/* Hidden, not removed: a half-typed quote survives a look at another tab. */}
        <div hidden={tab !== "quote"}>
          {vehicles.length === 0 ? vehiclesView : (
            <Quote vehicles={vehicles} quotes={data.quotes} decisions={data.decisions} onSave={(q: SavedQuote) => save("quotes", q)} />
          )}
        </div>
        {tab === "trips" && (
          <Trips quotes={data.quotes} decisions={data.decisions} onSave={(q) => save("quotes", q)} onDelete={(id) => void drop("quotes", id)}
            onDecide={(d: Decision) => void save("decisions", d)} onForget={(id) => void drop("decisions", id)} />
        )}
        {tab === "vehicles" && vehiclesView}
        {tab === "locate" && <Locate form={project} onChange={changeProject} />}
        {tab === "data" && (
          <section>
            <p>{t("dataLocal")}</p>
            <div className="actions">
              <button className="primary" onClick={() => {
                const backup: Backup = { app: "phora", version: 1, ...data, projects: draft ? [draft] : data.projects };
                download(`phora-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup, null, 2), "application/json");
              }}>{t("backup")}</button>
              <label className="button">
                {t("restore")}
                <input type="file" accept=".json,application/json" onChange={async (event) => {
                  const input = event.target;
                  const file = input.files?.[0];
                  if (!file) return;
                  try {
                    const { vehicles, quotes, decisions, projects } = readBackup(await file.text());
                    input.value = "";
                    if (!confirm(t("restoreConfirm"))) return;
                    clearTimeout(timer.current);
                    await replace({ vehicles, quotes, decisions, projects });
                    setDraft(null);
                    setNotice({ text: t("restored"), bad: false });
                  } catch (error) {
                    input.value = "";
                    setNotice({ text: t("restoreFailed", { detail: error instanceof Error ? error.message : String(error) }), bad: true });
                  }
                }} />
              </label>
              <button className="danger" onClick={() => {
                if (!confirm(t("deleteConfirm"))) return;
                clearTimeout(timer.current);
                replace(NOTHING).then(() => setDraft(null), () => setFailed(true));
              }}>{t("deleteAll")}</button>
            </div>
            {notice && <p className={notice.bad ? "warn" : ""} role="status">{notice.text}</p>}
            <p className="muted">{t("sources")}</p>
            <p><a href={import.meta.env.BASE_URL}>{t("toMap")}</a></p>
          </section>
        )}
      </main>
    </>
  );
}
