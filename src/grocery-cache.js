import { api } from './api.js';

const storageKey = 'family-board:groceries-offline:v1';
const path = '/api/groceries';
const listeners = new Set();
let snapshot;
let syncing;

function read() {
  try {
    const data = JSON.parse(window.localStorage.getItem(storageKey));
    if (Array.isArray(data?.items) && Array.isArray(data?.checks)) return data;
  } catch {
    // The online list still works when local storage is unavailable.
  }
  return { items: null, checks: [] };
}

export function getGrocerySnapshot() {
  return snapshot ??= read();
}

export function subscribeToGroceries(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function commit(next, mustPersist = false) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    if (mustPersist) return false;
  }
  snapshot = next;
  for (const listener of listeners) listener();
  return true;
}

export function replaceGroceryItems(items) {
  commit({ ...getGrocerySnapshot(), items });
}

export function queueGroceryCheck(id, checked) {
  const current = getGrocerySnapshot();
  const checks = current.checks.filter((change) => change.id !== id);
  checks.push({ id, checked });
  return commit({ ...current, checks }, true);
}

export function syncGroceryChecks() {
  if (!syncing && getGrocerySnapshot().checks.length) {
    syncing = sendChecks().finally(() => { syncing = null; });
  }
  return syncing;
}

async function sendChecks() {
  while (snapshot.checks.length) {
    const change = snapshot.checks[0];
    let item;
    try {
      ({ item } = await api(`${path}/${encodeURIComponent(change.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checked: change.checked }),
        signal: AbortSignal.timeout(5_000),
      }));
    } catch (error) {
      // Another device may already have removed this product.
      if (error.status !== 404) throw error;
    }

    // A newer tap on this item may have arrived while the request was in flight.
    const checks = snapshot.checks.filter((pending) => pending !== change);
    const items = item
      ? snapshot.items.map((entry) => entry.id === change.id ? item : entry)
      : snapshot.items.filter((entry) => entry.id !== change.id);
    commit({ items, checks });
  }
}
