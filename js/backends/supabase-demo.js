// Modo demo con Supabase (?demo&backend=supabase): un cliente de mentira, en
// memoria, que contesta lo poco que usa `backends/supabase.js`. Sirve para
// probar esa ruta sin cuenta ni proyecto.

const ME = "00000000-0000-4000-8000-000000000001";

export function demoClient(seed) {
  const tables = { projects: [], tasks: [], events: [] };
  for (const [table, rows] of Object.entries(seed)) tables[table] = rows.map((r) => ({ owner_id: ME, ...r }));
  const user = { id: ME, email: "demo@example.com", user_metadata: { full_name: "Alex Demo" } };

  return {
    auth: {
      getSession: async () => ({ data: { session: { user } }, error: null }),
      signInWithOAuth: async () => ({ error: null }),
      signOut: async () => ({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    from: (name) => new Query(tables[name]),
    channel: () => ({ on() { return this; }, subscribe() { return this; } }),
    removeChannel() {},
  };
}

/// Lo justo de la API de consultas: select/insert/update/delete, eq, order, range, single.
class Query {
  constructor(rows) {
    this.rows = rows;
    this.op = "select";
    this.filters = [];
  }
  select() { this.returning = true; return this; }
  insert(row) { this.op = "insert"; this.payload = row; return this; }
  update(row) { this.op = "update"; this.payload = row; return this; }
  delete() { this.op = "delete"; return this; }
  eq(column, value) { this.filters.push((r) => r[column] === value); return this; }
  order() { return this; }
  range(from, to) { this.window = [from, to]; return this; }
  single() { this.one = true; return this; }

  run() {
    const match = (r) => this.filters.every((f) => f(r));
    const now = new Date().toISOString();
    let data;
    switch (this.op) {
      case "select":
        data = this.rows.filter(match);
        if (this.window) data = data.slice(this.window[0], this.window[1] + 1);
        break;
      case "insert": {
        const row = { owner_id: ME, created_at: now, updated_at: now, notes: "", links: [], subtasks: [], ...this.payload };
        this.rows.push(row);
        data = [row];
        break;
      }
      case "update":
        data = this.rows.filter(match);
        for (const r of data) Object.assign(r, this.payload, { updated_at: now });
        break;
      case "delete":
        data = this.rows.filter(match);
        for (const r of data) this.rows.splice(this.rows.indexOf(r), 1);
        break;
    }
    data = structuredClone(data);
    return { data: this.one ? data[0] ?? null : this.returning || this.op === "select" ? data : null, error: null };
  }

  then(resolve, reject) {
    return new Promise((r) => setTimeout(r, 120)).then(() => this.run()).then(resolve, reject);
  }
}

/// Convierte los modelos del demo de iCloud en filas de Supabase.
export function rowsFrom({ projects, tasks, events }) {
  const ids = new Map();
  const id = (key) => {
    if (!ids.has(key)) ids.set(key, crypto.randomUUID());
    return ids.get(key);
  };
  const iso = (v) => (v == null ? null : new Date(v).toISOString());
  return {
    // Los proyectos compartidos llegan después a Supabase: aquí no van.
    projects: projects.filter((p) => !p.isShared).map((p) => ({
      id: id(p.recordName), name: p.name, tone: p.tone, due_date: iso(p.dueDate), notes: p.notes, links: p.links,
      created_at: iso(p.createdAt),
    })),
    tasks: tasks.filter((t) => !projects.find((p) => p.recordName === t.projectRef)?.isShared).map((t) => ({
      id: id(t.recordName), title: t.title, notes: t.notes, is_done: t.isDone, is_active: t.isActive, day: iso(t.day),
      minute_of_day: t.minuteOfDay, repeat_raw: t.repeatRaw, priority: t.priority, subtasks: t.subtasks,
      project_id: t.projectRef ? id(t.projectRef) : null, completed_at: iso(t.completedAt), created_at: iso(t.createdAt),
    })),
    events: events.map((e) => ({
      id: id(e.recordName), external_id: e.recordName, title: e.title, start_at: iso(e.start), end_at: iso(e.end),
      is_all_day: e.isAllDay, location: e.location, notes: e.notes, meet_url: e.meetURL, source: e.source,
    })),
  };
}
