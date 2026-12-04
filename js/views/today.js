// HOY: saludo, fecha gigante, avance del día y próxima junta; luego agenda y
// tareas; al lado, la semana, los proyectos activos y lo que no tiene fecha.
// Ancha: tres columnas (fecha fija · lo de hoy · resumen).

import * as D from "../dates.js";
import * as S from "../store.js";
import { esc, icon, progressDots } from "../ui.js";
import { addField, dueRow, eventRow, projectRow, taskList, videoName } from "./parts.js";

export function render(now = Date.now()) {
  const events = S.eventsOn(now);
  const dues = S.dueProjects(now);
  const tasks = S.tasksOn(now, now);
  const next = S.nextEvent(now);
  const active = S.pickableProjects().filter(S.isActiveProject);
  const pending = tasks.filter((t) => !t.isDone).length;
  const inbox = S.inbox();

  return `
    <div class="today">
      <header class="today-hero">
        <div class="greeting" data-cascade="0">
          <div class="hello-row">
            <h1 class="hello">Hello</h1>
            <button class="icon-btn only-compact" data-action="search" aria-label="Buscar">${icon("search")}</button>
          </div>
          <div class="who-row">
            <span class="who"><i class="status-dot${S.state.syncing ? " is-syncing" : ""}"></i>${esc(S.state.userName || "Tu cuenta")}</span>
            <span class="synced">${syncText()}</span>
          </div>
        </div>
        <div class="date-block" data-cascade="1" aria-label="${esc(D.longDay(now))} de ${D.year(now)}">
          <div class="hero-number" aria-hidden="true">${D.dayNumber(now)}</div>
          <div class="date-line" aria-hidden="true">
            <span><strong>${D.month(now)}</strong><span class="year">${D.year(now)}</span></span>
            <span class="weekday">${D.weekdayShort(now)}</span>
          </div>
        </div>
        <div data-cascade="2">
          ${progressDots({ title: "Día", total: 24, filled: Math.floor(D.dayProgress(now) * 24) })}
        </div>
        ${next ? `<div data-cascade="3">${nextCard(next, now)}</div>` : ""}
      </header>

      <div class="today-main">
        <section class="block" data-cascade="4" aria-labelledby="h-agenda">
          <h2 class="caption" id="h-agenda">Agenda</h2>
          ${events.length || dues.length
            ? `<ul class="events" role="list">${dues.map(dueRow).join("")}${events.map((e) => eventRow(e, now)).join("")}</ul>`
            : `<p class="empty">Nada agendado hoy.</p>`}
        </section>

        <section class="block" data-cascade="5" aria-labelledby="h-tasks">
          <h2 class="caption" id="h-tasks">Tareas${pending ? ` <span class="count">${pending}</span>` : ""}</h2>
          ${tasks.length ? taskList(tasks, { day: now }) : ""}
          ${addField({ day: D.startOfDay(now), placeholder: tasks.length ? "Añadir tarea…" : "Día libre. Añade una tarea…" })}
        </section>
      </div>

      <aside class="today-side" aria-label="Resumen">
        <section class="panel" data-cascade="6" aria-labelledby="h-week">
          <h2 class="caption" id="h-week"><a href="#/semana">Esta semana</a></h2>
          ${weekStrip(now)}
        </section>

        ${active.length ? `
        <section class="panel" data-cascade="7" aria-labelledby="h-projects">
          <h2 class="caption" id="h-projects"><a href="#/proyectos">Proyectos</a> <span class="count">${active.length}</span></h2>
          <ul class="project-rows" role="list">${active.map(projectRow).join("")}</ul>
        </section>` : ""}

        ${inbox.length ? `
        <section class="panel" data-cascade="8" aria-labelledby="h-inbox">
          <h2 class="caption" id="h-inbox">Sin fecha <span class="count">${inbox.length}</span></h2>
          ${taskList(inbox.slice(0, 6), { day: now, compact: true })}
          ${inbox.length > 6 ? `<p class="sub more">Y ${inbox.length - 6} más. Búscalas con ⌘K.</p>` : ""}
        </section>` : ""}
      </aside>
    </div>`;
}

/// Los siete días de esta semana con lo pendiente de cada uno; un clic lleva al día.
function weekStrip(now) {
  const start = D.startOfWeek(now);
  const today = D.startOfDay(now);
  return `
    <ol class="week-strip" role="list">
      ${Array.from({ length: 7 }, (_, i) => {
        const day = D.addDays(start, i);
        const count = day < today ? 0 : S.countOn(day, now);
        const state = day === today ? " is-today" : day < today ? " is-past" : "";
        return `
        <li>
          <button class="strip-day${state}" data-action="go-week-day" data-day="${day}" aria-label="${D.longDay(day)}${count ? `, ${count} pendientes` : ""}">
            <span class="strip-name">${D.weekdayInitials[i]}</span>
            <span class="strip-num">${D.dayOfMonth(day)}</span>
            <span class="strip-dots" aria-hidden="true">${"<i></i>".repeat(Math.min(count, 3))}</span>
          </button>
        </li>`;
      }).join("")}
    </ol>`;
}

function nextCard(event, now) {
  const started = event.start <= now;
  const video = event.meetURL ? videoName(event.meetURL) : null;
  return `
    <section class="next" aria-label="${started ? "Ahora" : "Próxima junta"}">
      <p class="next-when">${started ? "Ahora" : `Próxima, ${D.relative(event.start, now)}`}</p>
      <p class="next-title">${esc(event.title)}</p>
      <p class="next-meta">${D.range(event.start, event.end)}${event.location ? ` · ${esc(event.location)}` : ""}</p>
      ${video ? `<a class="next-join" href="${esc(event.meetURL)}" target="_blank" rel="noopener">${icon("video", 18)}Unirse por ${video}</a>` : ""}
    </section>`;
}

function syncText() {
  if (S.state.syncing) return "Sincronizando…";
  if (!S.state.lastSync) return "";
  return `Actualizado ${D.time(S.state.lastSync)}`;
}
