// Avisos en el navegador: los mismos que da el iPhone (tareas con aviso y
// juntas), mientras Punto. esté abierto en alguna pestaña. Se programan las
// próximas 24 horas y se vuelven a calcular cada vez que algo cambia.

import * as D from "./dates.js";
import * as prefs from "./prefs.js";
import * as S from "./store.js";

const HORIZON = 24 * 3600000;
const MINUTE = 60000;
const supported = "Notification" in window;

let timers = [];
// Lo que ya avisó en esta pestaña, para no repetirlo al recalcular.
const fired = new Set(JSON.parse(sessionStorage.getItem("punto.fired") || "[]"));

/// "granted", "denied", "default" o "unsupported".
export const permission = () => (supported ? Notification.permission : "unsupported");

export async function request() {
  if (!supported) return "unsupported";
  const answer = await Notification.requestPermission();
  schedule();
  return answer;
}

export function schedule(now = Date.now()) {
  for (const id of timers) clearTimeout(id);
  timers = [];
  if (permission() !== "granted" || !S.state.loaded) return;
  for (const item of planned(now)) {
    if (fired.has(item.key)) continue;
    timers.push(setTimeout(() => show(item), Math.max(0, item.at - Date.now())));
  }
}

function planned(now) {
  const soon = (at) => at > now - MINUTE && at <= now + HORIZON;
  const items = [];

  const lead = prefs.get("eventLead");
  for (const event of S.state.events) {
    if (event.isAllDay) continue;
    const minutes = event.reminderMinutes ?? lead;
    if (minutes < 0) continue;
    const at = event.start - minutes * MINUTE;
    if (!soon(at)) continue;
    items.push({
      key: `e|${event.recordName}|${at}`, at, tag: event.recordName, title: event.title,
      body: [minutes === 0 ? "Empieza ahora" : `En ${duration(minutes)}`, D.range(event.start, event.end), event.location].filter(Boolean).join(" · "),
    });
  }

  for (const task of S.state.tasks) {
    if (task.isDone || task.day == null || task.minuteOfDay == null || task.reminderOffset == null || !S.isForMe(task)) continue;
    let time = D.startOfDay(task.day) + task.minuteOfDay * MINUTE;
    // Una tarea diaria que ya pasó avisa la próxima vez que toque.
    if (task.repeatRaw === "daily") while (time - task.reminderOffset * MINUTE <= now - MINUTE) time = D.addDays(D.startOfDay(time), 1) + task.minuteOfDay * MINUTE;
    const at = time - task.reminderOffset * MINUTE;
    if (!soon(at)) continue;
    const when = task.reminderOffset === 0 ? `Ahora · ${D.time(time)}` : `En ${duration(task.reminderOffset)} · ${D.time(time)}`;
    items.push({
      key: `t|${task.recordName}|${at}`, at, tag: task.recordName, title: task.title,
      body: [when, task.project?.name].filter(Boolean).join(" · "),
    });
  }
  return items;
}

async function show(item) {
  fired.add(item.key);
  sessionStorage.setItem("punto.fired", JSON.stringify([...fired].slice(-200)));
  const options = { body: item.body, tag: item.tag, icon: "icons/icon-192.png", badge: "icons/icon-192.png" };
  // En Android solo se puede avisar desde el service worker.
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration) return await registration.showNotification(item.title, options);
  } catch {}
  try {
    const n = new Notification(item.title, options);
    n.onclick = () => { window.focus(); n.close(); };
  } catch {}
}

/// «10 min», «1 h», «1 h 30 min».
export function duration(minutes) {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h ? `${h} h` : "", m ? `${m} min` : ""].filter(Boolean).join(" ") || "0 min";
}

// Las 24 horas avanzan: se recalcula cada media hora.
setInterval(() => schedule(), 30 * MINUTE);
