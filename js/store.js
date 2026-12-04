// Estado de la web y las reglas de la app: qué hay en cada día (`DayItems`),
// el avance de los proyectos y los cambios a las tareas. Cada cambio se ve
// de inmediato y se guarda (en iCloud o en Supabase, según `state.backend`);
// si falla, se deshace.

import * as D from "./dates.js";

export const state = {
  backend: null,
  me: null,
  userName: "",
  environment: "production",
  tasks: [],
  projects: [],
  events: [],
  templates: [],
  /// Personas de cada proyecto compartido (por `recordName`), cuando ya se trajeron.
  members: {},
  loaded: false,
  syncing: false,
  lastSync: null,
};

export const bus = new EventTarget();
const changed = () => bus.dispatchEvent(new Event("change"));
const failed = (error) => bus.dispatchEvent(Object.assign(new Event("error"), { error }));

// MARK: Cargar

export async function load() {
  if (!state.backend || state.syncing) return;
  state.syncing = true;
  changed();
  try {
    const data = await state.backend.load();
    state.tasks = data.tasks;
    state.projects = data.projects;
    state.events = data.events;
    state.templates = data.templates ?? [];
    link();
    state.loaded = true;
    state.lastSync = Date.now();
  } catch (error) {
    failed(error);
  } finally {
    state.syncing = false;
    changed();
  }
}

/// Cambios hechos en otro dispositivo o pestaña: se trae todo otra vez, una
/// sola vez aunque lleguen varios avisos juntos (incluidos los de lo propio).
let remoteTimer;
export function watch() {
  state.backend.watch?.(() => {
    clearTimeout(remoteTimer);
    remoteTimer = setTimeout(load, 1200);
  });
}

function link() {
  const byName = new Map(state.projects.map((p) => [p.recordName, p]));
  for (const task of state.tasks) task.project = byName.get(task.projectRef) ?? null;
}

export const projectById = (id) => state.projects.find((p) => p.recordName === id) ?? null;
export const taskById = (id) => state.tasks.find((t) => t.recordName === id) ?? null;

// MARK: Qué hay en un día (mismas reglas que la app)

/// En un proyecto compartido solo cuenta lo que te asignaron; lo que no tiene a
/// nadie, solo para el dueño.
export function isForMe(task) {
  const project = task.project;
  if (!project?.isShared) return true;
  if (task.assigneeID) return task.assigneeID === state.me;
  return !project.ownerID || project.ownerID === state.me;
}

export function eventsOn(day) {
  const start = D.startOfDay(day), end = D.endOfDay(day);
  return state.events
    .filter((e) => e.start < end && e.end > start)
    .sort((a, b) => (a.isAllDay === b.isAllDay ? a.start - b.start : a.isAllDay ? -1 : 1));
}

/// Hoy incluye lo pendiente de días anteriores; un día pasado solo lo que se hizo.
export function tasksOn(day, now = Date.now()) {
  const start = D.startOfDay(day), today = D.startOfDay(now);
  return state.tasks
    .filter((t) => {
      if (t.day == null || !isForMe(t)) return false;
      const taskDay = D.startOfDay(t.day);
      if (start === today) return taskDay === today || (taskDay < today && !t.isDone);
      if (start < today) return taskDay === start && t.isDone;
      return taskDay === start;
    })
    .sort(order);
}

/// Pendientes primero; luego por hora, por prioridad y por cuándo se crearon.
export function order(a, b) {
  if (a.isDone !== b.isDone) return a.isDone ? 1 : -1;
  const ta = a.minuteOfDay ?? Infinity, tb = b.minuteOfDay ?? Infinity;
  if (ta !== tb) return ta - tb;
  if (a.priority !== b.priority) return b.priority - a.priority;
  return a.createdAt - b.createdAt;
}

export const dueProjects = (day) => state.projects.filter((p) => p.dueDate != null && D.isSameDay(p.dueDate, day));

export function countOn(day, now = Date.now()) {
  return eventsOn(day).length + tasksOn(day, now).filter((t) => !t.isDone).length + dueProjects(day).length;
}

export function nextEvent(now = Date.now()) {
  const end = D.endOfDay(now);
  return state.events.filter((e) => !e.isAllDay && e.end > now && e.start < end).sort((a, b) => a.start - b.start)[0] ?? null;
}

export const inbox = () => state.tasks.filter((t) => t.day == null && !t.projectRef && !t.isDone && isForMe(t)).sort(order);

