// Modo demo (?demo): un iCloud de mentira, con registros en el mismo formato que
// guarda Core Data, para ver y probar la web sin token ni cuenta.

const ME = "_demo";
const MINE = { zoneName: "com.apple.coredata.cloudkit.zone", ownerRecordName: ME };
const SHARED = { zoneName: "com.apple.coredata.cloudkit.share.DEMO", ownerRecordName: "_ana" };

function day(offset = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d.getTime();
}

const at = (offset, minutes) => day(offset) + minutes * 60000;
const s = (value) => ({ value, type: "STRING" });
const i = (value) => ({ value, type: "INT64" });
const t = (value) => ({ value, type: "TIMESTAMP" });

let tag = 1;
let serial = 1;

function record(type, fields, zone = MINE) {
  return {
    recordType: "CD_" + type,
    recordName: `${type}-${serial++}`,
    recordChangeTag: "t" + tag++,
    zoneID: zone,
    fields: { CD_entityName: s(type), ...fields },
  };
}

function project(name, tone, due, extra = {}, zone) {
  return record("Project", {
    CD_name: s(name), CD_tone: i(tone), CD_isShared: i(zone ? 1 : 0), CD_createdAt: t(day(-18)),
    CD_notes: s(extra.notes ?? ""), CD_linksRaw: s(extra.links ? JSON.stringify(extra.links) : ""),
    ...(due == null ? {} : { CD_dueDate: t(day(due)) }),
    ...(zone ? { CD_ownerID: s("_ana") } : {}),
  }, zone);
}

function task(title, extra = {}, zone) {
  const { project: p, day: d, minute, done, doneOn, active, priority, repeat, subtasks, assignee, others, notes } = extra;
  return record("TaskItem", {
    CD_title: s(title), CD_notes: s(notes ?? ""), CD_isDone: i(done ? 1 : 0), CD_isActive: i(active ? 1 : 0),
    CD_createdAt: t(day(-5) + serial * 1000), CD_repeatRaw: s(repeat ?? ""), CD_priority: i(priority ?? 0),
    CD_subtasksRaw: s(subtasks ? JSON.stringify(subtasks.map(([title, isDone]) => ({ id: crypto.randomUUID().toUpperCase(), title, isDone }))) : ""),
    ...(d == null ? {} : { CD_day: t(day(d)) }),
    ...(minute == null ? {} : { CD_minuteOfDay: i(minute) }),
    ...(p ? { CD_project: s(p.recordName) } : {}),
    ...(done ? { CD_completedAt: t(doneOn == null ? Date.now() - 3600000 : day(doneOn) + 15 * 3600000) } : {}),
    ...(assignee ? { CD_assigneeID: s(assignee[0]), CD_assigneeName: s(assignee[1]) } : {}),
    // Las demás personas asignadas, como las guarda la app.
    ...(others ? { CD_otherAssigneesRaw: s(JSON.stringify(others.map(([id, name]) => ({ id, name })))) } : {}),
  }, zone);
}

function event(title, offset, start, end, extra = {}) {
  return record("CalendarEvent", {
    CD_id: s(crypto.randomUUID()), CD_title: s(title), CD_start: t(at(offset, start)), CD_end: t(at(offset, end)),
    CD_isAllDay: i(extra.allDay ? 1 : 0), CD_source: s(extra.source ?? "apple"), CD_updatedAt: t(Date.now()),
    ...(extra.location ? { CD_location: s(extra.location) } : {}),
    ...(extra.meet ? { CD_meetURL: s(extra.meet) } : {}),
  });
}

function template(name, content) {
  return record("ProjectTemplate", { CD_name: s(name), CD_createdAt: t(day(-10) + serial * 1000), CD_contentRaw: s(JSON.stringify(content)) });
}

function group(key, name, order) {
  return record("ProjectGroup", { CD_uid: s(key), CD_name: s(name), CD_position: i(order), CD_createdAt: t(day(-12) + order) });
}

function placement(projectRecord, groupKey, hidden = false) {
  return record("ProjectPlacement", { CD_projectKey: s(projectRecord.recordName), CD_groupID: s(groupKey), CD_isHidden: i(hidden ? 1 : 0), CD_updatedAt: t(day(-1)) });
}

