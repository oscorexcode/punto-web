// Modo enfoque: la tarea, el tiempo que falta en grande, un punto por minuto y
// las rondas. Rondas de 15, 25 o 50 minutos con 5 de descanso. Vive en este
// navegador (se guarda aquí, no en iCloud).

import * as S from "../store.js";
import { confirmDialog, esc, progressDots } from "../ui.js";

const KEY = "punto.focus";
const MINUTES_KEY = "punto.focus.minutes";
const CHOICES = [15, 25, 50];
const REST = 5;
const GOAL = 4;

let root = null;
let timer = null;
let pending = null;
let session = load();
let baseTitle = document.title;

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

function persist() {
  session ? localStorage.setItem(KEY, JSON.stringify(session)) : localStorage.removeItem(KEY);
}

const minutesChoice = () => Number(localStorage.getItem(MINUTES_KEY)) || 25;

/// Abre la elección de minutos para una tarea.
export function prepare(taskId) {
  const task = S.taskById(taskId);
  if (!task) return;
  if (session && session.taskId !== taskId) {
    confirmDialog({
      title: "Ya hay un enfoque en curso",
      message: `Con «${session.title}». ¿Lo terminas para empezar con «${task.title}»?`,
      confirm: "Cambiar de tarea",
    }).then((yes) => { if (yes) { stop(); prepare(taskId); } });
    return;
  }
  if (session) return show();
  pending = { taskId, title: task.title, projectName: task.project?.name ?? null };
  show();
}

/// Si quedó una sesión abierta (se recargó la página), se retoma.
export function resume() {
  if (session) show();
}

function show() {
  if (!root) {
    baseTitle = document.title;
    root = document.createElement("div");
    root.className = "focus";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-labelledby", "focus-task");
    root.addEventListener("click", onClick);
    root.addEventListener("keydown", (e) => { if (e.key === "Escape") onEscape(); });
    document.body.append(root);
  }
  document.body.classList.add("is-focusing");
  render();
  root.querySelector("button")?.focus();
  clearInterval(timer);
  timer = setInterval(tick, 1000);
}

function hide() {
  clearInterval(timer);
  root?.remove();
  root = null;
  document.body.classList.remove("is-focusing");
  document.title = baseTitle;
}

const length = (s) => (s.isRest ? REST : s.minutes) * 60000;

function remaining(now = Date.now()) {
  if (!session) return 0;
  const end = session.pausedAt ? session.end + (now - session.pausedAt) : session.end;
  return Math.max(0, end - now);
}

const clock = (ms) => {
  const total = Math.ceil(ms / 1000);
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
};

function tick() {
  if (!session || !root) return;
  const left = remaining();
  const el = root.querySelector(".focus-clock");
  if (el) el.textContent = clock(left);
  document.title = `${clock(left)} · ${session.title}`;
  // Cada minuto (o al terminar) se redibujan los puntos y los textos.
  const minuteMark = Math.floor((length(session) - left) / 60000);
  if (minuteMark !== session.lastMark || left === 0) {
    session.lastMark = minuteMark;
    render();
  }
}

function render() {
  if (!root) return;
  if (!session) return renderSetup();
  const left = remaining();
  const over = left <= 0;
  const total = session.isRest ? REST : session.minutes;
  const elapsed = length(session) - left;
  const done = session.isRest || over ? session.round : session.round - 1;
  const status = over
    ? session.isRest ? "Se acabó el descanso" : `Ronda ${session.round} lista`
    : session.pausedAt ? "En pausa" : session.isRest ? "Descansa" : "Faltan";

  root.innerHTML = `
    <div class="focus-inner">
      ${topBar(session.isRest ? "Descanso" : `Enfoque · ronda ${session.round}`, "Terminar", "stop")}
      ${titleBlock(session.title, session.projectName)}
      <div class="focus-center">
        <p class="caption">${status}</p>
        <p class="focus-clock${session.pausedAt ? " is-paused" : ""}" aria-hidden="true">${clock(left)}</p>
        <p class="sr-only" aria-live="polite">${over ? status : `Faltan ${Math.ceil(left / 60000)} minutos`}</p>
        ${progressDots({ title: `Tiempo · ${Math.floor(elapsed / 60000)} de ${total} min`, total, filled: Math.floor(elapsed / 60000), percent: Math.min(100, Math.floor((elapsed / length(session)) * 100)), columns: Math.min(total, 25) })}
        <div class="rounds">
          <p>Rondas · ${done} de ${GOAL}</p>
          <div aria-hidden="true">${Array.from({ length: Math.max(GOAL, done) }, (_, i) => `<i class="${i < done ? "on" : ""}"></i>`).join("")}</div>
        </div>
      </div>
      <div class="focus-controls">
        ${over
          ? session.isRest
            ? `<button class="btn btn-solid" data-action="next-round">Otra ronda</button>`
            : `<button class="btn btn-solid" data-action="rest">Descansar ${REST} min</button><button class="btn btn-quiet" data-action="next-round">Seguir sin descanso</button>`
          : `<button class="btn btn-solid" data-action="${session.pausedAt ? "resume" : "pause"}">${session.pausedAt ? "Seguir" : "Pausa"}</button>`}
        <button class="btn btn-quiet" data-action="complete">Marcar la tarea como hecha</button>
      </div>
    </div>`;
}

