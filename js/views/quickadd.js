// Añadir (+): una tarea, un evento, una sesión (con Meet, FaceTime o sin video)
// o un proyecto, como la hoja rápida de la app. Evento y sesión usan la misma
// hoja; el evento empieza sin videollamada.

import * as D from "../dates.js";
import * as google from "../google.js";
import * as S from "../store.js";
import { esc, icon, toast } from "../ui.js";
import * as invite from "./invite.js";

let dialog = null;
let kind = "task";
let draft = {};

export function open(initialKind = "task", preset = {}) {
  kind = initialKind;
  draft = { day: D.startOfDay(), priority: 0, tone: 0, ...sessionDefaults(), video: defaultVideo(kind), ...preset };
  if (!dialog) create();
  render();
  dialog.showModal();
  dialog.querySelector("[name=title]")?.focus();
}

function create() {
  dialog = document.createElement("dialog");
  dialog.className = "quick";
  dialog.setAttribute("aria-labelledby", "quick-heading");
  document.body.append(dialog);
  dialog.addEventListener("click", onClick);
  dialog.addEventListener("submit", onSubmit);
  dialog.addEventListener("input", (e) => { if (e.target.name) draft[e.target.name] = e.target.value; });
  dialog.addEventListener("change", (e) => {
    if (e.target.name === "project") {
      // En un proyecto compartido aparece «Para».
      draft.title = dialog.querySelector("[name=title]")?.value ?? draft.title;
      draft.project = e.target.value;
      draft.assignee = undefined;
      render();
      return dialog.querySelector("[name=project]")?.focus();
    }
    if (e.target.name !== "dayInput") return;
    draft.title = dialog.querySelector("[name=title]")?.value ?? draft.title;
    draft.day = D.fromInputDate(e.target.value);
    render();
    dialog.querySelector("[name=dayInput]")?.focus();
  });
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.name === "guest" && e.target.value.trim()) {
      e.preventDefault();
      addGuest();
    }
  });
  dialog.addEventListener("pointerdown", (e) => { if (e.target === dialog) dialog.close(); });
}

