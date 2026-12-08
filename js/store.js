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
  /// Tus grupos de proyectos y dónde acomodaste cada uno (ver «Grupos y ocultos»).
  groups: [],
  placements: [],
  /// `true` si iCloud aún no acepta grupos (falta actualizar la app): se guardan aquí.
  organizerLocal: false,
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
    state.groups = data.groups ?? [];
    state.placements = data.placements ?? [];
    mergeLocal();
    link();
    state.loaded = true;
    state.lastSync = Date.now();
  } catch (error) {
    failed(error);
  } finally {
    state.syncing = false;
    changed();
  }
  if (state.loaded) {
    uploadLocal();
    sweepArchive();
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

/// En un proyecto compartido solo cuenta lo que te asignaron (aunque sea con más
/// personas); lo que no tiene a nadie, solo para el dueño.
export function isForMe(task) {
  const project = task.project;
  if (!project?.isShared) return true;
  const people = assigneesOf(task);
  if (people.length) return people.some((p) => p.id === state.me);
  return !project.ownerID || project.ownerID === state.me;
}

/// Todas las personas asignadas, en orden, como en la app: la primera va en
/// `assigneeID`/`assigneeName` y las demás en `otherAssigneesRaw` (JSON).
/// Sin `assigneeID` no hay nadie.
export function assigneesOf(task) {
  if (!task.assigneeID) return [];
  const list = [{ id: task.assigneeID, name: task.assigneeName ?? null }];
  let others = [];
  try { others = task.otherAssigneesRaw ? JSON.parse(task.otherAssigneesRaw) : []; } catch { others = []; }
  for (const o of Array.isArray(others) ? others : []) {
    if (o?.id && !list.some((p) => p.id === o.id)) list.push({ id: o.id, name: o.name ?? null });
  }
  return list;
}

/// Los campos que guardan esa lista. `otherAssigneesRaw` solo va si hay más de una
/// persona o si antes las había (así no se toca el campo nuevo cuando no hace falta).
export function assigneesPatch(list, task = null) {
  const seen = new Set();
  const people = list.filter((p) => p?.id && !seen.has(p.id) && seen.add(p.id));
  const rest = people.slice(1).map((p) => (p.name == null ? { id: p.id } : { id: p.id, name: p.name }));
  const patch = { assigneeID: people[0]?.id ?? null, assigneeName: people[0]?.name ?? null };
  if (rest.length || task?.otherAssigneesRaw) patch.otherAssigneesRaw = rest.length ? JSON.stringify(rest) : "";
  return patch;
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

// MARK: Archivados

// Como `ProjectArchive` en la app: un proyecto se archiva solo al día siguiente
// de su entrega o, sin fecha, de terminar todas sus tareas. No es un dato
// guardado (sale de la fecha y las tareas), así que se ve igual en todos lados;
// para reactivarlo basta con darle una entrega de hoy en adelante. Si nadie lo
// reactiva, a los 30 días se borra con sus tareas. Los 30 días cuentan desde que
// este navegador lo vio archivado por primera vez, para que uno que venció hace
// meses no se borre de golpe. Uno compartido contigo lo borra solo quien lo creó.

export const ARCHIVE_DAYS = 30;

/// Desde cuándo está archivado, o `null` si sigue activo.
export function archivedSince(project, now = Date.now()) {
  const today = D.startOfDay(now);
  if (project.dueDate != null) {
    const day = D.startOfDay(project.dueDate);
    return day < today ? D.addDays(day, 1) : null;
  }
  const tasks = tasksOf(project);
  if (!tasks.length || !tasks.every((t) => t.isDone)) return null;
  const day = D.addDays(D.startOfDay(lastCompleted(project, tasks)), 1);
  return day <= today ? day : null;
}

const lastCompleted = (project, tasks = tasksOf(project)) => Math.max(...tasks.map((t) => t.completedAt ?? 0)) || project.createdAt;

export const isArchived = (project, now = Date.now()) => archivedSince(project, now) != null;

/// Los archivados, el más reciente arriba.
export const archivedProjects = (now = Date.now()) => state.projects
  .filter((p) => isArchived(p, now))
  .sort((a, b) => archivedSince(b, now) - archivedSince(a, now));

/// Solo se borran los tuyos: uno que te compartieron desaparece cuando lo borra quien lo creó.
const canAutoDelete = (project) => project.scope !== "shared" && !!state.backend?.removeProject;

const seenKey = () => `punto.archive.seen.${state.me ?? "anon"}`;
function readSeen() {
  try { return JSON.parse(localStorage.getItem(seenKey())) ?? {}; } catch { return {}; }
}

function deletionDate(project, seen, now) {
  const since = archivedSince(project, now);
  if (since == null || !canAutoDelete(project)) return null;
  return D.addDays(D.startOfDay(Math.max(since, seen[project.recordName] ?? now)), ARCHIVE_DAYS);
}

/// «Se borra en 12 días», «Se borra mañana», «Se borra hoy»; o «Archivado».
export function archiveStatus(project, now = Date.now()) {
  const date = deletionDate(project, readSeen(), now);
  if (date == null) return "Archivado";
  const left = D.daysBetween(now, date);
  return left <= 0 ? "Se borra hoy" : left === 1 ? "Se borra mañana" : `Se borra en ${left} días`;
}

/// «Venció el 3 dic» o «Terminado el 3 dic».
export const archiveReason = (project) => project.dueDate != null
  ? `Venció el ${D.dayMonth(project.dueDate)}`
  : `Terminado el ${D.dayMonth(lastCompleted(project))}`;

/// Después de cada carga: anota los recién archivados, olvida los reactivados y
/// borra (con sus tareas) los que cumplieron sus 30 días. Si borrar falla, no
/// se reintenta hasta recargar la página.
const sweepTried = new Set();
async function sweepArchive(now = Date.now()) {
  const seen = readSeen();
  const next = {};
  const due = [];
  for (const project of state.projects) {
    if (!isArchived(project, now)) continue;
    next[project.recordName] = seen[project.recordName] ?? now;
    const date = deletionDate(project, next, now);
    if (date != null && now >= date && !sweepTried.has(project.recordName)) due.push(project);
  }
  localStorage.setItem(seenKey(), JSON.stringify(next));
  for (const project of due) {
    sweepTried.add(project.recordName);
    if (await deleteProject(project)) {
      delete next[project.recordName];
      localStorage.setItem(seenKey(), JSON.stringify(next));
    }
  }
}

// MARK: Grupos y ocultos

// Son tuyos: viven en tu base privada de iCloud (CD_ProjectGroup y
// CD_ProjectPlacement) y el iPhone los ve igual. Un proyecto compartido lo
// acomodas a tu gusto sin cambiarle nada a los demás. Si iCloud todavía no
// conoce esos tipos (falta la versión nueva de la app), se guardan en este
// navegador y se suben solos en cuanto se pueda.

const LOCAL_KEY = "punto.organizer";
const NO_GROUP = "";

function readLocal() {
  try {
    const data = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? "null");
    return { groups: data?.groups ?? [], placements: data?.placements ?? [] };
  } catch {
    return { groups: [], placements: [] };
  }
}

function writeLocal() {
  const groups = state.groups.filter((g) => !g.recordName).map(({ key, name, order, createdAt }) => ({ key, name, order, createdAt }));
  const placements = state.placements.filter((p) => !p.recordName).map(({ projectKey, groupKey, isHidden, updatedAt }) => ({ projectKey, groupKey, isHidden, updatedAt }));
  groups.length || placements.length
    ? localStorage.setItem(LOCAL_KEY, JSON.stringify({ groups, placements }))
    : localStorage.removeItem(LOCAL_KEY);
}

/// Lo guardado en este navegador se suma a lo de iCloud (gana lo más reciente).
function mergeLocal() {
  const local = readLocal();
  // Un grupo hecho aquí con el mismo nombre que uno de iCloud es el mismo grupo.
  const same = new Map();
  const nameKey = (name) => name.trim().toLocaleLowerCase("es");
  for (const g of local.groups) {
    const twin = state.groups.find((c) => c.key === g.key || (c.recordName && nameKey(c.name) === nameKey(g.name)));
    if (twin) same.set(g.key, twin.key);
    else state.groups.push({ ...g });
  }
  for (const p of local.placements) if (same.has(p.groupKey)) p.groupKey = same.get(p.groupKey);
  for (const p of local.placements) {
    const cloud = state.placements.find((c) => c.projectKey === p.projectKey);
    if (!cloud) state.placements.push({ ...p });
    else if (p.updatedAt > cloud.updatedAt) Object.assign(cloud, { groupKey: p.groupKey, isHidden: p.isHidden, updatedAt: p.updatedAt, dirty: true });
  }
  // Una vieja versión de la web guardaba solo los ocultos.
  try {
    const legacy = JSON.parse(localStorage.getItem("punto.projects.hidden") ?? "[]");
    for (const key of legacy) {
      if (!state.placements.some((p) => p.projectKey === key)) state.placements.push({ projectKey: key, groupKey: NO_GROUP, isHidden: true, updatedAt: Date.now() });
    }
    localStorage.removeItem("punto.projects.hidden");
  } catch {}
  writeLocal();
}

const canSync = () => !!state.backend?.createPlacement;

/// Sube lo que quedó en este navegador. Si iCloud aún no lo acepta, se queda aquí.
let uploading = false;
let lastTry = 0;
async function uploadLocal() {
  // Sin la versión nueva de la app, iCloud lo rechaza: se reintenta cada 10 minutos.
  if (!canSync() || uploading || (state.organizerLocal && Date.now() - lastTry < 600000)) return;
  const groups = state.groups.filter((g) => !g.recordName);
  const placements = state.placements.filter((p) => !p.recordName || p.dirty);
  if (!groups.length && !placements.length) return;
  uploading = true;
  lastTry = Date.now();
  try {
    for (const g of groups) Object.assign(g, await state.backend.createGroup(g));
    for (const p of placements) {
      if (p.recordName) {
        await state.backend.updatePlacement(p, p);
        delete p.dirty;
      } else Object.assign(p, await state.backend.createPlacement(p));
    }
    state.organizerLocal = false;
  } catch {
    state.organizerLocal = true;
  } finally {
    uploading = false;
    writeLocal();
    changed();
  }
}

export const groupsSorted = () => [...state.groups].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt);
export const groupByKey = (key) => state.groups.find((g) => g.key === key) ?? null;

