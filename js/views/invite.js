// Después de programar una sesión con invitados: el mensaje listo para mandarlo
// a cada uno por WhatsApp o correo, como la app lo abre en Mensajes.

import * as D from "../dates.js";
import { esc, icon, toast } from "../ui.js";
import { videoName } from "./parts.js";

let dialog = null;
let current = null; // { event, message, emailedByGoogle }

export function open(event, { message = "", emailedByGoogle = false } = {}) {
  current = { event, message, emailedByGoogle };
  if (!dialog) create();
  render();
  dialog.showModal();
  dialog.querySelector("[data-action='close']").focus();
}

function create() {
  dialog = document.createElement("dialog");
  dialog.className = "sheet people";
  dialog.setAttribute("aria-labelledby", "invite-heading");
  document.body.append(dialog);
  dialog.addEventListener("click", onClick);
  dialog.addEventListener("pointerdown", (e) => { if (e.target === dialog) dialog.close(); });
}

/// Como `GuestInvites.inviteText`: tu mensaje (o «Te invito»), el día, la hora y el enlace.
export function inviteText(event, message = "") {
  const personal = message.trim();
  const day = D.dayMonth(event.start);
  const lines = [
    personal ? `${personal}\n\n${event.title}` : `Te invito: ${event.title}`,
    `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${D.range(event.start, event.end)}`,
  ];
  const video = event.meetURL ? videoName(event.meetURL) : null;
  if (video) lines.push(`${video}: ${event.meetURL}`);
  return lines.join("\n");
}

function render() {
  const { event, message, emailedByGoogle } = current;
  const text = inviteText(event, message);
  const withEmail = event.guests.filter((g) => g.email);
  dialog.innerHTML = `
    <div class="sheet-inner">
      <header class="sheet-head">
        <h2 id="invite-heading" class="caption">${esc(event.title)}</h2>
        <button class="icon-btn" data-action="close" aria-label="Cerrar">${icon("close")}</button>
      </header>
      <h3 class="display settings-title">Invitar</h3>

      <section class="set-group" aria-label="Invitados">
        <ul class="set-card" role="list">
          ${event.guests.map((g) => guestRow(g, text)).join("")}
        </ul>
        <p class="set-note">${emailedByGoogle && withEmail.length
          ? `Google ya les mandó la invitación por correo a ${withEmail.length === 1 ? "quien tiene correo" : `los ${withEmail.length} que tienen correo`}. Manda también el mensaje si quieres.`
          : "Toca a cada persona para mandarle la invitación."}</p>
      </section>

      <section class="set-group" aria-labelledby="invite-text">
        <h4 class="caption" id="invite-text">Mensaje</h4>
        <div class="set-card">
          <div class="set-row"><p class="invite-preview">${esc(text)}</p></div>
          <div class="set-row people-send">
            <button class="btn btn-solid btn-small" data-action="copy">Copiar</button>
            ${navigator.share ? `<button class="btn btn-quiet btn-small" data-action="share">Más…</button>` : ""}
          </div>
        </div>
      </section>
    </div>`;
}

function guestRow(guest, text) {
  const name = guest.name || guest.email || guest.phone;
  const phone = guest.phone?.replace(/\D/g, "");
  const links = [
    phone ? `<a class="btn btn-quiet btn-small" href="https://wa.me/${phone}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener" aria-label="Mandar a ${esc(name)} por WhatsApp">WhatsApp</a>` : "",
    guest.email ? `<a class="btn btn-quiet btn-small" href="mailto:${encodeURIComponent(guest.email)}?subject=${encodeURIComponent(current.event.title)}&body=${encodeURIComponent(text)}" aria-label="Mandar a ${esc(name)} por correo">Correo</a>` : "",
  ].join("");
  const initials = name.replace(/[^\p{L}\s]/gu, " ").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  const contact = guest.name ? guest.email || guest.phone : "";
  return `
    <li class="set-row person">
      <span class="avatar" aria-hidden="true">${esc(initials)}</span>
      <span class="set-text"><strong class="one-line">${esc(name)}</strong>${contact ? `<small class="one-line">${esc(contact)}</small>` : ""}</span>
      <span class="invite-links">${links}</span>
    </li>`;
}

async function onClick(e) {
  const target = e.target.closest("[data-action]");
  if (!target) return;
  const text = inviteText(current.event, current.message);
  switch (target.dataset.action) {
    case "close": return dialog.close();
    case "copy":
      try {
        await navigator.clipboard.writeText(text);
        toast("Copié la invitación.");
      } catch {
        toast("No pude copiarla. Selecciona el texto y cópialo a mano.", { tone: "error" });
      }
      return;
    case "share":
      try { await navigator.share({ title: current.event.title, text }); } catch {}
  }
}
