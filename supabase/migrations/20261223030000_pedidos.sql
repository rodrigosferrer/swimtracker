-- Primer ingreso: directorio de clubes, pedidos de entrada y profesor elegido por cada nadador.

alter table public.fichas
  -- Cuenta del profesor que eligió la persona, entre los profesores de su club. Null: no eligió.
  add profesor_id uuid references auth.users (id) on delete set null,
  -- La persona ya cerró la bienvenida o ya envió un pedido. No la vuelve a ver en ningún dispositivo.
  add bienvenida_cerrada boolean not null default false;

-- Cada persona cierra su propia bienvenida: lo define la política fichas_update.
grant update (bienvenida_cerrada) on public.fichas to authenticated;

-- Nombre de cada club y de cada uno de sus profesores, incluido el administrador.
-- Lo lee cualquier persona con cuenta, para elegir club y profesor. No expone nada más del club.
-- La vista corre con permisos de su dueño.
create view public.directorio as
  select c.id as club_id, c.nombre as club, f.cuenta_id as profesor_id, f.nombre as profesor
  from public.clubes c
  join public.fichas f on f.club_id = c.id
  where f.cuenta_id = c.admin_id
    or exists (
      select 1 from public.profesores p where p.club_id = c.id and p.cuenta_id = f.cuenta_id
    );

-- Pedido de una persona sin club para entrar a un club. Una ficha tiene un solo pedido.
-- Un pedido aceptado o cancelado se borra. Un pedido rechazado queda hasta que la persona envía otro o lo descarta.
create table public.pedidos (
  ficha_id uuid primary key references public.fichas (id) on delete cascade,
  club_id uuid not null references public.clubes (id) on delete cascade,
  -- Profesor que eligió la persona.
  profesor_id uuid not null references auth.users (id) on delete cascade,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'rechazado')),
  -- Momento del envío. Al aceptar, las cargas personales hechas desde este momento pasan al club.
  created_at timestamptz not null default now()
);
create index on public.pedidos (club_id);

-- La app no lee ni escribe `pedidos`: lee `pedidos_con_nombres` y escribe con las funciones de abajo.
alter table public.pedidos enable row level security;
revoke all on public.pedidos from anon, authenticated;

-- Pedidos con los nombres de la persona, del club y del profesor elegido.
-- La persona ve su pedido. Los profesores del club ven los pedidos pendientes.
-- `profesor` es null si el profesor elegido ya no es profesor del club.
-- La vista corre con permisos de su dueño; el filtro reemplaza a RLS.
create view public.pedidos_con_nombres as
  select p.ficha_id, p.club_id, p.profesor_id, p.estado, p.created_at,
    f.nombre, c.nombre as club, d.profesor
  from public.pedidos p
  join public.fichas f on f.id = p.ficha_id
  join public.clubes c on c.id = p.club_id
  left join public.directorio d on d.club_id = p.club_id and d.profesor_id = p.profesor_id
  where p.ficha_id = public.mi_ficha() or (p.estado = 'pendiente' and public.es_profesor(p.club_id));

revoke all on public.directorio, public.pedidos_con_nombres from anon, authenticated;
grant select on public.directorio, public.pedidos_con_nombres to authenticated;

-- Una ficha que cambia de club queda sin profesor elegido y sin pedido.
create function public.al_cambiar_de_club() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.club_id is distinct from old.club_id then
    new.profesor_id := null;
    delete from public.pedidos where ficha_id = new.id;
  end if;
  return new;
end;
$$;

create trigger al_cambiar_de_club before update of club_id on public.fichas
for each row execute function public.al_cambiar_de_club();

-- Los nadadores de un profesor que pierde el rol o sale del club quedan sin profesor elegido.
create function public.quitar_profesor_elegido() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.fichas set profesor_id = null
  where club_id = old.club_id and profesor_id = old.cuenta_id;
  return old;
end;
$$;

create trigger quitar_profesor_elegido after delete on public.profesores
for each row execute function public.quitar_profesor_elegido();