function render() {
  const today = D.startOfDay();
  const projects = S.pickableProjects().filter(S.isActiveProject);
  dialog.innerHTML = `
    <form class="quick-inner" method="dialog">
      <header class="quick-head">
        <h2 id="quick-heading" class="sr-only">Añadir</h2>
        <div class="segmented" role="radiogroup" aria-label="Qué añadir">
          <button type="button" role="radio" aria-checked="${kind === "task"}" data-action="kind" data-kind="task">Tarea</button>
          <button type="button" role="radio" aria-checked="${kind === "event"}" data-action="kind" data-kind="event">Evento</button>
          <button type="button" role="radio" aria-checked="${kind === "session"}" data-action="kind" data-kind="session">Sesión</button>
          <button type="button" role="radio" aria-checked="${kind === "project"}" data-action="kind" data-kind="project">Proyecto</button>
        </div>
        <button type="button" class="icon-btn" data-action="close" aria-label="Cerrar">${icon("close")}</button>
      </header>

      ${kind === "task" ? `
      <label class="sr-only" for="quick-title">Tarea</label>
      <input id="quick-title" class="quick-title" name="title" placeholder="¿Qué hay que hacer? Ej.: Llamar a Lucía…" autocomplete="off" required maxlength="300" value="${esc(draft.title ?? "")}">
      <div class="quick-row">
        <div class="chips" role="group" aria-label="Día">
          ${[["Hoy", today], ["Mañana", D.addDays(today, 1)], ["Sin fecha", null]].map(([label, value]) =>
            `<button type="button" class="chip${(value == null ? draft.day == null : draft.day === value) ? " is-on" : ""}" data-action="day" data-day="${value ?? ""}">${label}</button>`).join("")}
          <input type="date" name="dayInput" aria-label="Otro día" value="${D.toInputDate(draft.day)}">
        </div>
        <label class="inline-field">${icon("timer", 16)}<span class="sr-only">Hora</span>
          <input type="time" name="time" value="${esc(draft.time ?? "")}" ${draft.day == null ? "disabled" : ""}></label>
      </div>
      <div class="quick-row">
        <label class="inline-field"><span>Proyecto</span>
          <select name="project">
            <option value="">Sin proyecto</option>
            ${projects.map((p) => `<option value="${esc(p.recordName)}" ${draft.project === p.recordName ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
          </select>
        </label>
        <div class="segmented compact" role="radiogroup" aria-label="Prioridad">
          ${S.PRIORITIES.map((label, i) => `<button type="button" role="radio" aria-checked="${draft.priority === i}" aria-label="Prioridad ${label.toLowerCase()}" data-action="priority" data-priority="${i}">${i ? "!".repeat(i) : "–"}</button>`).join("")}
        </div>
      </div>
      ${assigneeRow(S.projectById(draft.project))}
      <button class="btn btn-solid wide" value="add">Añadir tarea</button>` : isEvent() ? sessionForm() : `
      <label class="sr-only" for="quick-title">Nombre del proyecto</label>
      <input id="quick-title" class="quick-title" name="title" placeholder="Nombre del proyecto. Ej.: Mudanza…" autocomplete="off" required maxlength="120" value="${esc(draft.title ?? "")}">
      <div class="quick-row">
        <label class="inline-field"><span>Entrega</span><input type="date" name="due" value="${esc(draft.due ?? "")}"></label>
        <div class="tones" role="radiogroup" aria-label="Tono de la tarjeta">
          ${[0, 1, 2, 3].map((t) => `<button type="button" class="tone-swatch tone-${t}" role="radio" aria-checked="${draft.tone === t}" aria-label="Tono ${t + 1}" data-action="tone" data-tone="${t}"></button>`).join("")}
        </div>
      </div>
      ${S.groupsSorted().length ? `
      <div class="quick-row">
        <label class="inline-field"><span>Grupo</span>
          <select name="group">
            <option value="">Sin grupo</option>
            ${S.groupsSorted().map((g) => `<option value="${esc(g.key)}" ${(draft.group ?? draft.groupKey) === g.key ? "selected" : ""}>${esc(g.name)}</option>`).join("")}
          </select>
        </label>
      </div>` : ""}
      <button class="btn btn-solid wide" value="add">Crear proyecto</button>`}
    </form>`;
}

/// «Para»: tú (si no cambias nada), nadie o alguien del proyecto compartido.
function assigneeRow(project) {
  if (!project?.isShared) return "";
  const loaded = !!S.state.members[project.recordName];
  if (!loaded) S.loadMembers(project).then(() => dialog.open && kind === "task" && keepAndRender());
  const chosen = draft.assignee ?? S.state.me;
  const people = S.assignable(project);
  return `
      <div class="quick-row">
        <label class="inline-field"><span>Para</span>
          <select name="assignee">
            <option value="" ${chosen === "" ? "selected" : ""}>Nadie</option>
            ${people.some((m) => m.isMe) ? "" : `<option value="${esc(S.state.me ?? "")}" ${chosen === S.state.me ? "selected" : ""}>Tú</option>`}
            ${people.map((m) => `<option value="${esc(m.assignID)}" ${chosen === m.assignID ? "selected" : ""}>${esc(m.label)}</option>`).join("")}
          </select>
        </label>
      </div>`;
}

// MARK: Evento y sesión

/// Evento y sesión se guardan igual (en la agenda); cambian el video y las palabras.
const isEvent = () => kind === "event" || kind === "session";
const WORDS = {
  event: { name: "Evento", placeholder: "Nuevo evento. Ej.: Comida con Ana", saved: "Evento programado", none: "Un evento sin videollamada.", it: "prográmalo", failed: "No se pudo programar el evento.", googleOnly: "Quedó en tu Google Calendar, pero no pude guardarlo en Punto." },
  session: { name: "Sesión", placeholder: "Sesión con… Ej.: Asesoría con Lucía", saved: "Sesión programada", none: "Una junta sin videollamada.", it: "prográmala", failed: "No se pudo programar la sesión.", googleOnly: "Quedó en tu Google Calendar, pero no pude guardarla en Punto." },
};
const words = () => WORDS[kind] ?? WORDS.session;

/// Como la app: el evento empieza sin video; la sesión, con Meet si se puede.
function defaultVideo(forKind) {
  if (forKind !== "session") return "none";
  return google.isConfigured() ? "meet" : "facetime";
}

/// La próxima hora en punto, 60 minutos, aviso 10 min antes.
function sessionDefaults() {
  const next = new Date(Date.now() + 3600000);
  next.setMinutes(0, 0, 0);
  return {
    sessionDate: D.toInputDate(next.getTime()),
    sessionTime: `${String(next.getHours()).padStart(2, "0")}:00`,
    duration: 60, reminder: "10", guests: [], message: "", facetime: "",
  };
}

const VIDEOS = [["meet", "Meet"], ["facetime", "FaceTime"], ["none", "Sin video"]];

function sessionForm() {
  if (draft.video === "meet") google.loadScript().catch(() => {});
  return `
      <label class="sr-only" for="quick-title">${words().name}</label>
      <input id="quick-title" class="quick-title" name="title" placeholder="${words().placeholder}" autocomplete="off" required maxlength="300" value="${esc(draft.title ?? "")}">
      <div class="quick-row">
        <label class="inline-field"><span>Día</span><input type="date" name="sessionDate" value="${esc(draft.sessionDate)}" required></label>
        <label class="inline-field"><span>Hora</span><input type="time" name="sessionTime" value="${esc(draft.sessionTime)}" required></label>
      </div>
      <div class="quick-row">
        <div class="chips" role="radiogroup" aria-label="Duración">
          ${[30, 45, 60, 90].map((m) => `<button type="button" class="chip${draft.duration === m ? " is-on" : ""}" role="radio" aria-checked="${draft.duration === m}" data-action="duration" data-minutes="${m}">${m} min</button>`).join("")}
        </div>
        <label class="inline-field">${icon("bell", 16)}<span class="sr-only">Recordar</span>
          <select name="reminder">
            ${[["-1", "Sin aviso"], ["5", "5 min antes"], ["10", "10 min antes"], ["30", "30 min antes"], ["60", "1 h antes"]].map(([v, label]) => `<option value="${v}" ${draft.reminder === v ? "selected" : ""}>${label}</option>`).join("")}
          </select>
        </label>
      </div>

      <div class="quick-block">
        <div class="quick-block-head">
          <span class="quick-label">Video</span>
          <div class="segmented compact" role="radiogroup" aria-label="Videollamada">
            ${VIDEOS.map(([v, label]) => `<button type="button" role="radio" aria-checked="${draft.video === v}" data-action="video" data-video="${v}" ${v === "meet" && !google.isConfigured() ? "disabled" : ""}>${label}</button>`).join("")}
          </div>
        </div>
        ${videoDetails()}
      </div>

      <div class="quick-block">
        <div class="quick-block-head">
          <span class="quick-label">Invitados</span>
        </div>
        ${draft.guests.length ? `<ul class="guest-chips" role="list">${draft.guests.map((g, i) => `
          <li class="guest-chip"><span>${esc(g.name || g.email || g.phone)}</span><button type="button" data-action="guest-remove" data-index="${i}" aria-label="Quitar a ${esc(g.name || g.email || g.phone)}">${icon("close", 14)}</button></li>`).join("")}</ul>` : ""}
        <div class="guest-add">
          <label class="sr-only" for="quick-guest">Invitado</label>
          <input id="quick-guest" name="guest" placeholder="Nombre y correo o teléfono" autocomplete="off" enterkeyhint="done" value="${esc(draft.guest ?? "")}">
          <button type="button" class="btn btn-quiet btn-small" data-action="guest-add">Añadir</button>
        </div>
        ${draft.guests.length ? `
        <label class="sr-only" for="quick-message">Mensaje para tus invitados</label>
        <textarea id="quick-message" name="message" rows="2" placeholder="Mensaje para tus invitados (opcional)">${esc(draft.message)}</textarea>
        <p class="quick-note">${draft.video === "meet"
          ? "Google les manda la invitación por correo a quienes tienen correo. Al final te dejo el mensaje listo para WhatsApp."
          : "Al final te dejo el mensaje con el día, la hora y el enlace, listo para WhatsApp o correo."}</p>` : ""}
      </div>

      <p class="quick-note">${draft.video === "meet"
        ? "Se guarda en tu Google Calendar y en Punto."
        : `Se guarda en Punto.: la ves aquí y en tu iPhone. Para que también salga en Calendario de Apple, ${words().it} desde el iPhone.`}</p>
      <button class="btn btn-solid wide" value="add" ${draft.saving ? "disabled" : ""}>${draft.saving ? "Programando…" : "Programar"}</button>`;
}

function videoDetails() {
  if (draft.video === "meet") {
    return google.isLinked()
      ? `<p class="quick-note">Se crea con su enlace de Meet en el Google Calendar de <strong>${esc(google.email() ?? "tu cuenta")}</strong>. <button type="button" class="text-btn" data-action="google-connect">Cambiar cuenta</button></p>`
      : `<p class="quick-note">Se crea en tu Google Calendar con su enlace de Meet. Al programar te pido entrar con Google. <button type="button" class="text-btn" data-action="google-connect">Conectar ahora</button></p>`;
  }
  if (draft.video === "facetime") {
    return `
        <label class="sr-only" for="quick-facetime">Enlace de FaceTime</label>
        <input id="quick-facetime" class="quick-link" name="facetime" placeholder="Pega el enlace de FaceTime (opcional)" autocomplete="off" spellcheck="false" autocapitalize="off" value="${esc(draft.facetime)}">
        <p class="quick-note">El enlace solo lo crea FaceTime: en tu Mac o iPhone abre FaceTime › Crear enlace › Copiar, y pégalo aquí.${google.isConfigured() ? "" : " Meet se activa en la web con tu cuenta de Google (Ajustes › Cuentas)."}</p>`;
  }
  return `<p class="quick-note">${words().none}${google.isConfigured() ? "" : " Meet se activa en la web con tu cuenta de Google (Ajustes › Cuentas)."}</p>`;
}

/// «Lucía lucia@correo.com» o «Diego +52 55 1234 5678» → invitado.
function guestFrom(text) {
  const email = text.match(/[^\s<>]+@[^\s<>]+\.[^\s<>]+/)?.[0];
  const phone = email ? null : text.match(/\+?\d[\d\s().-]{6,}\d/)?.[0];
  if (!email && !phone) return null;
  const name = text.replace(email ?? phone, "").replace(/[<>,;]/g, " ").trim().replace(/\s+/g, " ");
  return { email: email ? email.toLowerCase() : "", name: name || null, phone: phone ? phone.replace(/[^\d+]/g, "") : null };
}

function addGuest() {
  const input = dialog.querySelector("[name=guest]");
  const text = input?.value.trim();
  if (!text) return false;
  const guest = guestFrom(text);
  if (!guest) {
    toast("Escribe un correo o un teléfono. Ej.: Lucía lucia@correo.com", { tone: "error" });
    return false;
  }
  const key = guest.email || guest.phone;
  if (!draft.guests.some((g) => (g.email || g.phone) === key)) draft.guests = [...draft.guests, guest];
  draft.guest = "";
  keepAndRender();
  dialog.querySelector("[name=guest]")?.focus();
  return true;
}

/// Enlace de FaceTime: solo uno de facetime.apple.com (o vacío).
function faceTimeLink(text) {
  const value = text.trim();
  if (!value) return { link: null };
  try {
    const url = new URL(/^https?:\/\//.test(value) ? value : `https://${value}`);
    if (url.hostname === "facetime.apple.com") return { link: url.href };
  } catch {}
  return { error: "Ese no es un enlace de FaceTime. Se ve así: facetime.apple.com/join#…" };
}

