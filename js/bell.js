// Campanita: lo que hicieron otras personas en tus proyectos compartidos y los
// avisos de tareas y juntas que ya sonaron, como en la app (`Inbox`).
//
// Lo del equipo se descubre al traer los datos de iCloud: se compara cada tarea
// compartida con como estaba la última vez, y el registro dice quién la creó y
// quién la cambió, así que nunca avisa de lo que hiciste tú. Los recordatorios
// no se guardan: se calculan con las tareas y juntas. Todo vive en este navegador.

import * as D from "./dates.js";
import * as prefs from "./prefs.js";
import * as S from "./store.js";
import { confirmDialog, esc, icon } from "./ui.js";

const MINUTE = 60000;
const DAY = 24 * 60 * MINUTE;
const REMINDER_DAYS = 7;
const TEAM_DAYS = 30;
const TEAM_LIMIT = 100;

export const bus = new EventTarget();
const changed = () => bus.dispatchEvent(new Event("change"));

// Cada cuenta lleva lo suyo, por si en este navegador entra otra persona.
const key = (name) => `punto.bell.${name}.${S.state.me ?? "anon"}`;
function read(name, fallback) {
  try { return JSON.parse(localStorage.getItem(key(name))) ?? fallback; } catch { return fallback; }
}
const write = (name, value) => localStorage.setItem(key(name), JSON.stringify(value));

// MARK: Lo que hay

/// Todo junto, el más nuevo arriba, sin lo ya borrado.
export function items(now = Date.now()) {
  const cleared = read("cleared", 0);
  const team = read("team", []).filter((i) => i.date >= now - TEAM_DAYS * DAY);
  return [...team, ...reminders(now)]
    .filter((i) => i.date > cleared && i.date <= now)
    .sort((a, b) => b.date - a.date);
}

export const hasUnread = (now = Date.now()) => {
  const seen = read("seen", 0);
  return S.state.loaded && items(now).some((i) => i.date > seen);
};

/// Los avisos de tareas y juntas que ya sonaron, con las reglas de `notify.js`.
function reminders(now) {
  const start = now - REMINDER_DAYS * DAY;
  const list = [];
  for (const task of S.state.tasks) {
    if (task.day == null || task.minuteOfDay == null || task.reminderOffset == null || !S.isForMe(task)) continue;
    const at = D.startOfDay(task.day) + task.minuteOfDay * MINUTE;
    const fire = at - task.reminderOffset * MINUTE;
    // Solo si ya existía y seguía pendiente cuando tocaba avisar.
    if (fire > now || fire < start || (task.createdAt && task.createdAt > fire)) continue;
    if (task.isDone && (task.completedAt ?? 0) < fire) continue;
    list.push({
      id: `task.${task.recordName}.${fire}`, date: fire, kind: "task", title: task.title,
      body: [task.reminderOffset === 0 ? `A las ${D.time(at)}` : `${duration(task.reminderOffset)} antes de las ${D.time(at)}`, task.project?.name].filter(Boolean).join(" · "),
      taskId: task.recordName,
    });
  }
  const lead = prefs.get("eventLead");
  for (const event of S.state.events) {
    if (event.isAllDay) continue;
    const minutes = event.reminderMinutes ?? lead;
    if (minutes < 0) continue;
    const fire = event.start - minutes * MINUTE;
    if (fire > now || fire < start) continue;
    list.push({
      id: `event.${event.recordName}.${fire}`, date: fire, kind: "event", title: event.title,
      body: [D.range(event.start, event.end), event.location].filter(Boolean).join(" · "),
      day: D.startOfDay(event.start),
    });
  }
  return list;
}

