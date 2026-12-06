import assert from 'node:assert/strict';
import test from 'node:test';
import { exportPKCS8, generateKeyPair, jwtVerify } from 'jose';
import { barcaFixtures, syncBarcaCalendar } from './barca.js';

const now = new Date('2026-12-06T12:00:00Z');

function row(id, time, home = 'FC Barcelona', away = 'Valencia CF') {
  return `<li class="fixture-result-list__fixture" data-fixture-id="${id}">
    <div class="fixture-info__time" ${time ? `data-kickoff="${Date.parse(time)}"` : ''}></div>
    <div class="fixture-info__name fixture-info__name--home">${home}</div>
    <div class="fixture-info__name fixture-info__name--away">${away}</div>
  </li>`;
}

test('only prepares future confirmed first-team fixtures and deduplicates the two official layouts', () => {
  const confirmed = row(123, '2026-12-08T20:00:00Z', 'Valencia CF', 'FC Barcelona');
  const fixtures = barcaFixtures(confirmed + confirmed + row(124) + row(125, '2026-12-05T20:00:00Z'), now);
  assert.deepEqual([...fixtures], [['fcbmatch123', {
    summary: 'FCB – Valencia',
    start: { dateTime: '2026-12-08T20:00:00.000Z' },
    end: { dateTime: '2026-12-08T22:00:00.000Z' },
  }]]);
  assert.throws(() => barcaFixtures('<html>Unavailable</html>', now), /could not be read/);
});

test('sync writes only tagged Barça events in the family calendar and updates a rescheduled fixture in place', async (t) => {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true });
  const env = {
    GOOGLE_CALENDAR_ID: 'family@group.calendar.google.com',
    GOOGLE_CALENDAR_SERVICE_ACCOUNT: JSON.stringify({
      client_email: 'family-board@example.invalid',
      private_key: await exportPKCS8(privateKey),
    }),
  };
  let time = '2026-12-08T20:00:00Z';
  let event;
  t.mock.method(globalThis, 'fetch', async (input, options) => {
    const url = new URL(input);
    if (url.hostname === 'www.fcbarcelona.cat') {
      assert.equal(options.headers, undefined);
      return new Response(row(123, time));
    }
    if (url.hostname === 'oauth2.googleapis.com') {
      const { payload } = await jwtVerify(options.body.get('assertion'), publicKey);
      assert.equal(payload.scope, 'https://www.googleapis.com/auth/calendar.events');
      return Response.json({ access_token: 'test-token', expires_in: 3600 });
    }

    assert.equal(url.hostname, 'www.googleapis.com');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    const eventsPath = '/calendar/v3/calendars/family%40group.calendar.google.com/events';
    if (options.method === 'GET') {
      assert.equal(url.pathname, eventsPath);
      assert.equal(url.searchParams.get('privateExtendedProperty'), 'familyBoardSource=barca');
      return Response.json({ items: event ? [event] : [] });
    }

    assert.equal(url.searchParams.get('sendUpdates'), 'none');
    const body = JSON.parse(options.body);
    if (options.method === 'POST') {
      assert.equal(url.pathname, eventsPath);
      assert.equal(body.id, 'fcbmatch123');
      assert.match(body.id, /^[0-9a-v]{5,1024}$/);
      assert.deepEqual(body.extendedProperties.private, { familyBoardSource: 'barca' });
      assert.deepEqual(body.reminders, { useDefault: false });
    } else {
      assert.equal(options.method, 'PATCH');
      assert.equal(url.pathname, `${eventsPath}/${event.id}`);
      assert.equal(body.id, undefined);
    }
    event = { ...event, ...body };
    return Response.json(event);
  });

  assert.deepEqual(await syncBarcaCalendar(env, now), { configured: true, found: 1, created: 1, updated: 0 });
  assert.deepEqual(await syncBarcaCalendar(env, now), { configured: true, found: 1, created: 0, updated: 0 });
  time = '2026-12-09T17:30:00Z';
  assert.deepEqual(await syncBarcaCalendar(env, now), { configured: true, found: 1, created: 0, updated: 1 });
  assert.equal(event.start.dateTime, '2026-12-09T17:30:00.000Z');
});
