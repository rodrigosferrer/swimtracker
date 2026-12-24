# SwimTracker

App web para que cada nadador registre los metros que nada por fecha, con clubes, profesores y ranking semanal.

La web es una app de React (Vite) que se publica en Vercel. Los datos y el login viven en Supabase.

## Correr en local

Necesitás Node 22 o superior y Docker en ejecución. (Probado con Node 26.)

```sh
npm install
npm run db:start   # levanta Supabase local, crea las tablas y carga los datos de ejemplo
npm run dev        # abre la app en http://localhost:5173
```

La primera vez, `npm run db:start` descarga las imágenes de Supabase y tarda unos minutos.

La pantalla de login muestra un botón por cada persona de ejemplo. Ese acceso solo existe en local: no necesita la credencial de Google y no forma parte de la versión publicada. El botón "Entrar con Google" no funciona en local.

Datos de ejemplo (`supabase/seed.sql`):

| Persona | Club | Rol |
| --- | --- | --- |
| Ana | Delfines | Administradora |
| Pablo | Delfines | Profesor |
| Nico | Delfines | Nadador |
| Sofía, Tomás | Delfines | Nadadores sin cuenta |
| Bruno | Tiburones | Administrador |
| Carla | Tiburones | Nadadora, con Bruno como profesor elegido |
| Diego | Tiburones | Nadador sin cuenta |
| Lucía | Sin club | Nadadora. Al entrar ve la bienvenida |
| Marcos | Sin club | Nadador, con un pedido pendiente en Delfines con Pablo como profesor |

Cada ficha tiene cargas de las últimas nueve semanas, con duraciones distintas, en pileta y en aguas abiertas. Delfines tiene pileta de 25 metros y Tiburones de 50. Cada ficha tiene un día con dos cargas. Las cargas de las primeras tres semanas no tienen duración ni lugar.

- `npm run db:reset` borra la base local y vuelve a cargar los datos de ejemplo.
- `npm run db:stop` apaga Supabase local.
- Supabase Studio queda en http://127.0.0.1:54323 para mirar las tablas.

## Pruebas

```sh
npm run db:start   # si no está corriendo
npm test
```

Las pruebas consultan la base local directamente y verifican los permisos con las personas de ejemplo. Dejan los datos de ejemplo como estaban, así que se pueden repetir sin reiniciar la base. Si modificaste los datos de ejemplo a mano, corré antes `npm run db:reset`.

## Publicar

La persona dueña del proyecto crea tres cosas, todas gratuitas:

1. Un proyecto de Supabase.
2. Una credencial de Google (cliente OAuth).
3. Un proyecto de Vercel.

### 1. Proyecto de Supabase

1. Creá un proyecto en https://supabase.com/dashboard.
2. Anotá el identificador del proyecto (`<ref>`), la URL (`https://<ref>.supabase.co`) y la clave pública (`anon` o `publishable`). Están en la configuración de API del proyecto.
3. Creá las tablas y los permisos desde este repositorio:

   ```sh
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```

   `db push` no carga los datos de ejemplo.

### 2. Credencial de Google

1. En https://console.cloud.google.com, creá un proyecto y configurá la pantalla de consentimiento de OAuth.
2. Creá un "ID de cliente de OAuth" de tipo "Aplicación web".
3. En "URI de redireccionamiento autorizados", agregá `https://<ref>.supabase.co/auth/v1/callback`.
4. Copiá el ID de cliente y el secreto.
5. En Supabase, en Authentication → Sign In / Providers, activá Google y pegá el ID de cliente y el secreto.
6. En la misma pantalla, desactivá el proveedor Email. Así la versión publicada solo acepta el login con Google.

### 3. Proyecto de Vercel

1. En https://vercel.com, importá este repositorio. Vercel detecta Vite y no hace falta cambiar la configuración de build.
2. Antes de publicar, cargá dos variables de entorno:
   - `VITE_SUPABASE_URL`: la URL del proyecto de Supabase.
   - `VITE_SUPABASE_ANON_KEY`: la clave pública del proyecto de Supabase.
3. Publicá y anotá la dirección de la app (por ejemplo `https://swimtracker.vercel.app`).
4. En Supabase, en Authentication → URL Configuration:
   - En "Site URL", poné la dirección de la app.
   - En "Redirect URLs", agregá la dirección de la app seguida de `/login`.