// MARK: Proyectos

export const tasksOf = (project) => state.tasks.filter((t) => t.projectRef === project.recordName);

export function progress(project) {
  const tasks = tasksOf(project);
  return tasks.length ? tasks.filter((t) => t.isDone).length / tasks.length : 0;
}

export function sortedProjects() {
  return [...state.projects].sort((a, b) => {
    if (a.dueDate != null && b.dueDate != null) return a.dueDate - b.dueDate;
    if (a.dueDate != null) return -1;
    if (b.dueDate != null) return 1;
    return a.createdAt - b.createdAt;
  });
}

export const isActiveProject = (p) => tasksOf(p).length === 0 || progress(p) < 1;

// MARK: Proyectos ocultos

// Se guardan en este navegador: la app del iPhone no tiene «ocultar», así que
// un proyecto oculto aquí se sigue viendo allá. Ocultar no borra nada.
const HIDDEN_KEY = "punto.projects.hidden";
let hidden = new Set(readHidden());

function readHidden() {
  try { return JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? "[]"); } catch { return []; }
}

export const isHidden = (p) => hidden.has(p.recordName);
export const hiddenProjects = () => sortedProjects().filter(isHidden);

/// Los proyectos que se ofrecen al elegir (sin los ocultos, salvo `keep`).
export const pickableProjects = (keep = null) => sortedProjects().filter((p) => !isHidden(p) || p.recordName === keep);

export function setHidden(project, value) {
  hidden = new Set(readHidden());
  value ? hidden.add(project.recordName) : hidden.delete(project.recordName);
  // Solo se recuerdan los que existen.
  const alive = new Set(state.projects.map((p) => p.recordName));
  const list = [...hidden].filter((id) => alive.has(id));
  list.length ? localStorage.setItem(HIDDEN_KEY, JSON.stringify(list)) : localStorage.removeItem(HIDDEN_KEY);
  hidden = new Set(list);
  changed();
}

/// Una tarea solo puede ir en un proyecto de su misma zona de iCloud (lo tuyo o
/// el mismo proyecto compartido).
export const sameZone = (a, b) => a.scope === b.scope && a.zoneID?.zoneName === b.zoneID?.zoneName;

// MARK: Textos de una tarea

export const REPEATS = [
  ["", "No se repite"],
  ["daily", "Cada día"],
  ["weekdays", "Lunes a viernes"],
  ["weekly", "Cada semana"],
  ["monthly", "Cada mes"],
];
export const repeatLabel = (raw) => REPEATS.find(([k]) => k === raw)?.[1] ?? "";
export const PRIORITIES = ["Ninguna", "Baja", "Media", "Alta"];

/// «4:00 p.m. · Cada día · 2/5 · Lanzamiento · Pendiente de mar 1 dic».
export function taskDetail(task, day = Date.now(), { hideProject = false } = {}) {
  const parts = [];
  const overdue = task.day != null && !task.isDone && D.startOfDay(task.day) < D.startOfDay(day);
  // En el proyecto no se ve de qué día es cada tarea: se dice («Hoy», «Mañana», «5 dic»).
  if (hideProject && task.day != null && !overdue) {
    const days = D.daysBetween(day, task.day);
    parts.push(days === 0 ? "Hoy" : days === 1 ? "Mañana" : D.dayMonth(task.day));
  }
  if (task.minuteOfDay != null && task.day != null) parts.push(D.clock(task.minuteOfDay, task.day));
  if (task.repeatRaw) parts.push(repeatLabel(task.repeatRaw));
  if (task.subtasks.length) parts.push(`${task.subtasks.filter((s) => s.isDone).length}/${task.subtasks.length}`);
  if (task.project && !hideProject) parts.push(task.project.name);
  if (overdue) parts.push(`Pendiente de ${D.shortDay(task.day)}`);
  return parts.join(" · ");
}

// MARK: Repetición

function nextRepeat(rule, day) {
  const d = D.startOfDay(day);
  switch (rule) {
    case "weekdays": {
      let next = D.addDays(d, 1);
      while ([0, 6].includes(new Date(next).getDay())) next = D.addDays(next, 1);
      return next;
    }
    case "weekly": return D.addDays(d, 7);
    case "monthly": {
      const date = new Date(d);
      const target = new Date(date.getFullYear(), date.getMonth() + 1, 1);
      target.setDate(Math.min(date.getDate(), D.daysInMonth(target.getTime())));
      return target.getTime();
    }
    default: return D.addDays(d, 1);
  }
}

