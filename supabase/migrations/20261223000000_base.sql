-- Modelo de datos y permisos de SwimTracker.
-- Cuenta = auth.users. Ficha = registro de una persona como nadador.

create table public.clubes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (btrim(nombre) <> ''),
  -- Zona horaria IANA (ej. 'America/Argentina/Buenos_Aires'). Define qué día es hoy.
  zona_horaria text not null,
  -- Cuenta que creó el club. El administrador también es profesor.
  admin_id uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.fichas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (btrim(nombre) <> ''),
  -- Null: ficha sin cuenta. Una cuenta tiene una sola ficha.
  cuenta_id uuid unique references auth.users (id) on delete set null,
  -- Null: ficha sin club. Una ficha pertenece como máximo a un club.
  club_id uuid references public.clubes (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.fichas (club_id);

-- Profesores adicionales de un club. El administrador no figura acá.
create table public.profesores (
  club_id uuid not null references public.clubes (id) on delete cascade,
  cuenta_id uuid not null references auth.users (id) on delete cascade,
  primary key (club_id, cuenta_id)
);

create table public.cargas (
  id uuid primary key default gen_random_uuid(),
  ficha_id uuid not null references public.fichas (id) on delete cascade,
  fecha date not null,
  metros integer not null check (metros > 0),
  -- Club de la ficha al momento de la carga. Null: carga personal, fuera de todo ranking.
  club_id uuid references public.clubes (id) on delete set null,
  -- Cuenta que hizo la carga.
  creado_por uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index on public.cargas (ficha_id, fecha);
create index on public.cargas (club_id, fecha);

-- Links que comparte un profesor.
-- 'invitacion': suma al club la ficha de quien lo abre.
-- 'vinculacion': une una ficha sin cuenta con la cuenta de quien lo abre.
create table public.links (
  token uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('invitacion', 'vinculacion')),
  club_id uuid not null references public.clubes (id) on delete cascade,
  ficha_id uuid references public.fichas (id) on delete cascade,
  creado_por uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((tipo = 'vinculacion') = (ficha_id is not null))
);

-- Funciones de permisos. Son security definer para leer sin pasar por RLS.

create function public.mi_ficha() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.fichas where cuenta_id = auth.uid()
$$;

create function public.mi_club() returns uuid
language sql stable security definer set search_path = '' as $$
  select club_id from public.fichas where cuenta_id = auth.uid()
$$;

create function public.es_admin(club uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.clubes where id = club and admin_id = auth.uid())
$$;

create function public.es_profesor(club uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.es_admin(club)
    or exists (select 1 from public.profesores where club_id = club and cuenta_id = auth.uid())
$$;

-- Profesor del club al que hoy pertenece la ficha.
create function public.es_profesor_de_ficha(ficha uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.es_profesor((select club_id from public.fichas where id = ficha))
$$;

-- Primer inicio de sesión: crea la ficha de la cuenta con el nombre que informa Google.
create function public.crear_ficha_de_cuenta() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.fichas (nombre, cuenta_id)
  values (
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(new.email, '@', 1)
    ),
    new.id
  );
  return new;
end;
$$;

create trigger crear_ficha_de_cuenta after insert on auth.users
for each row execute function public.crear_ficha_de_cuenta();

-- Quien crea un club pasa a pertenecer a ese club.
-- Una ficha pertenece a un club a la vez: si ya tiene club, la creación falla.
create function public.sumar_admin_al_club() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.fichas set club_id = new.id where cuenta_id = new.admin_id and club_id is null;
  if not found then
    raise exception 'La ficha de la cuenta ya pertenece a un club';
  end if;
  return new;
end;
$$;

create trigger sumar_admin_al_club after insert on public.clubes
for each row execute function public.sumar_admin_al_club();

-- La carga guarda el club que la ficha tiene en ese momento y quién la hizo.
create function public.completar_carga() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.club_id := (select club_id from public.fichas where id = new.ficha_id);
  new.creado_por := coalesce(auth.uid(), new.creado_por);
  return new;
end;
$$;

create trigger completar_carga before insert on public.cargas
for each row execute function public.completar_carga();

-- Permisos. Sin sesión (anon) no hay acceso a nada.

alter table public.clubes enable row level security;
alter table public.fichas enable row level security;
alter table public.profesores enable row level security;
alter table public.cargas enable row level security;
alter table public.links enable row level security;

revoke all on public.clubes, public.fichas, public.profesores, public.cargas, public.links
  from anon, authenticated;
revoke execute on function
  public.mi_ficha(), public.mi_club(), public.es_admin(uuid), public.es_profesor(uuid),
  public.es_profesor_de_ficha(uuid),
  public.crear_ficha_de_cuenta(), public.sumar_admin_al_club(), public.completar_carga()
  from public, anon;
grant execute on function
  public.mi_ficha(), public.mi_club(), public.es_admin(uuid), public.es_profesor(uuid),
  public.es_profesor_de_ficha(uuid)
  to authenticated;

-- Las columnas que no figuran en un grant no se pueden escribir desde la app.
grant select on public.clubes, public.fichas, public.profesores, public.cargas, public.links
  to authenticated;
grant insert (nombre, zona_horaria), update (nombre, zona_horaria) on public.clubes to authenticated;
grant insert (nombre, club_id), update (nombre) on public.fichas to authenticated;
grant insert, delete on public.profesores to authenticated;
grant insert (ficha_id, fecha, metros), update (fecha, metros), delete on public.cargas to authenticated;
grant insert (tipo, club_id, ficha_id), delete on public.links to authenticated;

-- Clubes: los ven sus miembros y profesores. Solo el administrador los edita.
create policy clubes_select on public.clubes for select to authenticated
  using (admin_id = auth.uid() or id = public.mi_club() or public.es_profesor(id));
create policy clubes_insert on public.clubes for insert to authenticated
  with check (admin_id = auth.uid());
create policy clubes_update on public.clubes for update to authenticated
  using (admin_id = auth.uid());

-- Fichas: cada persona ve la suya y las de su club. Un profesor ve las de su club.
create policy fichas_select on public.fichas for select to authenticated
  using (cuenta_id = auth.uid() or club_id = public.mi_club() or public.es_profesor(club_id));
-- Un profesor crea fichas sin cuenta en su club.
create policy fichas_insert on public.fichas for insert to authenticated
  with check (cuenta_id is null and public.es_profesor(club_id));
-- El nombre lo cambia la persona dueña, o un profesor si la ficha no tiene cuenta.
create policy fichas_update on public.fichas for update to authenticated
  using (cuenta_id = auth.uid() or (cuenta_id is null and public.es_profesor(club_id)));

-- Profesores: los ve el club. Solo el administrador los nombra o los quita.
create policy profesores_select on public.profesores for select to authenticated
  using (club_id = public.mi_club() or public.es_profesor(club_id));
create policy profesores_insert on public.profesores for insert to authenticated
  with check (public.es_admin(club_id));
create policy profesores_delete on public.profesores for delete to authenticated
  using (public.es_admin(club_id));

-- Cargas: acceso para la ficha propia y para los profesores del club al que la ficha pertenece hoy.
-- El club guardado en la carga no da acceso: solo define en qué totales entra.
create policy cargas_select on public.cargas for select to authenticated
  using (ficha_id = public.mi_ficha() or public.es_profesor_de_ficha(ficha_id));
create policy cargas_insert on public.cargas for insert to authenticated
  with check (ficha_id = public.mi_ficha() or public.es_profesor_de_ficha(ficha_id));
create policy cargas_update on public.cargas for update to authenticated
  using (ficha_id = public.mi_ficha() or public.es_profesor_de_ficha(ficha_id));
create policy cargas_delete on public.cargas for delete to authenticated
  using (ficha_id = public.mi_ficha() or public.es_profesor_de_ficha(ficha_id));

-- Links: los manejan los profesores del club.
create policy links_select on public.links for select to authenticated
  using (public.es_profesor(club_id));
create policy links_insert on public.links for insert to authenticated
  with check (
    public.es_profesor(club_id)
    and (
      ficha_id is null
      or exists (
        select 1 from public.fichas f
        where f.id = ficha_id and f.club_id = links.club_id and f.cuenta_id is null
      )
    )
  );
create policy links_delete on public.links for delete to authenticated
  using (public.es_profesor(club_id));

-- Totales por semana (lunes a domingo) de las cargas de un club.
-- Un nadador ve los totales de su club sin acceder al detalle diario de otras fichas.
-- Incluye el nombre de la ficha, porque una ficha que salió del club ya no se puede leer en `fichas`.
-- La vista corre con permisos de su dueño; el filtro reemplaza a RLS.
create view public.totales_semanales as
  select c.club_id, c.ficha_id, f.nombre, date_trunc('week', c.fecha)::date as semana,
    sum(c.metros)::integer as metros
  from public.cargas c
  join public.fichas f on f.id = c.ficha_id
  where c.club_id = public.mi_club() or public.es_profesor(c.club_id)
  group by c.club_id, c.ficha_id, f.nombre, date_trunc('week', c.fecha);

revoke all on public.totales_semanales from anon, authenticated;
grant select on public.totales_semanales to authenticated;
