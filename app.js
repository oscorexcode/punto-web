import { config } from "./config.js";
import { addTask, loadAll, setDone } from "./cloud.js";

const demo = new URLSearchParams(location.search).has("demo");
const $ = (selector) => document.querySelector(selector);

let container = null;
let me = null;
let data = { tasks: [], projects: [], events: [] };
let tab = "hoy";
let openProject = null;
let lastLoad = 0;

boot().catch(fail);

// MARK: Entrar

async function boot() {
  if (demo) {
    const { demoContainer } = await import("./demo.js");
    container = demoContainer();
    signedIn(container.userIdentity, "Modo demo");
    return;
  }
  if (!config.apiToken || config.apiToken.startsWith("PEGA")) {
    notice("Falta el token de CloudKit en config.js. Mientras, puedes ver el modo demo: añade ?demo a la dirección.");
    return;
  }
  await loadScript("https://cdn.apple-cloudkit.com/ck/2/cloudkit.js");
  CloudKit.configure({
    containers: [{
      containerIdentifier: config.containerIdentifier,
      environment: config.environment,
      apiTokenAuth: {
        apiToken: config.apiToken,
        persist: true,
        signInButton: { id: "apple-sign-in-button", theme: "black" },
        signOutButton: { id: "apple-sign-out-button", theme: "white-with-outline" },
      },
    }],
  });
  container = CloudKit.getDefaultContainer();
  const user = await container.setUpAuth();
  user ? signedIn(user) : signedOut();
}

function signedOut() {
  me = null;
  data = { tasks: [], projects: [], events: [] };
  $(".signin").hidden = false;
  $(".tabs").hidden = true;
  $(".refresh").hidden = true;
  $(".who").textContent = "";
  $("#app").innerHTML = "";
  container.whenUserSignsIn().then(signedIn).catch(signedOut);
}

function signedIn(user, label) {
  me = user.userRecordName;
  const name = [user.nameComponents?.givenName, user.nameComponents?.familyName].filter(Boolean).join(" ");
  $(".signin").hidden = true;
  $(".tabs").hidden = false;
  $(".refresh").hidden = false;
  $(".who").textContent = label ?? (name || "Conectado") + (config.environment === "development" ? " · desarrollo" : "");
  if (!demo) container.whenUserSignsOut().then(signedOut);
  refresh();
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error("No se pudo cargar CloudKit JS."));
    document.head.append(script);
  });
}

// MARK: Datos

async function refresh() {
  if (!me) return;
  $(".refresh").textContent = "Actualizando…";
  try {
    data = await loadAll(container);
    lastLoad = Date.now();
    notice("");
  } catch (error) {
    fail(error);
  } finally {
    $(".refresh").textContent = "Actualizar";
    render();
  }
}

// Al volver a la pestaña, trae lo que cambió en el iPhone.
window.addEventListener("focus", () => {
  if (me && Date.now() - lastLoad > 20000) refresh();
});

/// Igual que `TaskItem.isForMe`: en un proyecto compartido solo lo que te asignaron.
function isForMe(task) {
  const project = task.project;
  if (!project?.isShared) return true;
  if (task.assigneeID) return task.assigneeID === me;
  return !project.ownerID || project.ownerID === me;
}

function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

const sameDay = (a, b) => startOfDay(a) === startOfDay(b);

// MARK: Pantallas

function render() {
  for (const button of document.querySelectorAll(".tab")) button.classList.toggle("is-on", button.dataset.tab === tab);
  $("#app").innerHTML = tab === "hoy" ? todayView() : openProject ? projectView(openProject) : projectsView();
}

