// PERSONAS de un proyecto compartido: quién está, quién falta por aceptar, y la
// invitación para copiarla o reenviarla por WhatsApp o correo.
// Invitar a alguien nuevo se hace en el iPhone: para eso iCloud mueve el proyecto
// de lugar, y eso solo lo puede hacer la app.

import * as S from "../store.js";
import { esc, icon, toast } from "../ui.js";

let dialog = null;
let projectId = null;
let share = undefined; // undefined = cargando; null = sin invitación
let failed = false;

export function open(id) {
  projectId = id;
  share = undefined;
  failed = false;
  if (!dialog) create();
  render();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector("[data-action='close']").focus();
  load(id);
}

async function load(id) {
  const project = S.projectById(id);
  if (!project?.isShared && !project?.zoneID?.zoneName?.includes(".share.") || !S.state.backend.share) {
    share = null;
    return render();
  }
  try {
    const result = await S.state.backend.share(project, S.state.me);
    if (projectId !== id) return;
    share = result;
  } catch (error) {
    console.error(error);
    if (projectId !== id) return;
    share = null;
    failed = true;
  }
  render();
}

function create() {
  dialog = document.createElement("dialog");
  dialog.className = "sheet people";
  dialog.setAttribute("aria-labelledby", "people-heading");
  document.body.append(dialog);
  dialog.addEventListener("click", onClick);
  dialog.addEventListener("pointerdown", (e) => { if (e.target === dialog) dialog.close(); });
}

const project = () => S.projectById(projectId);
const isGuest = (p) => p.scope === "shared";

function render() {
  const p = project();
  if (!p) return dialog.close();
  dialog.innerHTML = `
    <div class="sheet-inner">
      <header class="sheet-head">
        <h2 id="people-heading" class="caption">${esc(p.name)}</h2>
        <button class="icon-btn" data-action="close" aria-label="Cerrar">${icon("close")}</button>
      </header>
      <h3 class="display settings-title">${share?.members?.length ? "Personas" : "Invitar"}</h3>
      ${body(p)}
    </div>`;
}

function body(p) {
  if (share === undefined) {
    return `<p class="loading" role="status"><span class="loading-dots" aria-hidden="true"><i></i><i></i><i></i></span>Trayendo la invitación de iCloud…</p>`;
  }
  if (!share) {
    return `
      <div class="set-group">
        <p class="people-lead">${failed
          ? "No pude traer la invitación de iCloud. Revisa tu conexión e inténtalo otra vez."
          : "Este proyecto todavía no está compartido."}</p>
        ${failed ? `<button class="btn btn-quiet btn-small" data-action="retry">Reintentar</button>` : `
        <ol class="people-steps">
          <li>Abre «${esc(p.name)}» en la app de iPhone.</li>
          <li>Toca el botón de invitar, arriba a la derecha.</li>
          <li>Elige a la persona en tus contactos y manda la invitación por Mensajes.</li>
        </ol>
        <p class="set-note">La primera invitación sale del iPhone porque iCloud cambia el proyecto de lugar al compartirlo. En cuanto lo compartas, aquí verás quién está y podrás reenviar la invitación.</p>`}
      </div>`;
  }
  const pending = share.members.filter((m) => !m.isOwner && m.status !== "ACCEPTED");
  return `
    <section class="set-group" aria-label="Personas del proyecto">
      <ul class="set-card" role="list">
        ${share.members.map(memberRow).join("")}
      </ul>
      <p class="set-note">${pending.length
        ? `${pending.length === 1 ? "Falta que 1 persona acepte" : `Faltan ${pending.length} personas por aceptar`}. Reenvíale la invitación desde aquí.`
        : "Todos ya aceptaron."}</p>
    </section>

    ${share.url ? `
    <section class="set-group" aria-labelledby="people-link">
      <h4 class="caption" id="people-link">Invitación</h4>
      <div class="set-card">
        <div class="set-row">
          <span class="set-text"><strong class="one-line">${esc(share.url.replace(/^https:\/\//, ""))}</strong><small>Solo la pueden abrir las personas invitadas.</small></span>
          <button class="btn btn-solid btn-small" data-action="copy">Copiar</button>
        </div>
        <div class="set-row people-send">
          <a class="btn btn-quiet btn-small" href="${esc(whatsapp(p))}" target="_blank" rel="noopener">WhatsApp</a>
          <a class="btn btn-quiet btn-small" href="${esc(mail(p))}">Correo</a>
          ${navigator.share ? `<button class="btn btn-quiet btn-small" data-action="share">Más…</button>` : ""}
        </div>
      </div>
    </section>` : ""}

    ${isGuest(p) ? "" : `<p class="set-note">Para invitar a alguien nuevo, hazlo desde la app de iPhone con el botón de invitar del proyecto.</p>`}`;
}

function memberRow(m) {
  const status = m.isOwner ? "Dueño del proyecto" : m.status === "ACCEPTED" ? "Ya está dentro" : m.status === "PENDING" ? "Invitación pendiente" : "Sin respuesta";
  const contact = m.email || m.phone;
  const waiting = !m.isOwner && !m.isMe && m.status !== "ACCEPTED";
  return `
    <li class="set-row person${m.status === "ACCEPTED" ? "" : " is-waiting"}">
      <span class="avatar${m.isOwner ? " is-owner" : ""}" aria-hidden="true">${esc(initials(m.name))}</span>
      <span class="set-text"><strong class="one-line">${m.isMe ? "Tú" : esc(m.name)}</strong><small class="one-line">${status}${contact && contact !== m.name ? ` · ${esc(contact)}` : ""}</small></span>
      ${waiting && share.url && contact ? `<a class="btn btn-quiet btn-small" href="${esc(m.phone ? whatsapp(project(), m.phone) : mail(project(), m.email))}" target="_blank" rel="noopener" aria-label="Reenviar la invitación a ${esc(m.name)}">Reenviar</a>` : ""}
    </li>`;
}

/// «Ana Ruiz» → «AR».
function initials(name) {
  const parts = name.replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

const message = (p) => `Te invito al proyecto «${p.name}» en Punto: ${share.url}`;
const whatsapp = (p, phone) => `https://wa.me/${phone ? phone.replace(/\D/g, "") : ""}?text=${encodeURIComponent(message(p))}`;
const mail = (p, email = "") => `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(`Proyecto «${p.name}» en Punto.`)}&body=${encodeURIComponent(message(p))}`;

async function onClick(e) {
  const target = e.target.closest("[data-action]");
  if (!target) return;
  switch (target.dataset.action) {
    case "close": return dialog.close();
    case "retry":
      share = undefined;
      failed = false;
      render();
      return load(projectId);
    case "copy":
      try {
        await navigator.clipboard.writeText(share.url);
        toast("Copié la invitación.");
      } catch {
        toast("No pude copiarla. Selecciona el enlace y cópialo a mano.", { tone: "error" });
      }
      return;
    case "share":
      try { await navigator.share({ title: project().name, text: message(project()) }); } catch {}
      return;
  }
}
