// Armazón de la web: entrar (iCloud, o Google/Apple con Supabase), secciones por dirección (#/hoy…),
// atajos de teclado, arrastrar tareas y volver a dibujar cuando algo cambia.

import { config } from "../config.js";
import * as D from "./dates.js";
import { cloudkitBackend } from "./backends/cloudkit.js";
import * as google from "./google.js";
import * as notify from "./notify.js";
import * as prefs from "./prefs.js";
import * as S from "./store.js";
import { confirmDialog, icon, reducedMotion, toast } from "./ui.js";
import * as editor from "./views/editor.js";
import * as focus from "./views/focus.js";
import * as month from "./views/month.js";
import * as people from "./views/people.js";
import * as projects from "./views/projects.js";
import * as quick from "./views/quickadd.js";
import * as bell from "./bell.js";
import * as search from "./views/search.js";
import * as settings from "./views/settings.js";
import * as today from "./views/today.js";
import * as week from "./views/week.js";
import * as whatsNew from "./views/whatsnew.js";

const params = new URLSearchParams(location.search);
const demo = params.has("demo");
if (demo) google.useDemo();
// Dónde viven los datos: lo que diga config.js, salvo que la dirección pida otro.
const backendName = ["cloudkit", "supabase"].includes(params.get("backend")) ? params.get("backend") : config.backend;
const $ = (s) => document.querySelector(s);
const viewEl = $("#view");
let lastRoute = null;
let auth = null;
let account = { name: "", label: "" };
prefs.applyTheme();

// Íconos de la barra (el HTML solo dice cuál va en cada lugar).
for (const el of document.querySelectorAll("[data-icon]")) el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon, Number(el.dataset.size) || 22));

document.body.dataset.backend = backendName;
boot().catch((error) => {
  report(error);
  if (document.body.dataset.state === "boot") showSignIn();
});

// MARK: Entrar

async function boot() {
  S.state.environment = config.environment;
  if (backendName === "supabase") return bootSupabase();
  if (demo) {
    const { demoContainer } = await import("./demo.js");
    const container = demoContainer();
    S.state.backend = cloudkitBackend(container);
    return signedIn({ id: container.userIdentity.userRecordName, name: "Alex Demo", label: "Modo demo · datos de ejemplo" });
  }
  if (!config.apiToken || config.apiToken.startsWith("PEGA")) return showSignIn({ note: "Esta copia aún no tiene su token de CloudKit, así que no puede entrar a iCloud." });
  await loadScript("https://cdn.apple-cloudkit.com/ck/2/cloudkit.js");
  CloudKit.configure({
    containers: [{
      containerIdentifier: config.containerIdentifier,
      environment: config.environment,
      apiTokenAuth: {
        apiToken: config.apiToken,
        persist: true,
        signInButton: { id: "apple-sign-in-button", theme: prefs.isDark() ? "white" : "black" },
        signOutButton: { id: "apple-sign-out-button", theme: "white-with-outline" },
      },
    }],
  });
  const container = CloudKit.getDefaultContainer();
  S.state.backend = cloudkitBackend(container);
  const fromICloud = (user) => {
    const n = user.nameComponents ?? {};
    container.whenUserSignsOut().then(() => { forgetHere(); location.reload(); });
    return { id: user.userRecordName, name: [n.givenName, n.familyName].filter(Boolean).join(" "), label: config.environment === "development" ? "iCloud de desarrollo" : "iCloud" };
  };
  const user = await container.setUpAuth();
  if (user) return signedIn(fromICloud(user));
  showSignIn();
  container.whenUserSignsIn().then((u) => signedIn(fromICloud(u))).catch(() => showSignIn());
}

async function bootSupabase() {
  const sb = await import("./backends/supabase.js");
  let client;
  if (demo) {
    const [{ demoContainer }, fake] = await Promise.all([import("./demo.js"), import("./backends/supabase-demo.js")]);
    client = fake.demoClient(fake.rowsFrom(await cloudkitBackend(demoContainer()).load()));
  } else {
    if (!config.supabase?.url || !config.supabase?.publishableKey) {
      return showSignIn({ providers: true, note: "Esta copia aún no tiene su proyecto de Supabase, así que todavía no puede entrar." });
    }
    client = await sb.connect(config.supabase);
  }
  auth = {
    signIn: (provider) => sb.signIn(client, provider),
    signOut: () => sb.signOut(client).then(() => location.reload()),
  };
  S.state.backend = sb.supabaseBackend(client);
  const user = await sb.currentUser(client);
  if (!user) return showSignIn({ providers: true });
  sb.onSignOut(client, () => location.reload());
  signedIn({ id: user.id, name: sb.displayName(user), label: demo ? "Modo demo · Supabase" : "Tu cuenta de Punto." });
  S.watch();
}

