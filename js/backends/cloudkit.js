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
    // Quién lo creó y quién lo cambió por última vez (para la campanita).
    createdBy: record.created?.userRecordName ?? null,
    modifiedBy: record.modified?.userRecordName ?? null,
  };
}

function toModels(records) {
  const projects = [];
  const tasks = [];
  const events = [];
  const templates = [];
  const groups = [];
  const placements = [];
  for (const r of records) {
    if (r.recordType === "CD_Project") projects.push(projectFrom(r));
    else if (r.recordType === "CD_TaskItem") tasks.push(taskFrom(r));
    else if (r.recordType === "CD_CalendarEvent") events.push(eventFrom(r));
    else if (r.recordType === "CD_ProjectTemplate") templates.push(templateFrom(r));
    // Los grupos y lo oculto son tuyos: solo cuentan los de tu base privada.
    else if (r.recordType === "CD_ProjectGroup" && r.scope === "private") groups.push(groupFrom(r));
    else if (r.recordType === "CD_ProjectPlacement" && r.scope === "private") placements.push(placementFrom(r));
  }
  templates.sort((a, b) => a.createdAt - b.createdAt);
  return { projects, tasks, events: dedupeEvents(events), templates, groups, placements };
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
    otherAssigneesRaw: field(r, "otherAssigneesRaw") ?? "",
    priority: field(r, "priority") ?? 0,
    subtasks: json(field(r, "subtasksRaw"), []),
  };
}

/// Invitados: la app los guarda como JSON dentro de un campo de bytes.
function jsonBytes(value) {
  if (!value) return [];
  try {
    const list = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(value), (c) => c.charCodeAt(0))));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const bytes = (value) => ({ value: btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))), type: "BYTES" });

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
    htmlLink: field(r, "htmlLink") ?? null,
    guests: jsonBytes(field(r, "guests")),
    attendees: jsonBytes(field(r, "attendees")),
    source: field(r, "source") ?? "local",
    /// Minutos antes para avisar. `null` = lo que diga Ajustes; -1 = sin aviso.
    reminderMinutes: field(r, "reminderMinutes") ?? null,
  };
}

/// Plantilla de proyecto (se guardan desde la app de iPhone).
function templateFrom(r) {
  return {
    ...base(r),
    name: field(r, "name") ?? "",
    createdAt: field(r, "createdAt") ?? 0,
    content: json(field(r, "contentRaw"), {}),
  };
}

/// Un grupo de proyectos tuyo («Casa», «Trabajo»…). `key` es su id estable.
function groupFrom(r) {
  return {
    ...base(r),
    key: field(r, "uid") || r.recordName,
    name: field(r, "name") ?? "",
    order: field(r, "position") ?? 0,
    createdAt: field(r, "createdAt") ?? 0,
  };
}

