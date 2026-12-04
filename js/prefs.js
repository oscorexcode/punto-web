// Ajustes de este navegador. Los de la app viven en el iCloud del iPhone (en
// un almacén que la web no puede leer), así que aquí se guardan aparte.

const KEYS = {
  theme: "punto.theme",
  firstName: "punto.profile.firstName",
  lastName: "punto.profile.lastName",
  eventLead: "punto.reminders.eventLead",
  focusMinutes: "punto.focus.minutes",
};
const DEFAULTS = { theme: "auto", firstName: "", lastName: "", eventLead: 10, focusMinutes: 25 };

export const bus = new EventTarget();

export function get(name) {
  const raw = localStorage.getItem(KEYS[name]);
  if (raw == null) return DEFAULTS[name];
  if (typeof DEFAULTS[name] !== "number") return raw;
  return Number.isFinite(Number(raw)) ? Number(raw) : DEFAULTS[name];
}

export function set(name, value) {
  value === "" || value == null ? localStorage.removeItem(KEYS[name]) : localStorage.setItem(KEYS[name], String(value));
  bus.dispatchEvent(new CustomEvent("change", { detail: name }));
}

/// Nombre que escribiste en Ajustes (vacío si no escribiste ninguno).
export const fullName = () => [get("firstName"), get("lastName")].filter(Boolean).join(" ");

// MARK: Claro u oscuro

const system = matchMedia("(prefers-color-scheme: dark)");

export function applyTheme() {
  const theme = get("theme");
  const dark = theme === "dark" || (theme === "auto" && system.matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#1C1C1C" : "#ECE7DF");
}

export const isDark = () => document.documentElement.dataset.theme === "dark";

system.addEventListener("change", applyTheme);
