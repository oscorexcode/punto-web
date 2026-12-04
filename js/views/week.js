// SEMANA: siete franjas que se oscurecen de lunes a domingo. Un clic abre el
// día; una tarea se puede arrastrar a otro día para moverla.

import * as D from "../dates.js";
import * as S from "../store.js";
import { icon } from "../ui.js";
import { dayAgenda } from "./parts.js";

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
  return `
    <div class="week">
      <header class="view-head week-head" data-cascade="0">
        <div>
          <h1 class="caption">Semana ${D.weekNumber(view.weekStart)}</h1>
          <p class="sub">${D.dayMonth(days[0])} – ${D.dayMonth(days[6])}</p>
        </div>
        <div class="nav-buttons">
          ${isCurrent ? "" : `<button class="text-btn" data-action="week-today">Hoy</button>`}
          <button class="icon-btn" data-action="week-prev" aria-label="Semana anterior" title="Semana anterior (←)">${icon("left")}</button>
          <button class="icon-btn" data-action="week-next" aria-label="Semana siguiente" title="Semana siguiente (→)">${icon("right")}</button>
        </div>
      </header>
      <ol class="stripes" role="list">
        ${days.map((day, i) => stripe(day, i, now)).join("")}
      </ol>
    </div>`;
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
        <span class="stripe-name">${D.weekdayLong(day)}${isToday ? `<i class="today-dot" aria-hidden="true"></i>` : ""}</span>
        <span class="stripe-end">
          ${!isOpen && count ? `<span class="pending-dots" aria-hidden="true">${"<i></i>".repeat(Math.min(count, 4))}${count > 4 ? "+" : ""}</span>` : ""}
          <span class="drop-hint" aria-hidden="true">Mover aquí</span>
          <span class="stripe-date">${D.dayOfMonth(day)}</span>
        </span>
      </button>
      ${isOpen ? `<div class="stripe-body"><p class="sub">${D.longDay(day)}</p>${dayAgenda(day, now)}</div>` : ""}
    </li>`;
}