function showSignIn({ note = "", providers = false } = {}) {
  document.body.dataset.state = "signin";
  $(".signin-note").textContent = note;
  $(".signin-note").hidden = !note;
  $(".signin-providers").hidden = !providers;
  $("#apple-sign-in-button").hidden = providers;
  $(".signin-lead").textContent = providers
    ? "Tus tareas, proyectos y agenda, en cualquier computadora o celular. Entra con tu cuenta de Google o de Apple."
    : "Tus tareas, proyectos y agenda de la app, en la computadora. Lo que cambies aquí se ve en tu iPhone, y al revés.";
  for (const button of document.querySelectorAll("[data-provider]")) button.disabled = !auth;
  S.state.me = null;
  S.state.loaded = false;
}

function signedIn({ id, name, label }) {
  S.state.me = id;
  account = { name, label };
  S.state.userName = prefs.fullName() || name;
  document.body.dataset.state = "app";
  $(".account-name").textContent = S.state.userName || "Tu cuenta";
  $(".account-env").textContent = label;
  route();
  S.load().then(() => {
    focus.resume();
    showWhatsNew();
  });
}

/// Novedades de la versión, una vez, ya con tus datos cargados y sin tapar nada
/// abierto (si algo lo está, sale la próxima vez). En la demo, solo con ?novedades.
function showWhatsNew() {
  if (!S.state.loaded || document.body.dataset.state !== "app") return;
  if (demo && !params.has("novedades")) return;
  if (document.querySelector("dialog[open]") || document.body.classList.contains("is-focusing")) return;
  whatsNew.maybeShow({ isNew: !S.state.projects.length && !S.state.tasks.length });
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

// Instalar como app: el botón solo aparece cuando el navegador lo ofrece (Android, Chrome, Edge).
let installPrompt = null;
addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  $(".install").hidden = false;
});
addEventListener("appinstalled", () => {
  installPrompt = null;
  $(".install").hidden = true;
  toast("Listo: Punto. ya está entre tus apps.");
});

// Botones de Google y Apple (fuera de la app, en la pantalla de entrada).
document.querySelector(".signin-providers").addEventListener("click", async (e) => {
  const button = e.target.closest("[data-provider]");
  if (!button || !auth) return;
  button.setAttribute("aria-busy", "true");
  try {
    await auth.signIn(button.dataset.provider);
  } catch (error) {
    button.removeAttribute("aria-busy");
    toast(error.message, { tone: "error" });
  }
});

// Ajustes: lo que la hoja necesita saber de aquí.
settings.configure({
  account: () => account,
  canInstall: () => !!installPrompt,
  install: () => installPrompt?.prompt(),
  // iCloud se cierra con su propio botón (lo dibuja CloudKit JS, escondido).
  canSignOut: () => !demo && (!!auth || !!$("#apple-sign-out-button")?.firstElementChild),
  signOut,
});

/// Al salir, no queda nada tuyo en este navegador: ni tu nombre, ni el modo
/// enfoque, ni el permiso de Google. Solo el tema claro u oscuro.
function forgetHere() {
  google.disconnect();
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("punto.") && key !== "punto.theme") localStorage.removeItem(key);
  }
  sessionStorage.clear();
}

async function signOut() {
  forgetHere();
  if (auth) return auth.signOut();
  // Apple cierra la sesión con su botón; al terminar, la página se recarga sola.
  const button = $("#apple-sign-out-button");
  (button?.querySelector(".apple-auth-button, a, button, [role='button']") ?? button?.firstElementChild)?.click();
  // Si Apple no responde, se borra igual la sesión guardada en este navegador.
  setTimeout(() => {
    for (const path of ["/", location.pathname.replace(/[^/]*$/, "")]) {
      document.cookie = `${config.containerIdentifier}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=${path}`;
    }
    location.reload();
  }, 5000);
}

