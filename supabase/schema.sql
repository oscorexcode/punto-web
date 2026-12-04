-- Punto. en Supabase: tareas, proyectos y eventos de cada cuenta.
--
-- Se pega completo en Supabase → SQL Editor → Run. Se puede volver a correr:
-- no borra datos.
--
-- Mismo modelo que la app (Shared/Models.swift): los ids son los UUID que crea
-- cada cliente, y borrar un proyecto deja sus tareas sin proyecto (.nullify).
-- Cada fila tiene dueño (`owner_id`) y solo su dueño la ve o la cambia.
-- Los proyectos compartidos llegan después, con su propia tabla de miembros.

-- MARK: Tablas

create table if not exists public.projects (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null default '' check (char_length(name) <= 200),
  tone        smallint not null default 0 check (tone between 0 and 3),
  due_date    timestamptz,
  notes       text not null default '',
  links       jsonb not null default '[]'::jsonb check (jsonb_typeof(links) = 'array'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.tasks (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  project_id      uuid references public.projects (id) on delete set null,
  title           text not null default '' check (char_length(title) <= 500),
  notes           text not null default '',
  is_done         boolean not null default false,
  is_active       boolean not null default false,
  -- Inicio del día de la tarea, en la hora local de quien la puso.
  day             timestamptz,
  minute_of_day   smallint check (minute_of_day between 0 and 1439),
  reminder_offset integer,
  repeat_raw      text not null default '',
  priority        smallint not null default 0 check (priority between 0 and 3),
  subtasks        jsonb not null default '[]'::jsonb check (jsonb_typeof(subtasks) = 'array'),
  assignee_id     uuid references auth.users (id) on delete set null,
  completed_at    timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- Eventos de calendario que sube cada dispositivo (iPhone, Google Calendar).
-- `external_id` es el id del calendario de origen: evita repetidos.
create table if not exists public.events (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  external_id  text not null,
  title        text not null default '',
  start_at     timestamptz not null,
  end_at       timestamptz not null,
  is_all_day   boolean not null default false,
  location     text,
  notes        text,
  meet_url     text,
  source       text not null default 'local',
  updated_at   timestamptz not null default now(),
  unique (owner_id, external_id),
  check (end_at >= start_at)
);

-- MARK: Índices (las políticas filtran por dueño en cada consulta)

create index if not exists projects_owner_idx on public.projects (owner_id);
create index if not exists tasks_owner_idx    on public.tasks (owner_id);
create index if not exists tasks_project_idx  on public.tasks (project_id);
create index if not exists tasks_assignee_idx on public.tasks (assignee_id);
create index if not exists events_owner_start_idx on public.events (owner_id, start_at);

-- MARK: Última modificación

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

revoke execute on function public.touch_updated_at() from public, anon, authenticated;

drop trigger if exists projects_touch on public.projects;
create trigger projects_touch before update on public.projects
  for each row execute function public.touch_updated_at();

drop trigger if exists tasks_touch on public.tasks;
create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();

drop trigger if exists events_touch on public.events;
create trigger events_touch before update on public.events
  for each row execute function public.touch_updated_at();

-- MARK: Acceso
-- Solo cuentas con sesión (nada para `anon`), y dentro de eso solo lo propio.

revoke all on public.projects, public.tasks, public.events from anon;
grant select, insert, update, delete on public.projects, public.tasks, public.events to authenticated;

alter table public.projects enable row level security;
alter table public.tasks    enable row level security;
alter table public.events   enable row level security;

-- Proyectos
drop policy if exists "projects: ver los propios" on public.projects;
create policy "projects: ver los propios" on public.projects
  for select to authenticated using ((select auth.uid()) = owner_id);

drop policy if exists "projects: crear propios" on public.projects;
create policy "projects: crear propios" on public.projects
  for insert to authenticated with check ((select auth.uid()) = owner_id);

drop policy if exists "projects: cambiar los propios" on public.projects;
create policy "projects: cambiar los propios" on public.projects
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "projects: borrar los propios" on public.projects;
create policy "projects: borrar los propios" on public.projects
  for delete to authenticated using ((select auth.uid()) = owner_id);

-- Tareas: además, el proyecto (si lo hay) también tiene que ser tuyo.
drop policy if exists "tasks: ver las propias" on public.tasks;
create policy "tasks: ver las propias" on public.tasks
  for select to authenticated using ((select auth.uid()) = owner_id);

drop policy if exists "tasks: crear propias" on public.tasks;
create policy "tasks: crear propias" on public.tasks
  for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and (project_id is null or exists (
      select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())
    ))
  );

drop policy if exists "tasks: cambiar las propias" on public.tasks;
create policy "tasks: cambiar las propias" on public.tasks
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and (project_id is null or exists (
      select 1 from public.projects p where p.id = project_id and p.owner_id = (select auth.uid())
    ))
  );

drop policy if exists "tasks: borrar las propias" on public.tasks;
create policy "tasks: borrar las propias" on public.tasks
  for delete to authenticated using ((select auth.uid()) = owner_id);

-- Eventos
drop policy if exists "events: ver los propios" on public.events;
create policy "events: ver los propios" on public.events
  for select to authenticated using ((select auth.uid()) = owner_id);

drop policy if exists "events: crear propios" on public.events;
create policy "events: crear propios" on public.events
  for insert to authenticated with check ((select auth.uid()) = owner_id);

drop policy if exists "events: cambiar los propios" on public.events;
create policy "events: cambiar los propios" on public.events
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "events: borrar los propios" on public.events;
create policy "events: borrar los propios" on public.events
  for delete to authenticated using ((select auth.uid()) = owner_id);

-- MARK: Tiempo real
-- Para que un cambio en el iPhone o en otra pestaña llegue sin recargar.

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'tasks') then
    alter publication supabase_realtime add table public.projects, public.tasks, public.events;
  end if;
end;
$$;