/// Dónde acomodaste un proyecto: su grupo y si lo ocultaste. `projectKey` es el
/// recordName del proyecto (el mismo en la app y aquí).
function placementFrom(r) {
  return {
    ...base(r),
    projectKey: field(r, "projectKey") ?? "",
    groupKey: field(r, "groupID") ?? "",
    isHidden: !!field(r, "isHidden"),
    updatedAt: field(r, "updatedAt") ?? 0,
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

// MARK: Personas de un proyecto compartido

const SHARE_ZONE = ZONE_PREFIX + ".share.";

/// La invitación de un proyecto compartido (la «zoneshare» de su zona) con su
/// enlace y sus personas. `null` si el proyecto no está compartido.
/// Solo se lee: invitar a alguien nuevo cambia la zona y eso lo hace el iPhone.
export async function fetchShare(container, project, me) {
  if (!project.zoneID?.zoneName?.startsWith(SHARE_ZONE)) return null;
  const response = await database(container, project.scope)
    .fetchRecords([{ recordName: "cloudkit.zoneshare" }], { zoneID: project.zoneID });
  if (response.hasErrors) {
    const code = response.errors[0]?.ckErrorCode || response.errors[0]?.serverErrorCode;
    if (code === "NOT_FOUND" || code === "UNKNOWN_ITEM") return null;
    throwIfErrors(response);
  }
  const record = response.records?.[0];
  return record ? shareFrom(record, me) : null;
}

function shareFrom(record, me) {
  const guid = record.shortGUID ?? record.share?.shortGUID ?? null;
  const url = record.shareURL ?? record.url ?? (guid ? `https://www.icloud.com/share/${guid}` : null);
  const list = [...(record.participants ?? [])];
  // Por si el dueño no viene en la lista de personas.
  const ownerName = record.owner?.userIdentity?.userRecordName;
  if (record.owner && !list.some((p) => p.userIdentity?.userRecordName === ownerName)) list.unshift({ ...record.owner, type: "OWNER" });
  const members = list
    .filter((p) => p.type !== "PUBLIC_USER" && p.acceptanceStatus !== "REMOVED")
    .map((p) => {
      const identity = p.userIdentity ?? {};
      const n = identity.nameComponents ?? {};
      const email = identity.lookupInfo?.emailAddress ?? null;
      const phone = identity.lookupInfo?.phoneNumber ?? null;
      const isMe = !!me && identity.userRecordName === me;
      const accountID = identity.userRecordName ?? "";
      const handle = normalizedHandle(phone ?? email);
      return {
        id: p.participantId ?? identity.userRecordName ?? email ?? phone ?? crypto.randomUUID(),
        // Lo que se guarda en la tarea al asignársela, igual que en la app
        // (`ProjectSharing.Member.id`): su cuenta o, si aún no acepta, «invitado:» y su teléfono o correo.
        assignID: accountID || (handle ? PENDING + handle : null),
        accountID, handle,
        name: [n.givenName, n.familyName].filter(Boolean).join(" ") || email || phone || "Alguien",
        email, phone, isMe,
        isOwner: p.type === "OWNER",
        status: p.type === "OWNER" ? "ACCEPTED" : p.acceptanceStatus ?? "UNKNOWN",
      };
    })
    .sort((a, b) => b.isOwner - a.isOwner || b.isMe - a.isMe);
  return { url, members };
}

/// Inicio de la marca de una tarea asignada a alguien que aún no acepta.
export const PENDING = "invitado:";

/// Como `ContactNames.normalized`: correo en minúsculas o los últimos 10 dígitos.
export function normalizedHandle(handle) {
  if (!handle) return null;
  if (handle.includes("@")) return handle.toLowerCase();
  const digits = handle.replace(/\D/g, "");
  return digits ? digits.slice(-10) : null;
}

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

// MARK: Lo que usa la web
// El mismo contrato que `backends/supabase.js`: la web no sabe dónde vive cada cosa.

/// Campos de iCloud para un cambio de tarea.
function taskFields(patch) {
  const f = {};
  for (const [key, value] of Object.entries(patch)) {
    switch (key) {
      case "title": case "notes": case "repeatRaw": f["CD_" + key] = text(value ?? ""); break;
      case "isDone": case "isActive": f["CD_" + key] = int(value ? 1 : 0); break;
      case "priority": f.CD_priority = int(value); break;
      case "day": case "completedAt": f["CD_" + key] = value == null ? none("TIMESTAMP") : time(value); break;
      case "minuteOfDay": f.CD_minuteOfDay = value == null ? none("INT64") : int(value); break;
      case "subtasks": f.CD_subtasksRaw = text(value.length ? JSON.stringify(value) : ""); break;
      case "projectRef": f.CD_project = value == null ? none("STRING") : text(value); break;
      case "assigneeID": case "assigneeName": f["CD_" + key] = value == null ? none("STRING") : text(value); break;
      case "otherAssigneesRaw": f.CD_otherAssigneesRaw = text(value ?? ""); break;
    }
  }
  return f;
}

function projectFields(patch) {
  const f = {};
  for (const [key, value] of Object.entries(patch)) {
    switch (key) {
      case "name": case "notes": f["CD_" + key] = text(value ?? ""); break;
      case "tone": f.CD_tone = int(value); break;
      case "dueDate": f.CD_dueDate = value == null ? none("TIMESTAMP") : time(value); break;
      case "links": f.CD_linksRaw = text(value.length ? JSON.stringify(value) : ""); break;
    }
  }
  return f;
}

export function cloudkitBackend(container) {
  return {
    load: () => loadAll(container),
    updateTask: (task, patch) => update(container, task, taskFields(patch)),
    updateProject: (project, patch) => update(container, project, projectFields(patch)),
    /// `task` ya trae todos sus campos; devuelve lo que hay que mezclarle al guardarse.
    async createTask(task) {
      const fields = {
        CD_title: text(task.title), CD_notes: text(task.notes), CD_isDone: int(0), CD_isActive: int(0),
        CD_createdAt: time(task.createdAt), CD_repeatRaw: text(task.repeatRaw), CD_priority: int(task.priority),
        CD_subtasksRaw: text(task.subtasks.length ? JSON.stringify(task.subtasks) : ""),
      };
      if (task.day != null) fields.CD_day = time(task.day);
      if (task.minuteOfDay != null) fields.CD_minuteOfDay = int(task.minuteOfDay);
      if (task.project) fields.CD_project = text(task.project.recordName);
      if (task.assigneeID) fields.CD_assigneeID = text(task.assigneeID);
      if (task.assigneeName) fields.CD_assigneeName = text(task.assigneeName);
      if (task.otherAssigneesRaw) fields.CD_otherAssigneesRaw = text(task.otherAssigneesRaw);
      const place = task.project ? { scope: task.project.scope, zoneID: task.project.zoneID } : {};
      const saved = await create(container, "CD_TaskItem", fields, place);
      return { recordName: saved.recordName, recordType: "CD_TaskItem", changeTag: saved.recordChangeTag, zoneID: saved.zoneID, scope: saved.scope };
    },
    async createProject({ name, tone, dueDate, createdAt }) {
      const fields = {
        CD_name: text(name), CD_tone: int(tone), CD_createdAt: time(createdAt),
        CD_isShared: int(0), CD_notes: text(""), CD_linksRaw: text(""),
      };
      if (dueDate != null) fields.CD_dueDate = time(dueDate);
      return projectFrom(await create(container, "CD_Project", fields));
    },
    removeTask: (task) => remove(container, task),
    /// Una sesión o evento hecho en la web. Va a tu archivo, como en la app (`SharedStore.insertEvents`).
    async createEvent(event) {
      const fields = {
        CD_id: text(event.id), CD_title: text(event.title), CD_start: time(event.start), CD_end: time(event.end),
        CD_isAllDay: int(0), CD_source: text(event.source), CD_updatedAt: time(Date.now()),
        CD_attendees: bytes(event.attendees ?? []), CD_guests: bytes(event.guests ?? []),
      };
      if (event.notes) fields.CD_notes = text(event.notes);
      if (event.meetURL) fields.CD_meetURL = text(event.meetURL);
      if (event.htmlLink) fields.CD_htmlLink = text(event.htmlLink);
      if (event.reminderMinutes != null) fields.CD_reminderMinutes = int(event.reminderMinutes);
      return eventFrom(await create(container, "CD_CalendarEvent", fields));
    },
    /// Borra el proyecto y sus tareas, o solo el proyecto y deja sus tareas sueltas.
    async removeProject(project, tasks, { keepTasks }) {
      if (keepTasks) {
        for (const task of tasks) await update(container, task, taskFields({ projectRef: null }));
      }
      const doomed = [...(keepTasks ? [] : tasks), project].map((item) => ({ recordName: item.recordName }));
      throwIfErrors(await database(container, project.scope).deleteRecords(doomed, { zoneID: project.zoneID }));
    },
    removeTemplate: (template) => remove(container, template),
    // Grupos y proyectos ocultos (siempre en tu base privada).
    async createGroup({ key, name, order, createdAt }) {
      return groupFrom(await create(container, "CD_ProjectGroup", {
        CD_uid: text(key), CD_name: text(name), CD_position: int(order), CD_createdAt: time(createdAt),
      }));
    },
    updateGroup: (group, patch) => update(container, group, {
      ...("name" in patch ? { CD_name: text(patch.name) } : {}),
      ...("order" in patch ? { CD_position: int(patch.order) } : {}),
    }),
    removeGroup: (group) => remove(container, group),
    async createPlacement({ projectKey, groupKey, isHidden, updatedAt }) {
      return placementFrom(await create(container, "CD_ProjectPlacement", {
        CD_projectKey: text(projectKey), CD_groupID: text(groupKey), CD_isHidden: int(isHidden ? 1 : 0), CD_updatedAt: time(updatedAt),
      }));
    },
    updatePlacement: (placement, patch) => update(container, placement, {
      ...("groupKey" in patch ? { CD_groupID: text(patch.groupKey) } : {}),
      ...("isHidden" in patch ? { CD_isHidden: int(patch.isHidden ? 1 : 0) } : {}),
      CD_updatedAt: time(patch.updatedAt ?? Date.now()),
    }),
    share: (project, me) => fetchShare(container, project, me),
    isConflict: (error) => error.code === "CONFLICT",
  };
}
