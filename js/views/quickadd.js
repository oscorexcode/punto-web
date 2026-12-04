// Añadir (+): una tarea o un proyecto, como la hoja rápida de la app.

import * as D from "../dates.js";
import * as S from "../store.js";
import { esc, icon, toast } from "../ui.js";

let dialog = null;
let kind = "task";
let draft = {};

export function open(initialKind = "task", preset = {}) {
  kind = initialKind;
  draft = { day: D.startOfDay(), priority: 0, tone: 0, ...preset };
  if (!dialog) create();
  render();
  dialog.showModal();
  dialog.querySelector("[name=title]")?.focus();
}

function create() {
  dialog = document.createElement("dialog");
  dialog.className = "quick";
  dialog.setAttribute("aria-labelledby", "quick-heading");
  document.body.append(dialog);
  dialog.addEventListener("click", onClick);
  dialog.addEventListener("submit", onSubmit);
  dialog.addEventListener("input", (e) => { if (e.target.name) draft[e.target.name] = e.target.value; });
  dialog.addEventListener("change", (e) => {
    if (e.target.name === "project") {
      // En un proyecto compartido aparece «Para».
      draft.title = dialog.querySelector("[name=title]")?.value ?? draft.title;
      draft.project = e.target.value;
      draft.assignee = undefined;
      render();
      return dialog.querySelector("[name=project]")?.focus();
    }
    if (e.target.name !== "dayInput") return;
    draft.title = dialog.querySelector("[name=title]")?.value ?? draft.title;
    draft.day = D.fromInputDate(e.target.value);
    render();
    dialog.querySelector("[name=dayInput]")?.focus();
  });
  dialog.addEventListener("pointerdown", (e) => { if (e.target === dialog) dialog.close(); });
}