prefs.bus.addEventListener("change", ({ detail }) => {
  if (detail === "theme") prefs.applyTheme();
  if (detail === "eventLead") notify.schedule();
  if (detail === "firstName" || detail === "lastName") {
    S.state.userName = prefs.fullName() || account.name;
    $(".account-name").textContent = S.state.userName || "Tu cuenta";
    render();
  }
});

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
  const linkForm = el.closest("form[data-action='add-link']");
  if (linkForm) return `link|${linkForm.dataset.id}`;
  const form = el.closest("form[data-action='add-task']");
  if (form) return `add|${form.dataset.day}|${form.dataset.project}|${form.dataset.stage}`;
  const action = el.dataset.action;
  if (action) return `act|${action}|${el.dataset.id ?? el.dataset.day ?? ""}`;
  return null;
}

function findByKey(key) {
  const [kind, a, b, c] = key.split("|");
  if (kind === "link") return viewEl.querySelector(`form[data-action='add-link'][data-id='${CSS.escape(a)}'] input`);
  if (kind === "add") return viewEl.querySelector(`form[data-action='add-task'][data-day='${a}'][data-project='${CSS.escape(b)}'][data-stage='${c}'] input`);
  if (!b) return viewEl.querySelector(`[data-action='${a}']`);
  return viewEl.querySelector(`[data-action='${a}'][data-id='${CSS.escape(b)}']`) ??
    viewEl.querySelector(`[data-action='${a}'][data-day='${CSS.escape(b)}']`);
}

window.addEventListener("hashchange", route);
// SEMANA cambia de franjas a columnas según el ancho.
week.wide.addEventListener("change", () => { if (parseRoute().tab === "semana") render(); });
let notifyTimer;
S.bus.addEventListener("change", () => {
  render();
  editor.refresh();
  settings.refresh();
  bell.check();
  bellBadge();
  clearTimeout(notifyTimer);
  notifyTimer = setTimeout(() => notify.schedule(), 800);
});
S.bus.addEventListener("error", (e) => report(e.error));

// La campanita lleva punto si hay avisos que aún no ves.
function bellBadge() {
  const unread = bell.hasUnread();
  for (const el of document.querySelectorAll("[data-action='bell']")) {
    el.classList.toggle("has-unread", unread);
    el.setAttribute("aria-label", unread ? "Avisos, hay nuevos" : "Avisos");
  }
}
bell.bus.addEventListener("change", bellBadge);
setInterval(bellBadge, 60000);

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
    case "inbox-day": {
      if (!task || task.pending) return;
      const day = Number(target.dataset.day);
      return S.updateTask(task, { day }).then(() => toast(`«${task.title}» pasó a ${day === D.startOfDay() ? "hoy" : "mañana"}.`));
    }
    case "add": return parseRoute().tab === "proyectos" ? quick.open("project", groupPreset()) : quick.open("task");
    case "new-project": return quick.open("project", groupPreset());
    case "search": return search.open();
    case "bell": return bell.open();
    case "settings": return settings.open();
    case "refresh": return S.load();
    case "go-week-day": {
      const day = Number(target.dataset.day);
      week.view.weekStart = D.startOfWeek(day);
      week.view.open = day;
      location.hash = "#/semana";
      return;
    }
    case "install": return installPrompt?.prompt();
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
    case "project-people": return people.open(id);
    case "project-due-clear": {
      const project = S.projectById(id);
      return project && S.updateProject(project, { dueDate: null });
    }
    case "project-due": {
      // El calendario se abre al tocar cualquier parte de «Entrega».
      try { target.showPicker(); } catch {}
      return;
    }
    case "remove-link": {
      const project = S.projectById(id);
      if (!project) return;
      const link = project.links.find((l) => l.id === target.dataset.link);
      S.updateProject(project, { links: project.links.filter((l) => l !== link) });
      return toast(`Quité «${link?.title || "el enlace"}».`);
    }
    case "project-hide": {
      const project = S.projectById(id);
      if (!project) return;
      S.setHidden(project, true);
      location.hash = "#/proyectos";
      return toast(`Oculté «${project.name}». Lo ves al final de Proyectos, en «Mostrar ocultos».`);
    }
    case "project-unhide": {
      const project = S.projectById(id);
      if (!project) return;
      S.setHidden(project, false);
      return toast(`«${project.name}» vuelve a verse en Proyectos.`);
    }
    case "group-menu":
      return toggleGroupMenu(target);
    case "project-group-pick": {
      const project = S.projectById(id);
      closeGroupMenus({ focus: true });
      if (!project) return;
      const group = S.groupByKey(target.dataset.key);
      if (group === S.groupOf(project)) return;
      S.setGroup(project, group);
      return toast(group ? `«${project.name}» ahora está en ${group.name}.` : `«${project.name}» quedó sin grupo.`);
    }
    case "project-group-filter":
      projects.chooseGroup(target.dataset.key);
      return render();
    case "group-new":
      projects.view.editing = "new";
      render();
      return document.getElementById("group-name")?.focus();
    case "group-rename-start":
      projects.view.editing = "rename";
      render();
      return document.getElementById("group-name")?.select();
    case "group-cancel":
      projects.view.editing = null;
      return render();
    case "group-move": {
      const group = S.groupByKey(projects.view.group);
      if (group) S.moveGroup(group, Number(target.dataset.step));
      return;
    }
    case "group-delete": {
      const group = S.groupByKey(projects.view.group);
      if (!group) return;
      const count = S.state.projects.filter((p) => S.groupOf(p) === group).length;
      return confirmDialog({
        title: `¿Eliminar el grupo «${group.name}»?`,
        message: count === 1 ? "Su proyecto queda sin grupo. No se borra ningún proyecto." : count ? `Sus ${count} proyectos quedan sin grupo. No se borra ningún proyecto.` : "Está vacío. No se borra ningún proyecto.",
        confirm: "Eliminar grupo",
        destructive: true,
      }).then(async (yes) => {
        if (!yes) return;
        projects.chooseGroup("all");
        await S.deleteGroup(group);
        toast(`Eliminé el grupo «${group.name}».`);
      });
    }
    case "toggle-hidden":
      projects.view.showHidden = !projects.view.showHidden;
      return render();
    case "toggle-archived":
      projects.view.showArchived = !projects.view.showArchived;
      return render();
    case "project-delete": {
      const project = S.projectById(id);
      if (!project) return;
      const count = S.tasksOf(project).length;
      const everyone = project.isShared ? " y para las personas con quienes lo compartes" : "";
      return confirmDialog({
        title: `¿Eliminar «${project.name}»?`,
        message: `${count ? `Tiene ${count === 1 ? "1 tarea" : `${count} tareas`}. ` : ""}No se puede deshacer: se borra también en tu iPhone${everyone}.`,
        confirm: "Eliminar proyecto",
        alternative: count ? "Eliminar y conservar las tareas" : null,
        destructive: true,
      }).then(async (answer) => {
        if (!answer) return;
        location.hash = "#/proyectos";
        const ok = await S.deleteProject(project, { keepTasks: answer === "alt" });
        if (ok) toast(answer === "alt" ? `Eliminé «${project.name}». Sus tareas quedaron sin proyecto.` : `Eliminé «${project.name}».`);
      });
    }
    case "project-tone": {
      const project = S.projectById(id);
      return project && S.updateProject(project, { tone: Number(target.dataset.tone) });
    }
  }
});

