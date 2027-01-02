/**
 * Textos de las páginas armadas por combinación (industria, ciudad y servicio). Los datos de `lib/seo` hablan de
 * procesos y ERP; en una página de cámaras o redes se leían como promesas de otro producto («control de producción»).
 * Aquí vive lo que esas páginas dicen de seguridad, redes, cómputo y soporte, y las frases con su artículo.
 */

type Reto = { reto: string; resultados: string[]; fallas: string[] };

export const RETO_INDUSTRIA: Record<string, Reto> = {
  manufactura: {
    reto: "Ruido, polvo y turnos corridos: una caída de red o un punto ciego cuesta horas de planta.",
    resultados: ["Accesos, patio y almacén a la vista", "Red de planta separada de la oficina", "Mantenimiento sin parar turnos"],
    fallas: ["Una red de oficina en plena planta", "Puntos ciegos en patio y almacén", "Mantenimiento que detiene el turno"],
  },
  "seguridad-electronica": {
    reto: "Cámaras que nadie revisa, grabaciones incompletas y accesos sin registro.",
    resultados: ["Cobertura por zona de riesgo", "Grabaciones a la mano cuando hacen falta", "Accesos con registro"],
    fallas: ["Puntos ciegos en los accesos", "Grabaciones que no están cuando se buscan", "Entradas sin registro"],
  },
  "pymes-y-startups": {
    reto: "Equipo viejo, una red improvisada y nadie a quien llamar cuando algo falla.",
    resultados: ["Una base bien instalada desde el inicio", "Soporte con un responsable claro", "Espacio para crecer sin rehacer todo"],
    fallas: ["Equipo que ya no da más", "Una red hecha por partes", "Nadie que responda cuando falla"],
  },
  logistica: {
    reto: "Patios amplios, andenes con movimiento a toda hora y mercancía que cambia de manos.",
    resultados: ["Andenes, patio y accesos a la vista", "Señal estable en toda la bodega", "Evidencia de lo que entra y sale"],
    fallas: ["Andenes sin cámara", "Bodegas con zonas sin señal", "Entregas sin evidencia"],
  },
  retail: {
    reto: "Varias sucursales, merma difícil de explicar y cajas que no pueden quedarse sin red.",
    resultados: ["Todas las sucursales en una sola pantalla", "Punto de venta siempre conectado", "El mismo estándar en cada apertura"],
    fallas: ["Merma que nadie puede explicar", "Cajas sin red en hora pico", "Cada sucursal instalada distinto"],
  },
  salud: {
    reto: "La consulta no espera: si la red o los equipos fallan, la atención se detiene.",
    resultados: ["Red clínica separada de las visitas", "Respaldos que sí se pueden recuperar", "Soporte en horario de atención"],
    fallas: ["Una sola red para todo", "Respaldos que nadie ha probado", "Equipos que fallan en plena consulta"],
  },
  gobierno: {
    reto: "Varios inmuebles, atención al público y la obligación de dejar todo documentado.",
    resultados: ["Accesos y áreas públicas cubiertos", "Red estable en cada inmueble", "Entrega documentada, lista para revisión"],
    fallas: ["Inmuebles sin cobertura pareja", "Redes sin planos ni etiquetas", "Fallas sin historial"],
  },
  servicios: {
    reto: "Equipos en varias oficinas que dependen de la red y de que alguien responda a tiempo.",
    resultados: ["Oficinas con el mismo estándar", "Fallas atendidas con historial", "Conexión estable para todo el equipo"],
    fallas: ["Cada oficina resuelta a su manera", "Fallas sin seguimiento", "Llamadas y sistemas que se cortan"],
  },
};

/** Servicios de procesos: ahí sí aplica el texto de `lib/seo`. */
const DE_PROCESOS = new Set(["erp-industrial", "automatizacion-de-procesos"]);

export function retoDe(industria: { slug: string; painPoint: string; outcomes: string[] }, servicio: string) {
  const propio = DE_PROCESOS.has(servicio) ? undefined : RETO_INDUSTRIA[industria.slug];
  return { reto: propio?.reto ?? industria.painPoint, resultados: propio?.resultados ?? industria.outcomes };
}

