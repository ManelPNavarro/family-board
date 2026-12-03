import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarDays, CarFront, Dumbbell, House, Lightbulb, ListChecks, Menu, RefreshCw, ShoppingBasket, Utensils, X } from 'lucide-react';
import { carAlerts } from '../shared/car.js';
import { dayKey, timeZone } from '../shared/dates.js';
import { Agenda } from './agenda.jsx';
import { Alerts } from './alerts.jsx';
import { CarOverview, CarUsagePage, useCarUsage } from './car.jsx';
import { GroceryList } from './groceries.jsx';
import { HomeControls, HomeOverview } from './home-controls.jsx';
import { Meals, TodayMenu } from './meals.jsx';
import { Tasks, TaskOverview } from './tasks.jsx';
import { Weather, useWeather } from './weather.jsx';
import { Workouts } from './workouts.jsx';
import { weatherAlerts } from './weather-alerts.js';
import './styles.css';

const clock = new Intl.DateTimeFormat('ca-ES', {
  timeZone,
  hour: '2-digit',
  minute: '2-digit',
});
const date = new Intl.DateTimeFormat('ca-ES', {
  timeZone,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

const pages = [
  { id: 'avui', label: 'Avui', icon: House },
  { id: 'calendari', label: 'Calendari', icon: CalendarDays },
  { id: 'compra', label: 'Compra', icon: ShoppingBasket },
  { id: 'tasques', label: 'Tasques', icon: ListChecks },
  { id: 'menu', label: 'Menú', icon: Utensils },
  { id: 'casa', label: 'Casa', icon: Lightbulb },
  { id: 'cotxe', label: 'Cotxe', icon: CarFront },
  { id: 'entrenaments', label: 'Entrenaments', icon: Dumbbell },
];
const navigationPreference = 'family-board:hide-navigation';

function pageFromHash(hash) {
  const name = hash.slice(1);
  const id = name === 'home' ? 'avui' : name === 'calendario' ? 'calendari' : name;
  return pages.some((page) => page.id === id) ? id : null;
}

function currentPage() {
  return pageFromHash(window.location.hash) ?? 'avui';
}

function FamilyBoard() {
  const [now, setNow] = useState(() => new Date());
  const today = dayKey(now);
  const weather = useWeather(today);
  const car = useCarUsage(today);
  const reminders = car.error === 'load' || car.error === 'session' ? [] : carAlerts(car.usage);

  useEffect(() => {
    const updateClock = () => setNow(new Date());
    const interval = window.setInterval(updateClock, 15_000);
    document.addEventListener('visibilitychange', updateClock);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', updateClock);
    };
  }, []);

  return (
    <>
      <App now={now} today={today} weather={weather} car={car} />
      <Alerts alerts={[...weatherAlerts(weather, today), ...reminders]} />
    </>
  );
}

function App({ now, today, weather, car }) {
  const [page, setPage] = useState(currentPage);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuButton = useRef(null);
  const [status, setStatus] = useState({ label: 'S’està comprovant la versió' });
  const [navigationHidden, setNavigationHidden] = useState(() => {
    try {
      return window.localStorage.getItem(navigationPreference) === 'true';
    } catch {
      return false;
    }
  });

  function toggleNavigation() {
    const hidden = !navigationHidden;
    setNavigationHidden(hidden);
    try {
      window.localStorage.setItem(navigationPreference, String(hidden));
    } catch {
      // The menu can still be toggled when storage is unavailable.
    }
  }

  function reloadPage() {
    if (!status.update) {
      window.location.reload();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.set('v', status.update.slice(0, 12));
    window.location.replace(url);
  }

  useEffect(() => {
    const handleHash = () => {
      setPage(currentPage());
      setMobileMenuOpen(false);
    };
    window.addEventListener('hashchange', handleHash);
    return () => window.removeEventListener('hashchange', handleHash);
  }, []);

  useEffect(() => {
    if (import.meta.env.DEV) {
      setStatus({ label: 'Vista local' });
      return;
    }

    let controller;
    async function loadStatus() {
      if (controller || document.visibilityState === 'hidden') return;
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch('/api/status', {
          cache: 'no-store',
          redirect: 'manual',
          signal: request.signal,
        });
        if (request.signal.aborted) return;
        if (response.type === 'opaqueredirect' || response.status === 401 || response.status === 403) {
          setStatus({ label: 'Actualitza la pàgina per renovar la sessió' });
          return;
        }
        if (!response.ok && response.status !== 503) throw new Error();
        const { commit, database } = await response.json();
        if (request.signal.aborted) return;
        setStatus({
          label: database === 'ready' ? 'D1 connectat' : 'D1 no disponible',
          commit: (__BUILD_COMMIT__ || commit)?.slice(0, 7),
          update: __BUILD_COMMIT__ && /^[0-9a-f]{40}$/.test(commit ?? '') && commit !== __BUILD_COMMIT__ ? commit : null,
        });
      } catch {
        if (!request.signal.aborted) {
          setStatus((previous) => ({ ...previous, label: 'Versió no disponible' }));
        }
      } finally {
        if (controller === request) controller = null;
      }
    }
    void loadStatus();
    const interval = window.setInterval(loadStatus, 60_000);
    document.addEventListener('visibilitychange', loadStatus);
    window.addEventListener('pageshow', loadStatus);
    window.addEventListener('focus', loadStatus);
    return () => {
      controller?.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', loadStatus);
      window.removeEventListener('pageshow', loadStatus);
      window.removeEventListener('focus', loadStatus);
    };
  }, []);

  const navigationLabel = navigationHidden ? 'Mostra el menú' : 'Amaga el menú';

  return (
    <div className={navigationHidden ? 'dashboard dashboard-navigation-hidden' : 'dashboard'}>
      <header className="dashboard-navigation" data-mobile-menu-open={mobileMenuOpen || undefined}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && mobileMenuOpen) {
            setMobileMenuOpen(false);
            mobileMenuButton.current?.focus();
          }
        }}>
        <div className="dashboard-navigation-top">
          <button
            type="button"
            className="dashboard-navigation-toggle"
            aria-label={navigationLabel}
            aria-expanded={!navigationHidden}
            aria-controls="dashboard-links"
            title={navigationLabel}
            onClick={toggleNavigation}
          >
            <Menu size={22} aria-hidden="true" />
          </button>
          <a className="brand" href="#avui" onClick={() => setMobileMenuOpen(false)}>
            <span className="brand-icon"><House size={20} aria-hidden="true" /></span>
            Family Board
          </a>
          <button ref={mobileMenuButton} type="button" className="dashboard-mobile-toggle"
            aria-label={mobileMenuOpen ? 'Tanca el menú' : 'Obre el menú'}
            aria-expanded={mobileMenuOpen} aria-controls="dashboard-links"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
            {mobileMenuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
        </div>
        <nav className="dashboard-links" id="dashboard-links" aria-label="Seccions">
          {pages.map(({ id, label, icon: Icon }) => (
            <a key={id} href={`#${id}`}
              aria-current={page === id ? 'page' : undefined} onClick={() => setMobileMenuOpen(false)}>
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
            </a>
          ))}
          <button type="button" className="dashboard-reload" onClick={reloadPage}
            aria-label="Recarrega la pàgina" title="Recarrega la pàgina">
            <RefreshCw size={19} aria-hidden="true" />
          </button>
        </nav>
      </header>

      <main className={page === 'avui' ? 'dashboard-main dashboard-today' : 'dashboard-main'}>
        {status.update && (
          <div className="dashboard-update">
            <p role="status">Hi ha una versió nova.</p>
            <button type="button" onClick={reloadPage}>Actualitza</button>
          </div>
        )}
        {page === 'compra' && <GroceryList />}
        {page === 'tasques' && <Tasks today={today} />}
        {page === 'menu' && <Meals today={today} />}
        {page === 'entrenaments' && <Workouts />}
        {page === 'casa' && <HomeControls today={today} />}
        {page === 'cotxe' && <CarUsagePage today={today} model={car} />}
        {(page === 'avui' || page === 'calendari') && (
          <>
            {page === 'avui' ? (
              <header className="today-heading">
                <h1>Avui</h1>
                <time dateTime={today} className="today-date calendar-date">{date.format(now)}</time>
                <time dateTime={now.toISOString()} className="today-clock">{clock.format(now)}</time>
              </header>
            ) : (
              <header className="dashboard-heading">
                <div>
                  <time dateTime={today} className="dashboard-date calendar-date">{date.format(now)}</time>
                  <h1>Calendari</h1>
                </div>
                <time dateTime={now.toISOString()} className="dashboard-clock">{clock.format(now)}</time>
              </header>
            )}
            <div className="dashboard-content">
              {page === 'avui' && <Weather weather={weather} today={today} />}
              <Agenda today={today} week={page === 'calendari'} />
            </div>
            {page === 'avui' && <>
              <TodayMenu today={today} />
              <TaskOverview today={today} />
              <CarOverview model={car} />
              <HomeOverview />
            </>}
          </>
        )}

        <footer className="dashboard-footer">
          <span role="status">{status.label}{status.commit && <> · <code>{status.commit}</code></>}</span>
        </footer>
      </main>
    </div>
  );
}

const entryURL = new URL(window.location.href);
if (entryURL.searchParams.get('legacy') === 'compra') {
  entryURL.searchParams.delete('legacy');
  entryURL.hash = pageFromHash(entryURL.hash) ?? 'compra';
  window.history.replaceState(window.history.state, '', entryURL);
}

createRoot(document.getElementById('root')).render(<FamilyBoard />);
