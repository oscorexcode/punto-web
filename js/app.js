// Armazón de la web: entrar con iCloud, secciones por dirección (#/hoy…),
// atajos de teclado, arrastrar tareas y volver a dibujar cuando algo cambia.

import { config } from "../config.js";
import * as D from "./dates.js";
import * as S from "./store.js";
import { icon, reducedMotion, toast } from "./ui.js";
import * as editor from "./views/editor.js";
import * as focus from "./views/focus.js";
import * as month from "./views/month.js";
import * as projects from "./views/projects.js";
import * as quick from "./views/quickadd.js";
import * as search from "./views/search.js";
import * as today from "./views/today.js";
import * as week from "./views/week.js";

const demo = new URLSearchParams(location.search).has("demo");
const $ = (s) => document.querySelector(s);
const viewEl = $("#view");
let lastRoute = null;

// Íconos de la barra (el HTML solo dice cuál va en cada lugar).
for (const el of document.querySelectorAll("[data-icon]")) el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon, Number(el.dataset.size) || 22));

boot().catch(report);

// MARK: Entrar

async function boot() {
  S.state.environment = config.environment;
  if (demo) {
    const { demoContainer } = await import("./demo.js");
    S.state.container = demoContainer();
    return signedIn(S.state.container.userIdentity);
  }
  if (!config.apiToken || config.apiToken.startsWith("PEGA")) return showSignIn({ missingToken: true });
  await loadScript("https://cdn.apple-cloudkit.com/ck/2/cloudkit.js");
  CloudKit.configure({
    containers: [{
      containerIdentifier: config.containerIdentifier,
      environment: config.environment,
      apiTokenAuth: {
        apiToken: config.apiToken,
        persist: true,
        signInButton: { id: "apple-sign-in-button", theme: matchMedia("(prefers-color-scheme: dark)").matches ? "white" : "black" },
        signOutButton: { id: "apple-sign-out-button", theme: "white-with-outline" },
      },
    }],
  });
  S.state.container = CloudKit.getDefaultContainer();
  const user = await S.state.container.setUpAuth();
  user ? signedIn(user) : showSignIn();
}

function showSignIn({ missingToken = false } = {}) {
  document.body.dataset.state = "signin";
  $(".signin-note").hidden = !missingToken;
  if (!missingToken) S.state.container.whenUserSignsIn().then(signedIn).catch(() => showSignIn());
  S.state.me = null;
  S.state.loaded = false;
}

function signedIn(user) {
  S.state.me = user.userRecordName;
  const n = user.nameComponents ?? {};
  S.state.userName = [n.givenName, n.familyName].filter(Boolean).join(" ");
  document.body.dataset.state = "app";
  $(".account-name").textContent = S.state.userName || "Tu cuenta";
  $(".account-env").textContent = demo ? "Modo demo · datos de ejemplo" : config.environment === "development" ? "iCloud de desarrollo" : "iCloud";
  if (!demo) S.state.container.whenUserSignsOut().then(() => location.reload());
  route();
  S.load().then(() => focus.resume());
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error("No se pudo cargar CloudKit. Revisa tu conexión y recarga la página."));
    document.head.append(script);
  });
}

// MARK: Secciones

const TABS = ["hoy", "semana", "mes", "proyectos"];

