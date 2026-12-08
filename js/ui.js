// Piezas de interfaz compartidas: escapar texto, íconos, avisos y puntos.

export function esc(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/// Íconos de trazo, del mismo peso que los símbolos de la app.
const PATHS = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  week: '<rect x="3.5" y="4" width="17" height="7" rx="2"/><rect x="3.5" y="13" width="17" height="7" rx="2"/>',
  month: '<circle cx="6" cy="6" r="1.6"/><circle cx="12" cy="6" r="1.6"/><circle cx="18" cy="6" r="1.6"/><circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/><circle cx="6" cy="18" r="1.6"/><circle cx="12" cy="18" r="1.6"/><circle cx="18" cy="18" r="1.6"/>',
  projects: '<rect x="3.5" y="8" width="14" height="12.5" rx="2.5"/><path d="M7 5h11a2.5 2.5 0 0 1 2.5 2.5V17"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/>',
  left: '<path d="M14.5 5.5L8 12l6.5 6.5"/>',
  right: '<path d="M9.5 5.5L16 12l-6.5 6.5"/>',
  down: '<path d="M6.5 9.5L12 15l5.5-5.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2M9.5 2.5h5"/>',
  open: '<path d="M8 16L16.5 7.5M9 7h8v8"/>',
  people: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8"/><circle cx="16.5" cy="9.5" r="2.4"/><path d="M16 14.3c2.3.1 4 1.6 4.5 4.2"/>',
  flag: '<path d="M5.5 21V4M5.5 4.5h11l-2 4 2 4h-11"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  tomorrow: '<path d="M4 12h15M13.5 6.5L19 12l-5.5 5.5"/>',
  video: '<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v4h-4"/>',
  exit: '<path d="M14 4.5H6.5v15H14M10.5 12h10M17 8.5l3.5 3.5-3.5 3.5"/>',
  summary: '<path d="M5 20V12M12 20V5M19 20v-6"/>',
  gear: '<path d="M9.9 5.0 L11.1 2.5 L12.9 2.5 L14.1 5.0 L15.4 5.6 L18.0 4.7 L19.3 6.0 L18.4 8.6 L19.0 9.9 L21.5 11.1 L21.5 12.9 L19.0 14.1 L18.4 15.4 L19.3 18.0 L18.0 19.3 L15.4 18.4 L14.1 19.0 L12.9 21.5 L11.1 21.5 L9.9 19.0 L8.6 18.4 L6.0 19.3 L4.7 18.0 L5.6 15.4 L5.0 14.1 L2.5 12.9 L2.5 11.1 L5.0 9.9 L5.6 8.6 L4.7 6.0 L6.0 4.7 L8.6 5.6Z"/><circle cx="12" cy="12" r="3"/>',
  invite: '<circle cx="10" cy="8.5" r="3.5"/><path d="M3.5 19.5c.7-3.4 3.3-5.5 6.5-5.5 1.4 0 2.7.4 3.7 1.1M18 13v6M15 16h6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  archive: '<rect x="3.5" y="4.5" width="17" height="4.5" rx="1"/><path d="M5 9v10.5h14V9M10 13h4"/>',
  hide: '<path d="M3 3l18 18"/><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 8.5 4.2 9.5 6-.4.8-1.3 2-2.6 3.2M6.4 7.6C4.6 8.9 3.1 10.7 2.5 12c1 1.8 4.5 6 9.5 6 1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0"/>',
  download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
  repeat: '<path d="M17 3.5l3 3-3 3M4 11.5v-1a4 4 0 0 1 4-4h12M7 20.5l-3-3 3-3M20 12.5v1a4 4 0 0 1-4 4H4"/>',
};

export function icon(name, size = 20, label = "") {
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${PATHS[name] ?? ""}</svg>`;
}

/// «Punto.» como logo: negritas máximas y el punto final en naranja.
export const brand = (tag = "span", cls = "brand") => `<${tag} class="${cls}" translate="no">Punto<span class="brand-dot">.</span></${tag}>`;

/// Cuadrícula de avance ("Día 54%", "Año 92%").
export function progressDots({ title, total, filled, columns = 12, percent, detail, size = "md" }) {
  const p = percent ?? (total ? Math.round((filled / total) * 100) : 0);
  const dots = Array.from({ length: total }, (_, i) => `<i class="${i < filled ? "on" : ""}"></i>`).join("");
  const label = `${title}: ${detail ? detail + ", " : ""}${p} por ciento`;
  return `
    <figure class="progress progress-${size}" role="img" aria-label="${esc(label)}">
      <figcaption><span>${esc(title)}</span>${detail ? `<span>${esc(detail)}</span>` : ""}<strong>${p}%</strong></figcaption>
      <div class="progress-grid" style="--cols:${columns}">${dots}</div>
    </figure>`;
}

// MARK: Avisos

let toastTimer;

export function toast(message, { tone = "plain" } = {}) {
  let el = document.querySelector(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    document.body.append(el);
  }
  el.textContent = message;
  el.dataset.tone = tone;
  el.classList.add("is-on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-on"), tone === "error" ? 6000 : 2600);
}

/// Pregunta de sí o no con un <dialog> nativo. Devuelve una promesa.
/// Responde `true` (confirmar), `false` (cancelar) o "alt" (la otra opción, si la hay).
export function confirmDialog({ title, message, confirm, cancel = "Cancelar", destructive = false, alternative = null }) {
  return new Promise((resolve) => {
    const dialog = document.createElement("dialog");
    dialog.className = "confirm";
    dialog.innerHTML = `
      <form method="dialog">
        <h2>${esc(title)}</h2>
        ${message ? `<p>${esc(message)}</p>` : ""}
        <div class="confirm-actions${alternative ? " is-stacked" : ""}">
          <button value="no" class="btn btn-quiet">${esc(cancel)}</button>
          ${alternative ? `<button value="alt" class="btn btn-quiet">${esc(alternative)}</button>` : ""}
          <button value="yes" class="btn ${destructive ? "btn-danger" : "btn-solid"}">${esc(confirm)}</button>
        </div>
      </form>`;
    document.body.append(dialog);
    let settled = false;
    const finish = (yes) => {
      if (settled) return;
      settled = true;
      if (dialog.open) dialog.close();
      dialog.remove();
      resolve(yes);
    };
    // Responde al botón en el momento (el evento «close» puede llegar tarde).
    dialog.querySelector("form").addEventListener("submit", (e) => {
      e.preventDefault();
      finish(e.submitter?.value === "alt" ? "alt" : e.submitter?.value === "yes");
    });
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      finish(false);
    });
    dialog.addEventListener("close", () => finish(dialog.returnValue === "yes"));
    dialog.showModal();
    dialog.querySelector("button[value='no']").focus();
  });
}

export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
