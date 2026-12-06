import { fetchCalendarEvents } from './calendar.js';

const fixturesUrl = 'https://www.fcbarcelona.cat/ca/futbol/primer-equip/calendari';
const sourceTag = { familyBoardSource: 'barca' };
const dayMs = 24 * 60 * 60 * 1000;
const entities = { amp: '&', apos: "'", quot: '"', nbsp: ' ', lt: '<', gt: '>' };

function teamName(markup, side) {
  const name = markup.match(side === 'home'
    ? /fixture-info__name--home">\s*([^<]+)</
    : /fixture-info__name--away">\s*([^<]+)</)?.[1];
  return name?.replace(/&(amp|apos|quot|nbsp|lt|gt|#39);/g, (_, entity) =>
    entity === '#39' ? "'" : entities[entity]).trim();
}

export function barcaFixtures(html, now) {
  const fixtures = new Map();
  const earliest = now.getTime();
  const latest = earliest + 45 * dayMs;
  const rows = [...html.matchAll(/<li class="fixture-result-list__fixture" data-fixture-id="(\d+)">([\s\S]*?)<\/li>/g)];
  if (!rows.length) throw new Error('Official Barça fixtures could not be read');

  for (const [, fixtureId, markup] of rows) {
    // The club omits data-kickoff on matches without a confirmed time.
    const kickoff = Number(markup.match(/\bdata-kickoff="(\d{13})"/)?.[1]);
    if (!(kickoff >= earliest && kickoff <= latest)) continue;
    const home = teamName(markup, 'home');
    const away = teamName(markup, 'away');
    if (!home || !away || (home !== 'FC Barcelona' && away !== 'FC Barcelona')) {
      throw new Error('Official Barça fixture has unexpected teams');
    }

    const opponent = (home === 'FC Barcelona' ? away : home).replace(/ CF$/, '');
    fixtures.set(`familyboardbarca${fixtureId}`, {
      summary: `FCB – ${opponent}`,
      start: { dateTime: new Date(kickoff).toISOString() },
      end: { dateTime: new Date(kickoff + 2 * 60 * 60 * 1000).toISOString() },
    });
  }
  return fixtures;
}

async function existingFixtures(fetchEvents) {
  const search = {
    privateExtendedProperty: 'familyBoardSource=barca',
    fields: 'nextPageToken,items(id,summary,start(dateTime),end(dateTime))',
    maxResults: '250',
  };
  const events = new Map();
  for (let page = 0; page < 8; page += 1) {
    const response = await fetchEvents({ search });
    if (!response.ok) throw new Error(`Barça calendar lookup failed (Google ${response.status})`);
    const { items = [], nextPageToken } = await response.json();
    for (const item of items) events.set(item.id, item);
    if (!nextPageToken) return events;
    search.pageToken = nextPageToken;
  }
  throw new Error('Too many Barça calendar pages');
}

export async function syncBarcaCalendar(env, now = new Date()) {
  if (!env.GOOGLE_CALENDAR_ID || !env.GOOGLE_CALENDAR_SERVICE_ACCOUNT) return { configured: false };

  const response = await fetch(fixturesUrl, { redirect: 'manual', signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`Official Barça calendar unavailable (${response.status})`);
  const fixtures = barcaFixtures(await response.text(), now);
  const result = { configured: true, found: fixtures.size, created: 0, updated: 0 };
  if (!fixtures.size) return result;

  const fetchEvents = await fetchCalendarEvents(env, { write: true });
  const existing = await existingFixtures(fetchEvents);
  for (const [id, fixture] of fixtures) {
    const current = existing.get(id);
    if (current) {
      if (current.summary === fixture.summary &&
          Date.parse(current.start?.dateTime) === Date.parse(fixture.start.dateTime) &&
          Date.parse(current.end?.dateTime) === Date.parse(fixture.end.dateTime)) continue;

      const updated = await fetchEvents({ id, method: 'PATCH', search: { sendUpdates: 'none' }, body: fixture });
      if (!updated.ok) throw new Error(`Barça event update failed (Google ${updated.status})`);
      result.updated += 1;
    } else {
      const inserted = await fetchEvents({
        method: 'POST',
        search: { sendUpdates: 'none' },
        body: { ...fixture, id, extendedProperties: { private: sourceTag }, reminders: { useDefault: false } },
      });
      // Another sync can insert it after our lookup. The next run will reconcile it.
      if (inserted.status === 409) continue;
      if (!inserted.ok) throw new Error(`Barça event creation failed (Google ${inserted.status})`);
      result.created += 1;
    }
  }
  return result;
}
