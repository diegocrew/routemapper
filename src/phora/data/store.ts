/** The browser's own database. Nothing here is sent anywhere; the backup file is the only copy off the device. */
import type { Backup } from "./model";
import { restoreProject } from "../ui/locateForm";

export const STORES = ["vehicles", "quotes", "decisions", "projects"] as const;
export type StoreName = (typeof STORES)[number];

const promised = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
  });

let opening: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  opening ??= (() => {
    const request = indexedDB.open("phora", 1);
    request.onupgradeneeded = () => {
      for (const name of STORES) request.result.createObjectStore(name, { keyPath: "id" });
    };
    return promised(request);
  })().catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

export async function loadAll(): Promise<Omit<Backup, "app" | "version">> {
  const transaction = (await open()).transaction(STORES);
  const [vehicles, quotes, decisions, projects] = await Promise.all(STORES.map((name) => promised(transaction.objectStore(name).getAll())));
  return { vehicles, quotes, decisions, projects: projects.map(restoreProject) };
}

export async function put(name: StoreName, record: { id: string }): Promise<void> {
  const transaction = (await open()).transaction(name, "readwrite");
  transaction.objectStore(name).put(record);
  await finished(transaction);
}

export async function remove(name: StoreName, id: string): Promise<void> {
  const transaction = (await open()).transaction(name, "readwrite");
  transaction.objectStore(name).delete(id);
  await finished(transaction);
}

/** All or nothing: a failure leaves the old data in place. */
export async function replaceAll(data: Omit<Backup, "app" | "version">): Promise<void> {
  const transaction = (await open()).transaction(STORES, "readwrite");
  for (const name of STORES) {
    const store = transaction.objectStore(name);
    store.clear();
    for (const record of data[name]) store.add(record);
  }
  await finished(transaction);
}
