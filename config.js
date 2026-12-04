// Ajustes de la web de PUNTO.
//
// `backend` dice dónde viven los datos:
// - "cloudkit": el iCloud de la app de iPhone (entrar con Apple ID).
// - "supabase": la base propia, para entrar con Google o Apple desde cualquier
//   lado. Para probarla sin cambiar esto, abre la página con `?backend=supabase`.
//
// Todo lo de aquí es público por diseño (va dentro de la página): el token de
// CloudKit y la llave «publishable» de Supabase. Nunca pongas aquí la llave
// secreta (`service_role` / `sb_secret_…`).
export const config = {
  backend: "cloudkit",

  // CloudKit Console → iCloud.com.oscore.punto → Tokens & Keys → API Tokens.
  containerIdentifier: "iCloud.com.oscore.punto",
  apiToken: "0a3a162c85dec716198010d3146d997956146db62a84317c74aee40f736198e6",
  // TestFlight y App Store usan "production". Lo que corres desde Xcode, "development".
  environment: "production",

  // Sesiones con Meet desde la web. Google Cloud Console → el proyecto de Punto →
  // Clientes → Crear cliente → «Aplicación web», con orígenes autorizados
  // https://oscorexcode.github.io y http://127.0.0.1:8080. Pega aquí su ID de
  // cliente (no es secreto). Vacío: la web solo ofrece FaceTime y Sin video.
  google: {
    clientId: "53744165648-1npjufvng3em3em2gva77hdjurt3gsi2.apps.googleusercontent.com",
  },

  // Supabase → tu proyecto → Project Settings → API Keys.
  supabase: {
    url: "",
    publishableKey: "",
  },
};
