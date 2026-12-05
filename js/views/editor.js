// Hoja de una tarea: todo se guarda al cambiarlo, como en la app.

import * as D from "../dates.js";
import * as S from "../store.js";
import { confirmDialog, esc, icon } from "../ui.js";

let dialog = null;
let taskId = null;

export function open(id) {
  taskId = id;
  if (!dialog) create();
  render();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector(".sheet-title")?.focus();
}

export function refresh() {
  if (!dialog?.open) return;
  // Redibuja siempre, pero conserva lo que se está escribiendo (en Safari un
  // clic en un botón no le quita el foco al campo de texto).
  const el = dialog.contains(document.activeElement) ? document.activeElement : null;
  const typing = el && /INPUT|TEXTAREA/.test(el.tagName) && ["text", "textarea", "search"].includes(el.type || "textarea");
  const kept = typing ? { selector: el.id ? `#${el.id}` : el.closest("form")?.dataset.action ? `[data-action="${el.closest("form").dataset.action}"] [name="${el.name}"]` : `[name="${el.name}"]`, value: el.value, start: el.selectionStart, end: el.selectionEnd } : null;
  render();
  if (!kept) return;
  const again = dialog.querySelector(kept.selector);
  if (!again) return;
  again.value = kept.value;
  again.focus();
  try { again.setSelectionRange(kept.start, kept.end); } catch {}
}

const current = () => S.taskById(taskId);

function create() {
  dialog = document.createElement("dialog");
  dialog.className = "sheet";
  dialog.setAttribute("aria-labelledby", "sheet-heading");
  document.body.append(dialog);
  dialog.addEventListener("click", onClick);
  dialog.addEventListener("change", onChange);
  dialog.addEventListener("submit", onSubmit);
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.classList.contains("sheet-title")) {
      e.preventDefault();
      e.target.blur();
    }
  });
  // Clic fuera de la hoja: cerrar.
  dialog.addEventListener("pointerdown", (e) => { if (e.target === dialog) dialog.close(); });
}