const nextOccurrenceDay = (task) =>
  task.repeatRaw && task.day != null ? nextRepeat(task.repeatRaw, Math.max(D.startOfDay(task.day), D.startOfDay())) : null;

// MARK: Cambios

/// Aplica el cambio en pantalla, lo guarda y, si se rechaza, lo deshace.
async function apply(item, patch, save) {
  const before = Object.fromEntries(Object.keys(patch).map((k) => [k, item[k]]));
  Object.assign(item, patch);
  if ("projectRef" in patch) link();
  changed();
  try {
    await save(item, patch);
  } catch (error) {
    Object.assign(item, before);
    if ("projectRef" in patch) link();
    changed();
    failed(error);
    if (state.backend.isConflict(error)) load();
    throw error;
  }
}

export const updateTask = (task, patch) => apply(task, patch, (t, p) => state.backend.updateTask(t, p)).catch(() => {});
export const updateProject = (project, patch) => apply(project, patch, (p, x) => state.backend.updateProject(p, x)).catch(() => {});

/// Como `TaskItem.toggle()`: al marcarla, si se repite, crea la siguiente; al
/// desmarcarla, quita esa siguiente.
export async function toggleTask(task) {
  const done = !task.isDone;
  const patch = { isDone: done, completedAt: done ? Date.now() : null };
  if (done) patch.isActive = false;
  await updateTask(task, patch);
  if (task.isDone !== done) return;
  const nextDay = nextOccurrenceDay(task);
  if (nextDay == null) return;
  if (done) {
    await addTask({
      title: task.title, day: nextDay, project: task.project, notes: task.notes,
      minuteOfDay: task.minuteOfDay, repeatRaw: task.repeatRaw, priority: task.priority,
      assigneeID: task.assigneeID, assigneeName: task.assigneeName,
      subtasks: task.subtasks.map((s) => ({ id: newID(), title: s.title, isDone: false })),
    });
  } else {
    const next = state.tasks.find((t) => t !== task && !t.isDone && t.title === task.title &&
      t.repeatRaw === task.repeatRaw && t.day != null && D.isSameDay(t.day, nextDay));
    if (next) deleteTask(next);
  }
}

/// Por hacer → En curso → Hecho, como en el tablero del proyecto.
export function setStage(task, stage) {
  if (stage === "done") return task.isDone ? undefined : toggleTask(task);
  if (task.isDone) return toggleTask(task).then(() => stage === "doing" && updateTask(task, { isActive: true }));
  return updateTask(task, { isActive: stage === "doing" });
}

export const newID = () => crypto.randomUUID().toUpperCase();

export async function addTask(input) {
  const project = input.project ?? null;
  const now = Date.now();
  const task = {
    title: input.title, notes: input.notes ?? "", isDone: false, isActive: false,
    day: input.day == null ? null : D.startOfDay(input.day), createdAt: now, completedAt: null,
    projectRef: project?.recordName ?? null, minuteOfDay: input.minuteOfDay ?? null, reminderOffset: null,
    repeatRaw: input.repeatRaw ?? "", priority: input.priority ?? 0, subtasks: input.subtasks ?? [],
    // En un proyecto compartido va contigo, si no se eligió a nadie más.
    ...("assigneeID" in input
      ? { assigneeID: input.assigneeID ?? null, assigneeName: input.assigneeName ?? null }
      : { assigneeID: project?.isShared ? state.me : null, assigneeName: project?.isShared ? state.userName || null : null }),
    recordType: "CD_TaskItem", recordName: "pendiente-" + newID(), scope: project?.scope ?? "private",
    zoneID: project?.zoneID, project, pending: true,
  };
  state.tasks.push(task);
  changed();
  try {
    Object.assign(task, await state.backend.createTask(task), { pending: false });
    changed();
    return task;
  } catch (error) {
    state.tasks = state.tasks.filter((t) => t !== task);
    changed();
    failed(error);
    return null;
  }
}

export async function deleteTask(task) {
  const index = state.tasks.indexOf(task);
  if (index < 0) return;
  state.tasks.splice(index, 1);
  changed();
  try {
    await state.backend.removeTask(task);
  } catch (error) {
    state.tasks.splice(index, 0, task);
    changed();
    failed(error);
  }
}

