// Modo enfoque: la tarea, el tiempo que falta en grande, un punto por minuto y
// las rondas. Rondas de 15, 25 o 50 minutos con 5 de descanso. Vive en este
// navegador (se guarda aquí, no en iCloud). Al acabar cada ronda suena un aviso
// y, si diste permiso, llega una notificación.

import * as notify from "../notify.js";
import * as S from "../store.js";
import { confirmDialog, esc, icon } from "../ui.js";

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

// Lo enfocado hoy (para HOY): rondas completas y minutos. Solo en este navegador.
const LOG_KEY = "punto.focus.today";
const dayKey = (ms = Date.now()) => new Date(ms).toDateString();

function readLog() {
  try {
    const log = JSON.parse(localStorage.getItem(LOG_KEY));
    if (log?.day === dayKey()) return log;
  } catch {}
  return { day: dayKey(), rounds: 0, minutes: 0 };
}

function logFocus({ rounds = 0, minutes = 0 }) {
  if (!rounds && !minutes) return;
  const log = readLog();
  log.rounds += rounds;
  log.minutes += Math.round(minutes);
  localStorage.setItem(LOG_KEY, JSON.stringify(log));
}

/// Rondas y minutos de hoy, y el enfoque abierto (si hay).
export function today() {
  const { rounds, minutes } = readLog();
  return { rounds, minutes, goal: GOAL, minutesChoice: minutesChoice(), session: session && { taskId: session.taskId, title: session.title } };
}

/// Minutos de la ronda en curso que ya pasaron (al terminarla antes de tiempo).
function elapsedMinutes() {
  if (!session || session.isRest || session.alerted === session.end) return 0;
  return Math.max(0, (session.minutes * 60000 - remaining()) / 60000);
}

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
    document.addEventListener("keydown", onKey);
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
  document.removeEventListener("keydown", onKey);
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
  const ended = session.isRest ? "Se acabó el descanso" : `Ronda ${session.round} lista`;
  document.title = `${left === 0 ? ended : clock(left)} · ${session.title}`;
  // Cada minuto (o al terminar) se redibujan los puntos y los textos.
  const minuteMark = Math.floor((length(session) - left) / 60000);
  if (left === 0 && session.alerted !== session.end) {
    if (!session.isRest) logFocus({ rounds: 1, minutes: session.minutes });
    session.alerted = session.end;
    persist();
    alert();
  }
  if (minuteMark !== session.lastMark || left === 0) {
    session.lastMark = minuteMark;
    render();
  }
}

/// Se acabó la ronda o el descanso: un sonido suave y, con permiso, una notificación.
function alert() {
  const title = session.isRest ? "Se acabó el descanso" : `Ronda ${session.round} lista`;
  const body = session.isRest ? `Sigue con «${session.title}».` : `Descansa ${REST} minutos.`;
  document.title = `${title} · ${session.title}`;
  chime();
  if (document.hidden && notify.permission() === "granted") {
    try {
      const n = new Notification(title, { body, tag: "punto-focus", icon: "icons/icon-192.png" });
      n.onclick = () => { window.focus(); n.close(); };
    } catch {}
  }
}

function chime() {
  try {
    const audio = new (window.AudioContext || window.webkitAudioContext)();
    [[880, 0], [1320, 0.18]].forEach(([freq, at]) => {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      tone.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, audio.currentTime + at);
      gain.gain.exponentialRampToValueAtTime(0.18, audio.currentTime + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + at + 0.6);
      tone.connect(gain).connect(audio.destination);
      tone.start(audio.currentTime + at);
      tone.stop(audio.currentTime + at + 0.65);
    });
    setTimeout(() => audio.close(), 1500);
  } catch {}
}

function render() {
  if (!root) return;
  // Redibujar no le quita el foco al botón en que estabas.
  const focused = root.contains(document.activeElement) ? document.activeElement.dataset.action : null;
  session ? renderRunning() : renderSetup();
  if (focused) root.querySelector(`[data-action="${focused}"]`)?.focus();
}

