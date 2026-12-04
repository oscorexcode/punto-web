// PROYECTOS: tarjetas apiladas como en una cartera (celular) o en cuadrícula
// (pantalla ancha). Al abrir uno, sus tareas en un tablero (Por hacer, En curso,
// Hecho) entre el que se arrastran.

import * as D from "../dates.js";
import * as S from "../store.js";
import { esc, icon } from "../ui.js";
import { addField, taskRow, tone } from "./parts.js";

export function render() {
  const projects = S.sortedProjects();
  const active = projects.filter(S.isActiveProject).length;
  return `
    <div class="projects">
      <header class="view-head" data-cascade="0">
        <div>
          <p class="caption">Proyectos</p>
          <h1 class="display view-title">${projects.length ? `${active} ${active === 1 ? "activo" : "activos"}` : "Nada aún"}</h1>
        </div>
        <button class="icon-btn" data-action="new-project" aria-label="Nuevo proyecto" title="Nuevo proyecto">${icon("plus")}</button>
      </header>
      ${projects.length ? `
      <ol class="wallet" role="list">
        ${projects.map((p, i) => `<li data-cascade="${i + 1}" style="--i:${i}">${card(p)}</li>`).join("")}
      </ol>` : `
      <div class="empty-state" data-cascade="1">
        <p>Agrupa tus tareas en proyectos con fecha de entrega y mira su avance de un vistazo.</p>
        <button class="btn btn-solid" data-action="new-project">Nuevo proyecto</button>
      </div>`}
    </div>`;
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

  return `
    <div class="project">
      <a class="back" href="#/proyectos" data-cascade="0">${icon("left", 16)}Proyectos</a>
      <header class="project-hero tone-${tone(project.tone)}" data-cascade="1">
        <div class="project-hero-top">
          <h1 class="project-name">${esc(project.name)}</h1>
          <span class="num project-pct">${pct}%</span>
        </div>
        <p class="project-due">${project.isShared ? `${icon("people", 15)}Compartido · ` : ""}${project.dueDate != null ? D.due(project.dueDate) : "Sin fecha de entrega"}</p>
        <div class="card-dots" aria-hidden="true">${Array.from({ length: 12 }, (_, i) => `<i class="${i < progress * 12 ? "on" : ""}"></i>`).join("")}</div>
        <div class="project-settings">
          <label class="inline-field">
            <span>Entrega</span>
            <input type="date" data-action="project-due" data-id="${esc(project.recordName)}" value="${D.toInputDate(project.dueDate)}">
          </label>
          <div class="tones" role="radiogroup" aria-label="Tono de la tarjeta">
            ${[0, 1, 2, 3].map((t) => `<button class="tone-swatch tone-${t}" role="radio" aria-checked="${tone(project.tone) === t}" aria-label="Tono ${t + 1}" data-action="project-tone" data-tone="${t}" data-id="${esc(project.recordName)}"></button>`).join("")}
          </div>
        </div>
      </header>

      ${project.notes || project.links.length ? `
      <section class="project-extras" data-cascade="2">
        ${project.notes ? `<div class="notes"><h2 class="caption">Notas</h2><p>${esc(project.notes).replace(/\n/g, "<br>")}</p></div>` : ""}
        ${project.links.length ? `
        <div class="links">
          <h2 class="caption">Enlaces</h2>
          <ul role="list">${project.links.map((l) => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener">${icon("link", 16)}<span>${esc(l.title || service(l.url))}</span><small>${esc(service(l.url))}</small></a></li>`).join("")}</ul>
        </div>` : ""}
      </section>` : ""}

      <div class="board" data-cascade="3">
        ${columns.map(([stage, title, list]) => `
        <section class="column" data-drop-stage="${stage}" data-project="${esc(project.recordName)}" aria-labelledby="col-${stage}">
          <h2 class="caption" id="col-${stage}">${title} <span class="count">${list.length}</span></h2>
          <ul class="tasks" role="list">${list.map((t) => taskRow(t, { hideProject: true })).join("")}</ul>
          ${stage !== "done" ? addField({ project, stage, placeholder: stage === "doing" ? "Añadir en curso…" : "Añadir tarea…" }) : ""}
          ${stage === "done" && !list.length ? `<p class="empty">Lo que termines aparece aquí.</p>` : ""}
        </section>`).join("")}
      </div>
    </div>`;
}

/// «Google Drive», «Canva», «Notion»… o la dirección sin «www.».
function service(url) {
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
