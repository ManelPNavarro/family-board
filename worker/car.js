import { dayKey, validDate } from '../shared/dates.js';

const path = '/api/car';

export async function car(request, db, headers) {
  const url = new URL(request.url);
  const day = url.pathname === path ? null : url.pathname.slice(path.length + 1);
  const { method } = request;
  const reply = (value, status = 200) => method === 'HEAD' || status === 204
    ? new Response(null, { status, headers })
    : Response.json(value, { status, headers });
  const allowed = day === null ? ['GET', 'HEAD'] : ['PUT', 'DELETE'];

  if (!allowed.includes(method)) return new Response(null, {
    status: 405, headers: { ...headers, Allow: allowed.join(', ') },
  });
  if (day !== null) {
    if (!validDate(day) || day > dayKey(new Date())) return reply({ error: 'invalid_date' }, 400);
    if (request.headers.get('Origin') !== url.origin) return reply({ error: 'forbidden' }, 403);
  }

  async function processUsage() {
    if (day === null) {
      const { results } = await db.prepare('SELECT used_on FROM car_usage ORDER BY used_on').all();
      return reply({ dates: results.map(({ used_on }) => used_on) });
    }
    const sql = method === 'PUT'
      ? 'INSERT INTO car_usage (used_on) VALUES (?) ON CONFLICT(used_on) DO NOTHING'
      : 'DELETE FROM car_usage WHERE used_on = ?';
    await db.prepare(sql).bind(day).run();
    return reply(null, 204);
  }

  try {
    try {
      return await processUsage();
    } catch (error) {
      // The deploy token can publish the Worker without D1 admin permissions.
      if (!/no such table: car_usage\b/.test(error.message)) throw error;
      await db.prepare('CREATE TABLE IF NOT EXISTS car_usage (used_on TEXT PRIMARY KEY NOT NULL)').run();
      return await processUsage();
    }
  } catch {
    return reply({ error: 'unavailable' }, 503);
  }
}
