# Punto. en la web (prueba)

Página estática que lee y escribe los mismos datos de iCloud que la app, con
CloudKit JS. Sin servidor propio: cada quien entra con su Apple ID.

Publicada en **https://oscorexcode.github.io/punto-web/** (GitHub Pages, rama
`main`). La app iOS vive en otro repo, privado.

Por ahora hace: **Hoy** (agenda, atrasadas, tareas de hoy), **Proyectos**
(tarjetas y detalle), marcar y desmarcar tareas, y agregar tareas para hoy.

## Verla sin token

```bash
cd web && python3 -m http.server 8080
```

Abre `http://localhost:8080/?demo`: usa datos de mentira con el mismo formato
que guarda la app.

## Conectarla a tu iCloud

1. Entra a [CloudKit Console](https://icloud.developer.apple.com) → contenedor
   `iCloud.com.oscore.punto` → entorno **Production** → *Tokens & Keys* →
   *API Tokens* → nuevo token.
   - *Sign in Callback*: **postMessage**.
   - *Allowed Origins*: `http://localhost:8080` y la dirección de GitHub Pages.
2. Pega el token en `config.js` (es público por diseño: va dentro de la página).
3. Confirma en *Schema* que el esquema ya esté publicado a Production (si
   TestFlight ya sincroniza, lo está).

`environment: "production"` lee lo de TestFlight y App Store. Para lo que
corres desde Xcode, usa `"development"` y crea el token en ese entorno.

## Lo que hay que comprobar

1. Ves tus tareas y proyectos reales.
2. Marcas una tarea en la web → se ve marcada en el iPhone.
3. Agregas una tarea en la web → aparece en el iPhone. **Esta es la prueba
   importante**: confirma que la app acepta lo que escribe la web.

## Límites de esta prueba

- Marcar una tarea que se repite no crea la siguiente (eso lo hace la app).
- Notas muy largas (que Core Data manda como archivo) se ven vacías.
- No edita proyectos, eventos ni subtareas todavía.
