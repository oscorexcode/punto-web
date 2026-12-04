// Punto. en Supabase: cuentas de Google o Apple y una base de datos propia
// (esquema en supabase/schema.sql). Cada quien solo ve lo suyo: lo cuidan las
// políticas de la base, no esta página.
//
// Mismo contrato que `backends/cloudkit.js`, con los mismos modelos: el id de
// cada fila hace de `recordName`.

const SDK = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm";

// MARK: Cuenta

export async function connect({ url, publishableKey }) {
  const { createClient } = await import(SDK);
  return createClient(url, publishableKey, {
    auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
}

/// La cuenta con sesión, o `null`. Al volver de Google o Apple, termina de entrar.
export async function currentUser(client) {
  const { data, error } = await client.auth.getSession();
  cleanUrl();
  if (error) throw friendly(error);
  return data.session?.user ?? null;
}

export async function signIn(client, provider) {
  const { error } = await client.auth.signInWithOAuth({ provider, options: { redirectTo: returnUrl() } });
  if (error) throw friendly(error);
}

export async function signOut(client) {
  await client.auth.signOut();
}

export function onSignOut(client, callback) {
  client.auth.onAuthStateChange((event) => { if (event === "SIGNED_OUT") callback(); });
}

/// Nombre para mostrar: el que da Google o Apple (solo para la pantalla).
export function displayName(user) {
  const m = user.user_metadata ?? {};
  return m.full_name || m.name || [m.given_name, m.family_name].filter(Boolean).join(" ") || user.email || "";
}

/// Regresa a esta misma página (con su `?backend=…`, si lo trae).
function returnUrl() {
  const url = new URL(location.href);
  url.hash = "";
  url.searchParams.delete("code");
  return url.toString();
}

/// Quita el `?code=` de la vuelta de Google o Apple, sin recargar.
function cleanUrl() {
  const url = new URL(location.href);
  if (!url.searchParams.has("code") && !url.searchParams.has("error")) return;
  url.searchParams.delete("code");
  url.searchParams.delete("error");
  url.searchParams.delete("error_code");
  url.searchParams.delete("error_description");
  history.replaceState(null, "", url);
}

// MARK: Filas ↔ modelos

const ms = (value) => (value == null ? null : Date.parse(value));
const iso = (value) => (value == null ? null : new Date(value).toISOString());

export function taskFrom(row) {
  return {
    recordName: row.id, recordType: "task", scope: "private",
    title: row.title ?? "", notes: row.notes ?? "", isDone: !!row.is_done, isActive: !!row.is_active,
    day: ms(row.day), createdAt: ms(row.created_at) ?? 0, completedAt: ms(row.completed_at),
    projectRef: row.project_id ?? null, minuteOfDay: row.minute_of_day ?? null, reminderOffset: row.reminder_offset ?? null,
    repeatRaw: row.repeat_raw ?? "", assigneeID: row.assignee_id ?? null, assigneeName: null,
    priority: row.priority ?? 0, subtasks: Array.isArray(row.subtasks) ? row.subtasks : [],
  };
}

export function projectFrom(row) {
  return {
    recordName: row.id, recordType: "project", scope: "private",
    name: row.name ?? "", tone: row.tone ?? 0, dueDate: ms(row.due_date), createdAt: ms(row.created_at) ?? 0,
    isShared: false, ownerID: row.owner_id ?? null, notes: row.notes ?? "",
    links: Array.isArray(row.links) ? row.links : [],
  };
}

function eventFrom(row) {
  return {
    recordName: row.id, recordType: "event", scope: "private",
    title: row.title ?? "", start: ms(row.start_at), end: ms(row.end_at), isAllDay: !!row.is_all_day,
    location: row.location ?? null, notes: row.notes ?? null, meetURL: row.meet_url ?? null, source: row.source ?? "local",
  };
}

const TASK_COLUMNS = {
  title: ["title"], notes: ["notes"], repeatRaw: ["repeat_raw"], isDone: ["is_done"], isActive: ["is_active"],
  priority: ["priority"], day: ["day", iso], completedAt: ["completed_at", iso], minuteOfDay: ["minute_of_day"],
  subtasks: ["subtasks"], projectRef: ["project_id"], assigneeID: ["assignee_id"],
};
const PROJECT_COLUMNS = { name: ["name"], notes: ["notes"], tone: ["tone"], dueDate: ["due_date", iso], links: ["links"] };

function columns(patch, map) {
  const row = {};
  for (const [key, value] of Object.entries(patch)) {
    const [column, convert] = map[key] ?? [];
    if (column) row[column] = convert ? convert(value) : value;
  }
  return row;
}

// MARK: Lo que usa la web

const PAGE = 1000;

export function supabaseBackend(client) {
  /// Todas las filas de una tabla (la API entrega de mil en mil).
  async function all(table) {
    const rows = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client.from(table).select("*").order("id").range(from, from + PAGE - 1);
      if (error) throw friendly(error);
      rows.push(...data);
      if (data.length < PAGE) return rows;
    }
  }

  async function update(table, item, row) {
    if (!Object.keys(row).length) return;
    const { data, error } = await client.from(table).update(row).eq("id", item.recordName).select("id");
    if (error) throw friendly(error);
    // Nada cambió: la fila ya no existe (se borró en otro lado).
    if (!data.length) throw Object.assign(new Error("Eso ya no existe: se borró en otro dispositivo."), { code: "GONE" });
  }

  return {
    async load() {
      const [projects, tasks, events] = await Promise.all([all("projects"), all("tasks"), all("events")]);
      return { projects: projects.map(projectFrom), tasks: tasks.map(taskFrom), events: events.map(eventFrom) };
    },
    updateTask: (task, patch) => update("tasks", task, columns(patch, TASK_COLUMNS)),
    updateProject: (project, patch) => update("projects", project, columns(patch, PROJECT_COLUMNS)),
    async createTask(task) {
      const id = crypto.randomUUID();
      const { error } = await client.from("tasks").insert({
        id, title: task.title, notes: task.notes, is_done: false, is_active: false,
        day: iso(task.day), minute_of_day: task.minuteOfDay, repeat_raw: task.repeatRaw, priority: task.priority,
        subtasks: task.subtasks, project_id: task.project?.recordName ?? null, assignee_id: task.assigneeID ?? null,
        created_at: iso(task.createdAt),
      });
      if (error) throw friendly(error);
      return { recordName: id, recordType: "task", scope: "private" };
    },
    async createProject({ name, tone, dueDate, createdAt }) {
      const { data, error } = await client.from("projects")
        .insert({ id: crypto.randomUUID(), name, tone, due_date: iso(dueDate), created_at: iso(createdAt) })
        .select().single();
      if (error) throw friendly(error);
      return projectFrom(data);
    },
    async removeTask(task) {
      const { error } = await client.from("tasks").delete().eq("id", task.recordName);
      if (error) throw friendly(error);
    },
    async removeProject(project, tasks, { keepTasks }) {
      const linked = client.from("tasks");
      const { error: tasksError } = keepTasks
        ? await linked.update({ project_id: null }).eq("project_id", project.recordName)
        : await linked.delete().eq("project_id", project.recordName);
      if (tasksError) throw friendly(tasksError);
      const { error } = await client.from("projects").delete().eq("id", project.recordName);
      if (error) throw friendly(error);
    },
    isConflict: (error) => error.code === "GONE",
    /// Avisa cuando algo cambia en otro dispositivo o pestaña.
    watch(onChange) {
      const channel = client.channel("punto");
      for (const table of ["projects", "tasks", "events"]) {
        channel.on("postgres_changes", { event: "*", schema: "public", table }, onChange);
      }
      channel.subscribe();
      return () => client.removeChannel(channel);
    },
  };
}

/// Errores de Supabase en palabras de la web.
function friendly(error) {
  const text = String(error.message ?? error);
  let message = text;
  if (/fetch|network/i.test(text)) message = "No hay conexión. Revisa tu internet e inténtalo otra vez.";
  else if (/JWT|session|refresh token/i.test(text)) message = "Tu sesión se venció. Vuelve a entrar.";
  else if (/row-level security|permission denied/i.test(text)) message = "No se pudo guardar: eso no es de tu cuenta.";
  else if (/provider is not enabled|Unsupported provider/i.test(text)) message = "Ese inicio de sesión todavía no está activado en Supabase.";
  return Object.assign(new Error(message), { code: error.code, cause: error });
}
