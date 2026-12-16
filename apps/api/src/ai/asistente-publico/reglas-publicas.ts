/**
 * Lo que el asistente público contesta sin IA: saludos, contacto, precios, hablar con una persona, lo que no es
 * de NEXARA y las dos preguntas generales de los botones (qué servicios y dónde atienden). Son las más comunes de
 * un visitante y no cuestan nada. Lo que no cae aquí va a la IA. Puro.
 */
import { normalizarTexto } from '../asistente-chat/texto.js';
import { CORREO_PUBLICO, TELEFONO_PUBLICO, type ClaveRuta } from './guia-publica.js';

export type RespuestaRegla = {
  regla: 'saludo' | 'gracias' | 'precio' | 'contacto' | 'persona' | 'empleo' | 'cliente-actual' | 'servicios' | 'cobertura' | 'vacia';
  texto: string;
  enlace: ClaveRuta | null;
  /** Ofrecer dejar nombre y WhatsApp para que ventas lo contacte. */
  pedirDatos: boolean;
  sugerencias: string[];
};

export const SUGERENCIAS_PUBLICAS = ['¿Qué servicios ofrecen?', '¿Atienden en mi ciudad?', 'Quiero una cotización'];

export const SALUDO_PUBLICO =
  'Hola, soy el asistente de NEXARA. Te ayudo con nuestros servicios, la cobertura y cómo trabajamos. ¿Qué necesitas resolver?';

const SALUDO = /^(?:hola|buenas|buenos dias|buen dia|buenas tardes|buenas noches|que tal|hey|hi|hello)(?:\s+(?:nexara|asistente|que tal|buen dia|buenas tardes))?$/;
const GRACIAS = /^(?:muchas\s+)?gracias(?:\s+.{0,20})?$|^(?:ok|vale|perfecto|listo|entendido)(?:\s+gracias)?$/;
const PRECIO = /\b(?:precio|precios|cuanto cuesta|cuanto cuestan|cuanto sale|cuanto cobran|costo|costos|tarifa|tarifas|presupuesto|cotizacion|cotizar|cotizame|cotizan|cotice|cotizen|cuanto me sale|lista de precios)\b/;
const PERSONA = /\b(?:asesor|asesora|ejecutivo|vendedor|humano|persona real|una persona|alguien|agente|llamenme|llamarme|que me llamen|me pueden llamar|me marquen|hablar con)\b/;
const CONTACTO = /\b(?:telefono|whatsapp|whats|numero|correo|email|mail|direccion|donde estan|ubicacion|ubicados|oficina|oficinas|horario|horarios|contacto|contactarlos|contactar)\b/;
const EMPLEO = /\b(?:vacante|vacantes|empleo|trabajo con ustedes|trabajar con ustedes|trabajar en nexara|bolsa de trabajo|curriculum|cv|reclutamiento|estan contratando)\b/;
const CLIENTE_ACTUAL = /\b(?:mi ticket|mi factura|mi poliza|mi servicio contratado|ya soy cliente|soy cliente|no me han atendido|mi camara no|mis camaras no|se cayo mi|mi dvr|mi nvr|mi grabador|garantia de mi)\b/;

/** Solo la pregunta general, completa: con un giro o una ciudad dicha («para hoteles», «en Monterrey») contesta la IA. */
const SERVICIOS_GENERAL = /^(?:(?:que|cuales) servicios (?:ofrecen|tienen|dan|manejan|brindan|prestan)|cuales son sus servicios|que (?:ofrecen|hacen|venden)|a que se dedican|servicios)$/;
const COBERTURA_GENERAL = /^(?:(?:atienden|llegan|trabajan|dan servicio) (?:en|a) mi (?:ciudad|estado|zona)|(?:en )?donde (?:atienden|trabajan|dan servicio)|que (?:zonas|ciudades|estados) (?:cubren|atienden)|cobertura|atienden (?:en )?todo (?:el pais|mexico))$/;

