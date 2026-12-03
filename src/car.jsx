import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CarFront, Check, ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import { carDateLabel, carUsage } from '../shared/car.js';
import { mondayOf, shiftDate } from '../shared/dates.js';
import { api } from './api.js';

const path = '/api/car';
const monthName = new Intl.DateTimeFormat('ca-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdays = ['Dl', 'Dt', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg'];

function changeMonth(month, offset) {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year, index - 1 + offset, 1)).toISOString().slice(0, 7);
}

export function useCarUsage(today) {
  const [dates, setDates] = useState(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(null);
  const request = useRef(null);
  const saving = useRef(false);

  async function refresh() {
    if (saving.current || request.current || document.visibilityState === 'hidden') return;
    const controller = new AbortController();
    request.current = controller;
    try {
      const data = await api(path, { signal: controller.signal });
      if (!controller.signal.aborted) {
        setDates(data.dates);
        setError((previous) => previous === 'save' ? previous : '');
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure.message === 'session' ? 'session' : 'load');
    } finally {
      if (request.current === controller) request.current = null;
    }
  }

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(refresh, 60_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      request.current?.abort();
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  async function toggle(date, used) {
    if (saving.current) return;
    saving.current = true;
    request.current?.abort();
    request.current = null;
    setPending(date);
    setError('');
    try {
      await api(`${path}/${date}`, { method: used ? 'DELETE' : 'PUT' });
      setDates((previous) => used ? previous.filter((item) => item !== date) : [...new Set([...previous, date])]);
    } catch (failure) {
      setError(failure.message === 'session' ? 'session' : 'save');
    } finally {
      saving.current = false;
      setPending(null);
      void refresh();
    }
  }

  return { dates, error, pending, toggle, usage: dates && carUsage(dates, today) };
}

const errors = {
  session: 'Actualitza la pàgina per renovar la sessió.',
  load: 'No s’ha pogut carregar el registre del cotxe.',
  save: 'No s’ha pogut desar el dia. Torna-ho a provar.',
};

function CarDeadline({ model }) {
  const { usage, error } = model;
  if (!usage || error === 'load' || error === 'session') return null;

  const { daysLeft, due } = usage;
  return (
    <p className="car-deadline">
      {daysLeft < 0 ? 'Data límit vençuda el ' : 'Data límit el '}
      <time dateTime={due}>{carDateLabel(due)}</time>.
    </p>
  );
}

function CarUsageSummary({ model, showDeadline = false }) {
  const { dates, error, usage } = model;
  if (error === 'load' || error === 'session') return <p className="agenda-message">{errors[error]}</p>;
  if (!dates) return <p className="agenda-message">S’està carregant el registre…</p>;
  if (!usage) return <p className="agenda-message">Encara no s’ha registrat cap dia d’ús.</p>;

  const { days, daysLeft } = usage;
  const tone = daysLeft <= 5 ? 'red' : daysLeft <= 10 ? 'yellow' : 'green';
  let countdown = `Falten ${daysLeft} dies per agafar el cotxe`;
  if (daysLeft === 1) countdown = 'Falta 1 dia per agafar el cotxe';
  if (daysLeft === 0) countdown = 'Avui toca agafar el cotxe';
  if (daysLeft < 0) {
    const overdue = -daysLeft;
    countdown = `Termini vençut fa ${overdue} ${overdue === 1 ? 'dia' : 'dies'}`;
  }

  return (
    <div className="car-usage-summary">
      <strong className="car-countdown" data-tone={tone}>{countdown}</strong>
      {showDeadline && <CarDeadline model={model} />}
      {days === 0 && <p>Has agafat el cotxe avui.</p>}
    </div>
  );
}

export function CarOverview({ model }) {
  return (
    <section className="card car-overview" aria-labelledby="car-overview-title">
      <header className="card-header">
        <span className="dashboard-card-icon"><CarFront size={21} aria-hidden="true" /></span>
        <h2 id="car-overview-title">Cotxe</h2>
        <a className="agenda-link" href="#cotxe">Veure el calendari <ArrowRight size={16} aria-hidden="true" /></a>
      </header>
      <CarUsageSummary model={model} showDeadline />
    </section>
  );
}

export function CarUsagePage({ today, model }) {
  const [month, setMonth] = useState(today.slice(0, 7));
  const { dates, error, pending, toggle, usage } = model;
  const due = usage?.due;
  const todayMonth = today.slice(0, 7);
  const dueMonth = due?.slice(0, 7);
  const lastMonth = dueMonth > todayMonth ? dueMonth : todayMonth;
  const usedDays = new Set(dates);
  const firstDay = `${month}-01`;
  const nextMonth = changeMonth(month, 1);
  const firstCell = mondayOf(firstDay);
  const cells = [];
  for (let date = firstCell; date < `${nextMonth}-01`; date = shiftDate(date, 1)) cells.push(date);

  return (
    <section aria-labelledby="car-title">
      <header className="dashboard-heading grocery-heading"><h1 id="car-title">Cotxe</h1></header>
      <section className="card car-calendar" aria-labelledby="car-calendar-month">
        <CarUsageSummary model={model} />
        <div className="car-month-controls">
          <button type="button" aria-label="Mes anterior" onClick={() => setMonth(changeMonth(month, -1))}>
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <h2 id="car-calendar-month" aria-live="polite">{monthName.format(new Date(`${firstDay}T00:00:00Z`))}</h2>
          <button type="button" aria-label="Mes següent" disabled={month >= lastMonth}
            onClick={() => setMonth(nextMonth)}>
            <ChevronRight size={20} aria-hidden="true" />
          </button>
        </div>
        <div className="car-days" aria-hidden="true">{weekdays.map((day) => <span key={day}>{day}</span>)}</div>
        <ul className="car-days" aria-label="Dies del mes">
          {cells.map((date) => {
            if (date < firstDay) return <li key={date} aria-hidden="true" />;
            const used = usedDays.has(date);
            const isDue = date === due;
            const label = carDateLabel(date);
            return (
              <li key={date}>
                <button type="button" aria-label={isDue ? `${label} · Dia límit per agafar el cotxe` : label}
                  aria-pressed={used} data-due={isDue || undefined} aria-current={date === today ? 'date' : undefined}
                  disabled={date > today || !dates || pending !== null || error === 'session'}
                  onClick={() => void toggle(date, used)}>
                  {Number(date.slice(8))}
                  {used && <Check size={14} aria-hidden="true" />}
                  {isDue && <Flag size={14} aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
        {error === 'save' && <p className="agenda-message" role="status">{errors.save}</p>}
        <footer className="car-calendar-footer">
          <CarDeadline model={model} />
          <p className="car-calendar-guide">Toca un dia per marcar-lo o desmarcar-lo.</p>
          {due && (
            <p className="car-calendar-legend"><Flag size={14} aria-hidden="true" /> Dia límit per agafar el cotxe</p>
          )}
        </footer>
      </section>
    </section>
  );
}
