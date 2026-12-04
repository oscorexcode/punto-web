// MES: calendario de puntos. Días pasados rellenos, hoy con anillo, futuros en
// gris. Al elegir un día se ve su agenda al lado (ancha) o abajo; bajo el
// calendario, el año en 52 puntos.

import * as D from "../dates.js";
import * as S from "../store.js";
import { icon, progressDots } from "../ui.js";
import { dayAgenda } from "./parts.js";

export const view = {
  monthStart: D.startOfMonth(),
  selected: D.startOfDay(),
};

export function move(months) {
  view.monthStart = D.addMonths(view.monthStart, months);
  view.selected = view.monthStart === D.startOfMonth() ? D.startOfDay() : view.monthStart;
}

export function goToday() {
  view.monthStart = D.startOfMonth();
  view.selected = D.startOfDay();
}

export function render(now = Date.now()) {
  const isCurrent = view.monthStart === D.startOfMonth(now);
  const lead = (new Date(view.monthStart).getDay() + 6) % 7;
  const total = D.daysInMonth(view.monthStart);
  const cells = [...Array(lead).fill(null), ...Array.from({ length: total }, (_, i) => D.addDays(view.monthStart, i))];
  while (cells.length % 7) cells.push(null);
  const today = D.startOfDay(now);
  const week = D.weekNumber(now);
  const m = new Date(now).getMonth();
  const lit = m === 0 && week > 50 ? 0 : m === 11 && week === 1 ? 52 : Math.min(week, 52);
  const title = view.selected === today ? "Hoy" : D.longDay(view.selected);

  return `
    <div class="month">
      <header class="view-head month-head" data-cascade="0">
        <div>
          <p class="caption">Mes · ${D.year(view.monthStart)}</p>
          <h1 class="display view-title">${D.month(view.monthStart)}</h1>
        </div>
        <div class="nav-buttons">
          ${isCurrent ? "" : `<button class="text-btn" data-action="month-today">Hoy</button>`}
          <button class="icon-btn" data-action="month-prev" aria-label="Mes anterior" title="Mes anterior (←)">${icon("left")}</button>
          <button class="icon-btn" data-action="month-next" aria-label="Mes siguiente" title="Mes siguiente (→)">${icon("right")}</button>
        </div>
      </header>

      <div class="month-cal">
        <div class="dot-grid" role="group" aria-label="${D.month(view.monthStart)} ${D.year(view.monthStart)}">
          <div class="dot-row weekdays" data-cascade="1">
            ${D.weekdayInitials.map((l) => `<span aria-hidden="true">${l}</span>`).join("")}
          </div>
          ${chunk(cells, 7).map((row, r) => `
          <div class="dot-row" data-cascade="${2 + r}">
            ${row.map((day) => cell(day, today)).join("")}
          </div>`).join("")}
        </div>

        <div class="year-dots" data-cascade="8">
          ${progressDots({ title: "Año", total: 52, filled: lit, columns: 13, percent: Math.round(D.yearProgress(now) * 100), detail: `Semana ${week}`, size: "sm" })}
        </div>
      </div>

      <section class="month-day panel" data-cascade="9" aria-labelledby="h-month-day">
        <h2 class="caption" id="h-month-day">${title}</h2>
        ${dayAgenda(view.selected, now)}
      </section>
    </div>`;
}

function cell(day, today) {
  if (day == null) return `<span class="day-dot is-blank" aria-hidden="true"></span>`;
  const state = day === today ? "today" : day < today ? "past" : "future";
  const count = S.countOn(day);
  const selected = view.selected === day;
  return `
    <span>
      <button class="day-dot is-${state}${selected ? " is-selected" : ""}${count ? " has-items" : ""}"
              data-action="month-select" data-day="${day}" aria-pressed="${selected}"
              aria-label="${D.longDay(day)}${count ? `, ${count} pendientes` : ""}">${D.dayOfMonth(day)}</button>
    </span>`;
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}