async function saveSession(form, title) {
  addGuest();
  const date = D.fromInputDate(form.elements.sessionDate.value);
  const minute = D.fromInputTime(form.elements.sessionTime.value);
  if (date == null || minute == null) return toast("Elige el día y la hora.", { tone: "error" });
  const start = date + minute * 60000;
  const end = start + draft.duration * 60000;
  const reminderMinutes = Number(draft.reminder);
  const guests = draft.guests;
  const facetime = draft.video === "facetime" ? faceTimeLink(draft.facetime) : { link: null };
  if (facetime.error) return toast(facetime.error, { tone: "error" });

  // Google tiene que abrirse en este mismo clic, antes de cualquier espera.
  const connecting = draft.video === "meet" && !google.isConnected() ? google.connect() : null;
  draft.saving = true;
  keepAndRender();
  try {
    await connecting;
    let event;
    if (draft.video === "meet") {
      const created = await google.createSession({
        title, notes: "", start, end, reminderMinutes,
        emails: [...new Set(guests.map((g) => g.email).filter(Boolean))],
      });
      event = {
        id: "g:" + created.id, title: created.title, start: created.start, end: created.end, source: "google",
        meetURL: created.meetURL, htmlLink: created.htmlLink, attendees: created.attendees, guests, reminderMinutes,
      };
    } else {
      event = { id: S.newID(), title, start, end, source: "local", meetURL: facetime.link, attendees: [], guests, reminderMinutes };
    }
    const saved = await S.addEvent(event).catch((error) => {
      // Ya está en Google Calendar: avisarlo para no crearla dos veces.
      if (draft.video === "meet") error.message = `${words().googleOnly} (${error.message})`;
      throw error;
    });
    const message = draft.message;
    draft.saving = false;
    dialog.close();
    toast(`${words().saved} para ${D.isSameDay(start, Date.now()) ? "hoy" : D.shortDay(start)} a las ${D.time(start)}`);
    if (guests.length) invite.open(saved, { message, emailedByGoogle: draft.video === "meet" });
  } catch (error) {
    draft.saving = false;
    keepAndRender();
    toast(error.message || words().failed, { tone: "error" });
  }
}

