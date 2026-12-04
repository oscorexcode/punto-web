// AJUSTES: tu nombre, claro u oscuro, avisos, enfoque, respaldo, plantillas y
// cuentas. Lo mismo que la hoja de Ajustes del iPhone, más lo propio de la web.
// Todo se guarda al cambiarlo.

import * as D from "../dates.js";
import * as google from "../google.js";
import * as notify from "../notify.js";
import * as prefs from "../prefs.js";
import * as S from "../store.js";
import * as whatsNew from "./whatsnew.js";
import { brand, confirmDialog, esc, icon, toast } from "../ui.js";

let dialog = null;
/// Lo que solo sabe app.js: instalar, cerrar sesión y de qué cuenta se trata.
let hooks = { canInstall: () => false, install() {}, canSignOut: () => false, signOut() {}, account: () => ({ name: "", label: "" }) };

export const configure = (h) => { hooks = { ...hooks, ...h }; };

export function open() {
  if (!dialog) create();
  render();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector("[data-action='close']").focus();
}

/// Redibuja si está abierta, salvo mientras escribes tu nombre.
export function refresh() {
  if (!dialog?.open || dialog.contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
  const scroll = dialog.scrollTop;
  const focused = document.activeElement?.dataset?.action;
  render();
  dialog.scrollTop = scroll;
  if (focused) dialog.querySelector(`[data-action="${focused}"]`)?.focus();
}

function create() {
  dialog = document.createElement("dialog");
  dialog.className = "sheet settings";
  dialog.setAttribute("aria-labelledby", "settings-heading");
  document.body.append(dialog);
  dialog.addEventListener("click", onClick);
  dialog.addEventListener("change", onChange);
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") e.target.blur();
  });
  dialog.addEventListener("pointerdown", (e) => { if (e.target === dialog) dialog.close(); });
}

const LEADS = [[-1, "Sin aviso"], [0, "A la hora"], [5, "5 min"], [10, "10 min"], [15, "15 min"], [30, "30 min"], [60, "1 h"]];
const THEMES = [["auto", "Automático"], ["light", "Claro"], ["dark", "Oscuro"]];
const FOCUS = [15, 25, 50];