function parseRoute() {
  const [tab, id] = location.hash.replace(/^#\/?/, "").split("/");
  return { tab: TABS.includes(tab) ? tab : "hoy", id: id ? decodeURIComponent(id) : null };
}

function route() {
  if (document.body.dataset.state !== "app") return;
  const r = parseRoute();
  const key = r.tab + "/" + (r.id ?? "");
  const entering = key !== lastRoute;
  lastRoute = key;
  for (const a of document.querySelectorAll(".pill-tab")) {
    const on = a.dataset.tab === r.tab;
    a.classList.toggle("is-on", on);
    on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current");
  }
  document.title = `${{ hoy: "Hoy", semana: "Semana", mes: "Mes", proyectos: "Proyectos" }[r.tab]} · Punto.`;
  render(entering);
  if (entering) {
    window.scrollTo({ top: 0 });
    viewEl.focus({ preventScroll: true });
  }
}

function html() {
  const r = parseRoute();
  if (!S.state.loaded) return `<div class="loading" role="status"><span class="loading-dots" aria-hidden="true"><i></i><i></i><i></i></span>Trayendo tus datos de iCloud…</div>`;
  switch (r.tab) {
    case "semana": return week.render();
    case "mes": return month.render();
    case "proyectos": return r.id ? projects.renderDetail(r.id) : projects.render();
    default: return today.render();
  }
}

/// Vuelve a dibujar la sección. Conserva el campo en el que estás escribiendo.
function render(entering = false) {
  const active = document.activeElement;
  const key = viewEl.contains(active) ? focusKey(active) : null;
  const typed = key && "value" in active ? { value: active.value, start: active.selectionStart, end: active.selectionEnd } : null;

  viewEl.innerHTML = html();
  viewEl.dataset.view = parseRoute().tab + (parseRoute().id ? "-detail" : "");
  for (const el of viewEl.querySelectorAll("[data-cascade]")) el.style.setProperty("--i", el.dataset.cascade);
  viewEl.classList.remove("entering");
  if (entering && S.state.loaded && !reducedMotion()) {
    void viewEl.offsetWidth;
    viewEl.classList.add("entering");
  }

  if (key) {
    const again = findByKey(key);
    if (again) {
      if (typed) {
        again.value = typed.value;
        try { again.setSelectionRange(typed.start, typed.end); } catch {}
      }
      again.focus({ preventScroll: true });
    }
  }
  $(".rail .sync")?.classList.toggle("is-syncing", S.state.syncing);
}

/// Identidad estable de un control para encontrarlo después de dibujar.
function focusKey(el) {
  const form = el.closest("form[data-action='add-task']");
  if (form) return `add|${form.dataset.day}|${form.dataset.project}|${form.dataset.stage}`;
  const action = el.dataset.action;
  if (action) return `act|${action}|${el.dataset.id ?? el.dataset.day ?? ""}`;
  return null;
}

function findByKey(key) {
  const [kind, a, b, c] = key.split("|");
  if (kind === "add") return viewEl.querySelector(`form[data-action='add-task'][data-day='${a}'][data-project='${CSS.escape(b)}'][data-stage='${c}'] input`);
  if (!b) return viewEl.querySelector(`[data-action='${a}']`);
  return viewEl.querySelector(`[data-action='${a}'][data-id='${CSS.escape(b)}']`) ??
    viewEl.querySelector(`[data-action='${a}'][data-day='${CSS.escape(b)}']`);
}

window.addEventListener("hashchange", route);
S.bus.addEventListener("change", () => {
  render();
  editor.refresh();
});
S.bus.addEventListener("error", (e) => report(e.error));

// HOY cambia con la hora (avance del día, próxima junta).
setInterval(() => {
  const busy = document.querySelector("dialog[open]") || viewEl.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (document.body.dataset.state === "app" && !busy && parseRoute().tab === "hoy") render();
}, 60000);

// Al volver a la pestaña, trae lo que cambió en el iPhone.
let lastFocusLoad = Date.now();
function catchUp() {
  if (document.body.dataset.state !== "app" || document.hidden || Date.now() - lastFocusLoad < 20000) return;
  lastFocusLoad = Date.now();
  S.load();
}
window.addEventListener("focus", catchUp);
document.addEventListener("visibilitychange", catchUp);

// MARK: Acciones

document.addEventListener("click", (e) => {
  const target = e.target.closest("[data-action]");
  if (!target || target.closest("dialog, .focus")) return;
  const id = target.dataset.id;
  const task = id ? S.taskById(id) : null;
  switch (target.dataset.action) {
    case "toggle": return task && !task.pending && S.toggleTask(task);
    case "open-task": return task && !task.pending && editor.open(id);
    case "focus": return task && focus.prepare(id);
    case "tomorrow": return task && S.updateTask(task, { day: D.addDays(D.startOfDay(), 1) }).then(() => toast(`«${task.title}» pasó a mañana.`));
    case "add": return quick.open(parseRoute().tab === "proyectos" ? "project" : "task");
    case "new-project": return quick.open("project");
    case "search": return search.open();
    case "refresh": return S.load();
    case "week-prev": week.move(-1); return render();
    case "week-next": week.move(1); return render();
    case "week-today": week.goToday(); return render();
    case "week-open": {
      const day = Number(target.dataset.day);
      week.view.open = week.view.open === day ? null : day;
      return render();
    }
    case "month-prev": month.move(-1); return render();
    case "month-next": month.move(1); return render();
    case "month-today": month.goToday(); return render();
    case "month-select": month.view.selected = Number(target.dataset.day); return render();
    case "project-tone": {
      const project = S.projectById(id);
      return project && S.updateProject(project, { tone: Number(target.dataset.tone) });
    }
  }
});

document.addEventListener("change", (e) => {
  const el = e.target;
  if (el.dataset.action !== "project-due") return;
  const project = S.projectById(el.dataset.id);
  if (project) S.updateProject(project, { dueDate: D.fromInputDate(el.value) });
});

document.addEventListener("submit", (e) => {
  const form = e.target;
  if (form.dataset.action !== "add-task" || form.closest("dialog")) return;
  e.preventDefault();
  const input = form.elements.title;
  const title = input.value.trim();
  if (!title) return;
  input.value = "";
  const project = form.dataset.project ? S.projectById(form.dataset.project) : null;
  const day = form.dataset.day ? Number(form.dataset.day) : null;
  S.addTask({ title, day, project }).then((task) => {
    if (task && form.dataset.stage === "doing") S.updateTask(task, { isActive: true });
  });
});

document.addEventListener("punto:focus", (e) => focus.prepare(e.detail));
document.addEventListener("punto:open", ({ detail }) => {
  if (detail.kind === "task") editor.open(detail.id);
  else if (detail.kind === "project") location.hash = `#/proyectos/${encodeURIComponent(detail.id)}`;
  else if (detail.kind === "event") {
    month.view.monthStart = D.startOfMonth(detail.day);
    month.view.selected = detail.day;
    location.hash === "#/mes" ? render() : (location.hash = "#/mes");
  }
});

// MARK: Arrastrar tareas (a otro día en SEMANA, o de columna en un proyecto)

let dragged = null;

document.addEventListener("dragstart", (e) => {
  const row = e.target.closest?.(".task[draggable='true']");
  if (!row) return;
  dragged = S.taskById(row.dataset.id);
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", dragged?.title ?? "");
  requestAnimationFrame(() => row.classList.add("is-dragging"));
  document.body.classList.add("is-dragging");
});

document.addEventListener("dragend", () => {
  dragged = null;
  document.body.classList.remove("is-dragging");
  for (const el of document.querySelectorAll(".is-dragging, .is-target")) el.classList.remove("is-dragging", "is-target");
});

function dropTarget(e) {
  return dragged && e.target.closest?.("[data-drop-day], [data-drop-stage]");
}

document.addEventListener("dragover", (e) => {
  const target = dropTarget(e);
  if (!target) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = "move";
  for (const el of document.querySelectorAll(".is-target")) if (el !== target) el.classList.remove("is-target");
  target.classList.add("is-target");
});

document.addEventListener("drop", (e) => {
  const target = dropTarget(e);
  if (!target) return;
  e.preventDefault();
  const task = dragged;
  if (target.dataset.dropDay) {
    const day = Number(target.dataset.dropDay);
    if (task.day == null || !D.isSameDay(task.day, day)) {
      S.updateTask(task, { day });
      toast(`«${task.title}» pasó al ${D.longDay(day)}.`);
    }
  } else if (target.dataset.dropStage) {
    S.setStage(task, target.dataset.dropStage);
  }
});

// MARK: Teclado

document.addEventListener("keydown", (e) => {
  if (document.body.dataset.state !== "app") return;
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  const overlay = document.querySelector("dialog[open]") || document.body.classList.contains("is-focusing");
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    if (!overlay) search.open();
    return;
  }
  if (typing || overlay || e.metaKey || e.ctrlKey || e.altKey) return;
  const tab = parseRoute().tab;
  switch (e.key) {
    case "1": case "2": case "3": case "4": location.hash = "#/" + TABS[Number(e.key) - 1]; break;
    case "n": quick.open(tab === "proyectos" ? "project" : "task"); break;
    case "/": search.open(); break;
    case "ArrowLeft": case "ArrowRight": {
      const step = e.key === "ArrowLeft" ? -1 : 1;
      if (tab === "semana") week.move(step);
      else if (tab === "mes") month.move(step);
      else return;
      render();
      break;
    }
    case "t":
      if (tab === "semana") week.goToday();
      else if (tab === "mes") month.goToday();
      else return;
      render();
      break;
    default: return;
  }
  e.preventDefault();
});

// MARK: Errores

function report(error) {
  console.error(error);
  const code = error?.ckErrorCode || error?.code;
  const messages = {
    AUTHENTICATION_REQUIRED: "Tu sesión de iCloud terminó. Vuelve a entrar.",
    AUTHENTICATION_FAILED: "iCloud no aceptó el token. Revisa config.js y el entorno.",
    CONFLICT: "Eso cambió en otro dispositivo. Ya traje lo más nuevo; inténtalo otra vez.",
    NETWORK_ERROR: "Sin conexión con iCloud. Revisa tu internet.",
    ZONE_NOT_FOUND: "Aún no hay datos de Punto. en este iCloud. Abre la app en tu iPhone primero.",
    QUOTA_EXCEEDED: "Tu iCloud está lleno. Libera espacio para seguir guardando.",
  };
  toast(messages[code] ?? `iCloud no respondió (${error?.message || error}). Recarga la página e inténtalo de nuevo.`, { tone: "error" });
}