export function reglaPublica(pregunta: string): RespuestaRegla | null {
  const t = normalizarTexto(pregunta);
  if (!t) return { regla: 'vacia', texto: SALUDO_PUBLICO, enlace: null, pedirDatos: false, sugerencias: SUGERENCIAS_PUBLICAS };
  if (SALUDO.test(t)) return { regla: 'saludo', texto: SALUDO_PUBLICO, enlace: null, pedirDatos: false, sugerencias: SUGERENCIAS_PUBLICAS };
  if (GRACIAS.test(t)) {
    return { regla: 'gracias', texto: 'Con gusto. Si quieres que te contactemos, deja tu nombre y tu WhatsApp aquí mismo.', enlace: null, pedirDatos: false, sugerencias: [] };
  }
  if (CLIENTE_ACTUAL.test(t)) {
    return {
      regla: 'cliente-actual',
      texto: `Si ya tienes servicio con NEXARA, usa el canal acordado en tu contrato de soporte: ahí tienen tu historial. Si no lo tienes a la mano, escríbenos por WhatsApp al ${TELEFONO_PUBLICO} y te atiende una persona.`,
      enlace: 'contacto',
      pedirDatos: false,
      sugerencias: [],
    };
  }
  if (EMPLEO.test(t)) {
    return {
      regla: 'empleo',
      texto: `Aquí solo te ayudo con los servicios de NEXARA. Para vacantes, escribe a ${CORREO_PUBLICO}.`,
      enlace: null,
      pedirDatos: false,
      sugerencias: [],
    };
  }
  if (PRECIO.test(t)) {
    return {
      regla: 'precio',
      texto:
        'No manejamos lista de precios: cada proyecto depende del sitio y del alcance. Después de un diagnóstico te damos una propuesta por fases, con el precio de cada una por escrito. Déjame tu nombre y tu WhatsApp y una persona de ventas te contacta para cotizar.',
      enlace: null,
      pedirDatos: true,
      sugerencias: [],
    };
  }
  if (PERSONA.test(t)) {
    return {
      regla: 'persona',
      texto: `Claro. Déjame tu nombre y tu WhatsApp y una persona del equipo te contacta, por lo general en menos de un día hábil. Si lo prefieres, escríbenos directo por WhatsApp al ${TELEFONO_PUBLICO}.`,
      enlace: null,
      pedirDatos: true,
      sugerencias: [],
    };
  }
  if (SERVICIOS_GENERAL.test(t)) {
    return {
      regla: 'servicios',
      texto:
        'Integramos seguridad electrónica e infraestructura de TI para empresas e instituciones: videovigilancia y control de acceso, redes y Wi‑Fi empresarial, infraestructura y cómputo, soporte TI con mesa de ayuda y plataformas a la medida. Un solo responsable, del diagnóstico a la operación. ¿Cuál necesitas?',
      enlace: 'servicios',
      pedirDatos: false,
      sugerencias: ['¿Qué incluye la videovigilancia?', '¿Cómo trabajan?', 'Quiero una cotización'],
    };
  }
  if (COBERTURA_GENERAL.test(t)) {
    return {
      regla: 'cobertura',
      texto:
        'Tenemos base en Puebla y la Ciudad de México. Ahí y en el centro del país el diagnóstico es en persona; en el resto de la República se programa como primera fase del proyecto, y hacemos proyectos multisede en todo el país. ¿En qué ciudad está tu sitio?',
      enlace: 'cobertura',
      pedirDatos: false,
      sugerencias: [],
    };
  }
  // «¿Atienden en…?» o «¿cómo contratar?» traen «contacto» de paso: solo es de contacto si es corta.
  if (CONTACTO.test(t) && t.split(' ').length <= 9) {
    return {
      regla: 'contacto',
      texto: `WhatsApp y teléfono: ${TELEFONO_PUBLICO}. Correo: ${CORREO_PUBLICO}. Oficinas con cita previa, de lunes a viernes de 9:00 a 18:00, en Santiago Momoxpan, San Pedro Cholula, Puebla.`,
      enlace: 'contacto',
      pedirDatos: false,
      sugerencias: [],
    };
  }
  return null;
}