function render() {
  const account = hooks.account();
  const iCloud = document.body.dataset.backend !== "supabase";
  const permission = notify.permission();
  const templates = S.state.templates;

  dialog.innerHTML = `
    <div class="sheet-inner">
      <header class="sheet-head">
        <span class="caption">${brand()}</span>
        <button class="icon-btn" data-action="close" aria-label="Cerrar">${icon("close")}</button>
      </header>
      <h2 id="settings-heading" class="display settings-title">Ajustes</h2>

      <section class="set-group" aria-labelledby="set-profile">
        <h3 class="caption" id="set-profile">Perfil</h3>
        <div class="set-card">
          <label class="set-field"><span>Nombre</span><input name="firstName" value="${esc(prefs.get("firstName"))}" placeholder="${esc(account.name.split(" ")[0] || "Tu nombre")}" autocomplete="given-name" autocapitalize="words" spellcheck="false" maxlength="60"></label>
          <label class="set-field"><span>Apellido</span><input name="lastName" value="${esc(prefs.get("lastName"))}" placeholder="${esc(account.name.split(" ").slice(1).join(" ") || "Opcional")}" autocomplete="family-name" autocapitalize="words" spellcheck="false" maxlength="60"></label>
        </div>
        <p class="set-note">Así te saluda Hoy. Si lo dejas vacío, se usa el nombre de tu cuenta.</p>
      </section>

      <section class="set-group" aria-labelledby="set-look">
        <h3 class="caption" id="set-look">Apariencia</h3>
        <div class="set-card">
          <div class="set-row">
            <span class="set-text"><strong id="lbl-theme">Tema</strong><small>Automático sigue al de tu computadora o celular.</small></span>
            <div class="segmented" role="radiogroup" aria-labelledby="lbl-theme">
              ${THEMES.map(([value, label]) => `<button role="radio" aria-checked="${prefs.get("theme") === value}" data-action="theme" data-value="${value}">${label}</button>`).join("")}
            </div>
          </div>
        </div>
      </section>

      <section class="set-group" aria-labelledby="set-alerts">
        <h3 class="caption" id="set-alerts">Avisos</h3>
        <div class="set-card">
          <div class="set-row">
            <span class="set-text"><strong>Avisos en este navegador</strong><small>${permissionText(permission)}</small></span>
            ${permission === "default" ? `<button class="btn btn-solid btn-small" data-action="notify">Activar</button>`
              : permission === "granted" ? `<span class="set-ok" aria-hidden="true">${icon("check", 18)}</span>` : ""}
          </div>
          <label class="set-row">
            <span class="set-text"><strong>Antes de cada junta</strong><small>Para las que no tienen su propio aviso.</small></span>
            <select name="eventLead" ${permission === "granted" ? "" : "disabled"}>
              ${LEADS.map(([value, label]) => `<option value="${value}" ${prefs.get("eventLead") === value ? "selected" : ""}>${label}</option>`).join("")}
            </select>
          </label>
        </div>
        <p class="set-note">Llegan mientras Punto. esté abierto en alguna pestaña. Las tareas avisan según lo que les pusiste en el iPhone; el resumen del domingo llega al iPhone.</p>
      </section>

      <section class="set-group" aria-labelledby="set-focus">
        <h3 class="caption" id="set-focus">Modo enfoque</h3>
        <div class="set-card">
          <div class="set-row">
            <span class="set-text"><strong id="lbl-focus">Cada ronda</strong><small>Con 5 minutos de descanso entre rondas.</small></span>
            <div class="segmented" role="radiogroup" aria-labelledby="lbl-focus">
              ${FOCUS.map((m) => `<button role="radio" aria-checked="${prefs.get("focusMinutes") === m}" data-action="focus-minutes" data-value="${m}">${m} min</button>`).join("")}
            </div>
          </div>
        </div>
      </section>

      <section class="set-group" aria-labelledby="set-backup">
        <h3 class="caption" id="set-backup">Respaldo</h3>
        <div class="set-card">
          <div class="set-row">
            <span class="set-text"><strong>${iCloud ? "iCloud" : "Tu cuenta de Punto."}</strong><small>${syncText()}</small></span>
            <button class="icon-btn${S.state.syncing ? " is-syncing" : ""}" data-action="refresh" aria-label="Actualizar ahora" title="Actualizar ahora">${icon("refresh", 18)}</button>
          </div>
          <div class="set-row">
            <span class="set-text"><strong>${esc(account.name || "Tu cuenta")}</strong><small>${esc(account.label)}</small></span>
            ${hooks.canSignOut() ? `<button class="btn btn-quiet btn-small" data-action="sign-out">Cerrar sesión</button>` : ""}
          </div>
        </div>
        <p class="set-note">${iCloud
          ? "Tareas, proyectos y juntas se guardan en tu iCloud y se ven iguales en tu iPhone y en la web. Solo tú los ves."
          : "Tareas, proyectos y juntas se guardan en tu cuenta de Punto. y se ven iguales en todos tus equipos. Solo tú los ves."}</p>
      </section>

      ${templates.length ? `
      <section class="set-group" aria-labelledby="set-templates">
        <h3 class="caption" id="set-templates">Plantillas <span class="count">${templates.length}</span></h3>
        <ul class="set-card" role="list">
          ${templates.map((t) => `
            <li class="set-row">
              <span class="set-text"><strong class="one-line">${esc(t.name)}</strong><small>${templateSummary(t.content)}</small></span>
              <button class="icon-btn" data-action="delete-template" data-id="${esc(t.recordName)}" aria-label="Borrar plantilla ${esc(t.name)}">${icon("trash", 18)}</button>
            </li>`).join("")}
        </ul>
        <p class="set-note">Se guardan desde un proyecto en el iPhone (menú ··· › Guardar como plantilla) y se eligen al crear uno nuevo.</p>
      </section>` : ""}

      <section class="set-group" aria-labelledby="set-accounts">
        <h3 class="caption" id="set-accounts">Cuentas</h3>
        <div class="set-card">
          <div class="set-row">
            <span class="set-icon" aria-hidden="true">${icon("month", 20)}</span>
            <span class="set-text grow"><strong>Calendario de Apple y FaceTime</strong><small>Se conecta en la app de iPhone. Aquí ves las juntas que ya trajo.</small></span>
          </div>
          <div class="set-row">
            <span class="set-icon" aria-hidden="true">${icon("video", 20)}</span>
            <span class="set-text grow"><strong>Google Meet</strong><small>${!google.isConfigured()
              ? "Para crear sesiones con Meet desde aquí falta activar Google en la web. Las que crees en el iPhone llegan aquí con su enlace."
              : google.isLinked()
                ? `Conectada: ${esc(google.email() ?? "tu cuenta de Google")}. Las sesiones con Meet se crean en su Google Calendar.`
                : "Para crear sesiones con Meet desde aquí."}</small></span>
            ${!google.isConfigured() ? "" : google.isLinked()
              ? `<button class="btn btn-quiet btn-small" data-action="google-disconnect">Desconectar</button>`
              : `<button class="btn btn-solid btn-small" data-action="google-connect">Conectar</button>`}
          </div>
        </div>
      </section>

      <section class="set-group" aria-labelledby="set-app">
        <h3 class="caption" id="set-app">App</h3>
        <div class="set-card">
          ${hooks.canInstall() ? `
          <div class="set-row">
            <span class="set-text"><strong>Instalar Punto.</strong><small>Ábrela como app, con su ícono, aunque no haya internet.</small></span>
            <button class="btn btn-solid btn-small" data-action="install">Instalar</button>
          </div>` : ""}
          <div class="set-row">
            <span class="set-text"><strong>Novedades</strong><small>Lo nuevo de la versión ${whatsNew.latest()}.</small></span>
            <button class="btn btn-quiet btn-small" data-action="whats-new">Ver las novedades</button>
          </div>
          <div class="set-row set-keys">
            <span class="set-text"><strong>Atajos de teclado</strong>
              <dl class="keys">
                <dt><kbd>1</kbd>–<kbd>4</kbd></dt><dd>Hoy, Semana, Mes y Proyectos</dd>
                <dt><kbd>N</kbd></dt><dd>Añadir</dd>
                <dt><kbd>/</kbd> <kbd>⌘ K</kbd></dt><dd>Buscar</dd>
                <dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Semana o mes anterior y siguiente</dd>
                <dt><kbd>T</kbd></dt><dd>Volver a hoy</dd>
                <dt><kbd>,</kbd></dt><dd>Ajustes</dd>
              </dl>
            </span>
          </div>
        </div>
      </section>

      <footer class="settings-foot">${brand("p", "brand settings-brand")}</footer>
    </div>`;
}