Después de esto, "Entrar con Google" funciona en la dirección publicada.

Para publicar cambios posteriores: cada push a la rama principal publica la web en Vercel. Si el cambio agrega migraciones en `supabase/migrations/`, corré también `npx supabase db push`.

### Límites del plan gratuito de Supabase

- 500 MB de base de datos por proyecto.
- Supabase pausa el proyecto tras 1 semana sin actividad. Se reactiva desde su panel.

## Cómo está armado

- `supabase/`: la base de datos. `migrations/` tiene las tablas y los permisos. `seed.sql` tiene los datos de ejemplo para local. La base de datos aplica los permisos, no la app.
- `src/`: la app. En la raíz están el armado de la app (rutas, menú, sesión, Entrar, Bienvenida y Perfil), las piezas comunes y los cálculos sin pantalla (semanas, cargas, evolución, racha y logros).
- `src/secciones/`: una pantalla por sección del menú (Inicio, Ranking, Cargar, Evolución y Club).
- `tests/`: pruebas automáticas de los cálculos y de los permisos. Usan el Supabase local.
- `docs/capturas/`: capturas de Inicio, Entrar, Perfil, Ranking (semana en curso y cerrada), las dos pantallas de Cargar, Evolución y las tres partes de Club (Equipo, Invitar y Agregar nadadores) en 360 px y en 1280 px de ancho. También de la bienvenida (`bienvenida`), de los pedidos que ve un profesor (`club-pedidos`) y del pedido pendiente que ve la persona (`inicio-pedido-pendiente` y `club-pedido-pendiente`).

Estilos y piezas comunes:

- `src/estilos.css` define una sola vez los colores, las medidas y las tipografías, como variables de CSS. También define el aspecto de las piezas comunes.
- Cada pantalla puede tener estilos propios en un archivo `.css` con su mismo nombre, al lado. Ese archivo usa las variables comunes. No define colores ni medidas nuevos.
- `src/ui.tsx` tiene las piezas comunes: botón, campo, tabla, mensaje de error, estado vacío, avatar, gráfico de barras, minilínea de 8 semanas, menú de acciones y diálogo.
- `nombrePropio` de `src/ui.tsx` da el nombre de la persona en una lista con otras personas: "Pablo (yo)". Donde ese texto no entra, da "Yo".
- `src/progreso.ts` calcula la racha y los logros a partir de las cargas. También calcula la fecha de cada logro y el mejor puesto en una semana cerrada.
- `src/evolucion.ts` calcula los metros por día, los metros por semana y la mejor semana. `leerCargas` lee todas las cargas de una ficha.
- `src/cargas.ts` tiene las reglas de una carga (metros, fecha, duración y largo de pileta) que la app valida antes de guardar, y los cálculos del ritmo y de los largos.
- `src/equipo.ts` suma los metros de un grupo de fichas por semana. Club lo usa para el gráfico del equipo (9 semanas, con la semana en curso al final) y para la minilínea de cada integrante (8 semanas cerradas).
- `src/Bienvenida.tsx` es la pantalla del primer ingreso. La app la muestra antes que Inicio a quien no tiene club y no la cerró.
- `src/Pedidos.tsx` tiene las piezas de los pedidos: pedir la entrada a un club, ver el pedido propio, responder los pedidos del club y elegir profesor.
- `src/leerTodo.ts` lee una consulta completa. Una consulta sola devuelve 1.000 filas como máximo.

Términos del modelo de datos:

