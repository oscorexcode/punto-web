// NOVEDADES: lo nuevo de cada entrega, una sola vez por versión, como en el iPhone.
// Se ve como el recorrido de la app: una tarjeta oscura, paso por paso, y si el
// paso habla de una parte de la app (Proyectos), esa parte queda iluminada.
// Se guarda en este navegador la última entrega vista; quien entra por primera
// vez no la ve. En Ajustes, «Ver las novedades» la vuelve a mostrar.

import { brand, esc } from "../ui.js";

const KEY = "punto.whatsNew.seen";

/// De la más vieja a la más nueva. El mismo contenido que en la app del iPhone.
export const RELEASES = [
  {
    version: "1.1",
    items: [
      {
        title: "iPad y iPhone Duo",
        text: "La app de Punto. ya se acomoda a pantallas anchas: en el iPad y en el iPhone Duo abierto, la barra pasa a un lado y Hoy, Mes y Proyectos se acomodan en columnas.",
      },
      {
        title: "Grupos de proyectos",
        text: "Junta tus proyectos en grupos como «Casa» o «Trabajo». Créalos arriba en Proyectos y elige el grupo de cada proyecto en su encabezado.",
        target: '.pill-tab[data-tab="proyectos"]',
      },
      {
        title: "Proyectos ocultos",
        text: "Abre un proyecto y elige «Ocultar proyecto» para quitarlo de la vista sin borrarlo. Al final de Proyectos, «Mostrar ocultos» lo trae de vuelta.",
        target: '.pill-tab[data-tab="proyectos"]',
      },
      {
        title: "Tareas para varias personas",
        text: "En un proyecto compartido, asigna una tarea a varias personas a la vez. Si estás entre ellas, la verás en Hoy y en Mes como tuya.",
        target: '.pill-tab[data-tab="proyectos"]',
      },
    ],
  },
];

export const latest = () => RELEASES[RELEASES.length - 1].version;

/// «1.10» va después de «1.9».
function compare(a, b) {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

const seen = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
const markSeen = () => { try { localStorage.setItem(KEY, latest()); } catch {} };

/// Al entrar, ya con tus datos cargados. `isNew`: alguien que apenas empieza
/// (sin proyectos ni tareas): para esa persona todo es nuevo, así que no se le muestra.
export function maybeShow({ isNew = false } = {}) {
  const last = seen();
  if (last && compare(last, latest()) >= 0) return false;
  if (!last && isNew) { markSeen(); return false; }
  // Si te saltaste varias entregas, ves lo de todas, la más nueva al final.
  const items = RELEASES.filter((r) => !last || compare(r.version, last) > 0).flatMap((r) => r.items);
  return show(last ? items : RELEASES[RELEASES.length - 1].items);
}

let dialog = null;

/// Muestra los pasos (por omisión, los de la entrega más nueva).
export function show(items = RELEASES[RELEASES.length - 1].items) {
  if (dialog || !items.length) return false;
  let step = 0;
  const opener = document.activeElement;
  dialog = document.createElement("dialog");
  dialog.className = "whats-new";
  dialog.setAttribute("aria-labelledby", "wn-title");
  document.body.append(dialog);

  const finish = () => {
    if (!dialog) return;
    markSeen();
    removeEventListener("resize", place);
    dialog.close();
    dialog.remove();
    dialog = null;
    opener?.focus?.();
  };

  /// Ilumina la parte de la app de la que habla el paso (si se ve en pantalla).
  function place() {
    const hole = dialog?.querySelector(".wn-hole");
    if (!hole) return;
    const el = items[step].target && document.querySelector(items[step].target);
    const r = el?.getBoundingClientRect();
    const visible = r && r.width && r.height && r.bottom > 0 && r.top < innerHeight;
    dialog.classList.toggle("has-target", !!visible);
    if (!visible) return;
    const pad = 6;
    Object.assign(hole.style, {
      left: `${r.left - pad}px`, top: `${r.top - pad}px`,
      width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px`,
      borderRadius: getComputedStyle(el).borderRadius === "0px" ? "16px" : "999px",
    });
  }

  function render() {
    const item = items[step];
    const last = step === items.length - 1;
    dialog.innerHTML = `
      <div class="wn-dim" aria-hidden="true"></div>
      <div class="wn-hole" aria-hidden="true"></div>
      <section class="wn-card">
        <header class="wn-head">
          <span class="wn-count">Novedades · ${step + 1} de ${items.length}</span>
          ${last ? "" : `<button class="wn-skip" data-wn="skip">Saltar</button>`}
        </header>
        <div aria-live="polite">
          <h2 class="wn-title" id="wn-title">${esc(item.title)}</h2>
          <p class="wn-text">${esc(item.text).replace("Punto.", brand())}</p>
        </div>
        <footer class="wn-foot">
          <span class="wn-dots" aria-hidden="true">${items.map((_, i) => `<i class="${i <= step ? "is-on" : ""}"></i>`).join("")}</span>
          <span class="wn-actions">
            ${step > 0 ? `<button class="wn-back" data-wn="back">Atrás</button>` : ""}
            <button class="wn-next" data-wn="next">${last ? "Listo" : "Siguiente"}</button>
          </span>
        </footer>
      </section>`;
    place();
    dialog.querySelector(".wn-next").focus();
  }

  const go = (to) => {
    if (to >= items.length) return finish();
    step = Math.max(0, to);
    render();
  };

  dialog.addEventListener("click", (e) => {
    const action = e.target.closest("[data-wn]")?.dataset.wn;
    if (action === "skip") finish();
    else if (action === "next") go(step + 1);
    else if (action === "back") go(step - 1);
  });
  dialog.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") { e.preventDefault(); go(step + 1); }
    if (e.key === "ArrowLeft" && step > 0) { e.preventDefault(); go(step - 1); }
  });
  // Esc: como «Saltar».
  dialog.addEventListener("cancel", (e) => { e.preventDefault(); finish(); });
  addEventListener("resize", place);

  render();
  dialog.showModal();
  dialog.querySelector(".wn-next").focus();
  return true;
}
