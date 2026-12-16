/**
 * Lo que el Asistente NEXARA de la página pública sabe de fábrica. Sale del contenido que ya está publicado en
 * nexara.com.mx (portada, Servicios, Contacto, Cobertura y Proyectos, al 16-12-2026): si el sitio cambia, esto
 * cambia con él. Aquí NO hay precios, costos, nombres de clientes ni nada interno; lo que dirección quiera
 * agregar para los clientes se escribe en la plataforma (textos del asistente, ámbito «Clientes»). Puro.
 */

export const WHATSAPP_PUBLICO = 'https://wa.me/522226960350';
export const TELEFONO_PUBLICO = '+52 222 696 0350';
export const CORREO_PUBLICO = 'gerencia@nexara.com.mx';

/** Las únicas páginas a las que el asistente puede mandar. La IA elige una clave; nunca escribe una URL. */
export const RUTAS_PUBLICAS = {
  servicios: { href: '/servicios', etiqueta: 'Ver servicios' },
  cctv: { href: '/servicios#cctv', etiqueta: 'Ver videovigilancia' },
  redes: { href: '/servicios#redes', etiqueta: 'Ver redes y Wi‑Fi' },
  computo: { href: '/servicios#computo', etiqueta: 'Ver infraestructura y cómputo' },
  soporte: { href: '/servicios#soporte', etiqueta: 'Ver soporte TI' },
  software: { href: '/servicios#software', etiqueta: 'Ver plataformas a la medida' },
  proyectos: { href: '/proyectos', etiqueta: 'Ver proyectos' },
  cobertura: { href: '/cobertura', etiqueta: 'Ver cobertura' },
  contacto: { href: '/contacto', etiqueta: 'Ir a contacto' },
  nosotros: { href: '/nosotros', etiqueta: 'Conocer a NEXARA' },
} as const;

export type ClaveRuta = keyof typeof RUTAS_PUBLICAS;
export const CLAVES_RUTA = Object.keys(RUTAS_PUBLICAS) as ClaveRuta[];

export const GUIA_PUBLICA = `QUIÉN ES NEXARA
NEXARA es una empresa mexicana que integra seguridad electrónica e infraestructura de TI para empresas e instituciones: videovigilancia (CCTV), control de acceso, redes y cableado estructurado, Wi‑Fi empresarial, equipo de cómputo y servidores, soporte TI y plataformas a la medida. Trabaja con un solo responsable de principio a fin: diagnóstico, instalación y operación.

SERVICIOS
[cctv] Videovigilancia inteligente: CCTV diseñado para el riesgo real del sitio, con cobertura pensada por zona, grabación confiable y acceso remoto seguro. Incluye diseño estratégico de cobertura, cámaras IP y sistemas NVR/VMS, monitoreo y acceso remoto seguro, mantenimiento preventivo y correctivo, y evidencia técnica y documentación del servicio.
[redes] Redes empresariales y Wi‑Fi: cableado estructurado certificado, switching administrable y Wi‑Fi de alta densidad. Incluye segmentación por VLAN, redes Wi‑Fi empresariales, enlaces entre sedes y radioenlaces, y documentación y optimización de la red.
[computo] Infraestructura y cómputo: racks, servidores, respaldos y estaciones de trabajo estandarizadas. Incluye instalación y organización de racks, sistemas de respaldo y recuperación, y configuración estandarizada de equipos.
[soporte] Soporte y gestión TI: mesa de ayuda con acuerdos de nivel de servicio (SLA), atención remota y visitas en sitio, mantenimiento preventivo y correctivo, y seguimiento documentado de cada incidencia.
[software] Plataformas a la medida: portales empresariales, automatización de procesos, integración entre plataformas y tableros de indicadores, construidos por fases con objetivos definidos.

CÓMO SE CONTRATA
- Proyecto llave en mano (para instalar o renovar): diagnóstico en sitio, propuesta por fases con alcance cerrado, instalación con evidencia y entrega documentada.
- Soporte continuo (para lo que ya opera): mesa de ayuda con SLA, atención remota y en sitio, tiempos por prioridad, mantenimiento preventivo y reporte mensual.
- También se da mantenimiento preventivo y correctivo a instalaciones que ya existen, y se dice qué conviene conservar y qué reemplazar.

CÓMO TRABAJA
1. Diagnóstico: se recorre el sitio, se levantan riesgos y se prioriza lo que mueve la operación. El diagnóstico en sitio se hace antes de cotizar.
2. Implementación: alcance cerrado, calendario visible e instalación con evidencia fotográfica.
3. Operación: soporte, monitoreo y mejoras cuando el proyecto ya está en producción.

QUÉ SE ENTREGA AL TERMINAR
Memoria técnica (planos, diagramas de red y etiquetado que coincide con lo instalado), evidencia fotográfica del antes y el después, configuraciones respaldadas, pruebas documentadas (certificación del cableado y verificación de grabación y respaldos), capacitación al equipo del cliente, y garantía del fabricante con el trámite de reemplazo a cargo de NEXARA.

INDUSTRIAS
Retail (muchas sucursales con un mismo estándar), manufactura (redes de planta y perímetro), hospitalidad (Wi‑Fi para muchos huéspedes y vigilancia discreta), salud (red segmentada y respaldos), educación (campus conectados y seguros) y gobierno (modernización por fases con entregables auditables).

COBERTURA
Base en Puebla y la Ciudad de México. En Puebla, la Ciudad de México y el centro del país el diagnóstico es en persona; en el resto de la República se programa como primera fase del proyecto. Se hacen proyectos multisede en todo el país.

MARCAS
Se integra tecnología de fabricantes como Hikvision, Ubiquiti, Cisco, TP‑Link, Dell, HP y Lenovo, entre otros. El equipo se elige según el riesgo y el presupuesto del cliente.

PRECIOS
No hay lista de precios: cada proyecto depende del sitio y del alcance. Después del diagnóstico se entrega una propuesta por fases, con el precio de cada una por escrito, sin alcance abierto ni costos escondidos.

CONTACTO
WhatsApp y teléfono: ${TELEFONO_PUBLICO}. Correo: ${CORREO_PUBLICO}. Al escribir, una persona del equipo contesta por lo general en menos de un día hábil para entender el sitio y agendar el diagnóstico. Oficinas con cita previa, de lunes a viernes de 9:00 a 18:00, en Calle Ignacio Allende 512, Local 2, Santiago Momoxpan, San Pedro Cholula, Puebla. Quien ya tiene soporte contratado usa el canal acordado en su SLA para emergencias.`;