function render() {
  const today = D.startOfDay();
  const projects = S.sortedProjects().filter(S.isActiveProject);
  dialog.innerHTML = `
    <form class="quick-inner" method="dialog">
      <header class="quick-head">
        <h2 id="quick-heading" class="sr-only">Añadir</h2>
        <div class="segmented" role="radiogroup" aria-label="Qué añadir">
          <button type="button" role="radio" aria-checked="${kind === "task"}" data-action="kind" data-kind="task">Tarea</button>
          <button type="button" role="radio" aria-checked="${kind === "project"}" data-action="kind" data-kind="project">Proyecto</button>
        </div>
        <button type="button" class="icon-btn" data-action="close" aria-label="Cerrar">${icon("close")}</button>
      </header>

      ${kind === "task" ? `
      <label class="sr-only" for="quick-title">Tarea</label>
      <input id="quick-title" class="quick-title" name="title" placeholder="¿Qué hay que hacer? Ej.: Llamar a Lucía…" autocomplete="off" required maxlength="300" value="${esc(draft.title ?? "")}">
      <div class="quick-row">
        <div class="chips" role="group" aria-label="Día">
          ${[["Hoy", today], ["Mañana", D.addDays(today, 1)], ["Sin fecha", null]].map(([label, value]) =>
            `<button type="button" class="chip${(value == null ? draft.day == null : draft.day === value) ? " is-on" : ""}" data-action="day" data-day="${value ?? ""}">${label}</button>`).join("")}
          <input type="date" name="dayInput" aria-label="Otro día" value="${D.toInputDate(draft.day)}">
        </div>
        <label class="inline-field">${icon("timer", 16)}<span class="sr-only">Hora</span>
          <input type="time" name="time" value="${esc(draft.time ?? "")}" ${draft.day == null ? "disabled" : ""}></label>
      </div>
      <div class="quick-row">
        <label class="inline-field"><span>Proyecto</span>
          <select name="project">
            <option value="">Sin proyecto</option>
            ${projects.map((p) => `<option value="${esc(p.recordName)}" ${draft.project === p.recordName ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
          </select>
        </label>
        <div class="segmented compact" role="radiogroup" aria-label="Prioridad">
          ${S.PRIORITIES.map((label, i) => `<button type="button" role="radio" aria-checked="${draft.priority === i}" aria-label="Prioridad ${label.toLowerCase()}" data-action="priority" data-priority="${i}">${i ? "!".repeat(i) : "–"}</button>`).join("")}
        </div>
      </div>
      ${assigneeRow(S.projectById(draft.project))}
      <button class="btn btn-solid wide" value="add">Añadir tarea</button>` : `
      <label class="sr-only" for="quick-title">Nombre del proyecto</label>
      <input id="quick-title" class="quick-title" name="title" placeholder="Nombre del proyecto. Ej.: Mudanza…" autocomplete="off" required maxlength="120" value="${esc(draft.title ?? "")}">
      <div class="quick-row">
        <label class="inline-field"><span>Entrega</span><input type="date" name="due" value="${esc(draft.due ?? "")}"></label>
        <div class="tones" role="radiogroup" aria-label="Tono de la tarjeta">
          ${[0, 1, 2, 3].map((t) => `<button type="button" class="tone-swatch tone-${t}" role="radio" aria-checked="${draft.tone === t}" aria-label="Tono ${t + 1}" data-action="tone" data-tone="${t}"></button>`).join("")}
        </div>
      </div>
      <button class="btn btn-solid wide" value="add">Crear proyecto</button>`}
    </form>`;
}

/// «Para»: tú (si no cambias nada), nadie o alguien del proyecto compartido.
function assigneeRow(project) {
  if (!project?.isShared) return "";
  const loaded = !!S.state.members[project.recordName];
  if (!loaded) S.loadMembers(project).then(() => dialog.open && kind === "task" && keepAndRender());
  const chosen = draft.assignee ?? S.state.me;
  const people = S.assignable(project);
  return `
      <div class="quick-row">
        <label class="inline-field"><span>Para</span>
          <select name="assignee">
            <option value="" ${chosen === "" ? "selected" : ""}>Nadie</option>
            ${people.some((m) => m.isMe) ? "" : `<option value="${esc(S.state.me ?? "")}" ${chosen === S.state.me ? "selected" : ""}>Tú</option>`}
            ${people.map((m) => `<option value="${esc(m.assignID)}" ${chosen === m.assignID ? "selected" : ""}>${esc(m.label)}</option>`).join("")}
          </select>
        </label>
      </div>`;
}

/// Vuelve a dibujar sin perder lo escrito ni el foco.
function keepAndRender() {
  const focused = document.activeElement?.name;
  draft.title = dialog.querySelector("[name=title]")?.value ?? draft.title;
  render();
  if (focused) dialog.querySelector(`[name=${focused}]`)?.focus();
}

function onClick(e) {
  const target = e.target.closest("[data-action]");
  if (!target) return;
  const keep = () => { draft.title = dialog.querySelector("[name=title]")?.value ?? draft.title; };
  switch (target.dataset.action) {
    case "close": return dialog.close();
    case "kind": keep(); kind = target.dataset.kind; break;
    case "day": keep(); draft.day = target.dataset.day ? Number(target.dataset.day) : null; break;
    case "priority": keep(); draft.priority = Number(target.dataset.priority); break;
    case "tone": keep(); draft.tone = Number(target.dataset.tone); break;
    default: return;
  }
  render();
  dialog.querySelector(`[data-action="${target.dataset.action}"][aria-checked="true"], [data-action="${target.dataset.action}"].is-on`)?.focus();
}

async function onSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const title = form.elements.title.value.trim();
  if (!title) return;
  if (kind === "task") {
    const picked = D.fromInputDate(form.elements.dayInput.value);
    const day = picked ?? draft.day;
    const project = S.projectById(form.elements.project.value);
    const assignee = project?.isShared && form.elements.assignee ? form.elements.assignee.value : null;
    const person = assignee ? S.assignable(project).find((m) => m.assignID === assignee) : null;
    dialog.close();
    const task = await S.addTask({
      title, day, project, priority: draft.priority,
      minuteOfDay: day == null ? null : D.fromInputTime(form.elements.time.value),
      ...(project?.isShared ? {
        assigneeID: assignee || null,
        assigneeName: !assignee ? null : person?.name ?? (assignee === S.state.me ? S.state.userName || null : null),
      } : {}),
    });
    if (task) toast(day == null ? "Tarea añadida, sin fecha." : `Tarea añadida para ${D.isSameDay(day, Date.now()) ? "hoy" : D.shortDay(day)}.`);
  } else {
    dialog.close();
    const project = await S.addProject({ name: title, tone: draft.tone, dueDate: D.fromInputDate(form.elements.due.value) });
    if (project) location.hash = `#/proyectos/${encodeURIComponent(project.recordName)}`;
  }
}