function seed() {
  const web = project("Lanzamiento web", 0, 9, {
    notes: "Portada, precios y blog listos antes de la campaña de enero.",
    links: [{ id: crypto.randomUUID().toUpperCase(), title: "Diseño", url: "https://www.figma.com/file/demo" }],
  });
  const curso = project("Curso de primavera", 2, 34);
  const casa = project("Mudanza", 3, null);
  // Archivados: uno que ya venció y otro sin fecha con todo terminado.
  const feria = project("Feria del libro", 1, -28);
  const logo = project("Logo cafetería", 3, null);
  const mine = [
    web, curso, casa,
    group("G-TRABAJO", "Trabajo", 0), group("G-CASA", "Casa", 1),
    placement(web, "G-TRABAJO"), placement(curso, "G-TRABAJO"), placement(casa, "G-CASA"),
    task("Revisar textos de la portada", { project: web, day: 0, minute: 570, priority: 2, subtasks: [["Encabezado", true], ["Precios", false], ["Preguntas", false]] }),
    task("Llamar al proveedor de hosting", { day: 0, minute: 780 }),
    task("Pagar el dominio", { day: 0, priority: 3 }),
    task("Caminar 30 minutos", { day: 0, repeat: "daily" }),
    task("Enviar propuesta a Lucía", { day: -1, priority: 1 }),
    task("Elegir tipografía", { project: web, day: 0, done: true }),
    task("Fotos del equipo", { project: web, active: true, day: 2 }),
    task("Escribir el primer artículo", { project: web, day: 4 }),
    task("Configurar analítica", { project: web }),
    task("Temario", { project: curso, done: true, day: -3 }),
    task("Grabar video de bienvenida", { project: curso, day: 6, minute: 600 }),
    task("Abrir inscripciones", { project: curso }),
    feria, logo,
    task("Stand", { project: feria, done: true, doneOn: -30 }),
    task("Folletos", { project: feria, done: true, doneOn: -29 }),
    task("Lista de invitados", { project: feria }),
    task("Bocetos", { project: logo, done: true, doneOn: -6 }),
    task("Propuesta final", { project: logo, done: true, doneOn: -4 }),
    task("Cotizar mudanza", { project: casa, day: 1 }),
    task("Empacar libros", { project: casa }),
    task("Reunir facturas del mes", { day: 3, repeat: "monthly" }),
    task("Respaldo de fotos", { day: -2, done: true }),
    event("Junta de diseño", 0, 600, 660, { meet: "https://meet.google.com/abc-defg-hij" }),
    event("Comida con Ana", 0, 840, 930, { location: "Café Tacuba" }),
    event("Clase de yoga", 1, 450, 510, { location: "Estudio Roma" }),
    event("Entrevista de podcast", 2, 1020, 1080, { meet: "https://zoom.us/j/123" }),
    event("Cumpleaños de mamá", 5, 0, 1440, { allDay: true, source: "local" }),
    template("Lanzamiento de curso", { days: 30, tone: 2, tasks: ["Temario", "Grabar videos", "Abrir inscripciones", "Correo de bienvenida", "Encuesta final"].map((title) => ({ title })) }),
    template("Mudanza", { tasks: ["Cotizar", "Empacar", "Cambiar domicilio"].map((title) => ({ title })), links: [{ title: "Lista", url: "https://example.com" }] }),
  ];
  const team = project("Boda Sofía y Diego", 1, 21, {}, SHARED);
  const shared = [
    team,
    task("Lista de invitados", { project: team, done: true, assignee: [ME, "Tú"] }, SHARED),
    task("Probar menú", { project: team, day: 1, minute: 1110, assignee: [ME, "Tú"] }, SHARED),
    task("Cotizar flores", { project: team, active: true, assignee: ["_ana", "Ana"] }, SHARED),
    task("Música de la fiesta", { project: team, assignee: ["_ana", "Ana"] }, SHARED),
    task("Elegir el pastel", { project: team, assignee: ["invitado:5512345678", "Diego"] }, SHARED),
    task("Ensayo de la ceremonia", { project: team, day: 3, assignee: [ME, "Tú"], others: [["_ana", "Ana"], ["invitado:5512345678", "Diego"]] }, SHARED),
    // La invitación del proyecto, como la guarda iCloud (no es un registro de Core Data).
    {
      recordType: "cloudkit.share", recordName: "cloudkit.zoneshare", zoneID: SHARED, shortGUID: "0DEMOshare1234",
      participants: [
        { participantId: "p1", type: "OWNER", acceptanceStatus: "ACCEPTED", permission: "READ_WRITE", userIdentity: { userRecordName: "_ana", nameComponents: { givenName: "Ana", familyName: "Ruiz" }, lookupInfo: { emailAddress: "ana@example.com" } } },
        { participantId: "p2", type: "USER", acceptanceStatus: "ACCEPTED", permission: "READ_WRITE", userIdentity: { userRecordName: ME, nameComponents: { givenName: "Alex", familyName: "Demo" } } },
        { participantId: "p3", type: "USER", acceptanceStatus: "PENDING", permission: "READ_WRITE", userIdentity: { nameComponents: { givenName: "Diego" }, lookupInfo: { phoneNumber: "+525512345678" } } },
      ],
    },
  ];
  return { mine, shared };
}

