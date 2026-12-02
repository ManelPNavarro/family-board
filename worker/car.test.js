import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { carAlerts, carUsage } from '../shared/car.js';
import { car } from './car.js';

test('car usage dates are shared, idempotent and can only be changed from the app', async (t) => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  const db = {
    prepare(sql) {
      const statement = sqlite.prepare(sql);
      return {
        all: () => ({ results: statement.all() }),
        run: () => statement.run(),
        bind: (day) => ({ run: () => statement.run(day) }),
      };
    },
  };
  const origin = 'https://family-board.example';
  const send = (method, day = '', from = origin) => car(new Request(`${origin}/api/car${day ? `/${day}` : ''}`, {
    method, headers: { Origin: from },
  }), db, {});
  const date = '2024-02-29';

  assert.deepEqual(await (await send('GET')).json(), { dates: [] });
  assert.equal((await send('PUT', date, 'https://other.example')).status, 403);
  assert.equal((await send('PUT', '2025-02-29')).status, 400);
  assert.equal((await send('PUT', '9999-12-31')).status, 400);
  assert.equal((await send('PUT', date)).status, 204);
  assert.equal((await send('PUT', date)).status, 204);
  assert.deepEqual(await (await send('GET')).json(), { dates: [date] });
  assert.equal((await send('DELETE', date)).status, 204);
  assert.equal((await send('DELETE', date)).status, 204);
  assert.deepEqual(await (await send('GET')).json(), { dates: [] });
});

test('the car reminder appears three days before the deadline and resets after a drive', () => {
  const dates = ['2026-03-16', '2026-03-10'];
  assert.equal(carUsage([], '2026-03-29'), null);
  assert.deepEqual(carAlerts(carUsage(dates, '2026-03-27')), []);
  const usage = carUsage(dates, '2026-03-28');
  assert.deepEqual(usage, { lastUsed: '2026-03-16', days: 12, daysLeft: 3, due: '2026-03-31' });
  assert.match(carAlerts(usage)[0].detail, /31 de març/);
  assert.equal(carAlerts(carUsage(dates, '2026-03-31'))[0].id, carAlerts(usage)[0].id);
  assert.match(carAlerts(carUsage(dates, '2026-04-01'))[0].detail, /Havies/);
  const afterDrive = carUsage([...dates, '2026-03-29'], '2026-03-29');
  assert.equal(afterDrive.days, 0);
  assert.equal(afterDrive.daysLeft, 15);
  assert.deepEqual(carAlerts(afterDrive), []);
});
