# Poner Punto. en Supabase

Así se arma la base propia para que cualquiera entre con Google o con Apple,
tenga o no iPhone. Se hace una vez. Tómate media hora.

Mientras `config.js` diga `backend: "cloudkit"`, la web publicada sigue usando
iCloud. Para probar Supabase sin tocar eso, abre la página con
`?backend=supabase` al final de la dirección.

## 1. Crear el proyecto

1. Entra a [supabase.com](https://supabase.com) y crea una cuenta.
2. *New project*:
   - **Name**: `punto`.
   - **Database password**: genera una y guárdala en tu gestor de contraseñas.
   - **Region**: la más cercana a tus usuarios (para México, `East US`).
3. Espera a que termine de crearse (un par de minutos).

## 2. Crear las tablas

1. Menú de la izquierda → **SQL Editor** → *New query*.
2. Pega todo [schema.sql](schema.sql) y dale **Run**.
3. Debe decir *Success. No rows returned*. Se puede volver a correr sin borrar nada.

Crea tres tablas (`projects`, `tasks`, `events`), con reglas para que cada
cuenta solo vea y cambie lo suyo.

## 3. Direcciones permitidas

**Authentication → URL Configuration**:

- **Site URL**: `https://oscorexcode.github.io/punto-web/`
- **Redirect URLs** (*Add URL*):
  - `https://oscorexcode.github.io/punto-web/**`
  - `http://localhost:8080/**` (para probar en tu Mac)

## 4. Entrar con Google

1. Abre [Google Auth Platform](https://console.cloud.google.com/auth/overview) y
   crea un proyecto (`Punto`).
2. **Branding**: nombre de la app `Punto.`, tu correo de soporte y el logo.
3. **Audience**: *External*. Mientras esté en *Testing*, solo entran los
   correos que agregues ahí; para abrirla a todos, *Publish app*.
4. **Clients** → *Create client* → tipo **Web application**:
   - *Authorized JavaScript origins*: `https://oscorexcode.github.io`
   - *Authorized redirect URIs*: `https://<tu-proyecto>.supabase.co/auth/v1/callback`
     (la dirección exacta aparece en Supabase, en el paso siguiente).
5. Copia el **Client ID** y el **Client secret**.
6. En Supabase: **Authentication → Sign In / Providers → Google** → actívalo,
   pega los dos valores y guarda.

## 5. Entrar con Apple

Se hace en [Apple Developer](https://developer.apple.com/account/resources/identifiers/list),
con la misma cuenta de la app.

1. **Identifiers → App IDs** → `com.oscore.punto` → activa *Sign in with Apple*.
2. **Identifiers → (+) → Services IDs**:
   - Description: `Punto web`; Identifier: `com.oscore.punto.web`.
   - Activa *Sign in with Apple* → *Configure*:
     - Primary App ID: `com.oscore.punto`.
     - Domains: `<tu-proyecto>.supabase.co`
     - Return URLs: `https://<tu-proyecto>.supabase.co/auth/v1/callback`
3. **Keys → (+)**: nombre `Punto web`, activa *Sign in with Apple*, elige el
   App ID y descarga el archivo `.p8` (solo se puede bajar una vez: guárdalo).
4. En Supabase: **Authentication → Sign In / Providers → Apple** → actívalo:
   - *Client IDs*: `com.oscore.punto.web` (y `com.oscore.punto`, para cuando la
     app de iPhone entre también con Supabase).
   - *Secret Key*: se genera con el `.p8`, tu Team ID y el Key ID, con la
     herramienta que trae la misma página de Supabase.
5. **Pon un recordatorio cada 6 meses**: Apple vence esa clave secreta y, si no
   la renuevas, nadie puede entrar con Apple desde la web.

## 6. Conectar la web

**Project Settings → API Keys**: copia la **Project URL** y la llave
**publishable** (`sb_publishable_…`). Van en `config.js`:

```js
supabase: {
  url: "https://<tu-proyecto>.supabase.co",
  publishableKey: "sb_publishable_…",
},
```

Esa llave es pública por diseño. **Nunca** pongas ahí la *secret key* ni la
`service_role`: esas dan acceso a todo.

## 7. Probar

1. Abre `https://oscorexcode.github.io/punto-web/?backend=supabase`.
2. Entra con Google, añade una tarea y un proyecto, recarga: deben seguir ahí.
3. Ábrela en otra pestaña, cambia algo en una: la otra se actualiza sola.
4. Entra con otra cuenta: no debe ver nada de la primera.

Cuando la app de iPhone ya use Supabase, se cambia `backend` a `"supabase"` en
`config.js` y la web deja iCloud.
