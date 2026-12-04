// Fechas en español, como `DateText` de la app: semana de lunes a domingo,
// numeración ISO. Todo se maneja en milisegundos (como llega de CloudKit).

const LOCALE = "es-MX";
const DAY = 86400000;
const formats = new Map();

function format(ms, options) {
  const key = JSON.stringify(options);
  if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat(LOCALE, options));
  return formats.get(key).format(ms);
}

const noDot = (s) => s.replace(/\./g, "");
const upper = (s) => s.toLocaleUpperCase(LOCALE);
const capital = (s) => s.charAt(0).toLocaleUpperCase(LOCALE) + s.slice(1);

export function startOfDay(ms = Date.now()) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export const endOfDay = (ms) => addDays(startOfDay(ms), 1);

export function addDays(ms, days) {
  const d = new Date(ms);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export function addMonths(ms, months) {
  const d = new Date(ms);
  d.setMonth(d.getMonth() + months, 1);
  return d.getTime();
}

export function startOfWeek(ms = Date.now()) {
  const d = new Date(startOfDay(ms));
  return addDays(d.getTime(), -((d.getDay() + 6) % 7));
}

export function startOfMonth(ms = Date.now()) {
  const d = new Date(startOfDay(ms));
  d.setDate(1);
  return d.getTime();
}

export const daysInMonth = (ms) => {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
};

export const isSameDay = (a, b) => startOfDay(a) === startOfDay(b);

/// Semana del año, ISO 8601.
export function weekNumber(ms = Date.now()) {
  const d = new Date(startOfDay(ms));
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const firstThursday = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d - firstThursday) / DAY - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
}

export function dayProgress(ms = Date.now()) {
  return Math.min(1, Math.max(0, (ms - startOfDay(ms)) / DAY));
}

export function yearProgress(ms = Date.now()) {
  const y = new Date(ms).getFullYear();
  const start = new Date(y, 0, 1).getTime();
  const end = new Date(y + 1, 0, 1).getTime();
  return (ms - start) / (end - start);
}

/// Días enteros de `a` a `b` (según el calendario, no según horas).
export const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / DAY);

/// "04"
export const dayNumber = (ms) => String(new Date(ms).getDate()).padStart(2, "0");
/// "4"
export const dayOfMonth = (ms) => String(new Date(ms).getDate());
/// "DICIEMBRE"
export const month = (ms) => upper(format(ms, { month: "long" }));
/// "2026"
export const year = (ms) => String(new Date(ms).getFullYear());
/// "Vie"
export const weekdayShort = (ms) => capital(noDot(format(ms, { weekday: "short" })));
/// "VIERNES"
export const weekdayLong = (ms) => upper(format(ms, { weekday: "long" }));
/// "9:30 a.m."
export const time = (ms) => format(ms, { hour: "numeric", minute: "2-digit" });
/// "vie, 4 dic"
export const shortDay = (ms) => noDot(format(ms, { weekday: "short", day: "numeric", month: "short" }));
/// "4 dic"
export const dayMonth = (ms) => noDot(format(ms, { day: "numeric", month: "short" }));
/// "viernes, 4 de diciembre"
export const longDay = (ms) => format(ms, { weekday: "long", day: "numeric", month: "long" });
/// "10:00 a.m. – 11:00 a.m."
export const range = (a, b) => `${time(a)} – ${time(b)}`;
/// Iniciales de los días, empezando en lunes.
export const weekdayInitials = ["L", "M", "X", "J", "V", "S", "D"];

/// Hora de una tarea a partir de sus minutos desde la medianoche.
export const clock = (minutes, day = Date.now()) => time(startOfDay(day) + minutes * 60000);

/// "Entrega hoy", "Entrega en 15 días · 17 dic", "Venció hace 2 días".
export function due(ms, now = Date.now()) {
  const days = daysBetween(now, ms);
  if (days === 0) return "Entrega hoy";
  if (days === 1) return "Entrega mañana";
  if (days >= 2) return `Entrega en ${days} días · ${dayMonth(ms)}`;
  if (days === -1) return "Venció ayer";
  return `Venció hace ${-days} días`;
}

/// "hoy", "ayer", "hace 18 días".
export function ago(ms, now = Date.now()) {
  const days = daysBetween(ms, now);
  if (days <= 0) return "hoy";
  if (days === 1) return "ayer";
  return `hace ${days} días`;
}

/// "viernes".
export const weekdayName = (ms) => format(ms, { weekday: "long" });

/// "en 25 min", "en 2 h", "ahora"
export function relative(start, now = Date.now()) {
  const minutes = Math.floor((start - now) / 60000);
  if (minutes <= 0) return "ahora";
  if (minutes < 60) return `en ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours === 1 ? "en 1 h" : `en ${hours} h`;
}

/// Valor para un <input type="date"> y de vuelta.
export function toInputDate(ms) {
  if (ms == null) return "";
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function fromInputDate(value) {
  if (!value) return null;
  const [y, m, d] = value.split("-").map(Number);
  return new Date(y, m - 1, d).getTime();
}

export const toInputTime = (minutes) =>
  minutes == null ? "" : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

export function fromInputTime(value) {
  if (!value) return null;
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