function render() {
  const task = current();
  if (!task) {
    dialog.close();
    return;
  }
  const projects = S.pickableProjects(task.projectRef).filter((p) => S.sameZone(p, task));
  const inShared = task.scope === "shared" || task.zoneID?.zoneName !== "com.apple.coredata.cloudkit.zone";
  const today = D.startOfDay();
  const quick = [["Hoy", today], ["Mañana", D.addDays(today, 1)], ["Sin fecha", null]];
  const doneSteps = task.subtasks.filter((s) => s.isDone).length;

  dialog.innerHTML = `
    <div class="sheet-inner">
      <header class="sheet-head">
        <h2 id="sheet-heading" class="caption">${task.project ? esc(task.project.name) : "Tarea"}</h2>
        <button class="icon-btn" data-action="close" aria-label="Cerrar">${icon("close")}</button>
      </header>

      <div class="sheet-title-row">
        <button class="check${task.isDone ? " is-on" : ""}" data-action="toggle" aria-pressed="${task.isDone}" aria-label="${task.isDone ? "Desmarcar" : "Marcar como hecha"}"></button>
        <label class="sr-only" for="sheet-title">Título</label>
        <input id="sheet-title" class="sheet-title" name="title" value="${esc(task.title)}" autocomplete="off" maxlength="300">
      </div>

      <div class="fields">
        <div class="field">
          <span class="field-label" id="lbl-day">Día</span>
          <div class="field-control">
            <div class="chips" role="group" aria-labelledby="lbl-day">
              ${quick.map(([label, value]) => `<button class="chip${(value == null ? task.day == null : task.day != null && D.isSameDay(task.day, value)) ? " is-on" : ""}" data-action="set-day" data-day="${value ?? ""}">${label}</button>`).join("")}
            </div>
            <input type="date" name="day" aria-label="Otro día" value="${D.toInputDate(task.day)}">
          </div>
        </div>

        <label class="field">
          <span class="field-label">Hora</span>
          <span class="field-control">
            <input type="time" name="minuteOfDay" value="${D.toInputTime(task.minuteOfDay)}" ${task.day == null ? "disabled" : ""}>
            ${task.day == null ? `<small>Elige un día para ponerle hora.</small>` : task.minuteOfDay != null ? `<button type="button" class="text-btn" data-action="clear-time">Quitar hora</button>` : ""}
          </span>
        </label>

        <label class="field">
          <span class="field-label">Repetir</span>
          <span class="field-control">
            <select name="repeatRaw" ${task.day == null ? "disabled" : ""}>
              ${S.REPEATS.map(([k, label]) => `<option value="${k}" ${task.repeatRaw === k ? "selected" : ""}>${label}</option>`).join("")}
            </select>
          </span>
        </label>

        <div class="field">
          <span class="field-label" id="lbl-prio">Prioridad</span>
          <div class="field-control">
            <div class="segmented" role="radiogroup" aria-labelledby="lbl-prio">
              ${S.PRIORITIES.map((label, i) => `<button role="radio" aria-checked="${task.priority === i}" data-action="set-priority" data-priority="${i}">${i ? "!".repeat(i) + " " : ""}${label}</button>`).join("")}
            </div>
          </div>
        </div>

        ${task.project ? `
        <div class="field">
          <span class="field-label" id="lbl-stage">Estado</span>
          <div class="field-control">
            <div class="segmented" role="radiogroup" aria-labelledby="lbl-stage">
              ${[["todo", "Por hacer"], ["doing", "En curso"], ["done", "Hecho"]].map(([stage, label]) => {
                const on = stage === (task.isDone ? "done" : task.isActive ? "doing" : "todo");
                return `<button role="radio" aria-checked="${on}" data-action="set-stage" data-stage="${stage}">${label}</button>`;
              }).join("")}
            </div>
          </div>
        </div>` : ""}

        <label class="field">
          <span class="field-label">Proyecto</span>
          <span class="field-control">
            <select name="projectRef" ${inShared ? "disabled" : ""}>
              ${inShared ? "" : `<option value="">Sin proyecto</option>`}
              ${projects.map((p) => `<option value="${esc(p.recordName)}" ${task.projectRef === p.recordName ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
            </select>
            ${inShared ? `<small>Está en un proyecto compartido: se queda en él.</small>` : ""}
          </span>
        </label>
        ${task.project?.isShared ? assigneeField(task) : ""}
      </div>

      <section class="subtasks" aria-labelledby="h-steps">
        <h3 class="caption" id="h-steps">Subtareas${task.subtasks.length ? ` <span class="count">${doneSteps}/${task.subtasks.length}</span>` : ""}</h3>
        <ul role="list">
          ${task.subtasks.map((s) => `
          <li class="${s.isDone ? "is-done" : ""}">
            <label><input type="checkbox" data-action="step-toggle" data-step="${esc(s.id)}" ${s.isDone ? "checked" : ""}><span>${esc(s.title)}</span></label>
            <button class="tool" data-action="step-delete" data-step="${esc(s.id)}" aria-label="Quitar «${esc(s.title)}»">${icon("close", 16)}</button>
          </li>`).join("")}
        </ul>
        <form class="add-field" data-action="step-add">
          <label>${icon("plus", 16)}<span class="sr-only">Añadir subtarea</span><input name="title" placeholder="Añadir subtarea…" autocomplete="off" maxlength="200"></label>
        </form>
      </section>

      <label class="notes-field">
        <span class="caption">Notas</span>
        <textarea name="notes" rows="4" placeholder="Detalles, enlaces, lo que haga falta…">${esc(task.notes)}</textarea>
      </label>

      <footer class="sheet-foot">
        ${task.isDone ? "" : `<button class="btn btn-quiet" data-action="focus">${icon("timer", 18)}Modo enfoque</button>`}
        <button class="btn btn-quiet danger" data-action="delete">${icon("trash", 18)}Eliminar</button>
      </footer>
    </div>`;
}

/// «Asignada a»: una o varias personas del proyecto (aunque aún no acepten), como en la app.
function assigneeField(task) {
  const loaded = !!S.state.members[task.project.recordName];
  if (!loaded) S.loadMembers(task.project);
  const chosen = S.assigneesOf(task);
  const people = S.assignable(task.project).map((m) => ({ id: m.assignID, label: m.label }));
  // Si alguien ya no está en el proyecto, se sigue viendo su nombre.
  for (const p of chosen) {
    if (!people.some((m) => m.id === p.id)) people.unshift({ id: p.id, label: p.id === S.state.me ? "Tú" : p.name || "Otra persona" });
  }
  const pending = chosen.some((p) => p.id.startsWith("invitado:"));
  return `
        <div class="field" role="group" aria-labelledby="assignees-label">
          <span class="field-label" id="assignees-label">Asignada a</span>
          <span class="field-control assignees">
            ${people.map((m) => `
            <label class="assignee-choice"><input type="checkbox" name="assignee" value="${esc(m.id)}" ${chosen.some((p) => p.id === m.id) ? "checked" : ""} ${loaded ? "" : "disabled"}>${esc(m.label)}</label>`).join("")}
            ${chosen.length ? `<button type="button" class="assignees-clear" data-action="unassign">Quitar a todos</button>` : ""}
            ${loaded ? (pending ? `<small>Le aparecerá en su Hoy en cuanto acepte la invitación.</small>` : "") : `<small>Trayendo a las personas del proyecto…</small>`}
          </span>
        </div>`;
}

function onClick(e) {
  const target = e.target.closest("[data-action]");
  const task = current();
  if (!target || !task) return;
  switch (target.dataset.action) {
    case "close": return dialog.close();
    case "toggle": return S.toggleTask(task);
    case "set-day": {
      const day = target.dataset.day ? Number(target.dataset.day) : null;
      return S.updateTask(task, day == null ? { day: null, minuteOfDay: null, repeatRaw: "" } : { day });
    }
    case "clear-time": return S.updateTask(task, { minuteOfDay: null });
    case "set-stage": return S.setStage(task, target.dataset.stage);
    case "unassign": return S.unassignTask(task);
    case "set-priority": return S.updateTask(task, { priority: Number(target.dataset.priority) });
    case "step-delete": return S.updateTask(task, { subtasks: task.subtasks.filter((s) => s.id !== target.dataset.step) });
    case "focus":
      dialog.close();
      return document.dispatchEvent(new CustomEvent("punto:focus", { detail: task.recordName }));
    case "delete":
      return confirmDialog({ title: `¿Eliminar «${task.title}»?`, message: "Se borra también en tu iPhone.", confirm: "Eliminar", destructive: true })
        .then((yes) => { if (yes) { dialog.close(); S.deleteTask(task); } });
  }
}

function onChange(e) {
  const task = current();
  const el = e.target;
  if (!task) return;
  switch (el.name || el.dataset.action) {
    case "title": {
      const title = el.value.trim();
      if (title && title !== task.title) S.updateTask(task, { title });
      else el.value = task.title;
      return;
    }
    case "notes": return el.value !== task.notes && S.updateTask(task, { notes: el.value });
    case "day": {
      const day = D.fromInputDate(el.value);
      return S.updateTask(task, day == null ? { day: null, minuteOfDay: null, repeatRaw: "" } : { day });
    }
    case "minuteOfDay": return S.updateTask(task, { minuteOfDay: D.fromInputTime(el.value) });
    case "repeatRaw": return S.updateTask(task, { repeatRaw: el.value });
    case "projectRef": return S.updateTask(task, { projectRef: el.value || null });
    case "assignee": return S.setAssigned(task, el.value, el.checked);
    case "step-toggle":
      return S.updateTask(task, { subtasks: task.subtasks.map((s) => (s.id === el.dataset.step ? { ...s, isDone: el.checked } : s)) });
  }
}

function onSubmit(e) {
  if (e.target.dataset.action !== "step-add") return;
  e.preventDefault();
  const task = current();
  const input = e.target.elements.title;
  const title = input.value.trim();
  if (!task || !title) return;
  // Sin foco en el campo, la hoja se vuelve a dibujar con la subtarea nueva.
  input.blur();
  S.updateTask(task, { subtasks: [...task.subtasks, { id: S.newID(), title, isDone: false }] });
  input.value = "";
  requestAnimationFrame(() => dialog.querySelector('[data-action="step-add"] input')?.focus());
}