document.addEventListener("change", (e) => {
  const el = e.target;
  const project = el.dataset.id ? S.projectById(el.dataset.id) : null;
  if (!project) return;
  if (el.dataset.action === "project-due") {
    const wasArchived = S.isArchived(project);
    S.updateProject(project, { dueDate: D.fromInputDate(el.value) });
    if (wasArchived && !S.isArchived(project)) toast(`«${project.name}» vuelve a Proyectos y ya no se borra.`);
  }
  if (el.dataset.action === "project-notes") saveNotes(project, el.value);
  if (el.dataset.action === "board-assignee") projects.newAssignee[project.recordName] = el.value;
});

// MARK: Menú de grupo (en el proyecto)

function toggleGroupMenu(button) {
  const menu = document.getElementById(button.getAttribute("aria-controls"));
  if (!menu) return;
  if (!menu.hidden) return closeGroupMenus({ focus: true });
  closeGroupMenus();
  menu.hidden = false;
  button.setAttribute("aria-expanded", "true");
  // Que no se salga de la pantalla por la derecha.
  menu.classList.toggle("is-right", menu.getBoundingClientRect().right > innerWidth - 12);
  (menu.querySelector('[aria-checked="true"]') || menu.querySelector(".group-menu-item"))?.focus();
}

function closeGroupMenus({ focus = false } = {}) {
  document.querySelectorAll(".group-menu:not([hidden])").forEach((menu) => {
    menu.hidden = true;
    menu.classList.remove("is-right");
    const button = document.querySelector(`[aria-controls="${menu.id}"]`);
    button?.setAttribute("aria-expanded", "false");
    if (focus) button?.focus();
  });
}

// Un clic fuera lo cierra.
document.addEventListener("pointerdown", (e) => {
  if (!e.target.closest?.(".group-pick")) closeGroupMenus();
});