function renderSetup() {
  const minutes = minutesChoice();
  root.innerHTML = `
    <div class="focus-inner">
      ${topBar("Modo enfoque", "Cancelar", "cancel")}
      ${titleBlock(pending.title, pending.projectName)}
      <div class="focus-center">
        <p class="focus-clock" aria-hidden="true">${minutes}</p>
        <p class="caption">Minutos por ronda</p>
        <div class="chips" role="radiogroup" aria-label="Minutos por ronda">
          ${CHOICES.map((m) => `<button class="chip${m === minutes ? " is-on" : ""}" role="radio" aria-checked="${m === minutes}" data-action="minutes" data-minutes="${m}">${m} min</button>`).join("")}
        </div>
        <p class="focus-note">Después de cada ronda, ${REST} minutos de descanso. Deja esta pestaña abierta: el tiempo sigue aunque cambies de ventana.</p>
      </div>
      <div class="focus-controls">
        <button class="btn btn-solid" data-action="start">Empezar</button>
      </div>
    </div>`;
}

const topBar = (title, action, name) => `
  <header class="focus-top">
    <span class="caption">${title}</span>
    <button class="text-btn" data-action="${name}">${action}</button>
  </header>`;

const titleBlock = (title, project) => `
  <div class="focus-task">
    <h2 id="focus-task">${esc(title)}</h2>
    ${project ? `<p>${esc(project)}</p>` : ""}
  </div>`;

function start(minutes) {
  const now = Date.now();
  session = { ...pending, minutes, round: 1, isRest: false, start: now, end: now + minutes * 60000, pausedAt: null };
  pending = null;
  persist();
  // Como en la app: la tarea pasa a En curso.
  const task = S.taskById(session.taskId);
  if (task && !task.isActive && !task.isDone) S.updateTask(task, { isActive: true });
  render();
}

function stop() {
  session = null;
  pending = null;
  persist();
  hide();
}

async function onClick(e) {
  const target = e.target.closest("[data-action]");
  if (!target) return;
  const now = Date.now();
  switch (target.dataset.action) {
    case "cancel": pending = null; return hide();
    case "minutes": localStorage.setItem(MINUTES_KEY, target.dataset.minutes); return render();
    case "start": return start(minutesChoice());
    case "pause": session.pausedAt = now; break;
    case "resume": session.end += now - session.pausedAt; session.pausedAt = null; break;
    case "rest": Object.assign(session, { isRest: true, start: now, end: now + REST * 60000 }); break;
    case "next-round":
      Object.assign(session, { isRest: false, round: session.round + 1, start: now, end: now + session.minutes * 60000 });
      break;
    case "stop": {
      const yes = await confirmDialog({ title: "¿Terminar el enfoque?", message: "La tarea se queda En curso hasta que la marques.", confirm: "Terminar", cancel: "Seguir" });
      if (yes) stop();
      return;
    }
    case "complete": {
      const task = S.taskById(session.taskId);
      if (task && !task.isDone) S.toggleTask(task);
      return stop();
    }
    default: return;
  }
  session.lastMark = null;
  persist();
  render();
  root.querySelector(".focus-controls button")?.focus();
}

function onEscape() {
  if (!session) {
    pending = null;
    hide();
  } else {
    root.querySelector('[data-action="stop"]')?.click();
  }
}

