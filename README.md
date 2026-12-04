# Punto. en la web

Lo mismo que la app de iPhone, en el navegador: lee y escribe los mismos datos
de iCloud con CloudKit JS. No tiene servidor propio; cada quien entra con su
Apple ID.

Publicada en **https://oscorexcode.github.io/punto-web/** (GitHub Pages, rama
`main`). La app iOS vive en otro repo, que es privado.

## Qué hace

- **Hoy**: el día en grande, cuánto del día ya pasó, la próxima junta, la
  agenda, las tareas de hoy (con las atrasadas) y los proyectos activos.
- **Semana**: franjas de lunes a domingo, de claro a oscuro. Puedes arrastrar
  tareas de un día a otro.
- **Mes**: calendario de puntos, el año en semanas y la agenda del día elegido.
- **Proyectos**: tarjetas apiladas y, dentro de cada proyecto, su tablero
  *Por hacer / En curso / Hecho*, que también acepta arrastrar. Ahí mismo se
  cambian la fecha de entrega y el tono.
- **Hoja de tarea**: título, día, hora, repetición, prioridad, estado, proyecto,
  subtareas y notas. Todo se guarda al cambiarlo, como en la app.
- **Añadir (+ o N)**: una tarea o un proyecto.
- **Buscar (⌘K o /)**: tareas, proyectos y eventos.
- **Modo enfoque**: rondas de 15, 25 o 50 minutos con descansos de 5.

Atajos: `1`–`4` cambian de sección, `N` añade, `/` o `⌘K` busca, `←` `→`
mueven la semana o el mes y `T` vuelve a hoy.

## Estructura

Módulos ES sin paso de compilación. Para publicar basta con subir los archivos.

```
index.html          inicio de sesión y el armazón (barra lateral o inferior)
config.js           contenedor, token y entorno de CloudKit
js/cloud.js         CloudKit: leer zonas, guardar y borrar registros CD_*
js/store.js         estado y reglas (las mismas que DayItems en la app)
js/dates.js         fechas en español de México, semana ISO que empieza en lunes
js/ui.js            íconos, puntos de avance, avisos, confirmaciones
js/demo.js          un contenedor de mentira para ?demo
js/app.js           rutas (#/hoy, #/semana, #/mes, #/proyectos/<id>), acciones y atajos
js/views/*.js       una vista por archivo, más la hoja, añadir, buscar y enfoque
styles/base.css     colores, tipos, controles, barra y animaciones
styles/views.css    cada vista
```

## Verla sin token

```bash
python3 -m http.server 8080
```

Abre `http://localhost:8080/?demo`. Usa datos de mentira con el mismo formato
que guarda la app, e incluye un proyecto compartido.

## Conectarla a tu iCloud

1. Entra a [CloudKit Console](https://icloud.developer.apple.com) → contenedor
   `iCloud.com.oscore.punto` → entorno **Production** → *Tokens & Keys* →
   *API Tokens* → nuevo token.
   - *Sign in Callback*: **postMessage**.
   - *Allowed Origins*: `https://oscorexcode.github.io` y `http://localhost:8080`.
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

- Los eventos del calendario solo se leen; se editan en el iPhone.
- No hay recordatorios ni notificaciones en la web.
- El modo enfoque vive en este navegador; no se sincroniza con el iPhone.
- Los proyectos no se borran desde la web.
- Las notas muy largas (que Core Data manda como archivo aparte) se ven vacías.
