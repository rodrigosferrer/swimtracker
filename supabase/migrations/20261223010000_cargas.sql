-- Reglas de las cargas: máximo de metros y fecha no futura.

-- Máximo por carga, para detectar errores de tipeo.
alter table public.cargas add check (metros <= 50000);

-- La fecha no puede ser futura en la zona horaria del club de la carga.
-- Una carga personal no tiene club y la base no conoce la zona horaria del dispositivo:
-- acepta hasta la fecha más adelantada del mundo (UTC+14) y la app valida con el dispositivo.
create function public.validar_fecha_de_carga() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.fecha > (now() at time zone coalesce(
    (select zona_horaria from public.clubes where id = new.club_id), 'Etc/GMT-14'
  ))::date then
    raise exception 'La fecha de la carga no puede ser futura' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

-- Corre después de completar_carga (los triggers siguen el orden alfabético),
-- que define el club de la carga.
create trigger validar_fecha_de_carga before insert or update of fecha on public.cargas
for each row execute function public.validar_fecha_de_carga();

revoke execute on function public.validar_fecha_de_carga() from public, anon, authenticated;
