// Piezas que se repiten entre pantallas: filas de tarea y de evento, entregas,
// la agenda de un día y el campo para añadir tareas.

import * as D from "../dates.js";
import * as S from "../store.js";
import { esc, icon } from "../ui.js";

/// `compact`: para las columnas de SEMANA (solo título y hora, sin herramientas).
export function taskRow(task, { day = Date.now(), hideProject = false, tools = true, compact = false } = {}) {
  const marks = "!".repeat(Math.max(0, Math.min(3, task.priority)));
  const detail = compact
    ? (task.minuteOfDay != null && task.day != null ? D.clock(task.minuteOfDay, task.day) : "")
    : S.taskDetail(task, day, { hideProject });
  if (compact) tools = false;
  // En el tablero de un proyecto compartido: a quién le toca.
  const who = hideProject && task.project?.isShared && task.assigneeID ? assignees(task) : "";
  const label = task.isDone ? `Desmarcar «${task.title}»` : `Marcar «${task.title}» como hecha`;
  const id = esc(task.recordName);
  // En el tablero del proyecto la columna ya dice «En curso».
  const live = task.isActive && !task.isDone && !hideProject;
  return `
    <li class="task${compact ? " is-compact" : ""}${task.isDone ? " is-done" : ""}${live ? " is-active" : ""}${task.pending ? " is-pending" : ""}"
        data-id="${id}" draggable="${!task.pending}">
      <button class="check" data-action="toggle" data-id="${id}" aria-pressed="${task.isDone}" aria-label="${esc(label)}"></button>
      <button class="task-main" data-action="open-task" data-id="${id}">
        <span class="task-title">${marks ? `<span class="prio" aria-label="Prioridad ${S.PRIORITIES[task.priority].toLowerCase()}">${marks}</span>` : ""}${esc(task.title)}</span>
        ${who || detail || live ? `<span class="task-meta">${[who, live ? `<span class="live">En curso</span>` : "", esc(detail)].filter(Boolean).join(" · ")}</span>` : ""}
      </button>
      ${tools && !task.isDone ? `
      <div class="task-tools">
        <button class="tool" data-action="focus" data-id="${id}" title="Modo enfoque" aria-label="Modo enfoque con «${esc(task.title)}»">${icon("timer", 18)}</button>
        ${task.day != null && D.startOfDay(task.day) <= D.startOfDay() ? `<button class="tool" data-action="tomorrow" data-id="${id}" title="Mover a mañana" aria-label="Mover «${esc(task.title)}» a mañana">${icon("tomorrow", 18)}</button>` : ""}
      </div>` : ""}
    </li>`;
}

/// Una persona: «(IM) Itzel», «(OM) Tú» o «(A) Ana (pendiente)» si aún no acepta.
/// Varias: sus iniciales encimadas (hasta 3 y luego «+N»).
function assignees(task) {
  const people = S.assigneesOf(task).map((p) => {
    const isMe = p.id === S.state.me;
    const full = (isMe && S.state.userName) || p.name || "Otra persona";
    const words = full.replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
    const initials = ((words[0]?.[0] ?? "?") + (words[1]?.[0] ?? "")).toUpperCase();
    return { isMe, full, first: isMe ? "Tú" : words[0] ?? full, initials, pending: p.id.startsWith("invitado:") };
  });
  if (people.length === 1) {
    const [p] = people;
    return `<span class="assignee${p.isMe ? " is-me" : ""}" title="Asignada a ${esc(p.full)}"><i aria-hidden="true">${esc(p.initials)}</i>${esc(p.first)}${p.pending ? " (pendiente)" : ""}</span>`;
  }
  const names = people.map((p) => (p.isMe ? "Tú" : p.full));
  const label = `Asignada a ${names.slice(0, -1).join(", ")} y ${names.at(-1)}`;
  const shown = people.slice(0, 3);
  const extra = people.length - shown.length;
  return `<span class="assignee is-group" title="${esc(label)}" aria-label="${esc(label)}">${shown
    .map((p) => `<i class="${p.isMe ? "is-me" : ""}" aria-hidden="true">${esc(p.initials)}</i>`).join("")}${extra > 0 ? `<i aria-hidden="true">+${extra}</i>` : ""}</span>`;
}

export function taskList(tasks, options) {
  return `<ul class="tasks" role="list">${tasks.map((t) => taskRow(t, options)).join("")}</ul>`;
}