/// Vuelve a dibujar sin perder lo escrito ni el foco.
function keepAndRender() {
  const focused = document.activeElement?.name;
  draft.title = dialog.querySelector("[name=title]")?.value ?? draft.title;
  render();
  if (focused) dialog.querySelector(`[name=${focused}]`)?.focus();
}

function onClick(e) {
  const target = e.target.closest("[data-action]");
  if (!target) return;
  const keep = () => { draft.title = dialog.querySelector("[name=title]")?.value ?? draft.title; };
  switch (target.dataset.action) {
    case "close": return dialog.close();
    case "kind":
      keep();
      if (target.dataset.kind !== kind) draft.video = defaultVideo(target.dataset.kind);
      kind = target.dataset.kind;
      break;
    case "day": keep(); draft.day = target.dataset.day ? Number(target.dataset.day) : null; break;
    case "priority": keep(); draft.priority = Number(target.dataset.priority); break;
    case "tone": keep(); draft.tone = Number(target.dataset.tone); break;
    case "duration": keep(); draft.duration = Number(target.dataset.minutes); break;
    case "video": keep(); draft.video = target.dataset.video; break;
    case "guest-add": return addGuest();
    case "guest-remove":
      draft.guests = draft.guests.filter((_, i) => i !== Number(target.dataset.index));
      return keepAndRender();
    case "google-connect":
      keep();
      return google.connect({ choose: google.isLinked() }).then(() => keepAndRender(), (error) => toast(error.message, { tone: "error" }));
    default: return;
  }
  render();
  dialog.querySelector(`[data-action="${target.dataset.action}"][aria-checked="true"], [data-action="${target.dataset.action}"].is-on`)?.focus();
}