class DemoDatabase {
  constructor(records, rejectTypes = []) {
    this.records = new Map(records.map((r) => [r.recordName, r]));
    // ?demo&sin-grupos: como iCloud de producción antes de publicar los tipos nuevos.
    this.rejectTypes = new Set(rejectTypes);
  }

  async fetchAllRecordZones() {
    const zones = new Map([...this.records.values()].map((r) => [r.zoneID.zoneName, r.zoneID]));
    return { hasErrors: false, zones: [...zones.values()].map((zoneID) => ({ zoneID })) };
  }

  async fetchRecordZoneChanges({ zoneID }) {
    await wait(350);
    const records = [...this.records.values()].filter((r) => r.zoneID.zoneName === zoneID.zoneName);
    return { hasErrors: false, zones: [{ zoneID, records: structuredClone(records), moreComing: false }] };
  }

  async saveRecords(records, { zoneID } = {}) {
    await wait(220);
    const saved = [];
    for (const r of records) {
      if (this.rejectTypes.has(r.recordType)) {
        return { hasErrors: true, errors: [{ serverErrorCode: "BAD_REQUEST", reason: `Cannot create new type ${r.recordType} in production schema` }] };
      }
      const old = this.records.get(r.recordName);
      if (old && old.recordChangeTag !== r.recordChangeTag) {
        return { hasErrors: true, errors: [{ ckErrorCode: "CONFLICT", reason: "El registro cambió en otro lado" }] };
      }
      const fields = { ...(old?.fields ?? {}), ...r.fields };
      for (const [k, v] of Object.entries(fields)) if (v.value === null) delete fields[k];
      const next = { ...r, zoneID: old?.zoneID ?? { ...zoneID, ownerRecordName: zoneID.ownerRecordName ?? ME }, fields, recordChangeTag: "t" + tag++ };
      this.records.set(r.recordName, next);
      saved.push(structuredClone(next));
    }
    return { hasErrors: false, records: saved };
  }

  async fetchRecords(refs, { zoneID } = {}) {
    await wait(250);
    const found = refs.map((r) => this.records.get(r.recordName)).filter((r) => r && (!zoneID || r.zoneID.zoneName === zoneID.zoneName));
    if (!found.length) return { hasErrors: true, errors: [{ ckErrorCode: "NOT_FOUND", reason: "No existe" }] };
    return { hasErrors: false, records: structuredClone(found) };
  }

  async deleteRecords(records) {
    await wait(200);
    for (const r of records) this.records.delete(r.recordName ?? r);
    return { hasErrors: false, records };
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function demoContainer() {
  const { mine, shared } = seed();
  const withoutGroups = new URLSearchParams(location.search).has("sin-grupos");
  const reject = withoutGroups ? ["CD_ProjectGroup", "CD_ProjectPlacement"] : [];
  return {
    privateCloudDatabase: new DemoDatabase(withoutGroups ? mine.filter((r) => !reject.includes(r.recordType)) : mine, reject),
    sharedCloudDatabase: new DemoDatabase(shared),
    userIdentity: { userRecordName: ME, nameComponents: { givenName: "Alex", familyName: "Demo" } },
  };
}