export function eventRow(event, now = Date.now(), { compact = false } = {}) {
  const time = event.isAllDay ? "Todo el día" : D.time(event.start);
  const past = event.end < now;
  const video = event.meetURL ? videoName(event.meetURL) : null;
  if (compact) {
    return `
    <li class="event is-compact${past ? " is-past" : ""}">
      <span class="event-time">${time}</span>
      <span class="event-title">${esc(event.title)}</span>
      ${video && !past ? `<a class="join-icon" href="${esc(event.meetURL)}" target="_blank" rel="noopener" aria-label="Unirse por ${video}" title="Unirse por ${video}">${icon("video", 14)}</a>` : ""}
    </li>`;
  }
  return `
    <li class="event${past ? " is-past" : ""}">
      <span class="event-time">${time}</span>
      <span class="event-body">
        <span class="event-title">${esc(event.title)}</span>
        ${event.location ? `<span class="event-meta">${icon("pin", 14)}${esc(event.location)}</span>` : ""}
      </span>
      ${video && !past ? `<a class="join" href="${esc(event.meetURL)}" target="_blank" rel="noopener">${icon("video", 16)}${video}</a>` : ""}
    </li>`;
}

export function videoName(link) {
  try {
    const url = new URL(link);
    const host = url.hostname;
    if (url.protocol.startsWith("facetime") || host === "facetime.apple.com") return "FaceTime";
    if (host.endsWith("meet.google.com")) return "Meet";
    if (host.endsWith("zoom.us")) return "Zoom";
    if (host.endsWith("teams.microsoft.com") || host.endsWith("teams.live.com")) return "Teams";
    return "Unirse";
  } catch {
    return null;
  }
}

export function dueRow(project) {
  const tasks = S.tasksOf(project);
  const pct = Math.round(S.progress(project) * 100);
  return `
    <li>
      <a class="due" href="#/proyectos/${encodeURIComponent(project.recordName)}">
        <span class="due-bar tone-${tone(project.tone)}"></span>
        <span class="due-body">
          <span class="due-title">Entrega: ${esc(project.name)}</span>
          <span class="due-meta">${icon("flag", 14)}${tasks.length ? `${tasks.filter((t) => t.isDone).length} de ${tasks.length} tareas, ${pct}%` : "Proyecto"}</span>
        </span>
        ${icon("right", 16)}
      </a>
    </li>`;
}

export function projectRow(project) {
  const pct = Math.round(S.progress(project) * 100);
  return `
    <li>
      <a class="project-row" href="#/proyectos/${encodeURIComponent(project.recordName)}">
        <span class="tone-dot tone-${tone(project.tone)}"></span>
        <span class="project-row-body">
          <span class="project-row-name">${esc(project.name)}</span>
          <span class="project-row-meta">${project.dueDate != null ? D.due(project.dueDate) : "Sin fecha de entrega"}</span>
        </span>
        <span class="num">${pct}%</span>
        ${icon("right", 16)}
      </a>
    </li>`;
}

/// Campo para añadir una tarea a un día o a un proyecto.
export function addField({ day = null, project = null, placeholder = "Añadir tarea…", stage = "" } = {}) {
  return `
    <form class="add-field" data-action="add-task" data-day="${day ?? ""}" data-project="${project ? esc(project.recordName) : ""}" data-stage="${stage}">
      <label>
        ${icon("plus", 16)}
        <span class="sr-only">${esc(placeholder)}</span>
        <input name="title" placeholder="${esc(placeholder)}" autocomplete="off" enterkeyhint="done" maxlength="300">
      </label>
    </form>`;
}

/// Lo que hay en un día: entregas, eventos y tareas (SEMANA y MES).
export function dayAgenda(day, now = Date.now(), { compact = false } = {}) {
  const dues = S.dueProjects(day);
  const events = S.eventsOn(day);
  const tasks = S.tasksOn(day, now);
  const canAdd = D.startOfDay(day) >= D.startOfDay(now);
  const empty = !dues.length && !events.length && !tasks.length;
  const placeholder = compact ? "Añadir…" : empty ? "Nada aún. Añade una tarea…" : "Añadir tarea…";
  return `
    <div class="agenda${compact ? " is-compact" : ""}">
      ${dues.length || events.length ? `<ul class="events" role="list">${dues.map(compact ? dueChip : dueRow).join("")}${events.map((e) => eventRow(e, now, { compact })).join("")}</ul>` : ""}
      ${tasks.length ? taskList(tasks, { day, compact }) : ""}
      ${empty && !canAdd ? `<p class="empty">${compact ? "Libre" : "Nada este día."}</p>` : ""}
      ${canAdd ? addField({ day, placeholder }) : ""}
    </div>`;
}

/// Entrega de un proyecto, en corto (columnas de SEMANA).
function dueChip(project) {
  return `
    <li>
      <a class="due-chip tone-${tone(project.tone)}" href="#/proyectos/${encodeURIComponent(project.recordName)}">
        ${icon("flag", 13)}<span>${esc(project.name)}</span>
      </a>
    </li>`;
}

export const tone = (t) => Math.max(0, Math.min(3, t | 0));