function placementOf(project) {
  let best = null;
  for (const p of state.placements) {
    if (p.projectKey === project.recordName && (!best || p.updatedAt > best.updatedAt)) best = p;
  }
  return best;
}

export const isHidden = (project) => !!placementOf(project)?.isHidden;
/// El grupo del proyecto, o `null` (sin grupo, o su grupo ya no existe).
export const groupOf = (project) => groupByKey(placementOf(project)?.groupKey ?? NO_GROUP);
export const hiddenProjects = () => sortedProjects().filter((p) => isHidden(p) && !isArchived(p));

/// Los proyectos que se ofrecen al elegir (sin los ocultos ni los archivados, salvo `keep`).
export const pickableProjects = (keep = null) => sortedProjects().filter((p) => p.recordName === keep || (!isHidden(p) && !isArchived(p)));

/// Guarda dónde va un proyecto. En iCloud si se puede; si no, en este navegador.
async function place(project, patch) {
  const now = Date.now();
  let placement = placementOf(project);
  const before = placement ? { groupKey: placement.groupKey, isHidden: placement.isHidden, updatedAt: placement.updatedAt } : null;
  if (placement) Object.assign(placement, patch, { updatedAt: now });
  else {
    placement = { projectKey: project.recordName, groupKey: NO_GROUP, isHidden: false, ...patch, updatedAt: now };
    state.placements.push(placement);
  }
  changed();
  if (!canSync() || state.organizerLocal) {
    if (placement.recordName) placement.dirty = true;
    return writeLocal();
  }
  try {
    if (placement.recordName) await state.backend.updatePlacement(placement, { ...patch, updatedAt: now });
    else Object.assign(placement, await state.backend.createPlacement(placement));
  } catch (error) {
    if (error.code === "CONFLICT") {
      if (before) Object.assign(placement, before);
      changed();
      failed(error);
      return load();
    }
    // iCloud aún no tiene el tipo (o no hay conexión): queda en este navegador.
    state.organizerLocal = true;
    if (placement.recordName) placement.dirty = true;
    writeLocal();
    changed();
  }
}

