// Lectura y escritura de los datos de PUNTO en iCloud (CloudKit JS).
//
// La app guarda con SwiftData y Core Data los copia a CloudKit con su propio
// formato: cada tipo es «CD_<Clase>», cada campo «CD_<propiedad>», y la relación
// tarea → proyecto es un texto con el recordName del proyecto. Lo de cada quien
// está en la zona «com.apple.coredata.cloudkit.zone» de su base privada; cada
// proyecto compartido vive en su propia zona «com.apple.coredata.cloudkit.share.…»
// (en la base privada del dueño y en la compartida de los demás).

const CORE_DATA_ZONE = "com.apple.coredata.cloudkit.zone";
const ZONE_PREFIX = "com.apple.coredata.cloudkit";

// MARK: Leer

/// Todo lo de PUNTO que ve el usuario: lo suyo y lo que le compartieron.
export async function loadAll(container) {
  const sources = [
    { scope: "private", db: container.privateCloudDatabase },
    { scope: "shared", db: container.sharedCloudDatabase },
  ];
  const records = [];
  for (const { scope, db } of sources) {
    for (const zoneID of await punctoZones(db)) {
      for (const record of await fetchZone(db, zoneID)) {
        records.push({ ...record, zoneID: record.zoneID ?? zoneID, scope });
      }
    }
  }
  return toModels(records);
}

async function punctoZones(db) {
  const response = await db.fetchAllRecordZones();
  throwIfErrors(response);
  return response.zones.map((z) => z.zoneID).filter((id) => id.zoneName.startsWith(ZONE_PREFIX));
}

async function fetchZone(db, zoneID) {
  const records = [];
  let syncToken;
  for (;;) {
    const response = await db.fetchRecordZoneChanges({ zoneID, syncToken });
    throwIfErrors(response);
    const zone = response.zones[0];
    records.push(...zone.records.filter((r) => !r.deleted && r.recordType.startsWith("CD_")));
    syncToken = zone.syncToken;
    if (!zone.moreComing) break;
  }
  return records;
}

/// Valor de un campo de Core Data (`CD_title` → `title`).
function field(record, name) {
  const f = record.fields?.["CD_" + name];
  // Un texto muy largo Core Data lo manda como archivo aparte (`CD_notes_ckAsset`);
  // aquí se deja vacío.
  return f ? f.value : undefined;
}

