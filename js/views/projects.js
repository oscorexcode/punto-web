// PROYECTOS: tarjetas apiladas como en una cartera (celular) o en cuadrícula
// (pantalla ancha). Al abrir uno, sus tareas en un tablero (Por hacer, En curso,
// Hecho) entre el que se arrastran.

import * as D from "../dates.js";
import * as S from "../store.js";
import { esc, icon, progressDots } from "../ui.js";
import { addField, taskRow, tone } from "./parts.js";

/// ¿Se ven los proyectos ocultos? (mientras la pestaña esté abierta)
export const view = { showHidden: false };

export function render() {
  const all = S.sortedProjects();
  const projects = all.filter((p) => !S.isHidden(p));
  const hidden = S.hiddenProjects();
  const active = projects.filter(S.isActiveProject).length;
  return `
    <div class="projects">
      <header class="view-head" data-cascade="0">
        <div>
          <p class="caption">Proyectos</p>
          <h1 class="display view-title">${all.length ? `${active} ${active === 1 ? "activo" : "activos"}` : "Nada aún"}</h1>
        </div>
        <button class="icon-btn" data-action="new-project" aria-label="Nuevo proyecto" title="Nuevo proyecto">${icon("plus")}</button>
      </header>
      ${projects.length ? `
      <ol class="wallet" role="list">
        ${projects.map((p, i) => `<li data-cascade="${i + 1}" style="--i:${i}">${card(p)}</li>`).join("")}
      </ol>` : all.length ? `
      <div class="empty-state" data-cascade="1">
        <p>Todos tus proyectos están ocultos.</p>
      </div>` : `
      <div class="empty-state" data-cascade="1">
        <p>Agrupa tus tareas en proyectos con fecha de entrega y mira su avance de un vistazo.</p>
        <button class="btn btn-solid" data-action="new-project">Nuevo proyecto</button>
      </div>`}
      ${hidden.length ? hiddenSection(hidden, projects.length + 1) : ""}
    </div>`;
}

function hiddenSection(hidden, cascade) {
  const count = hidden.length === 1 ? "1 proyecto oculto" : `${hidden.length} proyectos ocultos`;
  return `
      <section class="hidden-projects" aria-labelledby="hidden-head" data-cascade="${cascade}">
        <div class="hidden-head">
          <h2 class="caption" id="hidden-head">${count}</h2>
          <button class="text-btn" data-action="toggle-hidden" aria-expanded="${view.showHidden}" aria-controls="hidden-list">${view.showHidden ? "Esconder" : "Mostrar ocultos"}</button>
        </div>
        ${view.showHidden ? `
        <ul class="hidden-list" id="hidden-list" role="list">
          ${hidden.map((p) => `
          <li>
            <a href="#/proyectos/${encodeURIComponent(p.recordName)}">
              <i class="tone-dot tone-${tone(p.tone)}" aria-hidden="true"></i>
              <span class="one-line">${esc(p.name)}</span>
              <small>${Math.round(S.progress(p) * 100)}%</small>
            </a>
            <button class="btn btn-quiet btn-small" data-action="project-unhide" data-id="${esc(p.recordName)}">Volver a mostrar</button>
          </li>`).join("")}
        </ul>` : ""}
      </section>`;
}