- Cuenta: el acceso de una persona a la app (`auth.users`).
- Ficha (`fichas`): el registro de una persona como nadador. Puede existir sin cuenta. Una cuenta tiene una sola ficha.
- Club (`clubes`): agrupa fichas. Tiene un administrador (`admin_id`) y profesores (`profesores`). El administrador también es profesor. Guarda el largo de su pileta en metros (`largo_pileta`, de 10 a 100), que empieza en 25.
- Carga (`cargas`): metros nadados por una ficha en una fecha. Guarda quién la hizo y el club que la ficha tenía en ese momento. También guarda la duración en minutos (`minutos`, de 1 a 1.440), el lugar (`lugar`: `pileta` o `aguas_abiertas`) y, en pileta, el largo de la pileta (`largo_pileta`). Una carga nueva que no los indica queda con 60 minutos, en pileta y con el largo de la pileta del club, o 25 metros sin club. Las cargas anteriores a estos datos no tienen duración ni lugar.
- Ritmo: minutos y segundos cada 100 metros. El ritmo promedio de varias cargas es el tiempo total dividido por los metros totales, sin contar las cargas sin duración.
- Link (`links`): invitación a un club, o vinculación de una ficha sin cuenta con una cuenta.
- Profesor elegido (`fichas.profesor_id`): la cuenta del profesor que eligió un nadador, entre los profesores de su club. Es opcional. Queda vacío si la ficha cambia de club, o si ese profesor sale del club o pierde el rol.
- `fichas.bienvenida_cerrada`: indica que la persona ya cerró la bienvenida o envió un pedido.
- `directorio`: una fila por cada profesor de cada club, con el nombre del club y el del profesor.
- Pedido (`pedidos`): pedido de una ficha sin club para entrar a un club, con el profesor elegido. Está `pendiente` o `rechazado`. Una ficha tiene un solo pedido. `pedidos_con_nombres` lo muestra con los nombres de la persona, del club y del profesor.
- `totales_semanales`: metros por ficha y por semana (lunes a domingo) de las cargas de un club, con el nombre de la ficha.

Permisos:

- Sin sesión, nadie lee ni escribe nada.
- Cada persona lee y modifica todas las cargas de su ficha, también las de clubes anteriores.
- Un profesor lee, crea, modifica y borra las cargas de las fichas que hoy pertenecen a su club. Esto incluye las cargas personales y las de clubes anteriores de esas fichas. Cuando una ficha sale del club, el profesor pierde el acceso a todas sus cargas.
- El club guardado en una carga no cambia y no da acceso al detalle. Solo define en qué `totales_semanales` entra la carga.
- Un nadador no lee el detalle diario de otra ficha. De su club lee `totales_semanales`, que conserva los totales y el nombre de las fichas que ya salieron.
- Los miembros de un club leen las fichas que hoy pertenecen al club. Un profesor crea fichas sin cuenta en su club.
- Solo el administrador nombra o quita profesores y edita el club. Nadie puede cambiar el administrador desde la app.
- Una persona crea un club solo si su ficha no pertenece a ninguno. Al crearlo, su ficha queda en ese club.
- La app no puede cambiar el club ni la cuenta de una ficha. Esos cambios se hacen con funciones de la base de datos:
  - `unirse_al_club(link)`: quien abre un link de invitación entra al club como nadador, si no pertenece a otro club.
  - `vincular_ficha(link)`: quien abre un link de vinculación queda con la ficha sin cuenta. Las cargas de su ficha anterior pasan a esa ficha. No funciona si pertenece a otro club.
  - `sacar_del_club(ficha)`: cada persona saca su propia ficha, un profesor saca a un nadador y el administrador saca a un profesor. Quien sale pierde el rol de profesor. Nadie saca al administrador.
- Toda persona con sesión lee `directorio`. Una persona ajena a un club no lee nada más de ese club.
- La app no lee ni escribe `pedidos`. Lee `pedidos_con_nombres`: cada persona ve su pedido, y los profesores de un club ven los pedidos pendientes de ese club. Los pedidos cambian con funciones de la base de datos:
  - `pedir_entrada(club, profesor)`: una persona sin club pide entrar a un club con uno de sus profesores. Un pedido nuevo reemplaza al anterior.
  - `cancelar_pedido()`: la persona borra su pedido.
  - `responder_pedido(ficha, aceptar, unir_con)`: un profesor del club acepta o rechaza un pedido pendiente. Al aceptar, la persona entra como nadador con el profesor elegido, y sus cargas personales hechas desde el pedido pasan a sumar en el club. Con `unir_con`, la persona queda con esa ficha sin cuenta del club, que recibe sus cargas.
  - `elegir_profesor(profesor)`: un miembro elige a otro miembro que sea profesor de su club.
- Cuando una ficha cambia de club, la base de datos borra su pedido.
- Solo un miembro con cuenta del club recibe el rol de profesor.
- Hay un solo link de invitación por club y un solo link de vinculación por ficha.