function todayView() {
  const now = new Date();
  const today = startOfDay(now);
  const mine = data.tasks.filter(isForMe);
  const overdue = mine.filter((t) => !t.isDone && t.day != null && t.day < today).sort(byOrder);
  const todays = mine.filter((t) => t.day != null && sameDay(t.day, today)).sort(byOrder);
  const events = data.events.filter((e) => sameDay(e.start, today) || (e.start < today && e.end > today)).sort((a, b) => a.start - b.start);

  return `
    <div class="day-head">
      <div class="hero">${String(now.getDate()).padStart(2, "0")}</div>
      <div>
        <div class="caption">${fmt(now, { weekday: "long" })}</div>
        <div class="display month">${fmt(now, { month: "long" })}</div>
      </div>
    </div>
    ${events.length ? `<div class="section"><span class="caption">Agenda</span>${events.map(eventRow).join("")}</div>` : ""}
    ${overdue.length ? `<div class="section"><span class="caption">Atrasadas</span>${overdue.map(taskRow).join("")}</div>` : ""}
    <div class="section">
      <span class="caption">Tareas de hoy</span>
      ${todays.length ? todays.map(taskRow).join("") : `<div class="empty">Nada para hoy.</div>`}
      <form class="add" data-action="add">
        <input name="title" placeholder="Nueva tarea para hoy" autocomplete="off" required>
        <button>Agregar</button>
      </form>
    </div>`;
}

function projectsView() {
  const projects = [...data.projects].sort((a, b) => (a.dueDate ?? Infinity) - (b.dueDate ?? Infinity));
  if (!projects.length) return `<div class="empty">Aún no tienes proyectos.</div>`;
  return `<div class="cards">${projects.map(projectCard).join("")}</div>`;
}

function projectCard(project) {
  const tasks = tasksOf(project);
  const done = tasks.filter((t) => t.isDone).length;
  return `
    <button class="card tone-${clampTone(project.tone)}" data-action="open" data-id="${project.recordName}">
      <div class="display name">${esc(project.name)}</div>
      <div class="dots">${tasks.slice(0, 40).map((t) => `<i class="${t.isDone ? "on" : ""}"></i>`).join("")}</div>
      <div class="count">${done} de ${tasks.length}${dueText(project) ? " · " + dueText(project) : ""}${project.isShared ? " · compartido" : ""}</div>
    </button>`;
}

function projectView(recordName) {
  const project = data.projects.find((p) => p.recordName === recordName);
  if (!project) return `<button class="back" data-action="close">← Proyectos</button><div class="empty">Este proyecto ya no existe.</div>`;
  const tasks = tasksOf(project).sort(byOrder);
  const groups = [
    ["En curso", tasks.filter((t) => !t.isDone && t.isActive)],
    ["Por hacer", tasks.filter((t) => !t.isDone && !t.isActive)],
    ["Hecho", tasks.filter((t) => t.isDone)],
  ];
  return `
    <button class="back" data-action="close">← Proyectos</button>
    <h1 class="display project-head">${esc(project.name)}</h1>
    <p class="project-sub">${tasks.filter((t) => t.isDone).length} de ${tasks.length} hechas${dueText(project) ? " · " + dueText(project) : ""}</p>
    ${groups.filter(([, list]) => list.length).map(([title, list]) =>
      `<div class="section"><span class="caption">${title}</span>${list.map((t) => taskRow(t, { hideProject: true })).join("")}</div>`).join("")}
    ${tasks.length ? "" : `<div class="empty">Sin tareas.</div>`}`;
}

function taskRow(task, { hideProject = false } = {}) {
  const meta = [];
  if (task.minuteOfDay != null) meta.push(clock(task.minuteOfDay));
  if (task.project && !hideProject) meta.push(esc(task.project.name));
  if (task.subtasks.length) meta.push(`${task.subtasks.filter((s) => s.isDone).length}/${task.subtasks.length}`);
  if (task.assigneeName && hideProject) meta.push(esc(task.assigneeName));
  const marks = "!".repeat(Math.max(0, Math.min(3, task.priority)));
  return `
    <div class="row ${task.isDone ? "is-done" : ""}" data-id="${task.recordName}">
      <button class="check" data-action="toggle" data-id="${task.recordName}" aria-label="${task.isDone ? "Desmarcar" : "Marcar como hecha"}"></button>
      <div class="body">
        <div class="title">${marks ? `<span class="prio">${marks}</span>` : ""}${esc(task.title)}</div>
        ${meta.length ? `<div class="meta">${meta.join(" · ")}</div>` : ""}
      </div>
    </div>`;
}

