-- Club: alta, links de invitación y de vinculación, y salida de miembros.

-- El rol de profesor es solo para miembros con cuenta del club.
alter policy profesores_insert on public.profesores
  with check (
    public.es_admin(club_id)
    and exists (
      select 1 from public.fichas f
      where f.cuenta_id = profesores.cuenta_id and f.club_id = profesores.club_id
    )
  );

-- Un solo link de invitación por club y un solo link de vinculación por ficha.
create unique index on public.links (club_id, ficha_id) nulls not distinct;

-- Las funciones que siguen cambian la pertenencia a un club. Son security definer
-- porque la app no puede escribir fichas.club_id ni fichas.cuenta_id.

-- Suma al club del link de invitación la ficha de quien llama, como nadador.
-- Devuelve 'ok', 'anulado' (el link no existe) u 'otro_club'.
create function public.unirse_al_club(link text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  club uuid;
begin
  select l.club_id into club from public.links l
  where l.token::text = link and l.tipo = 'invitacion';
  if club is null then return 'anulado'; end if;
  if public.mi_club() = club then return 'ok'; end if;
  if public.mi_club() is not null then return 'otro_club'; end if;
  update public.fichas set club_id = club where cuenta_id = auth.uid();
  return 'ok';
end;
$$;

-- Asocia la ficha sin cuenta del link de vinculación con la cuenta de quien llama.
-- Las cargas de la ficha que la cuenta ya tenía pasan a la ficha vinculada, sin cambiar de club.
-- Devuelve 'ok', 'anulado' (el link no existe), 'usado' u 'otro_club'.
-- El link usado no se borra: un link cuya ficha ya tiene cuenta es un link usado.
create function public.vincular_ficha(link text) returns text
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
  update public.fichas set cuenta_id = auth.uid() where id = destino.id;
  return 'ok';
end;
$$;

-- Saca una ficha de su club. Las cargas anteriores conservan el club.
-- Cada persona saca su propia ficha. Un profesor saca a un nadador. El administrador saca a un profesor.
-- Nadie saca al administrador: el club no puede quedar sin administrador.
create function public.sacar_del_club(ficha uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  f public.fichas;
begin
  select * into f from public.fichas where id = ficha;
  if f.club_id is null then
    raise exception 'La ficha no pertenece a un club';
  end if;
  if exists (select 1 from public.clubes where id = f.club_id and admin_id = f.cuenta_id) then
    raise exception 'El administrador no puede salir del club ni ser sacado';
  end if;
  if f.cuenta_id is distinct from auth.uid()
    and not public.es_admin(f.club_id)
    and not (
      public.es_profesor(f.club_id)
      and not exists (
        select 1 from public.profesores where club_id = f.club_id and cuenta_id = f.cuenta_id
      )
    )
  then
    raise exception 'Sin permiso para sacar a esta ficha del club' using errcode = '42501';
  end if;

  delete from public.profesores where club_id = f.club_id and cuenta_id = f.cuenta_id;
  delete from public.links where ficha_id = f.id;
  update public.fichas set club_id = null where id = f.id;
end;
$$;

revoke execute on function
  public.unirse_al_club(text), public.vincular_ficha(text), public.sacar_del_club(uuid)
  from public, anon;
grant execute on function
  public.unirse_al_club(text), public.vincular_ficha(text), public.sacar_del_club(uuid)
  to authenticated;
