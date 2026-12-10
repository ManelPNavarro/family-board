import { shiftDate } from '../shared/dates.js';

const storageKey = 'family-board:menu-usage';
const historyDays = 30;

function readUsage() {
  try {
    return JSON.parse(window.localStorage.getItem(storageKey)) ?? {};
  } catch {
    return {};
  }
}

function saveUsage(usage) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(usage));
  } catch {
    // Keep the menu usable when browser storage is unavailable.
  }
}

function recentVisits(usage, today) {
  const firstDay = shiftDate(today, -historyDays);
  return Object.fromEntries(Object.entries(usage.visits ?? {})
    .filter(([day, counts]) => day >= firstDay && day <= today && counts && typeof counts === 'object'));
}

export function getMenuOrder(defaultOrder, today) {
  const usage = readUsage();
  const previous = Array.isArray(usage.order) ? usage.order.filter((id) => defaultOrder.includes(id)) : [];
  const order = [...new Set([...previous, ...defaultOrder])];
  if (usage.day === today) return order;

  const scores = new Map(defaultOrder.map((id) => [id, 0]));
  for (const [day, counts] of Object.entries(recentVisits(usage, today))) {
    if (day === today) continue;
    for (const id of defaultOrder) {
      const count = counts[id];
      if (Number.isSafeInteger(count) && count > 0) scores.set(id, scores.get(id) + count);
    }
  }
  return order.sort((a, b) => scores.get(b) - scores.get(a));
}

export function saveMenuOrder(order, today) {
  const usage = readUsage();
  if (usage.day === today) return;
  saveUsage({ day: today, order, visits: recentVisits(usage, today) });
}

export function recordMenuVisit(id, today) {
  const usage = readUsage();
  const visits = recentVisits(usage, today);
  const counts = visits[today] ?? {};
  const count = Number.isSafeInteger(counts[id]) && counts[id] > 0 ? counts[id] : 0;
  visits[today] = { ...counts, [id]: count + 1 };
  saveUsage({ ...usage, visits });
}