// Teclado: flechas para moverse, Esc para cerrar, Tab fuera lo cierra.
document.addEventListener("keydown", (e) => {
  const menu = e.target.closest?.(".group-menu");
  if (!menu) return;
  const stops = [...menu.querySelectorAll(".group-menu-item, .group-menu-new input")];
  const at = stops.indexOf(e.target);
  if (e.key === "Escape") {
    e.preventDefault(); e.stopPropagation();
    return closeGroupMenus({ focus: true });
  }
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    stops[(at + (e.key === "ArrowDown" ? 1 : -1) + stops.length) % stops.length]?.focus();
  } else if ((e.key === "Home" || e.key === "End") && e.target.tagName !== "INPUT") {
    e.preventDefault();
    stops[e.key === "Home" ? 0 : stops.length - 1]?.focus();
  }
}, true);

document.addEventListener("focusout", (e) => {
  const pick = e.target.closest?.(".group-pick");
  if (pick && e.relatedTarget && !pick.contains(e.relatedTarget)) closeGroupMenus();
});

// Esc en el nombre de un grupo: deja de escribirlo.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !e.target.closest?.(".group-form")) return;
  e.stopPropagation();
  projects.view.editing = null;
  render();
}, true);

/// Si estás viendo un grupo, el proyecto nuevo va en él.
function groupPreset() {
  const group = S.groupByKey(projects.view.group);
  return group ? { groupKey: group.key } : {};
}

// Notas del proyecto: se guardan al dejar de escribir, como en la app.
let notesTimer;
function saveNotes(project, value) {
  clearTimeout(notesTimer);
  if (value !== project.notes) S.updateProject(project, { notes: value });
}
document.addEventListener("input", (e) => {
  const el = e.target;
  if (el.dataset.action !== "project-notes") return;
  clearTimeout(notesTimer);
  notesTimer = setTimeout(() => {
    const project = S.projectById(el.dataset.id);
    if (project) saveNotes(project, el.value);
  }, 1200);
});

document.addEventListener("submit", (e) => {
  const form = e.target;
  if (form.dataset.action === "group-create" || form.dataset.action === "group-rename") {
    e.preventDefault();
    const name = form.elements.name.value.trim();
    if (!name) return;
    const forProject = form.dataset.id ? S.projectById(form.dataset.id) : null;
    projects.view.editing = null;
    if (form.dataset.action === "group-rename") {
      const group = S.groupByKey(projects.view.group);
      if (group) S.renameGroup(group, name);
      return render();
    }
    S.createGroup(name).then((group) => {
      if (!group) return;
      if (forProject) {
        S.setGroup(forProject, group);
        toast(`Creé «${group.name}» y puse ahí «${forProject.name}».`);
      } else {
        projects.chooseGroup(group.key);
        render();
        toast(`Creé el grupo «${group.name}». Abre un proyecto y en Grupo elige «${group.name}».`);
      }
    });
    return;
  }
  if (form.dataset.action === "add-link") {
    e.preventDefault();
    const project = S.projectById(form.dataset.id);
    const input = form.elements.url;
    if (!project || !input.value.trim()) return;
    const link = projects.linkFrom(input.value);
    if (!link) return toast("Pega o escribe una dirección, por ejemplo canva.com/…", { tone: "error" });
    input.value = "";
    S.updateProject(project, { links: [...project.links, link] });
    return;
  }
  if (form.dataset.action !== "add-task" || form.closest("dialog")) return;
  e.preventDefault();
  const input = form.elements.title;
  const title = input.value.trim();
  if (!title) return;
  input.value = "";
  const project = form.dataset.project ? S.projectById(form.dataset.project) : null;
  const day = form.dataset.day ? Number(form.dataset.day) : null;
  const forWhom = project?.isShared && project.recordName in projects.newAssignee ? projects.newAssignee[project.recordName] : undefined;
  const person = forWhom ? S.assignable(project).find((m) => m.assignID === forWhom) : null;
  const assignee = forWhom === undefined ? {} : {
    assigneeID: forWhom || null,
    assigneeName: !forWhom ? null : person?.name ?? (forWhom === S.state.me ? S.state.userName || null : null),
  };
  S.addTask({ title, day, project, ...assignee }).then((task) => {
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
    case ",": settings.open(); break;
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
  if (messages[code]) return toast(messages[code], { tone: "error" });
  if (backendName === "supabase") return toast(error?.message || "Algo falló. Recarga la página e inténtalo de nuevo.", { tone: "error" });
  toast(`iCloud no respondió (${error?.message || error}). Recarga la página e inténtalo de nuevo.`, { tone: "error" });
}
