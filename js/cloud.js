// Lectura y escritura de los datos de Punto. en iCloud (CloudKit JS).
//
// La app guarda con SwiftData y Core Data los copia a CloudKit con su propio
// formato: cada tipo es «CD_<Clase>», cada campo «CD_<propiedad>», y la relación
// tarea → proyecto es un texto con el recordName del proyecto. Lo de cada quien
// está en la zona «com.apple.coredata.cloudkit.zone» de su base privada; cada
// proyecto compartido vive en su propia zona «com.apple.coredata.cloudkit.share.…»
// (en la base privada del dueño y en la compartida de los demás).

export const CORE_DATA_ZONE = "com.apple.coredata.cloudkit.zone";
const ZONE_PREFIX = "com.apple.coredata.cloudkit";

// MARK: Leer

/// Todo lo de Punto. que ve el usuario: lo suyo y lo que le compartieron.
export async function loadAll(container) {
  const sources = [
    { scope: "private", db: container.privateCloudDatabase },
    { scope: "shared", db: container.sharedCloudDatabase },
  ];
  const records = [];
  for (const { scope, db } of sources) {
    for (const zoneID of await puntoZones(db)) {
      for (const record of await fetchZone(db, zoneID)) {
        records.push({ ...record, zoneID: record.zoneID ?? zoneID, scope });
      }
    }
  }
  return toModels(records);
}

async function puntoZones(db) {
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

/// Valor de un campo de Core Data (`CD_title` → `title`). Un texto muy largo
/// Core Data lo manda como archivo aparte (`CD_notes_ckAsset`): aquí queda vacío.
function field(record, name) {
  const f = record.fields?.["CD_" + name];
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
  const projects = [];
  const tasks = [];
  const events = [];
  for (const r of records) {
    if (r.recordType === "CD_Project") projects.push(projectFrom(r));
    else if (r.recordType === "CD_TaskItem") tasks.push(taskFrom(r));
    else if (r.recordType === "CD_CalendarEvent") events.push(eventFrom(r));
  }
  return { projects, tasks, events: dedupeEvents(events) };
}

export function projectFrom(r) {
  return {
    ...base(r),
    name: field(r, "name") ?? "",
    tone: field(r, "tone") ?? 0,
    dueDate: field(r, "dueDate") ?? null,
    createdAt: field(r, "createdAt") ?? 0,
    isShared: !!field(r, "isShared"),
    ownerID: field(r, "ownerID") ?? null,
    notes: field(r, "notes") ?? "",
    links: json(field(r, "linksRaw"), []),
  };
}

export function taskFrom(r) {
  return {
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
    reminderOffset: field(r, "reminderOffset") ?? null,
    repeatRaw: field(r, "repeatRaw") ?? "",
    assigneeID: field(r, "assigneeID") ?? null,
    assigneeName: field(r, "assigneeName") ?? null,
    priority: field(r, "priority") ?? 0,
    subtasks: json(field(r, "subtasksRaw"), []),
  };
}

function eventFrom(r) {
  return {
    ...base(r),
    title: field(r, "title") ?? "",
    start: field(r, "start") ?? 0,
    end: field(r, "end") ?? 0,
    isAllDay: !!field(r, "isAllDay"),
    location: field(r, "location") ?? null,
    notes: field(r, "notes") ?? null,
    meetURL: field(r, "meetURL") ?? null,
    source: field(r, "source") ?? "local",
  };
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

// MARK: Campos

export const int = (value) => ({ value, type: "INT64" });
export const text = (value) => ({ value, type: "STRING" });
export const time = (value) => ({ value, type: "TIMESTAMP" });
/// Quita el valor de un campo opcional (fecha, hora, proyecto…).
export const none = (type) => ({ value: null, type });

// MARK: Escribir

function database(container, scope) {
  return scope === "shared" ? container.sharedCloudDatabase : container.privateCloudDatabase;
}

/// Cambia solo los campos dados de un registro que ya existe.
export async function update(container, item, fields) {
  const record = { recordType: item.recordType, recordName: item.recordName, recordChangeTag: item.changeTag, fields };
  const saved = await save(container, item.scope, item.zoneID, record);
  item.changeTag = saved.recordChangeTag;
  return saved;
}

/// Registro nuevo en la zona dada. `place` = { scope, zoneID } (por omisión, lo privado).
export async function create(container, recordType, fields, place = {}) {
  const scope = place.scope ?? "private";
  const zoneID = place.zoneID ?? { zoneName: CORE_DATA_ZONE };
  const record = {
    recordType,
    recordName: crypto.randomUUID().toUpperCase(),
    fields: { CD_entityName: text(recordType.replace(/^CD_/, "")), ...fields },
  };
  const saved = await save(container, scope, zoneID, record);
  return { ...saved, fields: record.fields, zoneID: saved.zoneID ?? zoneID, scope };
}

export async function remove(container, item) {
  const response = await database(container, item.scope).deleteRecords([{ recordName: item.recordName }], { zoneID: item.zoneID });
  throwIfErrors(response);
}

async function save(container, scope, zoneID, record) {
  const db = database(container, scope);
  if (!record.recordChangeTag) delete record.recordChangeTag;
  let response = await db.saveRecords([record], { zoneID });
  // Por si CloudKit no acepta vaciar un campo con `null`: se guarda sin él.
  const empties = Object.entries(record.fields).filter(([, f]) => f.value === null);
  if (response.hasErrors && empties.length && !isConflict(response)) {
    for (const [key] of empties) delete record.fields[key];
    response = await db.saveRecords([record], { zoneID });
  }
  throwIfErrors(response);
  return response.records[0];
}

const isConflict = (response) => response.errors?.some((e) => (e.ckErrorCode || e.serverErrorCode) === "CONFLICT");

function throwIfErrors(response) {
  if (!response.hasErrors) return;
  const e = response.errors[0];
  const error = new Error(e.reason || e.serverErrorCode || e.ckErrorCode || "Error de iCloud");
  error.code = e.ckErrorCode || e.serverErrorCode;
  throw error;
}
