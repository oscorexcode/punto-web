// Google Calendar desde la web, para sesiones con Meet: el evento se crea en tu
// Google Calendar con su enlace de Meet, y Google manda la invitación por correo
// a los invitados que tienen correo. Igual que `GoogleSessions` en la app.
//
// Se entra con la ventana de Google (Google Identity Services). El permiso dura
// una hora: se guarda en esta pestaña (sobrevive al refrescar) y la cuenta se
// recuerda en el navegador, así que al vencer se renueva sin volver a preguntar.
// «Cerrar sesión» o «Desconectar» borran las dos cosas.

import { config } from "../config.js";

const SCOPES = "https://www.googleapis.com/auth/calendar.events openid email";
const API = "https://www.googleapis.com/calendar/v3";

const TOKEN_KEY = "punto.google.token"; // sessionStorage: el permiso de esta pestaña
const ACCOUNT_KEY = "punto.google.account"; // localStorage: qué cuenta conectaste

let token = null; // { value, expires, email }
let client = null;
let demo = false;
let restored = false;

/// Recupera el permiso guardado (una vez, y nunca en el modo demo).
function restore() {
  if (restored || demo) return;
  restored = true;
  try {
    const saved = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? "null");
    if (saved?.value && saved.expires > Date.now()) token = saved;
  } catch {}
}

function save() {
  if (demo) return;
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token));
    else sessionStorage.removeItem(TOKEN_KEY);
    if (token?.email) localStorage.setItem(ACCOUNT_KEY, token.email);
  } catch {}
}

const account = () => {
  if (demo) return token?.email ?? null;
  try { return localStorage.getItem(ACCOUNT_KEY); } catch { return null; }
};

export const bus = new EventTarget();
const changed = () => bus.dispatchEvent(new Event("change"));

/// En el modo demo, Google se simula (no sale nada de la página).
export function useDemo() { demo = true; }

export const isConfigured = () => demo || /\.apps\.googleusercontent\.com$/.test(config.google?.clientId ?? "");
/// Hay permiso vigente para crear sesiones ahora mismo.
export const isConnected = () => { restore(); return !!token && token.expires > Date.now() + 60000; };
/// Conectaste una cuenta (aunque el permiso de la hora ya se haya vencido).
export const isLinked = () => isConnected() || !!account();
export const email = () => (isConnected() && token.email) || account();

/// Abre la ventana de Google. Tiene que llamarse en el mismo clic del usuario
/// (si no, el navegador bloquea la ventana). Con una cuenta ya conectada, la
/// ventana se abre y se cierra sola; `choose` pide elegir otra cuenta.
export function connect({ choose = false } = {}) {
  if (demo) {
    token = { value: "demo", expires: Date.now() + 3600000, email: "alex@example.com" };
    changed();
    return Promise.resolve(token);
  }
  if (!isConfigured()) return Promise.reject(new Error("Falta conectar Google en la web (config.js › google.clientId)."));
  return loadScript().then(() => new Promise((resolve, reject) => {
    client ??= window.google.accounts.oauth2.initTokenClient({ client_id: config.google.clientId, scope: SCOPES, callback: () => {} });
    client.callback = async (answer) => {
      if (answer.error) return reject(new Error(answer.error === "access_denied" ? "No diste permiso en Google." : "Google no respondió. Inténtalo otra vez."));
      token = { value: answer.access_token, expires: Date.now() + Number(answer.expires_in ?? 3600) * 1000, email: null };
      token.email = await fetchEmail().catch(() => null);
      save();
      changed();
      resolve(token);
    };
    client.error_callback = (e) => reject(new Error(e?.type === "popup_closed" ? "Cerraste la ventana de Google." : "No se pudo abrir la ventana de Google. Revisa que el navegador permita ventanas emergentes."));
    const known = choose ? null : account();
    client.requestAccessToken(known ? { prompt: "", login_hint: known } : { prompt: "select_account" });
  }));
}

export function disconnect() {
  restore();
  if (token && !demo) window.google?.accounts.oauth2.revoke(token.value, () => {});
  token = null;
  save();
  try { localStorage.removeItem(ACCOUNT_KEY); } catch {}
  changed();
}

let scriptPromise = null;
/// Carga la librería de Google cuando hace falta (y antes, para que el clic abra la ventana al momento).
export function loadScript() {
  if (demo || window.google?.accounts?.oauth2) return Promise.resolve();
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = resolve;
    s.onerror = () => { scriptPromise = null; reject(new Error("No se pudo cargar Google. Revisa tu conexión.")); };
    document.head.append(s);
  });
  return scriptPromise;
}

async function fetchEmail() {
  const r = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: `Bearer ${token.value}` } });
  return r.ok ? (await r.json()).email ?? null : null;
}

/// Crea la sesión en tu Google Calendar (el principal) con enlace de Meet.
/// Devuelve { id, title, start, end, meetURL, htmlLink, attendees }.
export async function createSession({ title, notes, start, end, emails, reminderMinutes }) {
  if (!isConnected()) throw new Error("Conecta tu cuenta de Google para crear la sesión con Meet.");
  if (demo) {
    await new Promise((r) => setTimeout(r, 400));
    const code = Math.random().toString(36).slice(2, 12).replace(/(...)(....)(...)/, "$1-$2-$3");
    return {
      id: crypto.randomUUID().replace(/-/g, ""), title, start, end,
      meetURL: `https://meet.google.com/${code}`, htmlLink: "https://calendar.google.com/calendar",
      attendees: emails.map((email) => ({ email, response: "needsAction" })),
    };
  }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const body = {
    summary: title,
    description: notes || undefined,
    start: { dateTime: new Date(start).toISOString(), timeZone: zone },
    end: { dateTime: new Date(end).toISOString(), timeZone: zone },
    attendees: emails.map((email) => ({ email })),
    reminders: { useDefault: false, overrides: reminderMinutes >= 0 ? [{ method: "popup", minutes: reminderMinutes }] : [] },
    conferenceData: { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: "hangoutsMeet" } } },
  };
  const query = new URLSearchParams({ conferenceDataVersion: "1", sendUpdates: emails.length ? "all" : "none" });
  const r = await fetch(`${API}/calendars/primary/events?${query}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token.value}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (r.status === 401) { token = null; save(); changed(); throw new Error("El permiso de Google se venció. Vuelve a conectar y programa otra vez."); }
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error?.message || "Google no pudo crear la sesión.");
  const e = await r.json();
  const video = e.hangoutLink || e.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri || null;
  return {
    id: e.id, title: e.summary ?? title,
    start: Date.parse(e.start?.dateTime ?? "") || start, end: Date.parse(e.end?.dateTime ?? "") || end,
    meetURL: video, htmlLink: e.htmlLink ?? null,
    attendees: (e.attendees ?? []).filter((a) => !a.self).map((a) => ({ email: a.email, name: a.displayName, response: a.responseStatus })),
  };
}
