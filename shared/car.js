import { shiftDate } from './dates.js';

const fullDate = new Intl.DateTimeFormat('ca-ES', { dateStyle: 'long', timeZone: 'UTC' });

export function carDateLabel(date) {
  return fullDate.format(new Date(`${date}T00:00:00Z`));
}

export function carUsage(dates, today) {
  const lastUsed = dates.reduce((latest, date) => date <= today && date > latest ? date : latest, '');
  if (!lastUsed) return null;
  const days = (Date.parse(today) - Date.parse(lastUsed)) / 86_400_000;
  return { lastUsed, days, due: shiftDate(lastUsed, 15) };
}

export function carAlerts(usage) {
  if (!usage || usage.days < 13) return [];
  return [{
    id: `car:use:${usage.lastUsed}`,
    icon: 'car',
    title: 'Agafa el cotxe',
    detail: usage.days > 15
      ? `Havies d’agafar el cotxe el ${carDateLabel(usage.due)}.`
      : `Has d’agafar el cotxe el ${carDateLabel(usage.due)}.`,
  }];
}