async function onSubmit(e) {
  e.preventDefault();
  const form = e.target;
  const title = form.elements.title.value.trim();
  if (!title) return;
  if (isEvent()) return draft.saving ? undefined : saveSession(form, title);
  if (kind === "task") {
    const picked = D.fromInputDate(form.elements.dayInput.value);
    const day = picked ?? draft.day;
    const project = S.projectById(form.elements.project.value);
    const assignee = project?.isShared && form.elements.assignee ? form.elements.assignee.value : null;
    const person = assignee ? S.assignable(project).find((m) => m.assignID === assignee) : null;
    dialog.close();
    const task = await S.addTask({
      title, day, project, priority: draft.priority,
      minuteOfDay: day == null ? null : D.fromInputTime(form.elements.time.value),
      ...(project?.isShared ? {
        assigneeID: assignee || null,
        assigneeName: !assignee ? null : person?.name ?? (assignee === S.state.me ? S.state.userName || null : null),
      } : {}),
    });
    if (task) toast(day == null ? "Tarea añadida, sin fecha." : `Tarea añadida para ${D.isSameDay(day, Date.now()) ? "hoy" : D.shortDay(day)}.`);
  } else {
    dialog.close();
    const group = form.elements.group ? S.groupByKey(form.elements.group.value) : null;
    const project = await S.addProject({ name: title, tone: draft.tone, dueDate: D.fromInputDate(form.elements.due.value) });
    if (project && group) S.setGroup(project, group);
    if (project) location.hash = `#/proyectos/${encodeURIComponent(project.recordName)}`;
  }
}
