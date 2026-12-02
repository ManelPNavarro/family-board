import { shiftDate } from './dates.js';

const reminderInterval = 15;
const fullDate = new Intl.DateTimeFormat('ca-ES', { dateStyle: 'long', timeZone: 'UTC' });

export function carDateLabel(date) {
  return fullDate.format(new Date(`${date}T00:00:00Z`));
}

export function carUsage(dates, today) {
  const lastUsed = dates.reduce((latest, date) => date <= today && date > latest ? date : latest, '');
  if (!lastUsed) return null;
  const days = (Date.parse(today) - Date.parse(lastUsed)) / 86_400_000;
  return { lastUsed, days, daysLeft: reminderInterval - days, due: shiftDate(lastUsed, reminderInterval) };
}

export function carAlerts(usage) {
  if (!usage || usage.daysLeft > 3) return [];
  return [{
    id: `car:use:${usage.lastUsed}`,
    icon: 'car',
    title: 'Agafa el cotxe',
    detail: usage.daysLeft < 0
      ? `Havies d’agafar el cotxe el ${carDateLabel(usage.due)}.`
      : `Has d’agafar el cotxe el ${carDateLabel(usage.due)}.`,
  }];
}
