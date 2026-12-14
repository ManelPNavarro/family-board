import React, { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { CalendarDays, CarFront, Dumbbell, House, Lightbulb, ListChecks, Menu, ShoppingBasket, Utensils, X } from 'lucide-react';
import { dayKey, timeZone } from '../shared/dates.js';
import { syncGroceryChecks } from './grocery-cache.js';
import { getMenuOrder, recordMenuVisit, saveMenuOrder } from './menu-order.js';
import { watchRefresh } from './refresh.js';
import './styles.css';

const sections = {
  avui: lazy(() => import('./today.jsx').then(({ Today }) => ({ default: Today }))),
  calendari: lazy(() => import('./agenda.jsx').then(({ Agenda }) => ({ default: Agenda }))),
  compra: lazy(() => import('./groceries.jsx').then(({ GroceryList }) => ({ default: GroceryList }))),
  tasques: lazy(() => import('./tasks.jsx').then(({ Tasks }) => ({ default: Tasks }))),
  menu: lazy(() => import('./meals.jsx').then(({ Meals }) => ({ default: Meals }))),
  casa: lazy(() => import('./home-controls.jsx').then(({ HomeControls }) => ({ default: HomeControls }))),
  cotxe: lazy(() => import('./car.jsx').then(({ CarUsagePage }) => ({ default: CarUsagePage }))),
  entrenaments: lazy(() => import('./workouts.jsx').then(({ Workouts }) => ({ default: Workouts }))),
};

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
const adaptivePages = pages.slice(1);
const defaultMenuOrder = adaptivePages.map(({ id }) => id);
const pagesById = new Map(adaptivePages.map((entry) => [entry.id, entry]));

function pageFromHash(hash) {
  const name = hash.slice(1);
  const id = name === 'home' ? 'avui' : name === 'calendario' ? 'calendari' : name;
  return pages.some((page) => page.id === id) ? id : null;
}

function currentPage() {
  return pageFromHash(window.location.hash) ?? 'avui';
}

// An open tab may still reference a section from the previous deployment.
class SectionBoundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="dashboard-update">
        <p role="status">No s’ha pogut obrir aquesta secció.</p>
        <button type="button" onClick={this.props.reload}>Torna a carregar</button>
      </div>
    );
  }
}

function App() {
  const [now, setNow] = useState(() => new Date());
  const today = dayKey(now);
  const [page, setPage] = useState(currentPage);
  const currentSection = useRef(page);
  const [menu, setMenu] = useState(() => ({ day: today, order: getMenuOrder(defaultMenuOrder, today) }));
  const navigationPages = [pages[0], ...menu.order.map((id) => pagesById.get(id))];
  const Section = sections[page];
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
    function updateClock() {
      const current = new Date();
      setNow((previous) => Math.floor(previous.getTime() / 60_000) === Math.floor(current.getTime() / 60_000)
        ? previous
        : current);
    }

    return watchRefresh(updateClock, 15_000);
  }, []);

  useEffect(() => watchRefresh(() => {
    if (navigator.onLine) void syncGroceryChecks()?.catch(() => {});
  }, 15_000, 1_500), []);

  useEffect(() => {
    saveMenuOrder(menu.order, menu.day);
    const refreshMenu = () => {
      if (document.visibilityState === 'hidden') return;
      const day = dayKey(new Date());
      if (day !== menu.day) setMenu({ day, order: getMenuOrder(defaultMenuOrder, day) });
    };
    document.addEventListener('visibilitychange', refreshMenu);
    window.addEventListener('pageshow', refreshMenu);
    return () => {
      document.removeEventListener('visibilitychange', refreshMenu);
      window.removeEventListener('pageshow', refreshMenu);
    };
  }, [menu]);

  useEffect(() => {
    const handleHash = () => {
      const next = currentPage();
      if (next === currentSection.current) return;
      currentSection.current = next;
      if (next !== 'avui') recordMenuVisit(next, dayKey(new Date()));
      setPage(next);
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
          setStatus({ label: 'La sessió ha caducat.', sessionExpired: true });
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
    const stop = watchRefresh(loadStatus, 60_000, 1_500);
    return () => {
      controller?.abort();
      stop();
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
          {navigationPages.map(({ id, label, icon: Icon }) => (
            <a key={id} href={`#${id}`}
              aria-current={page === id ? 'page' : undefined} onClick={() => setMobileMenuOpen(false)}>
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
            </a>
          ))}
        </nav>
      </header>

      <main className={page === 'avui' ? 'dashboard-main dashboard-today' : 'dashboard-main'}>
        {status.update && (
          <div className="dashboard-update">
            <p role="status">Hi ha una versió nova.</p>
            <button type="button" onClick={reloadPage}>Actualitza</button>
          </div>
        )}
        {status.sessionExpired && (
          <div className="dashboard-update">
            <p role="status">{status.label}</p>
            <button type="button" onClick={reloadPage}>Renova la sessió</button>
          </div>
        )}
        {page === 'avui' && (
          <header className="today-heading">
            <h1>Avui</h1>
            <time dateTime={today} className="today-date calendar-date">{date.format(now)}</time>
            <time dateTime={now.toISOString()} className="today-clock">{clock.format(now)}</time>
          </header>
        )}
        {page === 'calendari' && (
          <header className="dashboard-heading">
            <div>
              <time dateTime={today} className="dashboard-date calendar-date">{date.format(now)}</time>
              <h1>Calendari</h1>
            </div>
            <time dateTime={now.toISOString()} className="dashboard-clock">{clock.format(now)}</time>
          </header>
        )}
        <SectionBoundary key={page} reload={reloadPage}>
          <Suspense fallback={<p className="agenda-message" role="status">S’està carregant…</p>}>
            <Section today={today} week={page === 'calendari'} />
          </Suspense>
        </SectionBoundary>

        <footer className="dashboard-footer">
          {!status.sessionExpired && (
            <span role="status">{status.label}{status.commit && <> · <code>{status.commit}</code></>}</span>
          )}
        </footer>
      </main>
    </div>
  );
}

const entryURL = new URL(window.location.href);
if (document.documentElement.hasAttribute('data-offline')) {
  entryURL.hash = 'compra';
  window.history.replaceState(window.history.state, '', entryURL);
} else if (entryURL.searchParams.get('legacy') === 'compra') {
  entryURL.searchParams.delete('legacy');
  entryURL.hash = pageFromHash(entryURL.hash) ?? 'compra';
  window.history.replaceState(window.history.state, '', entryURL);
}

createRoot(document.getElementById('root')).render(<App />);
