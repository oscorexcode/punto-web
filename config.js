// Ajustes de la web de PUNTO.
//
// El token se crea en CloudKit Console → iCloud.com.oscore.punto → Tokens & Keys
// → API Tokens. Es público por diseño (va dentro de la página), así que puede
// vivir en el repositorio.
export const config = {
  containerIdentifier: "iCloud.com.oscore.punto",
  apiToken: "PEGA_AQUI_TU_TOKEN",
  // TestFlight y App Store usan "production". Lo que corres desde Xcode, "development".
  environment: "production",
};
