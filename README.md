# Punto. en la web

Lo mismo que la app de iPhone, en el navegador y en Android. Los datos pueden
vivir en dos lados (`backend` en `config.js`):

- **iCloud** (`"cloudkit"`, el de hoy): los mismos datos de la app de iPhone,
  con CloudKit JS. Se entra con Apple ID.
- **Supabase** (`"supabase"`, en camino): una base propia para que cualquiera
  entre con Google o Apple, tenga o no iPhone. Cómo armarla:
  [supabase/README.md](supabase/README.md). Para probarla sin cambiar nada,
  abre la página con `?backend=supabase`.

Publicada en **https://oscorexcode.github.io/punto-web/** (GitHub Pages, rama
`main`). La app iOS vive en otro repo, que es privado.

## Qué hace

- **Hoy**: el día en grande, cuánto del día ya pasó, la próxima junta, la
  agenda, las tareas de hoy (con las atrasadas) y los proyectos activos. Además:
  un vistazo a **mañana** (juntas, entregas y cuántas tareas), la **bandeja**
  (lo que anotaste sin día, con «Hoy» y «Mañana» para darle uno) y **enfoque**
  (empezar un Pomodoro con la siguiente tarea y lo enfocado hoy, guardado en
  este navegador).
- **Semana**: franjas de lunes a domingo, de claro a oscuro. Puedes arrastrar
  tareas de un día a otro.
- **Mes**: calendario de puntos, el año en semanas y la agenda del día elegido.
- **Proyectos**: tarjetas apiladas y, dentro de cada proyecto, su tablero
  *Por hacer / En curso / Hecho*, que también acepta arrastrar. Ahí mismo se
  cambian la fecha de entrega y el tono. En uno compartido eliges para quién
  son las tareas nuevas. El dueño puede eliminarlo (con sus tareas o
  dejándolas sueltas); quien es invitado sale desde el iPhone.
  **Grupos** (Casa, Trabajo…): se crean y filtran arriba de Proyectos, y en
  cada proyecto eliges el suyo. **Ocultar proyecto** lo quita de la lista, de
  Hoy y de los selectores (sus tareas siguen en tu día); al final de Proyectos,
  «Mostrar ocultos» los trae de vuelta. Grupos y ocultos son tuyos: viven en tu
  iCloud privado (`CD_ProjectGroup`: uid, name, position, createdAt;
  `CD_ProjectPlacement`: projectKey, groupID, isHidden, updatedAt), así un proyecto
  compartido no cambia para los demás. Mientras iCloud de producción no tenga
  esos tipos, se guardan en el navegador y se suben solos después.
- **Hoja de tarea**: título, día, hora, repetición, prioridad, estado, proyecto,
  a quién se le asignó (en proyectos compartidos), subtareas y notas. Todo se guarda al cambiarlo, como en la app.
- **Añadir (+ o N)**: una tarea, un evento, una sesión o un proyecto. El
  **evento** y la **sesión** usan la misma hoja (el evento empieza sin video):
  día, hora, duración, aviso, invitados (correo o teléfono) y video:
  - **Meet**: se crea en tu Google Calendar con su enlace y Google invita por
    correo. Necesita `google.clientId` en `config.js` (un cliente OAuth de tipo
    «Aplicación web» del mismo proyecto de Google Cloud que la app).
  - **FaceTime**: el enlace solo lo crea FaceTime (Mac o iPhone › Crear enlace);
    aquí se pega. Se guarda en Punto. (no en Calendario de Apple).
  - Al final, el mensaje listo para mandarlo por WhatsApp o correo.
- **Buscar (⌘K o /)**: tareas, proyectos y eventos.
- **Modo enfoque**: rondas de 15, 25 o 50 minutos con descansos de 5.
- **Ajustes (engrane o `,`)**: tu nombre, tema claro u oscuro, avisos del
  navegador, minutos de enfoque, respaldo y cerrar sesión, plantillas y atajos.
  Se guardan en este navegador (los del iPhone viven en un iCloud que la web
  no puede leer).

