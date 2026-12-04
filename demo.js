// Modo demo (?demo): un iCloud de mentira, con registros en el mismo formato que
// guarda Core Data, para ver y probar la web sin token ni cuenta.

const ZONE = { zoneName: "com.apple.coredata.cloudkit.zone", ownerRecordName: "_demo" };

function startOfDay(offset = 0) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d.getTime();
}

const f = {
  s: (value) => ({ value, type: "STRING" }),
  i: (value) => ({ value, type: "INT64" }),
  t: (value) => ({ value, type: "TIMESTAMP" }),
};

let tag = 1;
function record(type, name, fields) {
  return {
    recordType: "CD_" + type,
    recordName: name,
    recordChangeTag: "t" + tag++,
    zoneID: ZONE,
    fields: { CD_entityName: f.s(type), ...fields },
  };
}

function seed() {
  const today = startOfDay();
  const task = (name, title, extra = {}) =>
    record("TaskItem", name, {
      CD_title: f.s(title),
      CD_notes: f.s(""),
      CD_isDone: f.i(0),
      CD_isActive: f.i(0),
      CD_createdAt: f.t(today - 86400000 * 3),
      CD_repeatRaw: f.s(""),
      CD_priority: f.i(0),
      CD_subtasksRaw: f.s(""),
      ...extra,
    });
  return [
    record("Project", "P1", {
      CD_name: f.s("Lanzamiento web"), CD_tone: f.i(0), CD_isShared: f.i(0),
      CD_createdAt: f.t(today - 86400000 * 10), CD_dueDate: f.t(startOfDay(12)),
      CD_notes: f.s(""), CD_linksRaw: f.s(""),
    }),
    record("Project", "P2", {
      CD_name: f.s("Curso primavera"), CD_tone: f.i(2), CD_isShared: f.i(0),
      CD_createdAt: f.t(today - 86400000 * 20), CD_dueDate: f.t(startOfDay(40)),
      CD_notes: f.s(""), CD_linksRaw: f.s(""),
    }),
    task("T1", "Revisar textos de la portada", { CD_day: f.t(today), CD_minuteOfDay: f.i(570), CD_project: f.s("P1"), CD_priority: f.i(2) }),
    task("T2", "Llamar al proveedor", { CD_day: f.t(today), CD_minuteOfDay: f.i(780) }),
    task("T3", "Pagar el dominio", { CD_day: f.t(today) }),
    task("T4", "Enviar propuesta", { CD_day: f.t(startOfDay(-1)), CD_priority: f.i(3) }),
    task("T5", "Elegir tipografía", { CD_day: f.t(today), CD_project: f.s("P1"), CD_isDone: f.i(1), CD_completedAt: f.t(Date.now()) }),
    task("T6", "Fotos del equipo", { CD_project: f.s("P1") }),
    task("T7", "Temario", { CD_project: f.s("P2"), CD_isDone: f.i(1) }),
    task("T8", "Grabar bienvenida", { CD_project: f.s("P2") }),
    record("CalendarEvent", "E1", {
      CD_id: f.s("E1"), CD_title: f.s("Junta de diseño"), CD_start: f.t(today + 600 * 60000),
      CD_end: f.t(today + 660 * 60000), CD_isAllDay: f.i(0), CD_source: f.s("apple"),
      CD_meetURL: f.s("https://meet.google.com/abc"),
    }),
    record("CalendarEvent", "E2", {
      CD_id: f.s("E2"), CD_title: f.s("Comida con Ana"), CD_start: f.t(today + 840 * 60000),
      CD_end: f.t(today + 930 * 60000), CD_isAllDay: f.i(0), CD_source: f.s("local"),
    }),
  ];
}

class DemoDatabase {
  constructor(records) {
    this.records = new Map(records.map((r) => [r.recordName, r]));
  }

  async fetchAllRecordZones() {
    return { hasErrors: false, zones: this.records.size ? [{ zoneID: ZONE }] : [] };
  }

  async fetchRecordZoneChanges() {
    return { hasErrors: false, zones: [{ zoneID: ZONE, records: structuredClone([...this.records.values()]), moreComing: false }] };
  }

  async saveRecords(records) {
    await new Promise((r) => setTimeout(r, 250));
    const saved = records.map((r) => {
      const old = this.records.get(r.recordName);
      if (old && old.recordChangeTag !== r.recordChangeTag) throw new Error("CONFLICT");
      const fields = { ...(old?.fields ?? {}), ...r.fields };
      for (const [k, v] of Object.entries(fields)) if (v.value === null) delete fields[k];
      const next = { ...r, zoneID: ZONE, fields, recordChangeTag: "t" + tag++ };
      this.records.set(r.recordName, next);
      return structuredClone(next);
    });
    return { hasErrors: false, records: saved };
  }
}

export function demoContainer() {
  return {
    privateCloudDatabase: new DemoDatabase(seed()),
    sharedCloudDatabase: new DemoDatabase([]),
    userIdentity: { userRecordName: "_demo", nameComponents: { givenName: "Demo" } },
  };
}