function card(project) {
  const tasks = S.tasksOf(project);
  const done = tasks.filter((t) => t.isDone).length;
  const progress = S.progress(project);
  const pct = Math.round(progress * 100);
  const due = project.dueDate != null ? D.due(project.dueDate) : "Sin fecha de entrega";
  const next = tasks.filter((t) => !t.isDone).sort(S.order)[0];
  return `
    <a class="card tone-${tone(project.tone)}" href="#/proyectos/${encodeURIComponent(project.recordName)}"
       aria-label="${esc(project.name)}. ${project.isShared ? "Compartido. " : ""}${pct} por ciento. ${due}">
      <span class="card-top">
        <span class="card-name">${esc(project.name)}</span>
        <span class="num">${pct}%</span>
      </span>
      <span class="card-due">${project.isShared ? icon("people", 14) : ""}${due}</span>
      ${next ? `<span class="card-next">Sigue: ${esc(next.title)}</span>` : ""}
      <span class="card-dots" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i class="${i < progress * 12 ? "on" : ""}"></i>`).join("")}</span>
      <span class="card-foot">
        <span>${tasks.length ? `${done} de ${tasks.length} tareas` : "Sin tareas"} · creado ${D.dayMonth(project.createdAt)}</span>
        ${icon("open", 18)}
      </span>
    </a>`;
}

// MARK: Detalle

export function renderDetail(id) {
  const project = S.projectById(id);
  if (!project) {
    return `
      <div class="project">
        <a class="back" href="#/proyectos">${icon("left", 16)}Proyectos</a>
        <p class="empty">${S.state.loaded ? "Este proyecto ya no existe o no lo compartieron contigo." : "Cargando…"}</p>
      </div>`;
  }
  const tasks = S.tasksOf(project).sort(S.order);
  const progress = S.progress(project);
  const pct = Math.round(progress * 100);
  const columns = [
    ["todo", "Por hacer", tasks.filter((t) => !t.isDone && !t.isActive)],
    ["doing", "En curso", tasks.filter((t) => !t.isDone && t.isActive)],
    ["done", "Hecho", tasks.filter((t) => t.isDone)],
  ];
  const pid = esc(project.recordName);

  return `
    <div class="project">
      <a class="back" href="#/proyectos" data-cascade="0">${icon("left", 16)}Proyectos</a>
      <div class="project-layout">
        <div class="project-main">
          <header class="project-hero tone-${tone(project.tone)}" data-cascade="1">
            <p class="caption">Proyecto${project.isShared ? " · compartido" : ""}</p>
            <div class="project-hero-top">
              <h1 class="project-name">${esc(project.name)}</h1>
              <span class="num project-pct">${pct}%</span>
            </div>
            <div class="project-hero-foot">
              <span class="project-due">${project.isShared ? icon("people", 15) : ""}${project.dueDate != null ? D.due(project.dueDate) : "Sin fecha de entrega"}</span>
              <button class="hero-btn" data-action="project-people" data-id="${pid}">${icon(project.isShared ? "people" : "invite", 16)}${project.isShared ? "Personas" : "Invitar"}</button>
              <div class="tones" role="radiogroup" aria-label="Tono de la tarjeta">
                ${[0, 1, 2, 3].map((t) => `<button class="tone-swatch tone-${t}" role="radio" aria-checked="${tone(project.tone) === t}" aria-label="${TONES[t]}" title="${TONES[t]}" data-action="project-tone" data-tone="${t}" data-id="${pid}"></button>`).join("")}
              </div>
            </div>
          </header>

          ${project.isShared ? boardAssignee(project) : ""}
          <div class="board" data-cascade="3">
            ${columns.map(([stage, title, list]) => `
            <section class="column" data-drop-stage="${stage}" data-project="${pid}" aria-labelledby="col-${stage}">
              <h2 class="caption" id="col-${stage}">${title} <span class="count">${list.length}</span></h2>
              <ul class="tasks" role="list">${list.map((t) => taskRow(t, { hideProject: true })).join("")}</ul>
              ${stage !== "done" ? addField({ project, stage, placeholder: stage === "doing" ? "Añadir en curso…" : "Añadir tarea…" }) : ""}
              ${stage === "done" && !list.length ? `<p class="empty">Lo que termines aparece aquí.</p>` : ""}
            </section>`).join("")}
          </div>
          ${tasks.length ? `<p class="project-hint">Abre una tarea para darle día, hora o repetirla. Arrástrala de una columna a otra para cambiar su estado.</p>` : ""}
        </div>

        <aside class="project-side" aria-label="Fechas, avance, notas y enlaces">
          ${dates(project)}
          <section class="panel project-meters" data-cascade="2" aria-label="Tiempo y avance">
            ${timeMeter(project)}
            ${progressDots({
              title: tasks.length ? `Avance · ${tasks.filter((t) => t.isDone).length} de ${tasks.length}` : "Avance",
              total: 24, filled: Math.floor(progress * 24), percent: pct,
            })}
          </section>

          <section class="panel project-notes" data-cascade="4">
            <h2 class="caption"><label for="notes-${pid}">Notas</label></h2>
            <textarea id="notes-${pid}" data-action="project-notes" data-id="${pid}" rows="4" placeholder="Ideas, acuerdos, datos del cliente…">${esc(project.notes)}</textarea>
          </section>

          <section class="panel project-links" data-cascade="5" aria-labelledby="links-${pid}">
            <h2 class="caption" id="links-${pid}">Enlaces${project.links.length ? ` <span class="count">${project.links.length}</span>` : ""}</h2>
            ${project.links.length ? `<ul class="links" role="list">${project.links.map((l) => linkRow(l, pid)).join("")}</ul>` : ""}
            <form class="add-field" data-action="add-link" data-id="${pid}" autocomplete="off">
              <label>
                ${icon("plus", 16)}
                <span class="sr-only">Añadir enlace</span>
                <input name="url" placeholder="Añadir enlace…" spellcheck="false" autocapitalize="off" enterkeyhint="done">
              </label>
            </form>
            <p class="links-hint">Pega la dirección. Para darle nombre, escríbelo antes: <em>Diseño figma.com/…</em></p>
          </section>

          <div class="project-danger" data-cascade="6">
            ${S.isHidden(project)
              ? `<p class="links-hint">Oculto en la lista de Proyectos (solo en este navegador).</p>
                 <button class="btn btn-quiet btn-small" data-action="project-unhide" data-id="${pid}">Volver a mostrar</button>`
              : `<button class="btn btn-quiet btn-small" data-action="project-hide" data-id="${pid}">${icon("hide", 16)}Ocultar proyecto</button>`}
            ${project.scope === "shared"
              ? `<p class="links-hint">Te compartieron este proyecto. Para salir de él, hazlo desde el iPhone: Personas › Salir del proyecto.</p>`
              : `<button class="btn btn-quiet btn-small danger" data-action="project-delete" data-id="${pid}">${icon("trash", 16)}Eliminar proyecto</button>`}
          </div>
        </aside>
      </div>
    </div>`;
}

const TONES = ["Negro", "Gris oscuro", "Gris", "Hueso"];

/// Para quién son las tareas que se añaden en el tablero (tú, si no cambias nada).
export const newAssignee = {};

function boardAssignee(project) {
  const pid = project.recordName;
  if (!S.state.members[pid]) S.loadMembers(project);
  const people = S.assignable(project);
  const chosen = newAssignee[pid] ?? S.state.me;
  return `
          <div class="board-assignee" data-cascade="3">
            <label for="assignee-${esc(pid)}">Las tareas nuevas son para</label>
            <select id="assignee-${esc(pid)}" data-action="board-assignee" data-id="${esc(pid)}">
              <option value="" ${chosen === "" ? "selected" : ""}>Nadie</option>
              ${people.some((m) => m.isMe) ? "" : `<option value="${esc(S.state.me ?? "")}" ${chosen === S.state.me ? "selected" : ""}>Ti</option>`}
              ${people.map((m) => `<option value="${esc(m.assignID)}" ${chosen === m.assignID ? "selected" : ""}>${esc(m.isMe ? "Ti" : m.label)}</option>`).join("")}
            </select>
          </div>`;
}

/// Creado · Quedan · Entrega, como en la app.
function dates(project) {
  const left = project.dueDate == null ? null : D.daysBetween(Date.now(), project.dueDate);
  const total = totalDays(project);
  const leftValue = left == null ? "—" : left < 0 ? "Vencido" : left === 0 ? "Hoy" : left === 1 ? "1 día" : `${left} días`;
  return `
    <section class="panel project-dates" data-cascade="2" aria-label="Fechas del proyecto">
      <div>
        <span class="caption">Creado</span>
        <strong>${D.dayMonth(project.createdAt)}</strong>
        <small>${D.ago(project.createdAt)}</small>
      </div>
      <div>
        <span class="caption">Quedan</span>
        <strong class="${left != null && left <= 0 ? "is-due" : ""}">${leftValue}</strong>
        <small>${total ? `de ${total} ${total === 1 ? "día" : "días"}` : "sin fecha"}</small>
      </div>
      <div class="due-pick">
        <span class="caption"><label for="due-${esc(project.recordName)}">Entrega</label></span>
        <strong>${project.dueDate != null ? D.dayMonth(project.dueDate) : "—"}</strong>
        <small>${project.dueDate != null ? D.weekdayName(project.dueDate) : "añadir fecha"}</small>
        <input id="due-${esc(project.recordName)}" class="due-input" type="date" data-action="project-due" data-id="${esc(project.recordName)}" value="${D.toInputDate(project.dueDate)}" aria-label="Fecha de entrega">
        ${project.dueDate != null ? `<button class="text-btn due-clear" data-action="project-due-clear" data-id="${esc(project.recordName)}">Quitar fecha</button>` : ""}
      </div>
    </section>`;
}

/// Días entre que se creó y la entrega (mínimo 1). `null` sin fecha.
function totalDays(project) {
  if (project.dueDate == null) return null;
  return Math.max(D.daysBetween(project.createdAt, project.dueDate), 1);
}

/// «Tiempo · día 9 de 27»: cuánto del plazo ya pasó.
function timeMeter(project) {
  const total = totalDays(project);
  if (!total) return `<p class="meter-empty"><span class="caption">Tiempo</span><span>Ponle fecha de entrega para ver cuánto plazo queda.</span></p>`;
  const left = D.daysBetween(Date.now(), project.dueDate);
  const elapsed = Math.min(Math.max(total - left, 0), total);
  return progressDots({
    title: left < 0 ? "Tiempo · vencido" : `Tiempo · día ${Math.min(elapsed + 1, total)} de ${total}`,
    total: 24, filled: Math.floor((elapsed / total) * 24),
  });
}

function linkRow(link, pid) {
  const name = link.title || service(link.url);
  return `
    <li class="link-row">
      <a href="${esc(link.url)}" target="_blank" rel="noopener">
        <span class="link-icon" aria-hidden="true">${icon("link", 16)}</span>
        <span class="link-text"><span>${esc(name)}</span><small>${esc(service(link.url))}</small></span>
        ${icon("open", 14)}
      </a>
      <button class="icon-btn" data-action="remove-link" data-id="${pid}" data-link="${esc(link.id)}" aria-label="Quitar el enlace ${esc(name)}" title="Quitar">${icon("close", 16)}</button>
    </li>`;
}

/// Agrega «https://» si se escribió sin él. `null` si no parece una dirección.
export function normalizedURL(text) {
  const clean = text.trim();
  if (!clean || /\s/.test(clean)) return null;
  const full = clean.includes("://") ? clean : "https://" + clean;
  try {
    return new URL(full).hostname.includes(".") ? full : null;
  } catch {
    return null;
  }
}

/// «Diseño figma.com/abc» → nombre «Diseño»; solo la dirección → el servicio.
export function linkFrom(text) {
  const parts = text.trim().split(/\s+/);
  const url = normalizedURL(parts.pop() ?? "");
  if (!url) return null;
  return { id: crypto.randomUUID().toUpperCase(), title: parts.join(" ") || service(url), url };
}

/// «Google Drive», «Canva», «Notion»… o la dirección sin «www.».
export function service(url) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return url;
  }
  const known = [
    ["docs.google.com", "Google Docs"], ["drive.google.com", "Google Drive"], ["canva.com", "Canva"],
    ["notion.so", "Notion"], ["notion.site", "Notion"], ["figma.com", "Figma"], ["dropbox.com", "Dropbox"],
    ["youtube.com", "YouTube"], ["youtu.be", "YouTube"], ["icloud.com", "iCloud"], ["trello.com", "Trello"], ["miro.com", "Miro"],
  ];
  const match = known.find(([h]) => host === h || host.endsWith("." + h));
  return match ? match[1] : host.replace(/^www\./, "");
}