**En Android** (y en Chrome o Edge de computadora) se instala como app: botón
*Instalar* en la barra, o menú del navegador → *Agregar a la pantalla
principal*. Abre aunque no haya internet (sin datos nuevos, claro).

Atajos: `1`–`4` cambian de sección, `N` añade, `/` o `⌘K` busca, `←` `→`
mueven la semana o el mes, `T` vuelve a hoy y `,` abre Ajustes.

## Estructura

Módulos ES sin paso de compilación. Para publicar basta con subir los archivos.

```
index.html          inicio de sesión y el armazón (barra lateral o inferior)
config.js           dónde viven los datos, token de CloudKit, proyecto de Supabase
manifest.webmanifest, sw.js, icons/   para instalarla como app
js/backends/cloudkit.js   iCloud: leer zonas, guardar y borrar registros CD_*
js/backends/supabase.js   Supabase: cuentas de Google/Apple y las tablas
js/backends/supabase-demo.js   un Supabase de mentira para ?demo&backend=supabase
js/store.js         estado y reglas (las mismas que DayItems en la app)
js/google.js        entrar con Google y crear sesiones con Meet
js/prefs.js         ajustes de este navegador y el tema claro u oscuro
js/notify.js        avisos de tareas y juntas mientras la página está abierta
js/dates.js         fechas en español de México, semana ISO que empieza en lunes
js/ui.js            íconos, puntos de avance, avisos, confirmaciones
js/demo.js          un contenedor de mentira para ?demo
js/app.js           rutas (#/hoy, #/semana, #/mes, #/proyectos/<id>), acciones y atajos
js/views/*.js       una vista por archivo, más la hoja, añadir, buscar y enfoque
styles/base.css     colores, tipos, controles, barra y animaciones
styles/views.css    cada vista
supabase/schema.sql tablas y reglas de acceso de Supabase
```

## Verla sin token

```bash
python3 -m http.server 8080
```

Abre `http://localhost:8080/?demo`. Usa datos de mentira con el mismo formato
que guarda la app, e incluye un proyecto compartido. Con
`?demo&backend=supabase` usa los mismos datos, pero por la ruta de Supabase.

## Conectarla a tu iCloud

1. Entra a [CloudKit Console](https://icloud.developer.apple.com) → contenedor
   `iCloud.com.oscore.punto` → entorno **Production** → *Tokens & Keys* →
   *API Tokens* → nuevo token.
   - *Sign in Callback*: **postMessage**.
   - *Allowed Origins*: `oscorexcode.github.io` (el campo solo acepta `https`, así
     que en `http://localhost` el token no sirve; ahí usa `?demo`).
2. Pega el token en `config.js`. Es público por diseño: va dentro de la página.
3. En *Schema*, confirma que el esquema esté publicado en Production. Si
   TestFlight ya sincroniza, lo está.

`environment: "production"` lee lo de TestFlight y App Store. Para lo que corres
desde Xcode, usa `"development"` y crea el token en ese entorno.

## Lo que hay que comprobar

1. Ves tus tareas y proyectos reales.
2. Marcas una tarea en la web y se ve marcada en el iPhone.
3. Añades una tarea en la web y aparece en el iPhone. **Esta es la prueba
   importante**: confirma que la app acepta lo que escribe la web.

## Límites

- Los eventos del calendario solo se leen; se editan en el iPhone. Los eventos y
  sesiones que creas aquí sin Meet quedan en Punto., no en Calendario de Apple.
- Los avisos solo llegan mientras Punto. está abierto en alguna pestaña, y el
  resumen del domingo solo llega al iPhone.
- El aviso de cada tarea se pone en el iPhone; la web lo respeta.
- El modo enfoque vive en este navegador; no se sincroniza con el iPhone.
- Para salir de un proyecto que te compartieron, o invitar a alguien nuevo, usa el iPhone.
- Las notas muy largas (que Core Data manda como archivo aparte) se ven vacías.