export const setHidden = (project, value) => place(project, { isHidden: !!value });
export const setGroup = (project, group) => place(project, { groupKey: group?.key ?? NO_GROUP });

export async function createGroup(name) {
  const clean = name.trim().slice(0, 40);
  if (!clean) return null;
  const group = { key: newID(), name: clean, order: Math.max(0, ...state.groups.map((g) => g.order + 1)), createdAt: Date.now() };
  state.groups.push(group);
  changed();
  if (!canSync() || state.organizerLocal) {
    writeLocal();
    return group;
  }
  try {
    Object.assign(group, await state.backend.createGroup(group));
  } catch {
    state.organizerLocal = true;
    writeLocal();
    changed();
  }
  return group;
}

export async function renameGroup(group, name) {
  const clean = name.trim().slice(0, 40);
  if (!clean || clean === group.name) return;
  const before = group.name;
  group.name = clean;
  changed();
  if (!group.recordName) return writeLocal();
  try {
    await state.backend.updateGroup(group, { name: clean });
  } catch (error) {
    group.name = before;
    changed();
    failed(error);
  }
}

/// Mueve el grupo un lugar antes (-1) o después (+1).
export async function moveGroup(group, step) {
  const list = groupsSorted();
  const from = list.indexOf(group), to = from + step;
  if (from < 0 || to < 0 || to >= list.length) return;
  [list[from], list[to]] = [list[to], list[from]];
  const changes = list.map((g, i) => [g, i]).filter(([g, i]) => g.order !== i);
  changes.forEach(([g, i]) => { g.order = i; });
  changed();
  writeLocal();
  for (const [g, i] of changes) {
    if (!g.recordName) continue;
    try { await state.backend.updateGroup(g, { order: i }); } catch (error) { failed(error); return load(); }
  }
}

