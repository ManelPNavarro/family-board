import React from 'react';
import { carAlerts } from '../shared/car.js';
import { Agenda } from './agenda.jsx';
import { Alerts } from './alerts.jsx';
import { CarOverview, useCarUsage } from './car.jsx';
import { HomeOverview } from './home-controls.jsx';
import { TodayMenu } from './meals.jsx';
import { TaskOverview } from './tasks.jsx';
import { Weather, useWeather } from './weather.jsx';
import { weatherAlerts } from './weather-alerts.js';

export function Today({ today }) {
  const weather = useWeather(today);
  const car = useCarUsage(today);
  const reminders = car.error === 'load' || car.error === 'session' ? [] : carAlerts(car.usage);

  return (
    <>
      <div className="dashboard-content">
        <Weather weather={weather} today={today} />
        <Agenda today={today} />
      </div>
      <TodayMenu today={today} />
      <TaskOverview today={today} />
      <CarOverview model={car} />
      <HomeOverview />
      <Alerts alerts={[...weatherAlerts(weather, today), ...reminders]} />
    </>
  );
}