function json(text, fallback) {
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function base(record) {
  return {
    recordName: record.recordName,
    recordType: record.recordType,
    changeTag: record.recordChangeTag,
    zoneID: record.zoneID,
    scope: record.scope,
  };
}

function toModels(records) {
  const projects = new Map();
  const tasks = [];
  const events = [];
  for (const r of records) {
    switch (r.recordType) {
      case "CD_Project":
        projects.set(r.recordName, {
          ...base(r),
          name: field(r, "name") ?? "",
          tone: field(r, "tone") ?? 0,
          dueDate: field(r, "dueDate") ?? null,
          createdAt: field(r, "createdAt") ?? 0,
          isShared: !!field(r, "isShared"),
          ownerID: field(r, "ownerID") ?? null,
          notes: field(r, "notes") ?? "",
          links: json(field(r, "linksRaw"), []),
        });
        break;
      case "CD_TaskItem":
        tasks.push({
          ...base(r),
          title: field(r, "title") ?? "",
          notes: field(r, "notes") ?? "",
          isDone: !!field(r, "isDone"),
          isActive: !!field(r, "isActive"),
          day: field(r, "day") ?? null,
          createdAt: field(r, "createdAt") ?? 0,
          completedAt: field(r, "completedAt") ?? null,
          projectRef: field(r, "project") ?? null,
          minuteOfDay: field(r, "minuteOfDay") ?? null,
          repeatRaw: field(r, "repeatRaw") ?? "",
          assigneeID: field(r, "assigneeID") ?? null,
          assigneeName: field(r, "assigneeName") ?? null,
          priority: field(r, "priority") ?? 0,
          subtasks: json(field(r, "subtasksRaw"), []),
        });
        break;
      case "CD_CalendarEvent":
        events.push({
          ...base(r),
          title: field(r, "title") ?? "",
          start: field(r, "start") ?? 0,
          end: field(r, "end") ?? 0,
          isAllDay: !!field(r, "isAllDay"),
          location: field(r, "location") ?? null,
          meetURL: field(r, "meetURL") ?? null,
          source: field(r, "source") ?? "local",
        });
        break;
    }
  }
  for (const task of tasks) task.project = projects.get(task.projectRef) ?? null;
  return { projects: [...projects.values()], tasks, events: dedupeEvents(events) };
}

/// iCloud no deja marcar el id del evento como único: la app limpia los repetidos
/// al sincronizar, pero por si acaso aquí se muestra uno por título e inicio.
function dedupeEvents(events) {
  const seen = new Set();
  return events.filter((e) => {
    const key = e.title + "|" + e.start;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

// MARK: Escribir

const int = (value) => ({ value, type: "INT64" });
const text = (value) => ({ value, type: "STRING" });
const time = (value) => ({ value, type: "TIMESTAMP" });

/// Marca o desmarca una tarea, como `TaskItem.toggle()` (sin crear la siguiente
/// si se repite: eso por ahora solo lo hace la app).
export async function setDone(container, task, done) {
  const fields = {
    CD_isDone: int(done ? 1 : 0),
    CD_completedAt: done ? time(Date.now()) : { value: null, type: "TIMESTAMP" },
  };
  if (done) fields.CD_isActive = int(0);
  const saved = await save(container, task, fields);
  Object.assign(task, { changeTag: saved.recordChangeTag, isDone: done, completedAt: done ? Date.now() : null });
  if (done) task.isActive = false;
}

/// Tarea nueva, sin proyecto, en lo privado del usuario. Lleva todos los campos
/// que no son opcionales en la app, para que Core Data la acepte tal cual.
export async function addTask(container, title, day) {
  const now = Date.now();
  const record = {
    recordType: "CD_TaskItem",
    recordName: crypto.randomUUID().toUpperCase(),
    zoneID: { zoneName: CORE_DATA_ZONE },
    scope: "private",
  };
  const saved = await save(container, record, {
    CD_entityName: text("TaskItem"),
    CD_title: text(title),
    CD_notes: text(""),
    CD_isDone: int(0),
    CD_isActive: int(0),
    CD_day: time(day),
    CD_createdAt: time(now),
    CD_repeatRaw: text(""),
    CD_priority: int(0),
    CD_subtasksRaw: text(""),
  });
  return {
    ...base({ ...saved, zoneID: saved.zoneID ?? record.zoneID, scope: "private" }),
    title, notes: "", isDone: false, isActive: false, day, createdAt: now, completedAt: null,
    projectRef: null, project: null, minuteOfDay: null, repeatRaw: "", assigneeID: null,
    assigneeName: null, priority: 0, subtasks: [],
  };
}

async function save(container, item, fields) {
  const db = item.scope === "shared" ? container.sharedCloudDatabase : container.privateCloudDatabase;
  const record = { recordType: item.recordType, recordName: item.recordName, fields };
  if (item.changeTag) record.recordChangeTag = item.changeTag;
  let response = await db.saveRecords([record], { zoneID: item.zoneID });
  // Por si CloudKit no acepta vaciar un campo con `null`: se guarda sin él.
  if (response.hasErrors && Object.values(fields).some((f) => f.value === null)) {
    for (const [key, f] of Object.entries(fields)) if (f.value === null) delete record.fields[key];
    response = await db.saveRecords([record], { zoneID: item.zoneID });
  }
  throwIfErrors(response);
  return response.records[0];
}

function throwIfErrors(response) {
  if (!response.hasErrors) return;
  const e = response.errors[0];
  const error = new Error(e.reason || e.serverErrorCode || e.ckErrorCode || "Error de iCloud");
  error.code = e.ckErrorCode || e.serverErrorCode;
  throw error;
}
