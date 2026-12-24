-- Duración y lugar de cada carga, y largo de la pileta del club.

-- Largo de la pileta del club, en metros. Es el largo que toma una carga en pileta que no indica otro.
alter table public.clubes
  add largo_pileta integer not null default 25 check (largo_pileta between 10 and 100);

-- Las cargas anteriores a este cambio quedan sin duración ni lugar.
alter table public.cargas
  -- Duración de la sesión, en minutos.
  add minutos integer check (minutos between 1 and 1440),
  add lugar text check (lugar in ('pileta', 'aguas_abiertas')),
  -- Largo de la pileta en la que se nadó, en metros. Solo las cargas en pileta lo tienen.
  -- No cambia si después cambia la pileta del club.
  add largo_pileta integer check (largo_pileta between 10 and 100),
  add check ((lugar is not distinct from 'pileta') = (largo_pileta is not null));

-- Una carga nueva que no indica la duración queda con 60 minutos.
-- Una carga nueva que no indica el lugar queda en pileta.
-- Una carga nueva en pileta que no indica el largo toma el de la pileta del club. Sin club, 25 metros.
-- Los valores por defecto van acá y no en las columnas: al guardar varias cargas juntas,
-- la app manda null en los datos que una fila no indica, y un null no toma el default de la columna.
create or replace function public.completar_carga() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.club_id := (select club_id from public.fichas where id = new.ficha_id);
  new.creado_por := coalesce(auth.uid(), new.creado_por);
  new.minutos := coalesce(new.minutos, 60);
  new.lugar := coalesce(new.lugar, 'pileta');
  if new.lugar = 'pileta' then
    new.largo_pileta := coalesce(
      new.largo_pileta, (select largo_pileta from public.clubes where id = new.club_id), 25
    );
  end if;
  return new;
end;
$$;

grant insert (minutos, lugar, largo_pileta), update (minutos, lugar, largo_pileta)
  on public.cargas to authenticated;
-- Solo el administrador edita el club: lo define la política clubes_update.
grant insert (largo_pileta), update (largo_pileta) on public.clubes to authenticated;