function renderRunning() {
  const left = remaining();
  const over = left <= 0;
  const total = session.isRest ? REST : session.minutes;
  const elapsed = Math.floor((length(session) - left) / 60000);
  const done = session.isRest || over ? session.round : session.round - 1;
  const status = over
    ? session.isRest ? "Se acabó el descanso" : `Ronda ${session.round} lista`
    : session.pausedAt ? "En pausa" : session.isRest ? "Descansa" : "Faltan";

  root.innerHTML = `
    <div class="focus-inner${session.isRest ? " is-rest" : ""}${over ? " is-over" : ""}">
      <header class="focus-top">
        <div class="focus-rounds" role="img" aria-label="${done} de ${GOAL} rondas completas">
          <span class="caption">${session.isRest ? "Descanso" : `Ronda ${session.round}`}</span>
          <span class="focus-round-dots" aria-hidden="true">${Array.from({ length: Math.max(GOAL, done) }, (_, i) => `<i class="${i < done ? "on" : ""}"></i>`).join("")}</span>
        </div>
        <button class="text-btn" data-action="stop">Terminar</button>
      </header>
      ${titleBlock(session.title, session.projectName)}
      <div class="focus-center">
        <p class="caption focus-status">${status}</p>
        <p class="focus-clock${session.pausedAt ? " is-paused" : ""}" aria-hidden="true">${clock(left)}</p>
        <p class="sr-only" aria-live="polite">${over ? status : session.pausedAt ? "En pausa" : `Faltan ${Math.ceil(left / 60000)} minutos`}</p>
        <div class="focus-minutes" role="img" aria-label="${elapsed} de ${total} minutos">
          <div class="focus-minute-dots" style="--per-row:${perRow(total, 25)};--per-row-small:${perRow(total, 13)}" aria-hidden="true">${Array.from({ length: total }, (_, i) => `<i class="${i < elapsed ? "on" : i === elapsed && !over ? "now" : ""}"></i>`).join("")}</div>
          <p>${elapsed} de ${total} min</p>
        </div>
      </div>
      <div class="focus-controls">
        ${controls(over)}
      </div>
      <p class="focus-keys" aria-hidden="true"><kbd>Espacio</kbd> ${over ? (session.isRest ? "sigue" : "descansa") : session.pausedAt ? "sigue" : "pausa"} · <kbd>Esc</kbd> termina</p>
    </div>`;
}

/// Filas parejas: 25 puntos en un celular son 13 + 12, no 13 + 13 + … sueltos.
const perRow = (total, max) => Math.ceil(total / Math.ceil(total / max));

function controls(over) {
  const next = session.round + 1;
  const buttons = over
    ? session.isRest
      ? [`<button class="btn btn-solid" data-action="next-round">Ronda ${next}</button>`]
      : [`<button class="btn btn-solid" data-action="rest">Descansar ${REST} min</button>`,
         `<button class="btn btn-quiet" data-action="next-round">Otra ronda sin descanso</button>`]
    : [`<button class="btn btn-solid" data-action="${session.pausedAt ? "resume" : "pause"}">${session.pausedAt ? "Seguir" : "Pausar"}</button>`,
       session.isRest ? `<button class="btn btn-quiet" data-action="next-round">Saltar descanso</button>` : ""];
  if (!session.isRest) buttons.push(`<button class="text-btn focus-done" data-action="complete">${icon("check", 18)}La terminé</button>`);
  return buttons.join("");
}

function renderSetup() {
  const minutes = minutesChoice();
  root.innerHTML = `
    <div class="focus-inner">
      <header class="focus-top">
        <span class="caption">Modo enfoque</span>
        <button class="text-btn" data-action="cancel">Cancelar</button>
      </header>
      ${titleBlock(pending.title, pending.projectName)}
      <div class="focus-center">
        <p class="focus-clock" aria-hidden="true">${minutes}</p>
        <p class="caption">Minutos por ronda</p>
        <div class="chips" role="radiogroup" aria-label="Minutos por ronda">
          ${CHOICES.map((m) => `<button class="chip${m === minutes ? " is-on" : ""}" role="radio" aria-checked="${m === minutes}" data-action="minutes" data-minutes="${m}">${m} min</button>`).join("")}
        </div>
        <p class="focus-note">Después de cada ronda, ${REST} minutos de descanso. Al terminar suena un aviso, aunque estés en otra ventana.</p>
      </div>
      <div class="focus-controls">
        <button class="btn btn-solid" data-action="start">Empezar</button>
      </div>
      <p class="focus-keys" aria-hidden="true"><kbd>Enter</kbd> empieza · <kbd>Esc</kbd> cancela</p>
    </div>`;
}

const titleBlock = (title, project) => `
  <div class="focus-task">
    ${project ? `<p class="caption">${esc(project)}</p>` : ""}
    <h2 id="focus-task">${esc(title)}</h2>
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
  // Lo que alcanzaste a enfocar de una ronda sin terminar también cuenta.
  logFocus({ minutes: elapsedMinutes() });
  session = null;
  pending = null;
  persist();
  hide();
  // HOY muestra lo enfocado: que se redibuje.
  S.bus.dispatchEvent(new Event("change"));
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

/// Espacio: pausa o sigue (o el paso que toca); Enter empieza; Esc termina.
function onKey(e) {
  if (!root || document.querySelector("dialog[open]") || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "Escape") { e.preventDefault(); return onEscape(); }
  const onButton = e.target.closest?.("button");
  if (e.key === "Enter" && !session && !onButton) { e.preventDefault(); return start(minutesChoice()); }
  if (e.key === " " && !onButton && session) {
    e.preventDefault();
    root.querySelector(".focus-controls .btn-solid")?.click();
  }
}

function onEscape() {
  if (!session) {
    pending = null;
    hide();
  } else {
    root.querySelector('[data-action="stop"]')?.click();
  }
}