export async function deleteTemplate(template) {
  const index = state.templates.indexOf(template);
  if (index < 0 || !state.backend.removeTemplate) return;
  state.templates.splice(index, 1);
  changed();
  try {
    await state.backend.removeTemplate(template);
  } catch (error) {
    state.templates.splice(index, 0, template);
    changed();
    failed(error);
  }
}

export async function addProject({ name, tone = 0, dueDate = null }) {
  try {
    const project = await state.backend.createProject({
      name, tone, dueDate: dueDate == null ? null : D.startOfDay(dueDate), createdAt: Date.now(),
    });
    state.projects.push(project);
    changed();
    return project;
  } catch (error) {
    failed(error);
    return null;
  }
}

/// Elimina un proyecto. Sus tareas se borran con él, o se quedan sin proyecto.
export async function deleteProject(project, { keepTasks = false } = {}) {
  const index = state.projects.indexOf(project);
  if (index < 0 || !state.backend.removeProject) return false;
  const tasks = tasksOf(project);
  const before = state.tasks;
  state.projects.splice(index, 1);
  if (keepTasks) tasks.forEach((t) => { t.projectRef = null; t.project = null; });
  else state.tasks = state.tasks.filter((t) => !tasks.includes(t));
  changed();
  try {
    await state.backend.removeProject(project, tasks, { keepTasks });
    return true;
  } catch (error) {
    state.projects.splice(index, 0, project);
    state.tasks = before;
    tasks.forEach((t) => { t.projectRef = project.recordName; t.project = project; });
    changed();
    failed(error);
    load();
    return false;
  }
}

// MARK: Personas de un proyecto compartido

const fetching = new Map();

/// Trae (una vez) quién está en el proyecto. Avisa con «change» cuando llegan.
export function loadMembers(project, { force = false } = {}) {
  const key = project?.recordName;
  if (!key || !project.isShared) return Promise.resolve([]);
  if (!state.backend.share) return Promise.resolve(state.members[key] ??= []);
  if (!force && state.members[key]) return Promise.resolve(state.members[key]);
  if (fetching.has(key)) return fetching.get(key);
  const job = state.backend.share(project, state.me)
    .then((share) => share?.members ?? [])
    .catch((error) => { console.error(error); return []; })
    .then((list) => {
      state.members[key] = list;
      fetching.delete(key);
      changed();
      return list;
    });
  fetching.set(key, job);
  return job;
}

/// Las personas a las que se les puede asignar una tarea (las que ya están y las
/// invitadas que aún no aceptan), con su nombre como lo verá la tarea.
export function assignable(project) {
  return (state.members[project?.recordName] ?? [])
    .filter((m) => m.assignID)
    .sort((a, b) => b.isMe - a.isMe || (a.status === "ACCEPTED" ? 0 : 1) - (b.status === "ACCEPTED" ? 0 : 1))
    .map((m) => ({ ...m, name: memberName(m), label: m.isMe ? "Tú" : m.status === "ACCEPTED" ? memberName(m) : `${memberName(m)} · pendiente` }));
}

/// iCloud no da el nombre de quien aún no acepta: si alguna tarea ya lo tiene
/// (la app lo toma de Contactos), se usa ese.
function memberName(m) {
  if (m.isMe) return state.userName || m.name;
  if (m.name !== m.email && m.name !== m.phone) return m.name;
  const known = state.tasks.find((t) => t.assigneeID === m.assignID && t.assigneeName)?.assigneeName;
  return known || m.name;
}

/// Asigna la tarea a una persona del proyecto (o a nadie, con `null`).
export function assignTask(task, assignID) {
  if (!assignID) return updateTask(task, { assigneeID: null, assigneeName: null });
  const member = assignable(task.project).find((m) => m.assignID === assignID);
  return updateTask(task, { assigneeID: assignID, assigneeName: member?.name ?? task.assigneeName ?? null });
}

// MARK: Sesiones y eventos

/// Guarda una sesión o evento hecho en la web (se ve al momento; si falla, se quita).
export async function addEvent(input) {
  if (!state.backend.createEvent) throw new Error("Aquí todavía no se pueden crear sesiones.");
  const event = { ...input, recordName: "pendiente-" + newID(), recordType: "CD_CalendarEvent", isAllDay: false, location: null, pending: true };
  state.events.push(event);
  changed();
  try {
    Object.assign(event, await state.backend.createEvent(input), { pending: false });
    changed();
    return event;
  } catch (error) {
    state.events = state.events.filter((e) => e !== event);
    changed();
    throw error;
  }
}
