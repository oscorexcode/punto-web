// HOY: saludo, fecha gigante, avance del día, próxima junta y un vistazo a
// mañana; luego agenda, tareas y la bandeja (lo que no tiene día); al lado, la
// semana, los proyectos activos y el enfoque.
// Ancha: tres columnas (fecha fija · lo de hoy · resumen).

import * as D from "../dates.js";
import * as S from "../store.js";
import { esc, icon, progressDots } from "../ui.js";
import * as focus from "./focus.js";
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
        ${tomorrow(now, "hero")}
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

        ${inboxBlock(inbox)}
        ${tomorrow(now, "main")}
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

        ${focusPanel(tasks)}
      </aside>
    </div>`;
}

/// MAÑANA: juntas, entregas y cuántas tareas, para cerrar el día sabiendo qué
/// viene. Un clic lleva a ese día en Semana. Si mañana no hay nada, no aparece.
/// Va bajo la fecha en pantalla ancha (`hero`) y al final en la angosta (`main`).
function tomorrow(now, where) {
  const day = D.addDays(D.startOfDay(now), 1);
  const events = S.eventsOn(day);
  const dues = S.dueProjects(day);
  const tasks = S.tasksOn(day, now).filter((t) => !t.isDone);
  if (!events.length && !dues.length && !tasks.length) return "";
  const shown = events.slice(0, 3);
  const count = tasks.length === 1 ? "1 tarea" : `${tasks.length} tareas`;
  return `
        <section class="tomorrow is-${where}" data-cascade="${where === "hero" ? 4 : 7}" aria-labelledby="h-tomorrow-${where}">
          <h2 class="caption" id="h-tomorrow-${where}">
            <button class="tomorrow-link" data-action="go-week-day" data-day="${day}" aria-label="Mañana, ${esc(D.longDay(day))}. Abrir en Semana">Mañana · ${D.weekdayShort(day)} ${D.dayOfMonth(day)}${icon("right", 14)}</button>
          </h2>
          <ul class="tomorrow-list" role="list">
            ${dues.map((p) => `
            <li class="tomorrow-due">
              <a href="#/proyectos/${encodeURIComponent(p.recordName)}">${icon("flag", 14)}<span>Entrega: ${esc(p.name)}</span><span class="num">${Math.round(S.progress(p) * 100)}%</span></a>
            </li>`).join("")}
            ${shown.map((e) => `
            <li class="tomorrow-event"><span class="tomorrow-time">${e.isAllDay ? "Todo el día" : D.time(e.start)}</span><span class="tomorrow-title">${esc(e.title)}</span></li>`).join("")}
          </ul>
          <p class="tomorrow-sum">${[
            events.length > shown.length ? `y ${events.length - shown.length} ${events.length - shown.length === 1 ? "junta" : "juntas"} más` : "",
            tasks.length ? count : "Sin tareas todavía",
          ].filter(Boolean).join(" · ")}</p>
        </section>`;
}

/// BANDEJA: lo que anotaste sin día ni proyecto. Un clic lo pasa a hoy o a
/// mañana; y aquí mismo se anota algo rápido sin fecha.
function inboxBlock(inbox) {
  const shown = inbox.slice(0, 6);
  const today = D.startOfDay();
  return `
        <section class="block inbox" data-cascade="6" aria-labelledby="h-inbox">
          <h2 class="caption" id="h-inbox">Bandeja${inbox.length ? ` <span class="count">${inbox.length}</span>` : ""}</h2>
          ${shown.length ? `
          <ul class="tasks" role="list">${shown.map((t) => {
            const id = esc(t.recordName);
            return `
            <li class="task inbox-task${t.pending ? " is-pending" : ""}" data-id="${id}" draggable="${!t.pending}">
              <button class="check" data-action="toggle" data-id="${id}" aria-pressed="false" aria-label="Marcar «${esc(t.title)}» como hecha"></button>
              <button class="task-main" data-action="open-task" data-id="${id}">
                <span class="task-title">${t.priority > 0 ? `<span class="prio" aria-label="Prioridad ${S.PRIORITIES[Math.min(3, t.priority)].toLowerCase()}">${"!".repeat(Math.min(3, t.priority))}</span>` : ""}${esc(t.title)}</span>
              </button>
              <span class="inbox-when">
                <button class="inbox-day" data-action="inbox-day" data-id="${id}" data-day="${today}" aria-label="Pasar «${esc(t.title)}» a hoy">Hoy</button>
                <button class="inbox-day" data-action="inbox-day" data-id="${id}" data-day="${D.addDays(today, 1)}" aria-label="Pasar «${esc(t.title)}» a mañana">Mañana</button>
              </span>
            </li>`;
          }).join("")}</ul>
          ${inbox.length > shown.length ? `<p class="sub more">Y ${inbox.length - shown.length} más. Búscalas con ⌘K.</p>` : ""}` : ""}
          ${addField({ placeholder: inbox.length ? "Anotar sin fecha…" : "Anota algo sin fecha…" })}
        </section>`;
}

/// ENFOQUE: empezar un Pomodoro con la siguiente tarea de hoy, y lo enfocado hoy.
function focusPanel(tasks) {
  const stats = focus.today();
  const next = tasks.find((t) => !t.isDone && t.isActive) ?? tasks.find((t) => !t.isDone);
  const label = stats.rounds === 1 ? "1 ronda" : `${stats.rounds} rondas`;
  return `
        <section class="panel focus-panel" data-cascade="8" aria-labelledby="h-focus">
          <h2 class="caption" id="h-focus">Enfoque</h2>
          ${stats.session ? `
          <p class="focus-panel-task"><span class="sub">En curso</span>${esc(stats.session.title)}</p>
          <button class="btn btn-solid btn-small" data-action="focus" data-id="${esc(stats.session.taskId)}">${icon("timer", 16)}Volver al enfoque</button>` : next ? `
          <p class="focus-panel-task"><span class="sub">Siguiente</span>${esc(next.title)}</p>
          <button class="btn btn-solid btn-small" data-action="focus" data-id="${esc(next.recordName)}">${icon("timer", 16)}Empezar ${stats.minutesChoice} min</button>` : `
          <p class="sub">No te quedan tareas hoy.</p>`}
          <div class="focus-panel-stats">
            <span class="focus-panel-dots" aria-hidden="true">${Array.from({ length: Math.max(stats.goal, stats.rounds) }, (_, i) => `<i class="${i < stats.rounds ? "is-on" : ""}"></i>`).join("")}</span>
            <span class="sub">${stats.rounds || stats.minutes ? `${label} hoy · ${stats.minutes} min` : "Aún no te enfocas hoy"}</span>
          </div>
        </section>`;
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