function permissionText(permission) {
  switch (permission) {
    case "granted": return "Activados";
    case "denied": return "Bloqueados. Permítelos en la configuración del navegador para este sitio.";
    case "unsupported": return "Este navegador no puede dar avisos.";
    default: return "Para tareas con aviso y juntas";
  }
}

function syncText(now = Date.now()) {
  if (S.state.syncing) return "Sincronizando…";
  if (!S.state.lastSync) return "Sin sincronizar todavía";
  const minutes = Math.round((now - S.state.lastSync) / 60000);
  if (minutes < 1) return "Al día · hace un momento";
  if (minutes < 60) return `Al día · hace ${minutes} min`;
  return `Al día · ${D.time(S.state.lastSync)}`;
}

/// «5 tareas · 30 días · 1 enlace».
function templateSummary(content = {}) {
  const count = content.tasks?.length ?? 0;
  const parts = [`${count} ${count === 1 ? "tarea" : "tareas"}`];
  if (content.days != null) parts.push(`${content.days} ${content.days === 1 ? "día" : "días"}`);
  const links = content.links?.length ?? 0;
  if (links) parts.push(`${links} ${links === 1 ? "enlace" : "enlaces"}`);
  return parts.join(" · ");
}

async function onClick(e) {
  const target = e.target.closest("[data-action]");
  if (!target) return;
  switch (target.dataset.action) {
    case "close": return dialog.close();
    case "whats-new":
      dialog.close();
      return whatsNew.show();
    case "theme":
      prefs.set("theme", target.dataset.value);
      return refresh();
    case "focus-minutes":
      prefs.set("focusMinutes", Number(target.dataset.value));
      return refresh();
    case "notify": {
      const answer = await notify.request();
      if (answer === "granted") toast("Listo: te avisaré mientras Punto. esté abierto.");
      return refresh();
    }
    case "refresh": return S.load();
    case "google-connect":
      return google.connect().then(() => render(), (error) => toast(error.message, { tone: "error" }));
    case "google-disconnect":
      google.disconnect();
      return render();
    case "sign-out": {
      const yes = await confirmDialog({
        title: "¿Cerrar sesión?",
        message: "Tus datos siguen en tu cuenta y en tu iPhone. De este navegador se borra todo lo tuyo (también la conexión con Google), y quien lo use después tendrá que entrar con su propia cuenta.",
        confirm: "Cerrar sesión",
      });
      if (!yes) return;
      target.disabled = true;
      target.textContent = "Cerrando…";
      hooks.signOut();
      return;
    }
    case "install":
      dialog.close();
      return hooks.install();
    case "delete-template": {
      const template = S.state.templates.find((t) => t.recordName === target.dataset.id);
      if (!template) return;
      const yes = await confirmDialog({
        title: `¿Borrar la plantilla «${template.name}»?`,
        message: "Los proyectos que ya creaste con ella no cambian. También se borra en el iPhone.",
        confirm: "Borrar plantilla", destructive: true,
      });
      if (yes) S.deleteTemplate(template);
      return;
    }
  }
}

function onChange(e) {
  const el = e.target;
  if (el.name === "firstName" || el.name === "lastName") prefs.set(el.name, el.value.trim());
  else if (el.name === "eventLead") prefs.set("eventLead", Number(el.value));
}
