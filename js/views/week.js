// SEMANA: siete franjas que se oscurecen de lunes a domingo.
// - Pantalla ancha: siete columnas lado a lado, cada una con todo su día.
// - Pantalla angosta: franjas apiladas; un clic abre el día.
// En las dos, una tarea se arrastra a otro día para moverla.

import * as D from "../dates.js";
import * as S from "../store.js";
import { icon } from "../ui.js";
import { dayAgenda } from "./parts.js";

/// Desde aquí caben siete columnas legibles (unos 140 px cada una).
export const wide = matchMedia("(min-width: 1200px)");

export const view = {
  weekStart: D.startOfWeek(),
  open: D.startOfDay(),
};

export function move(weeks) {
  view.weekStart = D.addDays(view.weekStart, 7 * weeks);
  view.open = view.weekStart === D.startOfWeek() ? D.startOfDay() : view.weekStart;
}

export function goToday() {
  view.weekStart = D.startOfWeek();
  view.open = D.startOfDay();
}

export function render(now = Date.now()) {
  const isCurrent = view.weekStart === D.startOfWeek(now);
  const days = Array.from({ length: 7 }, (_, i) => D.addDays(view.weekStart, i));
  const pending = days.reduce((n, day) => n + S.countOn(day, now), 0);
  return `
    <div class="week${wide.matches ? " is-wide" : ""}">
      <header class="view-head week-head" data-cascade="0">
        <div>
          <p class="caption">${D.dayMonth(days[0])} – ${D.dayMonth(days[6])}${pending ? ` <span class="count">${pending}</span>` : ""}</p>
          <h1 class="display view-title">Semana ${D.weekNumber(view.weekStart)}</h1>
        </div>
        <div class="nav-buttons">
          ${isCurrent ? "" : `<button class="text-btn" data-action="week-today">Hoy</button>`}
          <button class="icon-btn" data-action="week-prev" aria-label="Semana anterior" title="Semana anterior (←)">${icon("left")}</button>
          <button class="icon-btn" data-action="week-next" aria-label="Semana siguiente" title="Semana siguiente (→)">${icon("right")}</button>
        </div>
      </header>
      ${wide.matches
        ? `<ol class="week-cols" role="list">${days.map((day, i) => column(day, i, now)).join("")}</ol>`
        : `<ol class="stripes" role="list">${days.map((day, i) => stripe(day, i, now)).join("")}</ol>`}
    </div>`;
}

function column(day, index, now) {
  const isToday = D.isSameDay(day, now);
  const isPast = day < D.startOfDay(now);
  const count = S.countOn(day, now);
  const acceptsDrop = !isPast;
  return `
    <li class="day-col stripe-${index}${isToday ? " is-today" : ""}${isPast ? " is-past" : ""}" data-cascade="${index + 1}"
        ${acceptsDrop ? `data-drop-day="${day}"` : ""} aria-label="${D.longDay(day)}${isToday ? ", hoy" : ""}${count ? `, ${count} pendientes` : ""}">
      <header class="day-col-head">
        <span class="day-col-name">${D.weekdayShort(day)}</span>
        <span class="day-col-num">${D.dayOfMonth(day)}</span>
        <span class="drop-hint" aria-hidden="true">Mover aquí</span>
      </header>
      <div class="day-col-body">${dayAgenda(day, now, { compact: true })}</div>
    </li>`;
}

function stripe(day, index, now) {
  const isOpen = view.open === day;
  const isToday = D.isSameDay(day, now);
  const count = S.countOn(day, now);
  const acceptsDrop = day >= D.startOfDay(now);
  const label = `${D.longDay(day)}${isToday ? ", hoy" : ""}${count ? `, ${count} pendientes` : ""}`;
  return `
    <li class="stripe stripe-${index}${isOpen ? " is-open" : ""}" data-cascade="${index + 1}" ${acceptsDrop ? `data-drop-day="${day}"` : ""}>
      <button class="stripe-head" data-action="week-open" data-day="${day}" aria-expanded="${isOpen}" aria-label="${label}">
        <span class="stripe-name">${D.weekdayLong(day)}${isToday ? `<i class="today-dot" aria-hidden="true"></i>` : ""}<span class="stripe-date">${D.dayOfMonth(day)}</span></span>
        <span class="stripe-end">
          ${!isOpen && count ? `<span class="pending-dots" aria-hidden="true">${"<i></i>".repeat(Math.min(count, 4))}${count > 4 ? "+" : ""}</span>` : ""}
          <span class="drop-hint" aria-hidden="true">Mover aquí</span>
        </span>
      </button>
      ${isOpen ? `<div class="stripe-body"><p class="sub">${D.longDay(day)}</p>${dayAgenda(day, now)}</div>` : ""}
    </li>`;
}