function eventRow(event) {
  const time = event.isAllDay ? "Todo el día" : `${hour(event.start)} – ${hour(event.end)}`;
  const video = event.meetURL ? `<span class="badge">Videollamada</span>` : "";
  return `
    <div class="event">
      <div class="time">${time}</div>
      <div><div class="title">${esc(event.title)}${video}</div>${event.location ? `<div class="meta">${esc(event.location)}</div>` : ""}</div>
    </div>`;
}

// MARK: Acciones

document.addEventListener("click", async (e) => {
  const target = e.target.closest("[data-action], [data-tab]");
  if (!target) return;
  if (target.dataset.tab) {
    tab = target.dataset.tab;
    openProject = null;
    return render();
  }
  switch (target.dataset.action) {
    case "refresh": return refresh();
    case "open": openProject = target.dataset.id; return render();
    case "close": openProject = null; return render();
    case "toggle": return toggle(target.dataset.id);
  }
});

document.addEventListener("submit", async (e) => {
  if (e.target.dataset.action !== "add") return;
  e.preventDefault();
  const input = e.target.elements.title;
  const title = input.value.trim();
  if (!title) return;
  e.target.classList.add("is-busy");
  try {
    data.tasks.push(await addTask(container, title, startOfDay()));
    render();
    $(".add input")?.focus();
  } catch (error) {
    fail(error);
    e.target.classList.remove("is-busy");
  }
});

async function toggle(recordName) {
  const task = data.tasks.find((t) => t.recordName === recordName);
  if (!task) return;
  document.querySelector(`.row[data-id="${recordName}"]`)?.classList.add("is-busy");
  try {
    await setDone(container, task, !task.isDone);
    render();
  } catch (error) {
    fail(error);
    // Si cambió en otro lado mientras tanto, se vuelve a leer todo.
    refresh();
  }
}

// MARK: Utilidades

function tasksOf(project) {
  return data.tasks.filter((t) => t.projectRef === project.recordName);
}

function byOrder(a, b) {
  if (a.isDone !== b.isDone) return a.isDone ? 1 : -1;
  const ma = a.minuteOfDay ?? 9999, mb = b.minuteOfDay ?? 9999;
  if (ma !== mb) return ma - mb;
  if (a.priority !== b.priority) return b.priority - a.priority;
  return a.createdAt - b.createdAt;
}

function dueText(project) {
  if (project.dueDate == null) return "";
  const days = Math.round((startOfDay(project.dueDate) - startOfDay()) / 86400000);
  if (days < 0) return "vencido";
  if (days === 0) return "entrega hoy";
  if (days === 1) return "falta 1 día";
  return `faltan ${days} días`;
}

const clampTone = (tone) => Math.max(0, Math.min(3, tone | 0));
const fmt = (date, options) => new Intl.DateTimeFormat("es-MX", options).format(date);
const hour = (ms) => fmt(new Date(ms), { hour: "numeric", minute: "2-digit" });
const clock = (minutes) => hour(startOfDay() + minutes * 60000);

function esc(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function notice(message) {
  $(".notice").textContent = message;
  $(".notice").hidden = !message;
}

function fail(error) {
  console.error(error);
  const code = error?.ckErrorCode || error?.code;
  const hint = code === "AUTHENTICATION_FAILED" || code === "AUTHENTICATION_REQUIRED"
    ? " Revisa el token y que el entorno de config.js sea el correcto."
    : "";
  notice(`Algo falló con iCloud: ${error?.message || error}.${hint}`);
}
