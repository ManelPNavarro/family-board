import { createRemoteJWKSet, jwtVerify } from 'jose';
import { syncBarcaCalendar } from './barca.js';
import { getFamilyCalendar } from './calendar.js';
import { car } from './car.js';
import { groceries } from './groceries.js';
import { homeLight } from './home-light.js';
import { meals } from './meals.js';
import { roborockStatus } from './roborock.js';
import { tasks } from './tasks.js';
import { getWeather } from './weather.js';
import { workouts } from './workouts.js';

let accessKeys;
let keysIssuer;

async function verifyAccess(request, env) {
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token || !env.ACCESS_ISSUER || !env.ACCESS_AUD) return false;

  try {
    if (keysIssuer !== env.ACCESS_ISSUER) {
      accessKeys = createRemoteJWKSet(
        new URL('/cdn-cgi/access/certs', env.ACCESS_ISSUER),
      );
      keysIssuer = env.ACCESS_ISSUER;
    }

    await jwtVerify(token, accessKeys, {
      issuer: env.ACCESS_ISSUER,
      audience: env.ACCESS_AUD,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'sub'],
    });
    return true;
  } catch {
    return false;
  }
}

export default {
  async scheduled(_event, env) {
    const result = await syncBarcaCalendar(env);
    console.info('Barça calendar sync', result);
  },

  async fetch(request, env) {
    const headers = {
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    };

    if (!await verifyAccess(request, env)) {
      return new Response('Accés restringit', { status: 403, headers });
    }

    const { pathname, searchParams } = new URL(request.url);
    if (pathname === '/api/car' || pathname.startsWith('/api/car/')) {
      return car(request, env.DB, headers);
    }
    if (pathname === '/api/groceries' || pathname.startsWith('/api/groceries/')) {
      return groceries(request, env.DB, headers);
    }
    if (pathname === '/api/tasks' || pathname.startsWith('/api/tasks/')) {
      return tasks(request, env.DB, headers);
    }
    if (pathname === '/api/meals') return meals(request, env.DB, headers);
    if (pathname === '/api/workouts') return workouts(request, env.DB, headers);
    if (pathname === '/api/home/light' || pathname === '/api/home/light/scenes') {
      return homeLight(request, env.TUYA_LIGHT, headers);
    }

    if (pathname === '/api/home/roborock' || pathname === '/api/home/roborock/clean') {
      return roborockStatus(request, env.ROBOROCK_SESSION, headers);
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, {
        status: 405,
        headers: { ...headers, Allow: 'GET, HEAD' },
      });
    }

    if (pathname === '/compra' || pathname === '/compra/' || pathname === '/compra/index.html') {
      searchParams.set('legacy', 'compra');
      // Leaving the fragment out lets the browser carry it across the redirect.
      return new Response(null, { status: 302, headers: { ...headers, Location: `/?${searchParams}` } });
    }

    if (pathname === '/api/status') {
      let database = 'unavailable';
      try {
        const result = await env.DB.prepare('SELECT 1 AS ok').first('ok');
        if (result === 1) database = 'ready';
      } catch {
        // Keep infrastructure details out of the response.
      }
      const status = database === 'ready' ? 200 : 503;
      if (request.method === 'HEAD') return new Response(null, { status, headers });
      return Response.json({ commit: env.COMMIT_SHA, database }, { status, headers });
    }

    if (pathname === '/api/calendar') {
      const json = (data, status) => request.method === 'HEAD'
        ? new Response(null, { status, headers })
        : Response.json(data, { status, headers });
      if (!env.GOOGLE_CALENDAR_ID || !env.GOOGLE_CALENDAR_SERVICE_ACCOUNT) {
        return json({ error: 'not_configured' }, 503);
      }
      try {
        return json(await getFamilyCalendar(env), 200);
      } catch {
        return json({ error: 'unavailable' }, 502);
      }
    }

    if (pathname === '/api/weather') {
      const json = (data, status) => request.method === 'HEAD'
        ? new Response(null, { status, headers })
        : Response.json(data, { status, headers });
      if (!env.WEATHER_LOCATION) return json({ error: 'not_configured' }, 503);
      try {
        return json(await getWeather(env.WEATHER_LOCATION), 200);
      } catch {
        return json({ error: 'unavailable' }, 502);
      }
    }

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return new Response(null, { status: 404, headers });
    }

    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    for (const [name, value] of Object.entries(headers)) {
      response.headers.set(name, value);
    }
    if ((response.status === 200 || response.status === 304) && /^\/assets\/[^/]+-[\w-]{8}\.(?:css|js)$/.test(pathname)) {
      response.headers.set('Cache-Control', 'private, max-age=31536000, immutable');
    }
    return response;
  },
};
