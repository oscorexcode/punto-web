// Buscar (⌘K o /): tareas, proyectos y eventos por su texto.

import * as D from "../dates.js";
import * as S from "../store.js";
import { esc, icon } from "../ui.js";

let dialog = null;

export function open() {
  if (!dialog) create();
  dialog.querySelector("input").value = "";
  results("");
  dialog.showModal();
  dialog.querySelector("input").focus();
}

function create() {
  dialog = document.createElement("dialog");
  dialog.className = "search";
  dialog.setAttribute("aria-label", "Buscar");
  dialog.innerHTML = `
    <div class="search-inner">
      <label class="search-field">
        ${icon("search")}
        <span class="sr-only">Buscar</span>
        <input type="search" placeholder="Buscar tareas, proyectos y eventos…" autocomplete="off" aria-controls="search-results">
        <kbd>Esc</kbd>
      </label>
      <div id="search-results" class="search-results" aria-live="polite"></div>
    </div>`;
  document.body.append(dialog);
  const input = dialog.querySelector("input");
  input.addEventListener("input", () => results(input.value));
  dialog.addEventListener("pointerdown", (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener("click", (e) => {
    const hit = e.target.closest("[data-hit]");
    if (hit) choose(hit);
  });
  dialog.addEventListener("keydown", (e) => {
    const hits = [...dialog.querySelectorAll("[data-hit]")];
    const index = hits.indexOf(document.activeElement);
    // En un campo de búsqueda, Esc solo lo vaciaría: aquí cierra.
    if (e.key === "Escape") {
      e.preventDefault();
      dialog.close();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      (hits[index + 1] ?? hits[0])?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      index <= 0 ? input.focus() : hits[index - 1].focus();
    } else if (e.key === "Enter" && document.activeElement === input && hits[0]) {
      e.preventDefault();
      choose(hits[0]);
    }
  });
}

const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function results(query) {
  const q = norm(query.trim());
  const box = dialog.querySelector(".search-results");
  if (!q) {
    box.innerHTML = `<p class="search-hint">Escribe para buscar. Usa ↑ ↓ para moverte y Enter para abrir.</p>`;
    return;
  }
  const tasks = S.state.tasks.filter((t) => S.isForMe(t) && (norm(t.title).includes(q) || norm(t.notes).includes(q)))
    .sort((a, b) => (a.isDone - b.isDone) || (b.createdAt - a.createdAt)).slice(0, 12);
  const projects = S.state.projects.filter((p) => norm(p.name).includes(q) || norm(p.notes).includes(q)).slice(0, 6);
  const events = S.state.events.filter((e) => norm(e.title).includes(q) || norm(e.location).includes(q))
    .sort((a, b) => Math.abs(a.start - Date.now()) - Math.abs(b.start - Date.now())).slice(0, 6);

  if (!tasks.length && !projects.length && !events.length) {
    box.innerHTML = `<p class="search-hint">Nada con «${esc(query.trim())}».</p>`;
    return;
  }
  const group = (title, items) => items.length ? `<section><h3 class="caption">${title}</h3><ul role="list">${items.join("")}</ul></section>` : "";
  box.innerHTML =
    group("Tareas", tasks.map((t) => `
      <li><button class="hit${t.isDone ? " is-done" : ""}" data-hit="task" data-id="${esc(t.recordName)}">
        <span>${esc(t.title)}</span><small>${esc([t.day != null ? D.shortDay(t.day) : "Sin fecha", t.project?.name, t.isDone ? "Hecha" : ""].filter(Boolean).join(" · "))}</small>
      </button></li>`)) +
    group("Proyectos", projects.map((p) => `
      <li><button class="hit" data-hit="project" data-id="${esc(p.recordName)}">
        <span>${esc(p.name)}</span><small>${p.dueDate != null ? D.due(p.dueDate) : "Sin fecha de entrega"}</small>
      </button></li>`)) +
    group("Eventos", events.map((e) => `
      <li><button class="hit" data-hit="event" data-day="${D.startOfDay(e.start)}">
        <span>${esc(e.title)}</span><small>${D.shortDay(e.start)}${e.isAllDay ? "" : `, ${D.time(e.start)}`}</small>
      </button></li>`));
}

function choose(hit) {
  dialog.close();
  const kind = hit.dataset.hit;
  document.dispatchEvent(new CustomEvent("punto:open", { detail: { kind, id: hit.dataset.id, day: Number(hit.dataset.day) } }));
}
