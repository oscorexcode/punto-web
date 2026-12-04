// Ajustes de la web de PUNTO.
//
// El token se crea en CloudKit Console → iCloud.com.oscore.punto → Tokens & Keys
// → API Tokens. Es público por diseño (va dentro de la página), así que puede
// vivir en el repositorio.
export const config = {
  containerIdentifier: "iCloud.com.oscore.punto",
  apiToken: "0a3a162c85dec716198010d3146d997956146db62a84317c74aee40f736198e6",
  // TestFlight y App Store usan "production". Lo que corres desde Xcode, "development".
  environment: "production",
};
