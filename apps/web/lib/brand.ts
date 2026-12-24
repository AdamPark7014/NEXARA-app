/**
 * Marca NEXARA — assets por superficie.
 *
 * - Lockup (`logo-nexara-lockup.png`): solo sitio público (nexara.com.mx).
 * - Mark (`logo-nexara-platform.png`): login + paneles (CRM / ERP / OPS / …).
 */

/** Lockup horizontal — marketing / sitio principal. */
export const NEXARA_LOGO_LOCKUP = "/logo-nexara-lockup.png";

/** Isotipo cuadrado — login y shell de paneles. */
export const NEXARA_LOGO_MARK = "/logo-nexara-platform.png";

/**
 * Favicon / iconos de pestaña — mismo isotipo que el login
 * (`logo-nexara-platform.png`), sin fondo negro; v4 = cache-bust.
 */
export const NEXARA_FAVICON_ICO = "/brand/nexara-mark-v4.ico";
export const NEXARA_FAVICON_48 = "/brand/nexara-mark-v4-48.png";
export const NEXARA_FAVICON_192 = "/brand/nexara-mark-v4-192.png";
export const NEXARA_FAVICON_512 = "/brand/nexara-mark-v4-512.png";
export const NEXARA_APPLE_TOUCH = "/brand/nexara-mark-v4-180.png";

/**
 * Domicilio fiscal tal cual la constancia del SAT (nombre comercial NEXARA).
 * El Perfil de Negocio de Google lleva estos mismos datos: si cambian aquí, cambian allá.
 */
export const NEXARA_DOMICILIO = {
  calle: "Calle Ignacio Allende 512, Local 2",
  colonia: "Santiago Momoxpan",
  codigoPostal: "72775",
  municipio: "San Pedro Cholula",
  estado: "Puebla",
} as const;

/** Una línea, para mostrar en el sitio. */
export const NEXARA_DOMICILIO_TEXTO = `${NEXARA_DOMICILIO.calle}, ${NEXARA_DOMICILIO.colonia}, ${NEXARA_DOMICILIO.codigoPostal} ${NEXARA_DOMICILIO.municipio}, ${NEXARA_DOMICILIO.estado}`;

/** `PostalAddress` de schema.org para los datos estructurados. */
export const NEXARA_DIRECCION_POSTAL = {
  "@type": "PostalAddress",
  streetAddress: `${NEXARA_DOMICILIO.calle}, ${NEXARA_DOMICILIO.colonia}`,
  addressLocality: NEXARA_DOMICILIO.municipio,
  postalCode: NEXARA_DOMICILIO.codigoPostal,
  addressRegion: NEXARA_DOMICILIO.estado,
  addressCountry: "MX",
} as const;

/** Google Maps por dirección: abre aunque el Perfil de Negocio esté en revisión. */
export const NEXARA_MAPS_LINK = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(NEXARA_DOMICILIO_TEXTO)}`;

/**
 * Ficha real de NEXARA en Google Maps (perfil verificado, visto el 09-11-2026). Va en los datos
 * estructurados para que Google ligue el sitio con esa ficha, no solo con una dirección.
 */
export const NEXARA_MAPS_PERFIL = "https://www.google.com/maps?cid=18142932209612815098";

/** Coordenadas del pin de esa ficha. */
export const NEXARA_GEO = { "@type": "GeoCoordinates", latitude: 19.0725922, longitude: -98.2766862 } as const;

/** Páginas oficiales de la marca; las mismas del pie del sitio. */
export const NEXARA_PERFILES_OFICIALES = [
  NEXARA_MAPS_PERFIL,
  "https://www.facebook.com/nexara.mexico/",
  "https://www.instagram.com/nexara_mx/",
] as const;

/**
 * Sucursal de la Ciudad de México (Adam, 24-12-2026: «añádelo en la web pública»). Sus datos los da Adam: mientras
 * falte alguno de los obligatorios, el sitio no la enseña ni la anuncia a los buscadores. No se inventan.
 */
export type Sucursal = {
  nombre: string;
  calle: string | null;
  colonia: string | null;
  codigoPostal: string | null;
  alcaldia: string | null;
  estado: string;
  telefono: string | null;
  geo: { latitude: number; longitude: number } | null;
  perfilMaps: string | null;
};

/** Dirección que mandó Mónica el 18-12-2026 (coworking en Plaza Polanco). Teléfono y horario, los de Puebla (Adam, 24-12). */
export const NEXARA_SUCURSAL_CDMX: Sucursal = {
  nombre: "NEXARA · Ciudad de México",
  calle: "Av. Jaime Balmes 11, Torre B, Piso 4 (Plaza Polanco)",
  colonia: "Los Morales",
  codigoPostal: "11510",
  alcaldia: "Miguel Hidalgo",
  estado: "Ciudad de México",
  telefono: "+52 222 696 0350",
  geo: null,
  perfilMaps: null,
};

export type SucursalLista = Sucursal & { calle: string; colonia: string; codigoPostal: string; alcaldia: string };

/** La sucursal, si ya tiene dirección completa; si no, `null` y no aparece en ningún lado. */
export function sucursalLista(s: Sucursal = NEXARA_SUCURSAL_CDMX): SucursalLista | null {
  return s.calle && s.colonia && s.codigoPostal && s.alcaldia ? (s as SucursalLista) : null;
}

export const sucursalTexto = (s: SucursalLista) => `${s.calle}, ${s.colonia}, ${s.codigoPostal} ${s.alcaldia}, ${s.estado}`;

export const sucursalMapa = (s: SucursalLista) =>
  s.perfilMaps ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`NEXARA ${sucursalTexto(s)}`)}`;

/** La sucursal como negocio de schema.org, para ir dentro del negocio principal (`department`). */
export function sucursalSchema(s: SucursalLista, siteUrl: string) {
  return {
    "@type": "ProfessionalService",
    "@id": `${siteUrl}/#sucursal-cdmx`,
    name: s.nombre,
    url: `${siteUrl}/contacto#ubicacion`,
    ...(s.telefono ? { telephone: s.telefono } : {}),
    address: {
      "@type": "PostalAddress",
      streetAddress: `${s.calle}, ${s.colonia}`,
      addressLocality: s.alcaldia,
      postalCode: s.codigoPostal,
      addressRegion: s.estado,
      addressCountry: "MX",
    },
    ...(s.geo ? { geo: { "@type": "GeoCoordinates", ...s.geo } } : {}),
    hasMap: sucursalMapa(s),
    // El mismo horario que Puebla (Adam, 24-12-2026).
    openingHoursSpecification: {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      opens: "09:00",
      closes: "18:00",
    },
  };
}
