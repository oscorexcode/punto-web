// Estado de la web y las reglas de la app: qué hay en cada día (`DayItems`),
// el avance de los proyectos y los cambios a las tareas. Cada cambio se ve
// de inmediato y se guarda en iCloud; si falla, se deshace.

import * as cloud from "./cloud.js";
import * as D from "./dates.js";

export const state = {
  container: null,
  me: null,
  userName: "",
  environment: "production",
  tasks: [],
  projects: [],
  events: [],
  loaded: false,
  syncing: false,
  lastSync: null,
};

export const bus = new EventTarget();
const changed = () => bus.dispatchEvent(new Event("change"));
const failed = (error) => bus.dispatchEvent(Object.assign(new Event("error"), { error }));

// MARK: Cargar

export async function load() {
  if (!state.container || state.syncing) return;
  state.syncing = true;
  changed();
  try {
    const data = await cloud.loadAll(state.container);
    state.tasks = data.tasks;
    state.projects = data.projects;
    state.events = data.events;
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
  if (task.minuteOfDay != null && task.day != null) parts.push(D.clock(task.minuteOfDay, task.day));
  if (task.repeatRaw) parts.push(repeatLabel(task.repeatRaw));
  if (task.subtasks.length) parts.push(`${task.subtasks.filter((s) => s.isDone).length}/${task.subtasks.length}`);
  if (task.project && !hideProject) parts.push(task.project.name);
  if (task.day != null && !task.isDone && D.startOfDay(task.day) < D.startOfDay(day)) parts.push(`Pendiente de ${D.shortDay(task.day)}`);
  if (hideProject && task.project?.isShared && task.assigneeName) parts.push(task.assigneeName);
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

/// Campos de iCloud para un cambio de tarea.
function taskFields(patch) {
  const f = {};
  for (const [key, value] of Object.entries(patch)) {
    switch (key) {
      case "title": case "notes": case "repeatRaw": f["CD_" + key] = cloud.text(value ?? ""); break;
      case "isDone": case "isActive": f["CD_" + key] = cloud.int(value ? 1 : 0); break;
      case "priority": f.CD_priority = cloud.int(value); break;
      case "day": case "completedAt": f["CD_" + key] = value == null ? cloud.none("TIMESTAMP") : cloud.time(value); break;
      case "minuteOfDay": f.CD_minuteOfDay = value == null ? cloud.none("INT64") : cloud.int(value); break;
      case "subtasks": f.CD_subtasksRaw = cloud.text(value.length ? JSON.stringify(value) : ""); break;
      case "projectRef": f.CD_project = value == null ? cloud.none("STRING") : cloud.text(value); break;
      case "assigneeID": case "assigneeName": f["CD_" + key] = value == null ? cloud.none("STRING") : cloud.text(value); break;
    }
  }
  return f;
}

function projectFields(patch) {
  const f = {};
  for (const [key, value] of Object.entries(patch)) {
    switch (key) {
      case "name": case "notes": f["CD_" + key] = cloud.text(value ?? ""); break;
      case "tone": f.CD_tone = cloud.int(value); break;
      case "dueDate": f.CD_dueDate = value == null ? cloud.none("TIMESTAMP") : cloud.time(value); break;
      case "links": f.CD_linksRaw = cloud.text(value.length ? JSON.stringify(value) : ""); break;
    }
  }
  return f;
}

/// Aplica el cambio en pantalla, lo guarda y, si iCloud lo rechaza, lo deshace.
async function apply(item, patch, toFields) {
  const before = Object.fromEntries(Object.keys(patch).map((k) => [k, item[k]]));
  Object.assign(item, patch);
  if ("projectRef" in patch) link();
  changed();
  try {
    await cloud.update(state.container, item, toFields(patch));
  } catch (error) {
    Object.assign(item, before);
    if ("projectRef" in patch) link();
    changed();
    failed(error);
    if (error.code === "CONFLICT") load();
    throw error;
  }
}

export const updateTask = (task, patch) => apply(task, patch, taskFields).catch(() => {});
export const updateProject = (project, patch) => apply(project, patch, projectFields).catch(() => {});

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
    assigneeID: input.assigneeID ?? (project?.isShared ? state.me : null), assigneeName: input.assigneeName ?? null,
    recordType: "CD_TaskItem", recordName: "pendiente-" + newID(), scope: project?.scope ?? "private",
    zoneID: project?.zoneID, project, pending: true,
  };
  state.tasks.push(task);
  changed();
  const fields = {
    CD_title: cloud.text(task.title), CD_notes: cloud.text(task.notes), CD_isDone: cloud.int(0),
    CD_isActive: cloud.int(0), CD_createdAt: cloud.time(now), CD_repeatRaw: cloud.text(task.repeatRaw),
    CD_priority: cloud.int(task.priority), CD_subtasksRaw: cloud.text(task.subtasks.length ? JSON.stringify(task.subtasks) : ""),
  };
  if (task.day != null) fields.CD_day = cloud.time(task.day);
  if (task.minuteOfDay != null) fields.CD_minuteOfDay = cloud.int(task.minuteOfDay);
  if (project) fields.CD_project = cloud.text(project.recordName);
  if (task.assigneeID) fields.CD_assigneeID = cloud.text(task.assigneeID);
  if (task.assigneeName) fields.CD_assigneeName = cloud.text(task.assigneeName);
  try {
    const saved = await cloud.create(state.container, "CD_TaskItem", fields, project ? { scope: project.scope, zoneID: project.zoneID } : {});
    Object.assign(task, { recordName: saved.recordName, changeTag: saved.recordChangeTag, zoneID: saved.zoneID, scope: saved.scope, pending: false });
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
    await cloud.remove(state.container, task);
  } catch (error) {
    state.tasks.splice(index, 0, task);
    changed();
    failed(error);
  }
}

export async function addProject({ name, tone = 0, dueDate = null }) {
  const now = Date.now();
  const fields = {
    CD_name: cloud.text(name), CD_tone: cloud.int(tone), CD_createdAt: cloud.time(now),
    CD_isShared: cloud.int(0), CD_notes: cloud.text(""), CD_linksRaw: cloud.text(""),
  };
  if (dueDate != null) fields.CD_dueDate = cloud.time(D.startOfDay(dueDate));
  try {
    const saved = await cloud.create(state.container, "CD_Project", fields);
    const project = cloud.projectFrom(saved);
    state.projects.push(project);
    changed();
    return project;
  } catch (error) {
    failed(error);
    return null;
  }
}
