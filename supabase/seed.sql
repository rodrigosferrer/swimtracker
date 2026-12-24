-- Datos de ejemplo. Solo se cargan en local, con `supabase db reset`.
-- Todas las cuentas de ejemplo usan la contraseña 'swimtracker'.

-- Cuentas. El trigger crea la ficha de cada una.
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change, email_change_token_new
)
select
  '00000000-0000-0000-0000-000000000000', p.id, 'authenticated', 'authenticated', p.email,
  extensions.crypt('swimtracker', extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', p.nombre),
  now(), now(), '', '', '', ''
from (values
  ('a0000000-0000-0000-0000-000000000001'::uuid, 'ana@ejemplo.test', 'Ana Admin'),
  ('a0000000-0000-0000-0000-000000000002'::uuid, 'pablo@ejemplo.test', 'Pablo Profesor'),
  ('a0000000-0000-0000-0000-000000000003'::uuid, 'nico@ejemplo.test', 'Nico Nadador'),
  ('a0000000-0000-0000-0000-000000000004'::uuid, 'bruno@ejemplo.test', 'Bruno Admin'),
  ('a0000000-0000-0000-0000-000000000005'::uuid, 'carla@ejemplo.test', 'Carla Nadadora'),
  ('a0000000-0000-0000-0000-000000000006'::uuid, 'lucia@ejemplo.test', 'Lucía Sin Club'),
  ('a0000000-0000-0000-0000-000000000007'::uuid, 'marcos@ejemplo.test', 'Marcos Pendiente')
) as p (id, email, nombre);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
select gen_random_uuid(), id, id::text, 'email',
  jsonb_build_object('sub', id::text, 'email', email), now(), now()
from auth.users;

-- Clubes. El trigger suma a cada administrador a su club.
-- Delfines nada en pileta de 25 metros y Tiburones en pileta de 50.
insert into public.clubes (id, nombre, zona_horaria, admin_id, largo_pileta) values
  ('c0000000-0000-0000-0000-000000000001', 'Delfines', 'America/Argentina/Buenos_Aires', 'a0000000-0000-0000-0000-000000000001', 25),
  ('c0000000-0000-0000-0000-000000000002', 'Tiburones', 'America/Montevideo', 'a0000000-0000-0000-0000-000000000004', 50);

-- Delfines: Ana (administradora), Pablo (profesor) y Nico. Tiburones: Bruno (administrador) y Carla.
update public.fichas set club_id = 'c0000000-0000-0000-0000-000000000001'
where cuenta_id in ('a0000000-0000-0000-0000-000000000002', 'a0000000-0000-0000-0000-000000000003');
update public.fichas set club_id = 'c0000000-0000-0000-0000-000000000002'
where cuenta_id = 'a0000000-0000-0000-0000-000000000005';

insert into public.profesores (club_id, cuenta_id) values
  ('c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002');

-- Carla eligió a Bruno como profesor. Nico no eligió profesor.
update public.fichas set profesor_id = 'a0000000-0000-0000-0000-000000000004'
where cuenta_id = 'a0000000-0000-0000-0000-000000000005';

-- Marcos pidió entrar a Delfines hace tres días, con Pablo como profesor. El pedido sigue pendiente.
-- Lucía no tiene club ni pedido: ve la bienvenida.
insert into public.pedidos (ficha_id, club_id, profesor_id, created_at)
select id, 'c0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002',
  now() - interval '3 days'
from public.fichas where cuenta_id = 'a0000000-0000-0000-0000-000000000007';
update public.fichas set bienvenida_cerrada = true
where cuenta_id = 'a0000000-0000-0000-0000-000000000007';

-- Nadadores sin cuenta.
insert into public.fichas (id, nombre, club_id) values
  ('f0000000-0000-0000-0000-000000000001', 'Sofía Sin Cuenta', 'c0000000-0000-0000-0000-000000000001'),
  ('f0000000-0000-0000-0000-000000000002', 'Tomás Sin Cuenta', 'c0000000-0000-0000-0000-000000000001'),
  ('f0000000-0000-0000-0000-000000000003', 'Diego Sin Cuenta', 'c0000000-0000-0000-0000-000000000002');

-- Cargas de las últimas nueve semanas: unos tres días por semana por ficha.
-- Las fichas con cuenta cargan lo suyo. A las fichas sin cuenta les carga el administrador del club.
-- La duración va de 30 a 90 minutos. Una de cada cinco cargas es en aguas abiertas.
-- Las cargas en pileta toman el largo de la pileta del club.
insert into public.cargas (ficha_id, fecha, metros, minutos, lugar, creado_por)
select f.id, d::date, 500 + abs(hashtext(f.id::text || d::text)) % 30 * 100,
  30 + abs(hashtext(d::text)) % 5 * 15,
  case when abs(hashtext(f.id::text || d::text)) % 5 = 0 then 'aguas_abiertas' else 'pileta' end,
  coalesce(f.cuenta_id, c.admin_id)
from public.fichas f
left join public.clubes c on c.id = f.club_id
-- Hoy en la zona horaria de los clubes de ejemplo: la base rechaza fechas futuras.
cross join (select (now() at time zone 'America/Argentina/Buenos_Aires')::date as fecha) as hoy
cross join generate_series(hoy.fecha - 62, hoy.fecha, interval '1 day') as d
where abs(hashtext(d::text || f.id::text)) % 7 < 3;

-- Un día con dos cargas: cada ficha suma una segunda carga, en aguas abiertas, el día de su carga más reciente.
insert into public.cargas (ficha_id, fecha, metros, minutos, lugar, creado_por)
select distinct on (ficha_id) ficha_id, fecha, 1000, 20, 'aguas_abiertas', creado_por
from public.cargas
order by ficha_id, fecha desc;

-- Las cargas de las primeras tres semanas quedan sin duración ni lugar,
-- como las cargas anteriores a la duración y el lugar.
update public.cargas set minutos = null, lugar = null, largo_pileta = null
where fecha < (now() at time zone 'America/Argentina/Buenos_Aires')::date - 41;