-- Envía el pedido de quien llama para entrar a un club, con el profesor que eligió.
-- Reemplaza su pedido anterior. Quien envía un pedido ya no ve la bienvenida.
create function public.pedir_entrada(club uuid, profesor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.mi_club() is not null then
    raise exception 'La ficha de la cuenta ya pertenece a un club';
  end if;
  if not exists (
    select 1 from public.directorio d
    where d.club_id = pedir_entrada.club and d.profesor_id = pedir_entrada.profesor
  ) then
    raise exception 'El profesor elegido no es profesor de ese club';
  end if;
  insert into public.pedidos (ficha_id, club_id, profesor_id)
  values (public.mi_ficha(), club, profesor)
  on conflict (ficha_id) do update
    set club_id = excluded.club_id, profesor_id = excluded.profesor_id,
      estado = 'pendiente', created_at = now();
  update public.fichas set bienvenida_cerrada = true where cuenta_id = auth.uid();
end;
$$;

-- Borra el pedido de quien llama: cancela uno pendiente o descarta uno rechazado.
create function public.cancelar_pedido() returns void
language sql security definer set search_path = '' as $$
  delete from public.pedidos where ficha_id = public.mi_ficha()
$$;

-- Un profesor del club acepta o rechaza el pedido pendiente de una ficha.
-- Al aceptar, la ficha entra al club como nadador, con el profesor que eligió si todavía es profesor.
-- Las cargas personales hechas desde el envío del pedido pasan al club.
-- `unir_con` es una ficha sin cuenta del club: la cuenta queda con esa ficha, que recibe todas las cargas.
create function public.responder_pedido(ficha uuid, aceptar boolean, unir_con uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.pedidos;
  elegido uuid;
  propia public.fichas;
begin
  select * into p from public.pedidos where ficha_id = ficha and estado = 'pendiente' for update;
  if p.ficha_id is null or not public.es_profesor(p.club_id) then
    raise exception 'Sin permiso para responder este pedido' using errcode = '42501';
  end if;
  if not aceptar then
    update public.pedidos set estado = 'rechazado' where ficha_id = ficha;
    return;
  end if;

  select d.profesor_id into elegido from public.directorio d
  where d.club_id = p.club_id and d.profesor_id = p.profesor_id;
  update public.cargas set club_id = p.club_id
  where ficha_id = ficha and club_id is null and created_at >= p.created_at;

  if unir_con is null then
    update public.fichas set club_id = p.club_id where id = ficha;
    update public.fichas set profesor_id = elegido where id = ficha;
    return;
  end if;

  select * into propia from public.fichas where id = ficha;
  update public.cargas set ficha_id = unir_con where ficha_id = ficha;
  delete from public.fichas where id = ficha;
  -- Quien cerró la bienvenida no la vuelve a ver con la ficha que queda.
  update public.fichas
  set cuenta_id = propia.cuenta_id, profesor_id = elegido,
    bienvenida_cerrada = bienvenida_cerrada or propia.bienvenida_cerrada
  where id = unir_con and club_id = p.club_id and cuenta_id is null;
  if not found then
    raise exception 'La ficha elegida no es una ficha sin cuenta del club';
  end if;
end;
$$;

-- Igual que antes, salvo que la ficha que queda conserva el cierre de la bienvenida de la ficha anterior.
create or replace function public.vincular_ficha(link text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  destino public.fichas;
  propia public.fichas;
begin
  select f.* into destino
  from public.links l join public.fichas f on f.id = l.ficha_id
  where l.token::text = link and l.tipo = 'vinculacion'
  for update of f;
  if destino.id is null then return 'anulado'; end if;
  if destino.cuenta_id = auth.uid() then return 'ok'; end if;
  if destino.cuenta_id is not null then return 'usado'; end if;

  select * into propia from public.fichas where cuenta_id = auth.uid();
  if propia.club_id <> destino.club_id then return 'otro_club'; end if;

  update public.cargas set ficha_id = destino.id where ficha_id = propia.id;
  delete from public.fichas where id = propia.id;
  update public.fichas
  set cuenta_id = auth.uid(), bienvenida_cerrada = bienvenida_cerrada or propia.bienvenida_cerrada
  where id = destino.id;
  return 'ok';
end;
$$;

-- Quien llama elige a su profesor entre los profesores de su club.
create function public.elegir_profesor(profesor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if elegir_profesor.profesor = auth.uid() or not exists (
    select 1 from public.directorio d
    where d.club_id = public.mi_club() and d.profesor_id = elegir_profesor.profesor
  ) then
    raise exception 'El profesor elegido no es otro profesor de tu club';
  end if;
  update public.fichas set profesor_id = elegir_profesor.profesor where cuenta_id = auth.uid();
end;
$$;

revoke execute on function public.al_cambiar_de_club(), public.quitar_profesor_elegido()
  from public, anon, authenticated;
revoke execute on function
  public.pedir_entrada(uuid, uuid), public.cancelar_pedido(),
  public.responder_pedido(uuid, boolean, uuid), public.elegir_profesor(uuid)
  from public, anon;
grant execute on function
  public.pedir_entrada(uuid, uuid), public.cancelar_pedido(),
  public.responder_pedido(uuid, boolean, uuid), public.elegir_profesor(uuid)
  to authenticated;