/// Borra el grupo; sus proyectos quedan sin grupo (no se borra ningún proyecto).
export async function deleteGroup(group) {
  const index = state.groups.indexOf(group);
  if (index < 0) return;
  for (const project of state.projects) if (groupOf(project) === group) await setGroup(project, null);
  state.groups.splice(index, 1);
  changed();
  if (!group.recordName) return writeLocal();
  try {
    await state.backend.removeGroup(group);
  } catch (error) {
    state.groups.splice(index, 0, group);
    changed();
    failed(error);
  }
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
      assigneeID: task.assigneeID, assigneeName: task.assigneeName, otherAssigneesRaw: task.otherAssigneesRaw ?? "",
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
    otherAssigneesRaw: "",
    ...("assignees" in input
      ? assigneesPatch(input.assignees)
      : "assigneeID" in input
        ? { assigneeID: input.assigneeID ?? null, assigneeName: input.assigneeName ?? null, otherAssigneesRaw: input.otherAssigneesRaw ?? "" }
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
  for (const t of state.tasks) {
    const known = assigneesOf(t).find((p) => p.id === m.assignID && p.name)?.name;
    if (known) return known;
  }
  return m.name;
}

/// Quita a todas las personas de la tarea.
export function unassignTask(task) {
  return updateTask(task, assigneesPatch([], task));
}

/// Agrega o quita a una persona de la tarea; las demás se quedan como estaban.
export function setAssigned(task, assignID, on) {
  const people = assigneesOf(task).filter((p) => p.id !== assignID);
  if (on) {
    const member = assignable(task.project).find((m) => m.assignID === assignID);
    people.push({ id: assignID, name: member?.name ?? null });
  }
  return updateTask(task, assigneesPatch(people, task));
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