function duration(minutes) {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// MARK: Equipo

let lastChecked = null;

/// Revisa lo que cambió en tus proyectos compartidos desde la última vez. Corre
/// solo con datos recién traídos de iCloud (no con lo que acabas de cambiar aquí).
/// La primera vez solo toma nota.
export async function check() {
  if (!S.state.loaded || !S.state.me || S.state.lastSync === lastChecked) return;
  lastChecked = S.state.lastSync;
  const me = S.state.me;
  const mine = new Set([me, "__defaultOwner__"]);

  const previous = read("tasks", null);
  const current = {};
  const found = [];
  for (const task of S.state.tasks) {
    const project = task.project;
    if (!project?.isShared) continue;
    const ids = S.assigneesOf(task).map((p) => p.id);
    const now = { a: ids.includes(me) ? me : task.assigneeID ?? null, d: !!task.isDone };
    current[task.recordName] = now;
    if (!previous) continue;
    const change = changeOf(previous[task.recordName], now, me);
    if (!change) continue;
    const author = change === "added" ? task.createdBy : task.modifiedBy;
    if (!author || mine.has(author)) continue;
    found.push({ change, task, project, author });
  }
  write("tasks", current);

  const news = [];
  for (const { change, task, project, author } of found) {
    const who = (await S.loadMembers(project)).find((m) => m.accountID === author)?.name ?? "Alguien";
    const text = change === "assigned" ? `${who} te asignó: ${task.title}`
      : change === "added" ? `${who} agregó: ${task.title}`
      : `${who} terminó: ${task.title}`;
    news.push({ kind: change, project, body: text });
  }
  news.push(...await joined(me));
  if (news.length) record(news);
}

/// Como `TeamNews.change`: qué avisar de una tarea, o nada.
function changeOf(old, now, me) {
  if (!old) {
    if (now.d) return null;
    return now.a === me ? "assigned" : "added";
  }
  if (now.a === me && old.a !== me && !now.d) return "assigned";
  if (now.d && !old.d) return "completed";
  return null;
}

/// Quién aceptó tu invitación a un proyecto tuyo desde la última vez.
async function joined(me) {
  const seen = read("members", {});
  const news = [];
  for (const project of S.state.projects) {
    if (!project.isShared || (project.ownerID && project.ownerID !== me)) continue;
    const list = await S.loadMembers(project);
    if (!list.some((m) => m.isMe && m.isOwner)) continue;
    const accepted = list.filter((m) => !m.isMe && m.accountID && m.status === "ACCEPTED");
    const before = seen[project.recordName];
    seen[project.recordName] = [...new Set([...(before ?? []), ...accepted.map((m) => m.accountID)])];
    if (!before) continue;
    for (const m of accepted) {
      if (!before.includes(m.accountID)) news.push({ kind: "joined", project, body: `${m.name} se unió al proyecto` });
    }
  }
  write("members", seen);
  return news;
}

function record(news, now = Date.now()) {
  const fresh = news.map((n, i) => ({
    id: `team.${now}.${i}`, date: now, kind: n.kind, title: n.project.name, body: n.body, projectId: n.project.recordName,
  }));
  const kept = read("team", []).filter((i) => i.date >= now - TEAM_DAYS * DAY);
  write("team", [...fresh, ...kept].slice(0, TEAM_LIMIT));
  changed();
}

// MARK: La lista

let dialog = null;
let seenAtOpen = 0;

const ICONS = { assigned: "invite", added: "plus", completed: "check", joined: "people", task: "bell", event: "month" };
const TEAM = new Set(["assigned", "added", "completed", "joined"]);

export function open() {
  if (!dialog) create();
  seenAtOpen = read("seen", 0);
  write("seen", Date.now());
  fill();
  dialog.showModal();
  dialog.querySelector(".bell-close").focus();
  changed();
}

function create() {
  dialog = document.createElement("dialog");
  dialog.className = "bell";
  dialog.setAttribute("aria-labelledby", "bell-title");
  dialog.innerHTML = `
    <div class="bell-inner">
      <header class="bell-head">
        <h2 class="caption" id="bell-title">Avisos</h2>
        <button class="text-btn bell-clear" type="button">Borrar</button>
        <button class="text-btn bell-close" type="button">Listo</button>
      </header>
      <div class="bell-list"></div>
    </div>`;
  document.body.append(dialog);
  dialog.addEventListener("pointerdown", (e) => { if (e.target === dialog) dialog.close(); });
  dialog.querySelector(".bell-close").addEventListener("click", () => dialog.close());
  dialog.querySelector(".bell-clear").addEventListener("click", async () => {
    const yes = await confirmDialog({
      title: "¿Borrar todos los avisos?",
      message: "Se quitan de la lista en este navegador. Tus tareas y juntas no cambian.",
      confirm: "Borrar avisos", destructive: true,
    });
    if (!yes) return;
    write("cleared", Date.now());
    write("team", []);
    fill();
    changed();
  });
  dialog.addEventListener("click", (e) => {
    const row = e.target.closest("[data-open]");
    if (!row) return;
    dialog.close();
    document.dispatchEvent(new CustomEvent("punto:open", {
      detail: { kind: row.dataset.open, id: row.dataset.id, day: Number(row.dataset.day) },
    }));
  });
}

function fill(now = Date.now()) {
  const list = items(now);
  dialog.querySelector(".bell-clear").hidden = !list.length;
  const box = dialog.querySelector(".bell-list");
  if (!list.length) {
    box.innerHTML = `<p class="bell-empty">Sin avisos por ahora. Aquí verás lo que hacen otras personas en tus proyectos compartidos y los avisos de tus tareas y juntas.</p>`;
    return;
  }
  const today = D.startOfDay(now);
  const section = (date) => date >= today ? "Hoy" : date >= D.addDays(today, -1) ? "Ayer" : "Antes";
  box.innerHTML = ["Hoy", "Ayer", "Antes"].map((title) => {
    const group = list.filter((i) => section(i.date) === title);
    if (!group.length) return "";
    return `<section><h3 class="caption">${title}</h3><ul role="list">${group.map((i) => row(i, title === "Antes")).join("")}</ul></section>`;
  }).join("");
}

function row(item, showDay) {
  const unread = item.date > seenAtOpen;
  const target = item.taskId ? `data-open="task" data-id="${esc(item.taskId)}"`
    : item.projectId ? `data-open="project" data-id="${esc(item.projectId)}"`
    : item.kind === "event" ? `data-open="event" data-day="${item.day}"` : "";
  const tag = target ? "button" : "div";
  return `
    <li><${tag} class="bell-row${TEAM.has(item.kind) ? " is-team" : ""}" ${target} ${tag === "button" ? 'type="button"' : ""}>
      <span class="bell-icon${unread ? " is-unread" : ""}">${icon(ICONS[item.kind] ?? "bell", 16)}</span>
      <span class="bell-text">
        <span class="bell-line"><strong>${esc(item.title)}</strong><time>${showDay ? D.shortDay(item.date) : D.time(item.date)}</time></span>
        <small>${unread ? '<span class="sr-only">Nuevo. </span>' : ""}${esc(item.body)}</small>
      </span>
    </${tag}></li>`;
}