/** Cómo se nombra cada servicio a media frase: «¿Cuánto cuesta un sistema de cámaras…?». */
const SERVICIO_EN_FRASE: Record<string, string> = {
  "erp-industrial": "un ERP industrial",
  "camaras-cctv": "un sistema de cámaras CCTV",
  "equipo-de-computo": "el equipo de cómputo",
  "redes-y-conectividad": "una red con Wi‑Fi empresarial",
  "soporte-ti-pyme": "el soporte TI",
  "ciberseguridad-empresas": "un proyecto de ciberseguridad",
  "infraestructura-ti": "la infraestructura TI",
  "mesa-de-ayuda-ti": "una mesa de ayuda TI",
  "automatizacion-de-procesos": "un proyecto de automatización",
  "servicios-gestionados-ti": "un servicio gestionado de TI",
};

export const servicioEnFrase = (s: { slug: string; name: string }) => SERVICIO_EN_FRASE[s.slug] ?? s.name;

const INDUSTRIA_EN_FRASE: Record<string, string> = {
  manufactura: "una planta de manufactura",
  "seguridad-electronica": "un sitio con seguridad electrónica",
  "pymes-y-startups": "una PyME o startup",
  logistica: "una operación logística",
  retail: "una cadena de tiendas",
  salud: "una clínica u hospital",
  gobierno: "una dependencia de gobierno",
  servicios: "una empresa de servicios",
};

export const industriaEnFrase = (i: { slug: string; name: string }) => INDUSTRIA_EN_FRASE[i.slug] ?? i.name.toLowerCase();

/**
 * La línea de cada servicio dentro de una tarjeta: un vistazo que cabe en tres renglones aunque la tarjeta sea angosta
 * (cuatro por fila en una tablet acostada). El resumen largo de `lib/seo` se queda en el hero y en la descripción.
 */
const SERVICIO_EN_TARJETA: Record<string, string> = {
  "erp-industrial": "Toda la operación en una sola plataforma.",
  "camaras-cctv": "Videovigilancia IP y HD, diseñada e instalada.",
  "equipo-de-computo": "Venta, renta, mantenimiento y soporte de cómputo.",
  "redes-y-conectividad": "Cableado estructurado, Wi‑Fi y enlaces WAN.",
  "soporte-ti-pyme": "Mesa de ayuda, soporte en sitio y control de equipos.",
  "ciberseguridad-empresas": "Protección de infraestructura, datos y continuidad.",
  "infraestructura-ti": "Diseño, modernización y soporte de infraestructura.",
  "mesa-de-ayuda-ti": "Soporte con tiempos de respuesta claros.",
  "automatizacion-de-procesos": "Tareas repetitivas digitalizadas, con menos errores.",
  "servicios-gestionados-ti": "Tu tecnología administrada de forma continua.",
};

export const servicioEnTarjeta = (s: { slug: string; summary: string }) => SERVICIO_EN_TARJETA[s.slug] ?? s.summary;

/** Lo mismo para las soluciones que se enlazan desde cada ciudad (industria/servicio). */
const SOLUCION_EN_TARJETA: Record<string, string> = {
  "retail/camaras-cctv": "Cada sucursal a la vista, con el mismo estándar.",
  "manufactura/camaras-cctv": "Perímetro, naves y accesos con grabación continua.",
  "seguridad-electronica/camaras-cctv": "Zonas de riesgo cubiertas y grabaciones a la mano.",
  "retail/redes-y-conectividad": "Wi‑Fi de clientes aparte y cajas siempre en línea.",
  "pymes-y-startups/soporte-ti-pyme": "Mesa de ayuda con SLA, remota y en sitio.",
  "pymes-y-startups/equipo-de-computo": "Equipos probados y configurados antes de llegar.",
  "retail/mesa-de-ayuda-ti": "Atención por prioridad y reporte mensual.",
};

export const solucionEnTarjeta = (l: { industry: string; service: string; texto: string }) => SOLUCION_EN_TARJETA[`${l.industry}/${l.service}`] ?? l.texto;

/** «Puebla», no «Puebla (Puebla)»; «Monterrey, Nuevo León» cuando la región sí agrega algo. */
export function lugar(c: { name: string; region: string }) {
  return c.name === c.region || c.region === "CDMX" ? c.name : `${c.name}, ${c.region}`;
}

/**
 * Pega con espacio duro las palabras de una o dos letras en minúscula (y, e, o, a, de, en, la, el) a la palabra que les
 * sigue: un título no deja «Cámaras CCTV e» al final de un renglón ni parte «en Puebla». Las siglas (TI, IP) no se tocan.
 */
export const pegarCortas = (texto: string) => texto.replace(/(^|\s)([a-záéíóúñ]{1,2})\s+(?=\S)/gu, "$1$2\u00A0");
