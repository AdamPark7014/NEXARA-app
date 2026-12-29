/**
 * Asistente de actividades: el texto libre de dirección («que Antonio vaya a Tox a las 3
 * con el cliente») se convierte en propuestas de actividad listas para `POST /activities`.
 *
 * Reparto del trabajo:
 * - Claude solo LEE la instrucción y devuelve un plan (tipo, persona, cliente, fecha…) con
 *   los nombres tal como los entendió. No toca la base ni decide permisos.
 * - Este archivo (puro, con pruebas) busca esos nombres en NEXARA, arma el cuerpo de
 *   `CreateActivityDto` con las mismas reglas del formulario web (`lib/ops-activity-form.ts`
 *   y `lib/activity-kinds.ts`) y dice qué falta.
 * - Nada se crea hasta que la persona confirma: la web manda cada propuesta al alta normal,
 *   que vuelve a revisar permisos, organigrama y responsable activo.
 * - Los nombres mal oídos o mal escritos («talks» por Tox) los empata `nombres.ts` con el
 *   catálogo real; la IA nunca decide un cliente que no existe.
 */
import { formatearMinutos } from '../../common/expediente/formato-valores';
import { claveDeTipo, type Complejidad } from '../complejidad/tiempos-tipicos.js';
import { TRASLADO_APROX, cantidadDelTitulo, estandarDeLectura, tipoDelTitulo } from '../../activities/tiempo-entrega.js';
import { elegirCliente, mencionaAlCliente, mismoNombreDeCliente } from './elegir-cliente.js';
import { avisoCantidadPorConfirmar, camposDeElementos, lineaAlcanceEvidencia, type ElementoPlan } from './elementos.js';
import { motivoDe, ordenarPorProbabilidad, tieneRespaldo, type ActividadPasada } from './elegir-persona.js';
import { inferirAyudantes, inferirCupo, inferirHerramientas } from './inferencias-asignacion.js';
import {
  PALABRAS_GIRO,
  PALABRAS_RELLENO,
  buscar,
  corregidoDe,
  corregirEnTexto,
  mencion,
  normalizar,
  palabrasDe,
  palabrasUtiles,
  parecido,
  soloGiro,
  type Corregido,
} from './nombres.js';
import { SUBTIPOS_TAREA, TIPOS_ACTIVIDAD, TIPOS_SERVICIO, subtipoEquivalente, type TipoActividad } from './tipos-actividad.js';
import { NOMBRE_AREA as NOMBRE_DE_AREA, tipoDeActividad, tipoPorClave, type AreaClave, type GrupoDeTipo } from '../../activities/tipos-actividad.js';
import { llevaTrabajoEnSitio, puedeLlevarInstalacion } from '../../activities/suministro.js';
import { expandirPropuestasMultiDia } from './asistente-desglose-dias.js';
import { dichoAMedias, dijeronClienteNuevo, dijeronInterno, dijeronOtroCliente, dijeronProyectoNuevo, esContabilidad, esLicitacion, esRegreso, nombreCompletoDicho, nombreDeProyectoDicho, pareceDeCliente } from './casar.js';
import { destinoDe, seccionParaEtiqueta, dudaDeActividad, dudaFinal, type AreaNexara, type DestinoPropuesta } from './entendimiento.js';
import { elementosDichos, elementosFinales, llano, minutosDelTrabajo, numerosADigitos, parteDe, partidasDe, resumenDeElementos, textoDeParte } from './cantidades-dichas.js';
import { esDeObra, ladoDicho, modoDe, sistemaLeido, tipoPorCliente, trabajoLeido, type SectorCliente, type TipoResuelto, type TrabajoLeido } from './cliente-y-tipo.js';
import { agruparMismoTrabajo, deOtrasActividades, esPorPersona, igualar, tramoDelGrupo } from './mismo-trabajo.js';
import { conQuienEscribe } from './quien-escribe.js';
import { leerSistema, SISTEMAS } from '../../activities/sistemas-actividad.js';
import { dijeronQueNoEsTienda, etiquetaDeTienda, leerTiendas, nombraAlDueno, tiendaDeAccion } from './tiendas-dichas.js';
import { contestado, preguntaTienda, juntarPreguntas, preguntaAlcance, preguntaProyectoDeInstalacion, preguntaCantidad, preguntaCuando, preguntaFalla, preguntaSistema, SIN_SISTEMA, preguntaCliente, preguntaClienteAmbiguo, preguntaClienteParecido, preguntaCualCliente, preguntaDeDondeVienen, preguntaEsEsteCliente, preguntaLado, preguntaNombreDeProyecto, preguntaParaQuienEs, preguntaProyectoONuevo, preguntaDias, preguntaLugar, preguntaProyecto, preguntaQuien, preguntaQuienSugerido, preguntaSiEsNuevo, preguntaSucursal, type Pregunta } from './preguntas.js';
import { diasDichos, minutosPedidos, pidenUnSoloDia, tiemposDichos } from './tiempo-dicho.js';
import { fechasLaborablesEnRango, MINUTOS_JORNADA_NETOS } from '../../activities/actividad-un-solo-dia.js';
import { ausenciaDe, avisoAusencia, avisoCarga, cargaDe, ordenarPorDisponibilidad, type Ausencia, type CargaDia } from './disponibilidad.js';

export { SUBTIPOS_TAREA, TIPOS_ACTIVIDAD, TIPOS_SERVICIO, tiposQueCrea, tiposQueRecibe, type TipoActividad } from './tipos-actividad.js';

export const ETIQUETA_TIPO: Record<TipoActividad, string> = {
  tarea: 'Tarea',
  proyecto: 'Proyecto',
  obra: 'Obra',
  servicio: 'Servicio',
  comercial: 'Comercial',
  administrativa: 'Administrativa',
};

const SUBTIPO_RESPALDO = 'Otro';

/** Zona de la empresa. México no tiene horario de verano desde 2022: siempre UTC-6. */
export const ZONA_HORARIA = 'America/Mexico_City';
const DESFASE_CDMX = '-06:00';
const TOPE_MINUTOS = 12 * 60;

/** Lo que devuelve Claude por cada actividad que entendió. */
export type AccionPlan = {
  tipo: TipoActividad;
  /** Ya no se pide (ahorra salida); queda por si llega de un plan viejo. */
  razonTipo?: string;
  /** Subtipo de la tarea (`SUBTIPOS_TAREA`) o tipo del servicio (`TIPOS_SERVICIO`); null en los demás. */
  subtipo?: string | null;
  /** Planes anteriores al 23-10-2026 (dos campos separados). */
  subtipoTarea?: string | null;
  tipoServicio?: (typeof TIPOS_SERVICIO)[number] | null;
  titulo: string;
  indicaciones: string | null;
  responsable: string | null;
  cliente: string | null;
  sitio: string | null;
  /** Día en que se hace o empieza (cita, visita, «empezando el jueves»). */
  fecha: string | null;
  hora: string | null;
  /** Para cuándo debe quedar («para el viernes», «a más tardar…», fin de un rango). */
  fechaLimite: string | null;
  horaLimite: string | null;
  duracionMin: number | null;
  prioridad: 'Alta' | 'Media' | 'Baja';
  encargo: 'ejecucion' | 'despacho' | null;
  /** Lo que lee la tabla de tiempos cuando no dijeron cuánto tarda (los minutos no salen de la IA). */
  complejidad?: Complejidad | null;
  cantidad?: number | null;
  /** Equipos/elementos a documentar (salida `elem` de la IA). */
  elementos?: ElementoPlan[] | null;
  /** Pregunta de la IA cuando la actividad no se entiende («curso» → «¿curso de qué?»); null si se entiende. */
  duda?: string | null;
  /** Copia de una acción que la IA dio para varias personas (de la segunda en adelante). */
  deOtraPersona?: boolean;
  /** «Yo voy a…»: la hace quien escribe (`quien-escribe.ts`). Lo pone el código, no la IA. */
  deQuienEscribe?: boolean;
  /** Lo que pone el código al agrupar (`mismo-trabajo.ts`), no la IA. */
  grupo?: {
    /** Qué parte del trabajo le toca: persona `i` de `de`. */
    i: number;
    de: number;
    /** Lo que pueden recibir todos los del mismo trabajo. */
    recibe: readonly TipoActividad[] | null;
    /** Lo que se dijo de este grupo, mensaje por mensaje. */
    dicho: string[];
    /** Personas que ya llevan su propia actividad en este pedido: no son ayudantes. */
    conActividad: number[];
    /** Lo que el texto cuenta pero es de otra actividad del mismo pedido. */
    deOtros: ReadonlySet<string>;
    /** El tiempo que dijeron es de otra actividad de la misma persona. */
    tiempoDeOtra: boolean;
  };
};

export type PlanAsistente = {
  acciones: AccionPlan[];
  /** Pregunta para quien escribió cuando no se entiende qué hacer. */
  aclaracion: string | null;
};

/**
 * Lo que devuelve Claude, en corto: cada clave y cada null se pagan y se esperan (la salida
 * es lo que más tarda y más cuesta), así que van nombres breves y día con hora en un solo
 * campo. `planDeSalida` lo pasa a `AccionPlan`.
 */
export type AccionIA = {
  tipo: TipoActividad;
  sub: string | null;
  titulo: string;
  detalle: string | null;
  /** Los que hacen este mismo trabajo (una sola acción para todos); null si no dijeron quién. */
  quien: string[] | string | null;
  cliente: string | null;
  lugar: string | null;
  /** «AAAA-MM-DD» o «AAAA-MM-DD HH:MM». */
  inicio: string | null;
  limite: string | null;
  min: number | null;
  prio: 'Alta' | 'Media' | 'Baja';
  encargo: 'ejecucion' | 'despacho' | null;
  comp: Complejidad | null;
  cant: number | null;
  /** [{n,c,u,f}] lo que se documenta: nombre, cantidad, unidad (piezas o metros) y la foto que lo comprueba; null si no hay. */
  elem: { n: string; c: number; u?: 'pza' | 'm'; f?: string | null }[] | null;
  /** Pregunta si la actividad es ambigua; null casi siempre. */
  duda: string | null;
};
export type SalidaIA = { acciones: AccionIA[]; aclaracion: string | null };

const textoONulo = { type: ['string', 'null'] };
const enumONulo = (valores: readonly string[]) => ({ anyOf: [{ type: 'string', enum: [...valores] }, { type: 'null' }] });

/** JSON Schema de la salida estructurada (todas las claves obligatorias, sin extras). */
export const ESQUEMA_PLAN: Record<string, unknown> = {
  type: 'object',
  additionalProperties: false,
  required: ['acciones', 'aclaracion'],
  properties: {
    acciones: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['tipo', 'sub', 'titulo', 'detalle', 'quien', 'cliente', 'lugar', 'inicio', 'limite', 'min', 'prio', 'encargo', 'comp', 'cant', 'elem', 'duda'],
        properties: {
          tipo: { type: 'string', enum: [...TIPOS_ACTIVIDAD] },
          sub: enumONulo([...SUBTIPOS_TAREA, ...TIPOS_SERVICIO]),
          titulo: { type: 'string' },
          detalle: textoONulo,
          quien: { anyOf: [{ type: 'array', items: { type: 'string' } }, { type: 'null' }] },
          cliente: textoONulo,
          lugar: textoONulo,
          inicio: textoONulo,
          limite: textoONulo,
          min: { type: ['integer', 'null'] },
          prio: { type: 'string', enum: ['Alta', 'Media', 'Baja'] },
          encargo: enumONulo(['ejecucion', 'despacho']),
          comp: enumONulo(['BASICA', 'ESTANDAR', 'COMPLEJA', 'CRITICA']),
          cant: { type: ['integer', 'null'] },
          elem: {
            anyOf: [
              {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  required: ['n', 'c', 'u', 'f'],
                  properties: { n: { type: 'string' }, c: { type: 'integer' }, u: { type: 'string', enum: ['pza', 'm'] }, f: textoONulo },
                },
              },
              { type: 'null' },
            ],
          },
          duda: textoONulo,
        },
      },
    },
    aclaracion: textoONulo,
  },
};

/** «2026-10-23 18:00» → día y hora; «2026-10-23» → día sin hora. */
function diaYHora(valor: unknown): { dia: string | null; hora: string | null } {
  const m = /^\s*(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}:\d{2}))?/.exec(typeof valor === 'string' ? valor : '');
  return { dia: m?.[1] ?? null, hora: m?.[2] ?? null };
}

/** La salida corta de Claude → el plan con el que trabaja el armado (acepta la forma vieja). */
export function planDeSalida(salida: unknown): PlanAsistente {
  const s = (salida ?? {}) as { acciones?: unknown; aclaracion?: unknown };
  // Una acción con varias personas es el mismo trabajo para todas: una por persona, idénticas.
  const sueltas = (Array.isArray(s.acciones) ? s.acciones : []).flatMap((x): Array<Record<string, unknown>> => {
    const a = (x ?? {}) as Record<string, unknown>;
    if (!Array.isArray(a.quien)) return [a];
    const nombres = [...new Set(a.quien.filter((q): q is string => typeof q === 'string' && Boolean(q.trim())))];
    return nombres.length ? nombres.map((quien, i) => ({ ...a, quien, deOtraPersona: i > 0 })) : [{ ...a, quien: null }];
  });
  const acciones = sueltas.map((a): AccionPlan => {
    if ('responsable' in a || 'fecha' in a) return a as unknown as AccionPlan;
    const texto = (k: string) => (typeof a[k] === 'string' && (a[k] as string).trim() ? (a[k] as string) : null);
    const inicio = diaYHora(a.inicio);
    const limite = diaYHora(a.limite);
    return {
      tipo: a.tipo as TipoActividad,
      subtipo: texto('sub'),
      titulo: texto('titulo') ?? '',
      indicaciones: texto('detalle'),
      responsable: texto('quien'),
      cliente: texto('cliente'),
      sitio: texto('lugar'),
      fecha: inicio.dia,
      hora: inicio.hora,
      fechaLimite: limite.dia,
      horaLimite: limite.hora,
      duracionMin: typeof a.min === 'number' ? a.min : null,
      prioridad: (a.prio as AccionPlan['prioridad']) ?? 'Media',
      encargo: (a.encargo as AccionPlan['encargo']) ?? null,
      complejidad: (a.comp as Complejidad | null | undefined) ?? null,
      cantidad: typeof a.cant === 'number' ? a.cant : null,
      elementos: Array.isArray(a.elem)
        ? (a.elem as Array<{ n?: unknown; c?: unknown; u?: unknown; f?: unknown }>)
            .filter((x) => typeof x?.n === 'string' && typeof x?.c === 'number')
            .map((x) => ({
              nombre: String(x.n),
              cantidad: Number(x.c),
              ...(x.u === 'm' ? { unidad: 'm' as const } : {}),
              ...(typeof x.f === 'string' && x.f.trim() ? { nota: x.f.trim() } : {}),
            }))
        : null,
      duda: texto('duda'),
      ...(a.deOtraPersona ? { deOtraPersona: true } : {}),
    };
  });
  return { acciones, aclaracion: typeof s.aclaracion === 'string' && s.aclaracion.trim() ? s.aclaracion : null };
}

/**
 * Instrucciones fijas (no cambian entre llamadas: entran en la caché de Claude). Cortas a
 * propósito: casi todas las llamadas reales llegan con la caché fría y cada token de aquí se
 * paga completo. Lo que se puede resolver en código (catálogo, calendario, coincidencias,
 * fechas en el formato del alta) no se le pide a la IA.
 */
export const PROMPT_SISTEMA = `Asistente de asignación de actividades de NEXARA (seguridad electrónica e integración en México: CCTV, control de acceso, redes, alarmas, servicio de campo). Conviertes la instrucción de dirección (escrita o dictada por voz, con errores, muletillas, lenguaje informal y correcciones: «que Paty… no, que Carolina» es Carolina) en actividades. Una persona las revisa antes de crearlas: entrega siempre tu mejor interpretación.

Si llega una conversación, es un solo pedido: devuelve TODAS las actividades completas con lo dicho en todos los mensajes. Lo último corrige lo anterior («perdón, son 6») y lo que no se corrigió se conserva (fecha, hora, cantidades, personas).

Lenguaje informal: entiéndelo y escribe título y detalle con la palabra completa y bien escrita: compu = computadora, lap = laptop, cel = celular, impre = impresora, coti = cotización, mante = mantenimiento, depa = departamento. «Echar un ojo» o «ver lo de» = revisar; «meter cable» = cablear; «arreglar» = reparar; «urge» = prioridad Alta.

Tipos (con un cliente registrado, el sistema ajusta el tipo según sea cliente de proyecto, de servicio o comercial; lo que importa es que el título diga bien QUÉ trabajo es):
- tarea: sin proyecto. sub (elige siempre uno): Instalación (equipo nuevo: cámaras, control de acceso, biométrico, red, audio), Cableado y canalización (cable, tubería, charola, nodos), Mantenimiento preventivo, Correctivo y diagnóstico (falla, revisar por qué no funciona), Levantamiento (revisar o medir un sitio antes de cotizar), Recolección (recoger o ir por material, pedidos o equipo), Entrega (llevar material, traslados), Preparación de equipo (almacén, armar y probar antes de ir), Diseño, CAD y memoria técnica (planos, dibujos), Configuración y soporte remoto (software, instalar programas, NVR, Hik-Connect, Fortinet, módem), Trámite (fianzas, permisos, pagos, cheques), Compra de material, Facturación y contabilidad (facturas, nómina, pólizas), Reporte / documentación (hacer o mandar un reporte o documento), Capacitación, Junta (reunión o llamada para revisar o acordar algo, también con un cliente), Evento o guardia.
- servicio: trabajo técnico sobre los equipos de un cliente en su sitio. sub: PREVENTIVO (mantenimiento), CORRECTIVO (falla o cambio de una pieza), EMERGENCIA (sistema caído o urgente), INSTALACION (equipo nuevo de pocas horas). Una falla o revisión técnica en un cliente es servicio, no tarea Correctivo: esa es para equipo propio o sin cliente. Llevar o recoger cosas, preparar equipo, levantar, cablear o tirar nodos son tareas aunque sean para un cliente.
- obra: instalación grande de un proyecto. proyecto: ingeniería, planos, pruebas o puesta en marcha de un proyecto; también la instalación de un sistema o de varios equipos para un cliente («instalar 4 cámaras en IPADE», «poner control de acceso en BUAP»), aunque no digan la palabra proyecto. Una sola pieza de pocas horas sigue siendo servicio INSTALACION o tarea Instalación. Si mencionan obra o puesta en marcha, usa obra/proyecto.
- comercial: solo para vender suministro (equipo, consumibles, licencias), nunca una instalación: cotizar, hacer o enviar una cotización o propuesta, seguimiento de venta, visita de venta. Una junta con un cliente para revisar algo es tarea Junta.
- administrativa: trabajo de oficina sin vender (facturar, pólizas, nómina, trámites, compras, reportes, conciliar); sub null.
- obra, proyecto, comercial y administrativa: sub null.

Campos:
- Una acción por trabajo, con TODAS las personas que hacen ese mismo trabajo en quien: «Diana y Luis van a instalar» es una acción con quien [Diana, Luis]. Solo se separan si el mensaje reparte papeles («Omar documenta y Paola y Julio instalan»: una acción para Omar y otra para Paola y Julio) o cantidades («Diana 4 cámaras y Luis 6»). Con «y» o «y que» entre trabajos distintos, cada trabajo es otra acción con sus propias fechas. El traslado al sitio no es otra acción, salvo que pidan solo llevar algo o a alguien.
- quien: lista de nombres; cada uno, el nombre completo de las coincidencias si lo dicho (nombre o apodo: Beto→Roberto, Toño→Antonio) corresponde a una sola persona; si a varias o a ninguna, copia lo que dijeron. Si piden a alguien que mande a su gente, es esa persona (encargo despacho). null si no dijeron quién. Quien solo ayuda o acompaña va en detalle.
- cliente: la empresa para la que se trabaja, como en las coincidencias si es esa («Tox» → «Grupo Tox»); si no está, o si lo dicho solo se le parece o comparte una palabra y trae otras que ese nombre no tiene («Serta Colchones» no es SERTE, «Waffle House» no es Creppes and Waffles), como la dijeron («arreglar la comandera de Toks» → Toks). Proveedores (Syscom), tiendas donde se compra o entrega y sitios propios (oficina, bodega, almacén, site): cliente null y van en lugar.
- lugar: sucursal, planta, área o dirección donde se hace, como en las coincidencias si está; null si no lo dijeron. Nunca el equipo ni el mismo nombre del cliente.
- inicio («AAAA-MM-DD HH:MM», 24 h, o «AAAA-MM-DD» sin hora): cuándo se hace o empieza (cita, visita, «empezando el jueves»). Un día dicho sin «para», «antes de» ni «a más tardar» («que cambie mañana el disco») es inicio. null si no dijeron cuándo o si solo hay plazo.
  Días: «mañana», «pasado mañana»: los que trae el mensaje. «el lunes», «el viernes»: el primero con ese nombre en «Próximos días», nunca hoy. «la otra semana», «la próxima», «la semana que entra»: el lunes de «Próxima semana», y limite su viernes.
  Horas sin am ni pm, en horario de trabajo: de 1 a 6 son de la tarde (13:00 a 18:00), de 7 a 11 de la mañana, 12 es mediodía. «a las 3» o «para las 3» = 15:00. Hora sin día: hoy, o mañana si ya pasó.
  Momentos vagos: «ya», «ahorita», «de inmediato»: hoy a la hora actual. «al rato», «más tarde», «en un rato»: hoy, una hora después de la actual. «en dos horas»: la actual más 2. «temprano», «a primera hora», «en la mañana»: solo el día, sin hora. «a mediodía»: 12:00. «en la tarde», «después de comer»: 16:00. «en la noche»: 19:00. «hoy» sin hora: solo el día, y limite null.
- limite (mismo formato; sin hora si no dijeron hora): para cuándo debe quedar: «para el viernes», «antes del…», «a más tardar», «máximo el…», «tiene hasta», «que quede listo». «Para» con día y sin hora es plazo: «para mañana» es limite mañana e inicio null. «antes de las 5»: ese día a las 17:00. «antes de comer»: 15:00. «al final del día», «antes de irse», «antes de que se vaya», «antes de salir»: ese día a las 18:00. «esta semana»: el viernes de «Esta semana», sin hora. «fin de mes», «antes de que acabe el mes»: «Fin de mes», sin hora. En un rango («del lunes al miércoles») inicio es el primer día y limite el último. Un día que encabeza varias actividades («Para el viernes: …») vale para todas, y una hora dentro de una es la hora de ese día. Sin plazo: null.
- min: duración en minutos, solo si la dijeron («hora y media» 90, «media hora» 30, «jornadas de 8 horas» o «todo el día» 480, «medio día» 240, «de 9 a 2» 300 con inicio a las 9:00, «a las 9, tienen hasta las 2» 300), máximo 720. Si no la dijeron, null: no la calcules.
- comp: complejidad comparada con lo normal de ese trabajo. BASICA: rutina de un solo punto. ESTANDAR: lo normal (si no hay señales). COMPLEJA: varios equipos o sitios, o falla sin causa clara. CRITICA: el cliente está detenido o el sistema caído.
- cant: cuántas unidades se cuentan si lo dijeron, con número o palabra («dos cámaras» 2, «50 productos» 50); si no, null.
- elem: lo que se instala, revisa o documenta, con su cantidad si la dijeron: [{n:«Cámara»,c:4,u:«pza»,f:null}]; null si no hay. Incluye TODO lo que nombraron, cada cosa con su propia cantidad, aunque no sea equipo («24 cámaras, 8 puntos de red y 100 m de tubería» son tres). La cantidad es la del trabajo completo, no la de cada persona.
  u: «m» cuando la cantidad son metros de un recorrido (tubería, cable, canaleta, fibra, charola, manguera): «70 m de tubería» es {n:«Tubería»,c:70,u:«m»,f:null}. En lo demás, «pza».
  f: solo para un trabajo que no es equipo de seguridad ni de redes (pintar, resanar, mover o armar muebles, limpiar, soldar): qué foto lo comprueba, en una línea «Antes: … · Después: …», con lo que dijeron. En equipos y recorridos, null.
- prio: Alta si es urgente, ya, cuanto antes o algo está caído; Baja si sin prisa; si no, Media.
- encargo: despacho solo si debe mandar a alguien de su equipo o repartir el trabajo («que mande a su gente»); mandar un documento no lo es. Si no, ejecucion.
- titulo: infinitivo + qué + dónde, máximo 80 caracteres («Revisar DVR que no graba en Angelópolis»).
- detalle: las indicaciones para quien la hará: solo lo que dijeron y no cabe en el título (síntoma, cantidades, materiales, con quién, a quién llamar o entregar), con las mismas palabras que usaron («no prende», no «no enciende»), en una o dos frases profesionales. Si no dijeron nada más es null, y eso es lo normal: «que Carolina revise la compu» lleva detalle null. No repitas el título con otras palabras ni agregues pasos u objetivos que nadie dijo («revisar la causa», «acudir al sitio»), no expliques tu razonamiento, sin fechas, horas ni duración.
- duda: casi siempre null. Solo si no se sabe QUÉ trabajo es (palabra suelta o genérica sin de qué: «curso», «junta», «el reporte», «lo de Juan», «cotización» sin cliente): una pregunta breve que pida solo eso («¿De qué es el curso y para qué?»). Nunca preguntes fecha, hora, persona, lugar exacto, quién imparte ni detalles: eso se completa en la tarjeta.
- No inventes personas, clientes, sucursales, proyectos, fechas ni cantidades.
- Si piden algún trabajo, devuelve la actividad aunque falten datos (con su duda si es ambigua). Solo si no piden ningún trabajo: acciones vacío y en aclaracion una pregunta breve. Con actividades, aclaracion null.`;

export { normalizar, sonido, puntaje, buscar, type Coincidencia } from './nombres.js';

export type PersonaAsignable = {
  id: number;
  nombre: string;
  puesto?: string | null;
  email?: string | null;
  roleKey?: string | null;
  /** `HH:MM` de su entrada (10:00 salvo que tenga otra); null = sin horario. */
  horaEntrada?: string | null;
  /** `HH:MM` de su salida (18:00 la oficina, 17:00 la cuadrilla); null = la de la oficina. */
  horaSalida?: string | null;
  /** Tipos que se le pueden asignar (`tiposQueRecibe`); sin dato, cualquiera. */
  recibe?: readonly TipoActividad[];
};

/** La salida de la oficina: el «final del día» de quien no tiene horario. */
export const HORA_SALIDA_OFICINA = '18:00';

/** La entrada de la oficina: la hora de inicio de quien no tiene horario. */
export const HORA_ENTRADA_OFICINA = '10:00';
export type ClienteNexara = {
  id: number;
  name: string;
  /** Tipos del cliente en el padrón (PROYECTO, CORPORATIVO, COMERCIAL): de aquí sale el tipo de actividad. */
  sectores?: readonly (SectorCliente | string)[] | null;
};
export type SucursalNexara = {
  id: number;
  clientId: number;
  name: string;
  branchNumber?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  clientName: string;
  lat?: number | null;
  lng?: number | null;
};
export type ProyectoNexara = { id: number; title: string; clientId: number; clientName: string };

/** Tope de cada lista de coincidencias que se manda a la IA. */
const MAX_COINCIDENCIAS = 8;

/** Lo que el catálogo relevante sabe además: cómo se dijo lo que no se dijo igual. */
export type CatalogoRelevante = CatalogosNexara & {
  /** «cliente:101» → «talks»: lo que se oyó cuando no fue el nombre tal cual. */
  comoSeDijo: Record<string, string>;
};

/**
 * Lo del catálogo que se mencionó (por nombre, apodo, como suena, siglas o casi igual),
 * resuelto en código antes de llamar a la IA: se le manda solo esto en vez de toda la
 * empresa, primero lo que coincide mejor. Lo que no aparece aquí lo copia la IA tal cual y
 * el código lo vuelve a buscar en el catálogo completo.
 */
export function catalogoRelevante(instruccion: string, catalogos: CatalogosNexara): CatalogoRelevante {
  // Comparar cada palabra con cada nombre es lo más caro del asistente: una vez por pedido, no una por actividad.
  const ya = YA_COMPARADO.get(catalogos);
  if (ya?.instruccion === instruccion) return ya.relevante;
  const relevante = compararConCatalogo(instruccion, catalogos);
  YA_COMPARADO.set(catalogos, { instruccion, relevante });
  return relevante;
}
const YA_COMPARADO = new WeakMap<CatalogosNexara, { instruccion: string; relevante: CatalogoRelevante }>();

function compararConCatalogo(instruccion: string, catalogos: CatalogosNexara): CatalogoRelevante {
  const dichas = palabrasDe(instruccion);
  const comoSeDijo: Record<string, string> = {};
  const elegir = <T>(items: T[], tipo: string, idDe: (t: T) => number, nombreDe: (t: T) => string, extra?: (t: T) => boolean, desempate?: (t: T) => number) =>
    items
      .map((item, orden) => ({ item, orden, m: mencion(dichas, nombreDe(item)) }))
      .filter((x) => x.m.nivel >= 1 || extra?.(x.item))
      .map((x) => ({ ...x, puntos: x.m.palabras + (desempate?.(x.item) ?? 0) }))
      // Con muchos nombres parecidos va primero el que se dijo completo: antes el nombrado podía quedar fuera de los 8.
      .sort((a, b) => b.m.nivel - a.m.nivel || b.puntos - a.puntos || a.orden - b.orden)
      .slice(0, MAX_COINCIDENCIAS)
      .map((x) => {
        if (x.m.comoSeDijo) comoSeDijo[`${tipo}:${idDe(x.item)}`] = x.m.comoSeDijo;
        return x.item;
      });
  const personas = elegir(catalogos.personas, 'persona', (p) => p.id, (p) => p.nombre);
  // «Campus Centro» lo tienen varios clientes: va primero la del cliente que se nombró.
  const delCliente = new Map<string, number>();
  const palabrasDelCliente = (nombre: string) => {
    if (!delCliente.has(nombre)) delCliente.set(nombre, mencion(dichas, nombre).palabras);
    return delCliente.get(nombre)!;
  };
  const sucursales = elegir(catalogos.sucursales, 'sucursal', (s) => s.id, (s) => s.name, undefined, (s) => palabrasDelCliente(s.clientName));
  // De los clientes con cientos de sucursales solo van las que dijeron, con su cliente («Neto 611» → Venteks, Lago Azul).
  const lectura = leerTiendas([instruccion], catalogos.tiendas);
  const tiendas = (lectura?.menciones ?? []).flatMap((m) => {
    const suyas = m.candidatas.slice(0, MAX_COINCIDENCIAS);
    for (const t of suyas) if (normalizar(m.dicho) !== normalizar(t.name)) comoSeDijo[`sucursal:${t.id}`] = m.dicho;
    return suyas;
  }).slice(0, MAX_COINCIDENCIAS);
  if (tiendas.length) sucursales.push(...tiendas);
  const proyectos = elegir(catalogos.proyectos, 'proyecto', (p) => p.id, (p) => p.title);
  const deOtros = new Set([...sucursales.map((s) => s.clientId), ...proyectos.map((p) => p.clientId)]);
  const clientesPosibles = catalogos.clientes.filter((c) => !soloGiro(c.name) && (deOtros.has(c.id) || mencionaAlCliente(instruccion, dichas, c.name)));
  const clientes = elegir(clientesPosibles, 'cliente', (c) => c.id, (c) => c.name, (c) => deOtros.has(c.id));
  // Nombres ya usados en actividades que no son clientes («Toks»): solo si suenan igual.
  const nombresUsados = (catalogos.nombresUsados ?? []).filter((n) => {
    const m = mencion(dichas, n);
    if (m.nivel < 2 || m.nivel >= 3 || !m.comoSeDijo) return false;
    comoSeDijo[`nombre:${n}`] = m.comoSeDijo;
    return true;
  });
  return {
    personas,
    clientes,
    // Solo sucursales de clientes que quedaron (o de los que se nombró la sucursal).
    sucursales: sucursales.filter((s) => clientes.some((c) => c.id === s.clientId)),
    proyectos,
    tiendas,
    nombresUsados: nombresUsados.slice(0, MAX_COINCIDENCIAS),
    comoSeDijo,
  };
}

const TIPO_DE_CLIENTE: Record<string, string> = { PROYECTO: 'de proyecto', CORPORATIVO: 'de servicio', COMERCIAL: 'comercial' };

/** Las coincidencias como texto para el mensaje (lo variable va fuera de la caché). */
export function bloqueCoincidencias(rel: CatalogosNexara & { comoSeDijo?: Record<string, string> }): string {
  const lista = (xs: string[], vacio = 'ninguno') => (xs.length ? xs.join('; ') : vacio);
  const dicho = (clave: string) => (rel.comoSeDijo?.[clave] ? ` («${rel.comoSeDijo[clave]}»)` : '');
  const cliente = (c: ClienteNexara) => {
    const suc = rel.sucursales.filter((s) => s.clientId === c.id).map((s) => s.name + dicho(`sucursal:${s.id}`));
    const de = (c.sectores ?? []).map((s) => TIPO_DE_CLIENTE[s]).filter(Boolean).join(' y ');
    const notas = [de ? `cliente ${de}` : null, suc.length ? `sucursales: ${suc.join(', ')}` : null].filter(Boolean).join('; ');
    return `${c.name}${dicho(`cliente:${c.id}`)}${notas ? ` (${notas})` : ''}`;
  };
  const usados = rel.nombresUsados?.length ? rel.nombresUsados.map((n) => n + dicho(`nombre:${n}`)) : null;
  return [
    'Coincidencias en el catálogo (escribe estos nombres tal cual; entre « » cómo se oyó):',
    `Personas: ${lista(rel.personas.map((p) => p.nombre + dicho(`persona:${p.id}`)), 'ninguna')}`,
    `Clientes: ${lista(rel.clientes.map(cliente))}`,
    `Proyectos: ${lista(rel.proyectos.map((p) => `${p.title} (${p.clientName})${dicho(`proyecto:${p.id}`)}`))}`,
    rel.sucursales.length > 1 && new Set(rel.sucursales.map((s) => s.clientId)).size === 1 && rel.tiendas?.length ? 'Si van a varias sucursales, cada una es una acción aparte con su lugar.' : null,
    usados ? `Otros nombres ya usados (no son clientes): ${usados.join('; ')}` : null,
  ]
    .filter(Boolean)
    .join('\n');
}

/** «sáb 2026-10-24, dom 2026-10-25, …»: los próximos días ya calculados en código. */
export function proximosDias(ahora: Date, dias = 7): string {
  const [y, m, d] = fechaLocalISO(ahora).split('-').map(Number);
  const salida: string[] = [];
  for (let i = 1; i <= dias; i++) {
    const dia = new Date(Date.UTC(y, m - 1, d + i, 12));
    salida.push(`${DIAS_SEMANA[dia.getUTCDay()].slice(0, 3)} ${dia.toISOString().slice(0, 10)}`);
  }
  return salida.join(', ');
}

/** «esta semana», «la otra semana» y «fin de mes» ya calculados en código. En fin de semana, «esta semana» es la que empieza. */
export function semanasDe(ahora: Date): string {
  const [y, m, d] = fechaLocalISO(ahora).split('-').map(Number);
  const dia = (extra: number) => new Date(Date.UTC(y, m - 1, d + extra, 12)).toISOString().slice(0, 10);
  const aViernes = diasAlViernes(ahora);
  const finDeMes = new Date(Date.UTC(y, m, 0, 12)).toISOString().slice(0, 10);
  return `Mañana: ${dia(1)}. Pasado mañana: ${dia(2)}. Esta semana: hasta el vie ${dia(aViernes)}. Próxima semana: del lun ${dia(aViernes + 3)} al vie ${dia(aViernes + 7)}. Fin de mes: ${finDeMes}.`;
}

function diasAlViernes(ahora: Date): number {
  return (5 - new Date(`${fechaLocalISO(ahora)}T12:00:00Z`).getUTCDay() + 7) % 7;
}

/**
 * «La próxima semana» es del lunes al viernes siguientes: la IA a veces deja solo el plazo, y así
 * empezaría hoy un trabajo que dijeron para la otra semana.
 */
export function inicioDeProximaSemana<T extends Pick<AccionPlan, 'fecha' | 'fechaLimite'>>(accion: T, ahora: Date, instruccion?: string): T {
  if (accion.fecha || !accion.fechaLimite || !/\b(otra semana|proxima semana|semana que entra|siguiente semana)\b/.test(normalizar(instruccion))) return accion;
  const lunes = new Date(`${fechaLocalISO(ahora)}T12:00:00Z`);
  lunes.setUTCDate(lunes.getUTCDate() + diasAlViernes(ahora) + 3);
  const dia = lunes.toISOString().slice(0, 10);
  return accion.fechaLimite >= dia ? { ...accion, fecha: dia } : accion;
}

/** Mensaje del turno: hoy, los próximos días, quién escribe, las coincidencias y la instrucción. */
export function mensajeUsuario(texto: string, ahora: Date, autor: string | null, coincidencias?: string): string {
  const fecha = new Intl.DateTimeFormat('es-MX', {
    timeZone: ZONA_HORARIA,
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(ahora);
  const iso = fechaLocalISO(ahora);
  const hora = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONA_HORARIA,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(ahora);
  return [
    `Hoy: ${fecha} (${iso}), ${hora} hora de Ciudad de México.`,
    `Próximos días: ${proximosDias(ahora)}.`,
    semanasDe(ahora),
    autor ? `Quien escribe: ${autor}.` : null,
    coincidencias ?? null,
    '',
    `Instrucción:\n${texto.trim()}`,
  ]
    .filter((x) => x !== null)
    .join('\n');
}

/**
 * Modelo y parámetros del asistente, medidos con el eval (`src/ai/eval/`, 23-10-2026): Haiku 5.5
 * en esfuerzo `low` y sin razonamiento sacó lo mismo que con razonamiento y que Sonnet 5.5
 * (15/15 en las revisiones de código), con la mitad de tokens de salida y ~2 s por llamada.
 * Con plazos, duración, faltantes y catálogo de clientes (23 casos, 23-10-2026): 0.94 con juez
 * (antes 0.85) y nota 4.3/5 (antes 3.6); con razonamiento costó 2.4× sin mejorar. Costo real
 * en producción (caché fría, que es lo normal con uso esporádico): con toda la empresa en el
 * prompt ~4,800 tokens de entrada y US$0.0007 por llamada; con solo las coincidencias y el
 * prompt corto, ver `.ai/RELEVO.md`.
 * El modelo se puede cambiar sin desplegar con `ANTHROPIC_ASSISTANT_MODEL`.
 */
export const CONFIG_ASISTENTE = {
  modelo: 'claude-haiku-5-5',
  esfuerzo: 'low' as const,
  pensar: false,
  // ~200 tokens por actividad; el plan admite hasta 10.
  maxTokens: 3_000,
  // Por intento ~10 s y un solo reintento: lo normal son 2–3 s; si no, mensaje claro y el
  // texto sigue en la caja para reintentar (antes 60 s × 3 intentos).
  timeoutMs: 10_000,
  reintentos: 1,
};

/** La petición completa a Claude (el servicio y el eval mandan exactamente lo mismo). */
export function peticionAsistente(
  instruccion: string,
  catalogos: CatalogosNexara,
  ahora: Date,
  autor: string | null,
  /** Correcciones recientes de la empresa (`bloqueLecciones`): bloque estable, con su propia marca de caché. */
  lecciones = '',
  /** Lo que dijo la persona, sin las preguntas: con eso se busca en el catálogo. */
  dicho = instruccion,
) {
  return {
    // Solo lo estable va en la caché (el prompt fijo y las lecciones de la empresa, que cambian pocas veces al día);
    // del catálogo va lo que se mencionó (resuelto en código), no la empresa entera.
    sistema: lecciones ? [PROMPT_SISTEMA, lecciones] : [PROMPT_SISTEMA],
    usuario: mensajeUsuario(instruccion, ahora, autor, bloqueCoincidencias(catalogoRelevante(dicho, catalogos))),
    esquema: ESQUEMA_PLAN,
    modelo: CONFIG_ASISTENTE.modelo,
    esfuerzo: CONFIG_ASISTENTE.esfuerzo,
    pensar: CONFIG_ASISTENTE.pensar,
    maxTokens: CONFIG_ASISTENTE.maxTokens,
    timeoutMs: CONFIG_ASISTENTE.timeoutMs,
    reintentos: CONFIG_ASISTENTE.reintentos,
  };
}

/** AAAA-MM-DD en hora de Ciudad de México. */
export function fechaLocalISO(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_HORARIA }).format(d);
}

/** Raíz corta para que «graba» y «grabando» o «cablear» y «cableado» cuenten igual. */
function raicesDe(texto: string): string[] {
  return normalizar(texto)
    .split(' ')
    .filter((w) => w.length >= 3 && !PALABRAS_RELLENO.has(w))
    .map((w) => w.slice(0, 5));
}

/**
 * Las indicaciones que solo repiten el título («Adquirir 20 conectores RJ45…» bajo «Comprar
 * 20 conectores RJ45…») no le dicen nada a quien la hace: se quitan. Se quedan si traen al
 * menos una palabra nueva (o dos, cuando es un texto largo: suele ser el sinónimo del verbo)
 * o una cantidad que el título no tiene.
 */
export function indicacionesSinEco(
  indicaciones: string | null | undefined,
  titulo: string,
  conocidas: Array<string | null | undefined> = [],
  instruccion?: string,
): string | null {
  const texto = (indicaciones || '').trim();
  if (!texto) return null;
  const numerosTitulo = new Set(titulo.match(/\d+/g) ?? []);
  if ((texto.match(/\d+/g) ?? []).some((n) => !numerosTitulo.has(n))) return texto;
  const vistas = new Set([titulo, ...conocidas].flatMap((t) => (t ? raicesDe(t) : [])));
  const propias = new Set(raicesDe(texto));
  const nuevas = [...propias].filter((w) => !vistas.has(w));
  // «Colocar 12 pantallas» bajo «Instalar 12 pantallas»: lo único nuevo es el verbo.
  const primera = normalizar(texto).split(' ')[0] ?? '';
  const soloVerbo = nuevas.length === 1 && /(ar|er|ir)$/.test(primera) && nuevas[0] === primera.slice(0, 5);
  if (!nuevas.length || soloVerbo || (nuevas.length === 1 && propias.size >= 4)) return null;
  // «Atender la falla reportada» bajo «Revisar falla…»: lo nuevo no salió de lo que dijeron, es relleno.
  if (instruccion) {
    const dichas = new Set(raicesDe(instruccion));
    if (!nuevas.some((w) => dichas.has(w))) return null;
  }
  return texto;
}

/**
 * ¿Se mencionó `lugar` en la instrucción? Basta una palabra propia o un número de su nombre
 * («la 14», «Angelópolis», «CEDIS»). Así no se cuela la única sucursal de un cliente cuando
 * solo dijeron el cliente.
 */
export function lugarDicho(lugar: string | null | undefined, instruccion?: string): boolean {
  if (!lugar) return false;
  if (!instruccion) return true;
  const dichas = new Set(raicesDe(instruccion));
  const numeros = new Set(normalizar(instruccion).match(/\d+/g) ?? []);
  const propias = normalizar(lugar)
    .split(' ')
    .filter((w) => /^\d+$/.test(w) || (w.length >= 3 && !PALABRAS_GIRO.has(w) && !PALABRAS_RELLENO.has(w)));
  if (!propias.length) return true;
  const dicha = (w: string) => dichas.has(w.slice(0, 5)) || (w.length >= 4 && [...dichas].some((d) => d.startsWith(w)));
  if (propias.some((w) => (/^\d+$/.test(w) ? numeros.has(w) : dicha(w)))) return true;
  // Dicho como suena («Toks» en el lugar y «talks» en la instrucción).
  return mencion(palabrasDe(instruccion), lugar).nivel >= 2;
}

/** Quita de `texto` las palabras de `nombre`, también como suenan («talks nave 2» sin «Grupo Tox» → «nave 2»). */
function sinPalabrasDe(texto: string | null, nombre: string): string | null {
  if (!texto) return null;
  const quitar = palabrasUtiles(nombre);
  const resto = palabrasUtiles(texto).filter((w) => !quitar.some((q) => q === w || parecido(w, q) >= 2));
  return resto.length ? resto.join(' ') : null;
}

/** `AAAA-MM-DD` + `HH:MM` de CDMX → ISO UTC. null si falta la fecha o no es válida. */
export function aFechaISO(fecha: string | null, hora: string | null): string | null {
  if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  const h = hora && /^\d{1,2}:\d{2}$/.test(hora) ? hora.padStart(5, '0') : HORA_ENTRADA_OFICINA;
  const d = new Date(`${fecha}T${h}:00${DESFASE_CDMX}`);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function esDia(s: string | null | undefined): s is string {
  return Boolean(s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(new Date(`${s}T12:00:00Z`).getTime()));
}

function aHora(s: string | null | undefined): string | null {
  if (!s || !/^\d{1,2}:\d{2}$/.test(s)) return null;
  const [h, m] = s.split(':').map(Number);
  return h <= 23 && m <= 59 ? s.padStart(5, '0') : null;
}

/** Hora actual de CDMX redondeada a los siguientes 5 minutos (tope 23:55). */
export function horaActualRedondeada(ahora: Date): string {
  const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: ZONA_HORARIA, hour: '2-digit', minute: '2-digit', hour12: false })
    .format(ahora)
    .split(':')
    .map(Number);
  const total = Math.min(23 * 60 + 55, Math.ceil((h * 60 + m) / 5) * 5);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * Agenda que se guarda, como en el formulario «Asignar» (día, hora y «Al» para varios días).
 * - Cita o inicio («mañana a las 9»): un solo momento.
 * - Plazo («para el viernes»): empieza hoy (o el día que dijeron) y vence el día del plazo; si
 *   son días distintos va como periodo, así se queda en la pizarra cada día y no cuenta como
 *   atrasada antes del último.
 * - Sin hora: hoy, la hora actual; otro día, la entrada de quien ejecuta (10:00 la oficina, 08:00 la
 *   cuadrilla), como el formulario.
 */
export type Agenda = {
  dia: string | null;
  hora: string | null;
  /** Último día cuando dura varios (`periodoFin`); null si es de un solo día. */
  hasta: string | null;
  /** false = la hora no se dijo y se puso la de omisión. */
  horaDicha: boolean;
  /** La hora es la entrada de quien ejecuta (no se dijo y es otro día): cambia si cambia la persona. */
  horaPorEntrada?: boolean;
  /** false = no dijeron cuándo y quedó hoy (o el siguiente día si ya terminó la jornada). */
  diaDicho?: boolean;
  /**
   * «Entregar a más tardar» (`HH:MM`, el mismo día y después de la hora): la fecha máxima y
   * la entrega quedan a esa hora, como en el formulario. null si no la dijeron o dura varios días.
   */
  compromiso: string | null;
};

/** ¿La instrucción dice algún día («hoy», «mañana», «el viernes», «3 de noviembre», «24/10»)? */
export function mencionaDia(instruccion: string): boolean {
  // `normalizar` deja letras, números y espacios: «24/10» llega como «24 10».
  return /\b(hoy|manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|\d{1,2} de [a-z]+|\d{1,2} \d{1,2})\b/.test(normalizar(instruccion));
}

/**
 * «Que vaya a las 8» a las 10:30 sin decir día: es mañana a las 8, no hoy en el pasado. La
 * IA a veces lo pone hoy; en código se corrige cuando la instrucción no dice ningún día.
 */
export function corregirHoraPasada<T extends Pick<AccionPlan, 'fecha' | 'hora'>>(accion: T, ahora: Date, instruccion?: string): T {
  const hora = aHora(accion.hora);
  if (!instruccion || !hora || accion.fecha !== fechaLocalISO(ahora) || mencionaDia(instruccion)) return accion;
  if (hora >= horaActualRedondeada(new Date(ahora.getTime() - 15 * 60_000))) return accion;
  return { ...accion, fecha: fechaLocalISO(new Date(ahora.getTime() + 86_400_000)) };
}

export function agendaDe(
  accion: Pick<AccionPlan, 'fecha' | 'hora' | 'fechaLimite'> & Partial<Pick<AccionPlan, 'horaLimite'>>,
  ahora: Date,
  entrada?: string | null,
): Agenda {
  const hoy = fechaLocalISO(ahora);
  const limite = esDia(accion.fechaLimite) ? accion.fechaLimite : null;
  let dia = esDia(accion.fecha) ? accion.fecha : limite ? (limite < hoy ? limite : hoy) : null;
  // Un inicio después del plazo no tiene sentido: se hace el día del plazo.
  if (dia && limite && dia > limite) dia = limite;
  const dicha = aHora(accion.hora);
  const hora = dicha ?? (dia === hoy ? horaActualRedondeada(ahora) : dia ? aHora(entrada) ?? HORA_ENTRADA_OFICINA : null);
  const hasta = dia && limite && limite > dia ? limite : null;
  const horaLimite = aHora(accion.horaLimite);
  const compromiso = dia && !hasta && horaLimite && hora && horaLimite > hora ? horaLimite : null;
  // Solo cuando aplica: la hora puesta por la entrada cambia si en la tarjeta se elige a otra persona.
  const porEntrada = !dicha && Boolean(dia) && dia !== hoy;
  return { dia, hora, hasta, horaDicha: Boolean(dicha), ...(porEntrada ? { horaPorEntrada: true } : {}), compromiso };
}

/**
 * Si no dicen cuándo, se espera que hoy (Adam, 01-11-2026). Ya terminada la jornada de quien lo hace
 * no cabe hoy: el siguiente día, sin caer en domingo.
 */
export function diaPorOmision(ahora: Date, salida?: string | null): string {
  if (horaActualRedondeada(ahora) < (aHora(salida) ?? HORA_SALIDA_OFICINA)) return fechaLocalISO(ahora);
  const manana = new Date(ahora.getTime() + 86_400_000);
  const dia = new Date(`${fechaLocalISO(manana)}T12:00:00Z`).getUTCDay();
  return fechaLocalISO(dia === 0 ? new Date(ahora.getTime() + 2 * 86_400_000) : manana);
}

/**
 * «Al final del día» es la salida de quien lo hace: la IA pone 18:00 (la de la oficina) o 23:59 y la
 * cuadrilla sale a las 17:00. Una hora límite que sí dijeron no se mueve.
 */
export function horaLimiteDe(accion: Pick<AccionPlan, 'horaLimite'>, salida?: string | null, instruccion?: string): string | null {
  const hora = aHora(accion.horaLimite);
  if (!hora) return null;
  const fin = aHora(salida) ?? HORA_SALIDA_OFICINA;
  if (hora >= '23:00') return fin;
  if (hora !== HORA_SALIDA_OFICINA || !instruccion) return hora;
  const texto = normalizar(instruccion);
  if (/\b(final del dia|fin del dia|acabe el dia|termine el dia|antes de irse|antes de que se vaya|antes de salir)\b/.test(texto)) return fin;
  // Un plazo de día que la IA escribió a las 18:00 sin que nadie lo dijera sería un compromiso de
  // más para los KPI: el límite de un día ya es su fin.
  return /\b(6|18|seis)\b/.test(texto) ? hora : null;
}

const DIAS_SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** «miércoles 21 de octubre» (a mano: el formato de Intl cambia entre versiones de Node). */
function diaLargo(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  return `${DIAS_SEMANA[d.getUTCDay()]} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}

/** «vie 23 oct». */
function diaCorto(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`);
  return `${DIAS_SEMANA[d.getUTCDay()].slice(0, 3).replace('á', 'a').replace('é', 'e')} ${d.getUTCDate()} ${MESES[d.getUTCMonth()].slice(0, 3)}`;
}

export type Referencia = { id: number; nombre: string };

export type PropuestaActividad = {
  tipo: TipoActividad;
  tipoEtiqueta: string;
  /** Tipo del catálogo que le toca por el cliente registrado («proyectos.instalacion» y «Proyectos · Instalación»). */
  tipoClave: string | null;
  tipoNombre: string | null;
  /** Sobre qué sistema es («Cámaras (CCTV)»); null si no lo dicen. */
  sistema: string | null;
  /** A dónde se trasladan: la sucursal registrada o el lugar que dijeron. `minutos` lo pone el servicio con la ruta. */
  traslado: { lugar: string; direccion: string | null; lat: number | null; lng: number | null; minutos: number | null } | null;
  /** Lo que falta de esta actividad (el servicio las junta para el chat). */
  preguntas: Array<Omit<Pregunta, 'indices'>>;
  razonTipo: string;
  resumen: string;
  titulo: string;
  textoResponsable: string | null;
  responsable: Referencia | null;
  responsableCandidatos: Referencia[];
  textoCliente: string | null;
  cliente: Referencia | null;
  clienteCandidatos: Referencia[];
  sucursal: Referencia | null;
  proyecto: Referencia | null;
  proyectoCandidatos: Referencia[];
  fechaInicio: string | null;
  /** Día, hora y último día tal como quedan (CDMX), para mostrarlos y corregirlos en la tarjeta. */
  agenda: Agenda;
  duracionMin: number | null;
  prioridad: 'Alta' | 'Media' | 'Baja';
  encargo: 'ejecucion' | 'despacho' | null;
  indicaciones: string | null;
  /**
   * De dónde salió el responsable: dicho tal cual, el más probable entre varios que se llaman igual
   * o sugerido porque nadie dijo quién. null si no hay (nombraron a alguien que no existe).
   */
  responsableOrigen: 'dicho' | 'probable' | 'sugerido' | null;
  /** Cliente que no está registrado y se da de alta al confirmar («Toks»); nada se crea antes. */
  clienteNuevo: string | null;
  /** Proyecto que no existe y se crea al confirmar; null si ya hay projectId o no aplica. */
  proyectoNuevo: string | null;
  /**
   * Cliente comercial (`ClienteFinal`, Operativo › Clientes) cuando lo dicho no es cliente de servicio ni proyecto:
   * la actividad se liga a él después de crearla (`POST activities/:id/ligar`, destino COMERCIAL).
   */
  clienteComercial: Referencia | null;
  /** Cliente final al que se le abre `proyectoNuevo` (no tenía cliente de operación todavía). */
  proyectoNuevoCliente: Referencia | null;
  /** Dónde queda: proyecto, cliente de servicio, cliente comercial o interna, con la frase para la tarjeta. */
  destino: DestinoPropuesta;
  /** El área de Nexara: Interna, Proyectos, Servicios o Comercial (Adam, 18-12-2026). */
  area: AreaNexara;
  destinoEtiqueta: string;
  /** El único tipo que le toca. La pantalla solo deja cambiar entre los tipos de su misma área (Adam, 27-12-2026). */
  tipoUnico: { clave: string; nombre: string; area: AreaClave; areaNombre: string; grupo: GrupoDeTipo | null };
  /** Quien asigna no puede dar de alta lo que falta: se lo pide a su superior con «Solicitar». null: no hace falta. */
  solicitud: SolicitudDeAlta | null;
  /**
   * Pregunta para quien escribió cuando la actividad es ambigua («curso» → «¿De qué es el curso…?»). Mientras la
   * tenga, la tarjeta no deja crearla: se responde y se vuelve a interpretar, o se escribe un título que se entienda.
   */
  duda: string | null;
  /** Campos de evidencia por elemento (Cámara 1 × ANTES/EN_PROGRESO/DESPUES, …). */
  camposEvidencia: { nombre: string; momentos: string[]; notas: string }[];
  /** Complejidad que leyó la IA (`comp`); viaja en el alta si está. */
  complejidad: Complejidad | null;
  /** Personas del catálogo que acompañan al responsable («con Juan y Pedro»). */
  ayudantes: { id: number; nombre: string }[];
  /** Checklist inferido del texto («lleva la escalera y el taladro»). */
  herramientas: { descripcion: string; cantidad: number }[];
  /** Cupo de personas del despacho, si lo dijeron. */
  cupo: number | null;
  /** Por qué se propuso a esa persona o ese cliente (también va en `avisos`): se lee en su renglón. */
  notaResponsable: string | null;
  notaCliente: string | null;
  /** dicha = la dijeron; estimada = la tabla de tiempos (la misma cuenta del alta). */
  duracionOrigen: 'dicha' | 'estimada';
  /** De qué se compone lo estimado («Servicio correctivo 2 h + Ida 30 min + Vuelta 30 min»). */
  duracionDetalle: string | null;
  /** Dijeron un plazo («para el viernes») y el trabajo cabe en un día. */
  cabeEnUnDia?: boolean;
  /**
   * Lo que no se pudo proponer y hay que completar en la tarjeta: el responsable, si nombraron a
   * alguien que no existe (no se le asigna a otra persona), o el proyecto si no hay ninguno.
   */
  faltantes: string[];
  avisos: string[];
  /** Nombres que el código corrigió («talks» → Grupo Tox), para decirlo en cada campo. */
  correcciones: Correccion[];
  /** Cuerpo para `POST /activities` (sin `responsableId` si aún no se eligió). */
  payload: Record<string, unknown>;
};

export type CatalogosNexara = {
  personas: PersonaAsignable[];
  clientes: ClienteNexara[];
  sucursales: SucursalNexara[];
  proyectos: ProyectoNexara[];
  /** Clientes comerciales (`ClienteFinal`) activos: levantamientos y cotizaciones de quien no es cliente de servicio. */
  clientesComerciales?: ClienteNexara[];
  /** Sucursales de los clientes de Servicios (pueden ser cientos): solo se usan las que se nombran (`tiendas-dichas.ts`). */
  tiendas?: SucursalNexara[];
  /**
   * Nombres propios ya escritos en actividades que no son clientes («Toks», «Sephora»), para
   * escribir igual lo que el dictado oyó distinto. Opcional: el eval y las pruebas no lo usan.
   */
  nombresUsados?: string[];
  /** Actividades recientes: quién hace qué, para proponer a la persona más probable. */
  actividades?: ActividadPasada[];
  /** Permisos aprobados de las próximas semanas: no se sugiere a quien falta ese día. */
  ausencias?: Ausencia[];
  /** Minutos ya asignados por persona y día: avisa si la jornada se pasa. */
  cargas?: CargaDia[];
};

const ref = (id: number, nombre: string): Referencia => ({ id, nombre });

function recortar(s: string | null | undefined, max: number): string | undefined {
  const t = (s || '').trim();
  return t ? t.slice(0, max) : undefined;
}

function horaLegible(iso: string | null, ahora: Date): string {
  if (!iso) return 'sin fecha';
  const d = new Date(iso);
  const dia = fechaLocalISO(d);
  const hoy = fechaLocalISO(ahora);
  const manana = fechaLocalISO(new Date(ahora.getTime() + 86_400_000));
  const hora = new Intl.DateTimeFormat('en-GB', { timeZone: ZONA_HORARIA, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
  const cuando =
    dia === hoy
      ? 'hoy'
      : dia === manana
        ? 'mañana'
        : new Intl.DateTimeFormat('es-MX', { timeZone: ZONA_HORARIA, weekday: 'long', day: 'numeric', month: 'short' }).format(d);
  return `${cuando} ${hora}`;
}

/**
 * Personas que también encajan con lo que la instrucción dijo de `elegida` (las palabras de su
 * nombre que aparecen en el texto). null si no hay empate o si se nombró por apodo («Beto»).
 */
export function mencionAmbigua(
  elegida: PersonaAsignable,
  personas: PersonaAsignable[],
  instruccion: string,
): PersonaAsignable[] | null {
  // También los apodos ya traducidos: «Toño» es tan ambiguo como «Antonio».
  const dichas = new Set([...palabrasUtiles(instruccion), ...palabrasDe(instruccion).map((d) => d.norm)]);
  const dichasDeElla = palabrasUtiles(elegida.nombre).filter((w) => dichas.has(w));
  if (!dichasDeElla.length) return null;
  const otras = personas.filter(
    (p) => p.id !== elegida.id && dichasDeElla.every((w) => palabrasUtiles(p.nombre).includes(w)),
  );
  return otras.length ? [elegida, ...otras] : null;
}

/** De quién es cada corrección de nombre que se muestra en la tarjeta. */
export type Correccion = {
  campo: 'responsable' | 'cliente' | 'sucursal' | 'proyecto' | 'lugar';
  /** Lo que se dijo o escribió («talks», «Chava»). */
  de: string;
  /** El nombre que quedó («Grupo Tox», «Salvador Ortiz Bravo»). */
  a: string;
  /** apodo («Chava» = Salvador) o parecido (mal oído o mal escrito). */
  como: 'apodo' | 'parecido';
};

/** Lo dicho de otra forma: primero cómo quedó en la instrucción y si no, lo que escribió la IA. */
function corregido(nombre: string, ...textos: Array<string | null | undefined>): Corregido | null {
  for (const t of textos) {
    const c = corregidoDe(nombre, t);
    if (c) return c;
  }
  return null;
}

/** Palabras de un dictado informal que la IA a veces deja tal cual; nunca llegan a la tarjeta. */
const PALABRAS_INFORMALES: Record<string, string> = {
  compu: 'computadora',
  compus: 'computadoras',
  lap: 'laptop',
  laps: 'laptops',
  cel: 'celular',
  impre: 'impresora',
  impres: 'impresoras',
  coti: 'cotización',
  cotis: 'cotizaciones',
  mante: 'mantenimiento',
  depa: 'departamento',
};

/** «Revisar la compu» → «Revisar la computadora» (respeta la mayúscula inicial). */
export function sinPalabrasInformales(texto: string): string {
  return texto.replace(/[\p{L}\p{N}]+/gu, (w) => {
    const bien = PALABRAS_INFORMALES[w.toLowerCase()];
    if (!bien) return w;
    return /^\p{Lu}/u.test(w) ? bien[0].toUpperCase() + bien.slice(1) : bien;
  });
}

/**
 * ¿La instrucción habla de cuánto tarda? La IA a veces saca una duración de otra cosa («6 nodos» →
 * 240 min): si no dijeron ninguna unidad de tiempo, los minutos los pone la tabla.
 */
export function dijeronDuracion(instruccion: string | undefined): boolean {
  if (instruccion === undefined) return true;
  return /\b(horas?|hrs?|h|minutos?|mins?|medio dia|todo el dia|dia completo|jornadas?|rato largo)\b/.test(normalizar(instruccion)) || /\bde (?:las? )?\d{1,2}(?::\d{2})? a (?:las? )?\d{1,2}\b/.test(numerosADigitos(instruccion)) || tiemposDichos(instruccion).length > 0;
}

/** Sitios propios que nunca son un cliente, aunque la IA los ponga como tal. */
const SITIOS_PROPIOS = /^(la |el |las |los |en |nuestra |nuestro )*(oficinas?|bodegas?|almacen|site|taller|recepcion|casa|aqui)$/;

/**
 * «Salvador y Erick» en una sola acción son dos actividades: el prompt lo pide y la IA a veces no lo
 * hace. Solo se separa si cada parte es alguien del catálogo («Ana y Luis Pérez» de verdad son dos).
 */
export function accionesPorPersona(acciones: AccionPlan[], personas: PersonaAsignable[]): AccionPlan[] {
  return acciones.flatMap((accion) => {
    const partes = (accion.responsable ?? '').split(/\s*(?:,|;|\by\b|\be\b)\s*/i).map((x) => x.trim()).filter(Boolean);
    if (partes.length < 2) return [accion];
    const todas = partes.every((parte) => {
      const b = buscar(parte, personas, (p) => p.nombre, 5, { aproximado: true });
      return b.elegido || b.empatados.length;
    });
    return todas ? partes.map((responsable) => ({ ...accion, responsable })) : [accion];
  });
}

/**
 * «Sephora» no es cliente, pero sus actividades se han hecho a nombre de Tekserve: el cliente con el
 * que la empresa ya trabajó ese nombre. Así no se da de alta un cliente que en realidad ya tiene.
 */
export function clienteDeHistorial(nombre: string | null, historial: ActividadPasada[], clientes: ClienteNexara[]): ClienteNexara | null {
  const palabras = palabrasUtiles(nombre ?? '').filter((w) => w.length >= 4 && !PALABRAS_GIRO.has(w));
  if (!palabras.length) return null;
  const veces = new Map<number, number>();
  for (const a of historial) {
    if (!a.clientId || !a.titulo) continue;
    const delTitulo = palabrasUtiles(a.titulo);
    if (palabras.every((w) => delTitulo.includes(w))) veces.set(a.clientId, (veces.get(a.clientId) ?? 0) + 1);
  }
  const genericos = /^a quien corresponda$/;
  const [mejor] = [...veces.entries()]
    .map(([id, n]) => ({ cliente: clientes.find((c) => c.id === id), n }))
    .filter((x) => x.cliente && !genericos.test(normalizar(x.cliente.name)))
    .sort((a, b) => b.n - a.n);
  return mejor?.cliente ?? null;
}

/** Lo que se le pasa a `construirPropuesta` además del catálogo. */
/** Lo que falta dar de alta y a quién le llega. */
export type SolicitudDeAlta = { clase: 'cliente' | 'proyecto'; nombre: string; area: AreaClave; a: Referencia };

export type ContextoPropuesta = {
  /** Quien escribe puede dar de alta clientes. Sin dato, sí. */
  puedeCrearCliente?: boolean;
  /** Quién da de alta en cada área, para quien no puede (versión 4: la pantalla trae «Solicitar»). */
  darDeAlta?: Partial<Record<AreaClave, Referencia | null>>;
  /** La pantalla pinta las preguntas como módulos (versión 3): también se pregunta sistema, cantidad, falla y cuándo. */
  modulos?: boolean;
  /** Quien escribe puede abrir proyectos (`projects/alta-rapida-access.ts`). Sin dato, sí. */
  puedeAbrirProyecto?: boolean;
  /** La pantalla sabe enseñar «proyecto nuevo» (versión 4). En `false` va como tarea de Proyectos y lo abre el alta. */
  pantallaAbreProyectos?: boolean;
  creadoPorId: number;
  ahora: Date;
  instruccion?: string;
  /** Mediana real de cada tipo («tarea:Instalación» → minutos), para lo que la tabla no mide. */
  medianas?: Map<string, number>;
  /** Quién se eligió ya para un nombre ambiguo: en una misma instrucción «Antonio» es la misma persona. */
  elegidas?: Map<string, PersonaAsignable>;
  /** Lo que puede asignar quien escribe (`tiposQueCrea`); sin dato, todo. */
  tiposPermitidos?: readonly TipoActividad[];
  /** Largo máximo del tramo de cable o tubería de la empresa (Parámetros › Evidencias); sin dato, 30 m. */
  tramoMaxM?: number;
  /** Los mensajes de la persona, uno por uno; sin dato, la instrucción es el único. */
  mensajes?: readonly string[];
  /** Quien escribe, si puede llevar actividades propias: recibe las que dijo suyas. No se sugiere para lo demás. */
  yo?: PersonaAsignable | null;
  /** Todo el pedido es un solo trabajo: la sucursal que dijeron es la suya aunque la IA no la repita. */
  unSoloTrabajo?: boolean;
};

/** Horas de trabajo de la persona en un día, sin la comida (la cuadrilla 8, la oficina 7): lo mismo que acepta el alta. */
export function jornadaNetaDe(p: { horaEntrada?: string | null; horaSalida?: string | null } | null | undefined): number {
  const a = aHora(p?.horaEntrada);
  const b = aHora(p?.horaSalida);
  const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
  return a && b && min(b) - min(a) >= 240 ? Math.min(TOPE_MINUTOS, min(b) - min(a) - 60) : MINUTOS_JORNADA_NETOS;
}

/**
 * Trabajos que se le hacen a un cliente: si nombran a uno que no está registrado, no es interno (Adam, 27-12-2026). Comprar, un
 * trámite o recoger algo sí nombran lugares que no son clientes.
 */
const PARA_UN_CLIENTE: ReadonlySet<TrabajoLeido> = new Set(['correctivo', 'emergencia', 'preventivo', 'soporte', 'pruebas', 'cotizacion', 'capacitacion', 'junta', 'cierre', 'retiro', 'visita']);

/** ¿Ya contestaron de qué tipo es un cliente que no está registrado? («es de proyecto», «es cliente de servicio»). */
function sectorDicho(texto: string): SectorCliente | null {
  const m = /\b(?:es|cliente|son)\s+(?:un\s+)?(?:cliente\s+)?(?:de\s+)?(proyectos?|servicios?|comercial)\b/.exec(llano(texto));
  return !m ? null : m[1]!.startsWith('proy') ? 'PROYECTO' : m[1]!.startsWith('serv') ? 'CORPORATIVO' : 'COMERCIAL';
}

/** El único de la lista cuyo nombre se dijo: todas sus palabras, o dos o más que lo distingan de los demás. */
function nombradoEn<T>(textos: readonly string[], items: readonly T[], nombreDe: (t: T) => string, menos = '', respuestas = 0): T | null {
  const quitar = new Set(palabrasUtiles(menos));
  const veces = new Map<string, number>();
  for (const x of items) for (const w of new Set(palabrasUtiles(nombreDe(x)))) veces.set(w, (veces.get(w) ?? 0) + 1);
  const orden = textos.map((texto, i) => ({ texto, contesta: i >= textos.length - respuestas })).reverse();
  for (const { texto, contesta } of orden) {
    const dichas = new Set(palabrasUtiles(texto));
    const puntos = items
      .map((item) => {
        const suyas = palabrasUtiles(nombreDe(item)).filter((w) => !quitar.has(w));
        const n = suyas.filter((w) => dichas.has(w)).length;
        // Contestando («en Centro», «el de ciencias») basta la palabra que solo tiene ese.
        const unica = contesta && suyas.some((w) => w.length >= 4 && dichas.has(w) && veces.get(w) === 1);
        return { item, n, vale: n > 0 && (n === suyas.length || n >= 2 || unica) };
      })
      .filter((x) => x.vale)
      .sort((a, b) => b.n - a.n);
    if (puntos.length && (puntos.length === 1 || puntos[0]!.n > puntos[1]!.n)) return puntos[0]!.item;
  }
  return null;
}

/** El día laborable número `n` contando desde `dia`. */
function diaLaborable(dia: string, n: number): string {
  const hasta = new Date(`${dia}T12:00:00Z`);
  hasta.setUTCDate(hasta.getUTCDate() + n * 2 + 4);
  return fechasLaborablesEnRango(dia, hasta.toISOString().slice(0, 10))[n - 1] ?? dia;
}

/** Todas las propuestas de una instrucción (el servicio y el eval mandan exactamente lo mismo). */
export function construirPropuestas(acciones: AccionPlan[], catalogos: CatalogosNexara, contexto: ContextoPropuesta): PropuestaActividad[] {
  const elegidas = new Map<string, PersonaAsignable>();
  const mensajes = contexto.mensajes?.length ? contexto.mensajes : contexto.instruccion ? [contexto.instruccion] : [];
  const yo = contexto.yo ?? null;
  const sueltas = accionesPorPersona(yo ? conQuienEscribe(acciones, yo, catalogos.personas, mensajes) : acciones, catalogos.personas).slice(0, 10);
  const todos = yo && sueltas.some((a) => a.deQuienEscribe) ? [...catalogos.personas, yo] : catalogos.personas;
  const personaDe = (a: AccionPlan) => (a.deQuienEscribe ? yo : a.responsable ? buscar(a.responsable, catalogos.personas, (p) => p.nombre, 5, { aproximado: true }).elegido : null);
  const conActividad = sueltas.map((a) => personaDe(a)?.id).filter((x): x is number => x != null);
  // El mismo trabajo sale igual para todos: mismo tipo, título y tiempo (Adam, 21-12-2026).
  const grupos = agruparMismoTrabajo(sueltas, todos, mensajes);
  const listas = new Map<AccionPlan, AccionPlan>();
  for (const g of grupos) {
    const otros = sueltas.filter((a) => !g.includes(a));
    const dicho = mensajes.map((m) => tramoDelGrupo(m, g, otros, todos)).filter((x): x is string => Boolean(x));
    const recibe = g.map((a) => personaDe(a)?.recibe).filter((x): x is readonly TipoActividad[] => Boolean(x));
    const comun = recibe.length ? TIPOS_ACTIVIDAD.filter((t) => recibe.every((r) => r.includes(t))) : null;
    const porPersona = esPorPersona(dicho.join(' '));
    const deOtros = deOtrasActividades(g, otros, mensajes);
    // «Arregla la puerta, una hora, y luego configura las lectoras»: esa hora es de la otra actividad.
    const suyas = new Set(g.map((a) => personaDe(a)?.id));
    const tiempoDeOtra = g.every((a) => !a.duracionMin) && otros.some((a) => a.duracionMin && suyas.has(personaDe(a)?.id));
    igualar(g).forEach((a, i) => {
      listas.set(g[i]!, { ...a, grupo: { i, de: porPersona ? 1 : g.length, recibe: comun, dicho, conActividad, deOtros, tiempoDeOtra } });
    });
  }
  const base = unSoloProyectoPorCliente(sueltas.map((a) => plazoEnUnDia(construirPropuesta(listas.get(a)!, catalogos, { ...contexto, elegidas, unSoloTrabajo: grupos.length === 1 }))));
  // Varios días → N actividades de un día (cantidad/tiempo por día), no un periodo multi-día.
  // Sin recorte: cortar aquí perdería días de trabajo sin avisar.
  return expandirPropuestasMultiDia(base);
}

/** «Para el viernes» y cabe en un día: una actividad, con su plazo escrito; no una por cada día hasta el viernes. */
function plazoEnUnDia(p: PropuestaActividad): PropuestaActividad {
  if (!p.cabeEnUnDia || !p.agenda.hasta) return p;
  const nota = `Entregar a más tardar el ${diaLargo(p.agenda.hasta)}.`;
  const indicaciones = p.indicaciones?.includes('a más tardar') ? p.indicaciones : [nota, p.indicaciones].filter(Boolean).join(' ');
  return { ...p, agenda: { ...p.agenda, hasta: null }, indicaciones, payload: { ...p.payload, indicaciones } };
}

const avisoDeProyectoNuevo = (nombre: string, puedeAbrirlo = true) => `Queda en Proyectos: «${nombre}» no existe todavía y ${puedeAbrirlo ? 'se crea al confirmar' : 'lo crea tu superior al autorizarlo'}. Si ya lo tienes con otro nombre, elígelo.`;

/** Lo que se contestó en «¿Es solo suministro o lleva instalación?» y, sin respuesta, lo que dice el título. */
function llevaObra(titulo: string, mensajes: readonly string[]): boolean {
  const dicho = contestado('alcance', titulo, mensajes);
  return dicho === undefined ? llevaTrabajoEnSitio(titulo) : !/^solo suministro/.test(llano(dicho));
}

/** «Instalar cámaras en guardería» de Guardería Tlaxcala → «Instalar cámaras — Guardería Tlaxcala». */
export function nombreDeProyectoNuevo(titulo: string, cliente: string): string {
  if (titulo.includes(cliente)) return titulo.slice(0, 200);
  const delCliente = new Set(llano(cliente).split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  const m = /^(.{6,}?)\s+(?:en|de|para|a)\s+(?:(?:la|el|los|las)\s+)?(\S+(?:\s+\S+){0,4})$/iu.exec(titulo.trim());
  const cola = m ? llano(m[2]!).split(/[^\p{L}\p{N}]+/u).filter(Boolean) : [];
  const corto = cola.length && cola.every((w) => delCliente.has(w)) ? m![1]! : titulo.trim();
  return `${corto}${/\sen\s/i.test(corto) ? ' · ' : ' en '}${cliente}`.slice(0, 200);
}

/** Varios trabajos para el mismo cliente en un solo pedido van en un solo proyecto nuevo, no en uno por actividad. */
function unSoloProyectoPorCliente(propuestas: PropuestaActividad[]): PropuestaActividad[] {
  const nombres = new Map<string, string>();
  return propuestas.map((p) => {
    if (!p.proyectoNuevo) return p;
    const de = p.cliente ? `c${p.cliente.id}` : p.proyectoNuevoCliente ? `f${p.proyectoNuevoCliente.id}` : p.clienteNuevo ? `n${llano(p.clienteNuevo)}` : null;
    if (!de) return p;
    const primero = nombres.get(de);
    if (!primero) nombres.set(de, p.proyectoNuevo);
    if (!primero || primero === p.proyectoNuevo) return p;
    return {
      ...p,
      proyectoNuevo: primero,
      destinoEtiqueta: p.destinoEtiqueta.replace(p.proyectoNuevo, primero),
      avisos: p.avisos.map((a) => (a.startsWith('Queda en Proyectos: «') ? a.replace(p.proyectoNuevo!, primero) : a)),
      payload: p.payload.proyectoNuevo ? { ...p.payload, proyectoNuevo: primero } : p.payload,
    };
  });
}

/** Pintura, limpieza y albañilería: no son de ningún sistema ni se cuentan por equipos. */
const OBRA_CIVIL = /\b(pint\w*|limpi\w*|acomod\w*|muros?|tablaroca|resan\w*|excav\w*|acarreo|escombro|albanil\w*|obra civil|techos?|pisos?|plafon(es)?)\b/;
const DICE_LA_FALLA = /\b(no (graba\w*|funciona\w*|abren?|prenden?|encienden?|jalan?|sirven?)|dana\w*|caid[ao]s?|se cayo|borros\w*|sin (senal|imagen|audio|internet|red))\b/;
const UNIDAD_DE_SISTEMA: Record<string, string> = {
  'Cámaras (CCTV)': 'cámaras',
  'Control de acceso': 'lectores',
  'Red y cableado': 'nodos',
  'Detección de incendio': 'sensores',
  'Audio y voceo': 'bocinas',
};

/** Las preguntas de todas las propuestas, juntas y sin repetir, para contestarlas en el chat. */
export function preguntasDe(propuestas: readonly PropuestaActividad[]): Pregunta[] {
  return juntarPreguntas(propuestas.map((p) => p.preguntas ?? []));
}

/** Convierte una acción del plan en una propuesta lista para confirmar. */
export function construirPropuesta(accion: AccionPlan, catalogos: CatalogosNexara, contexto: ContextoPropuesta): PropuestaActividad {
  let tipo: TipoActividad = (TIPOS_ACTIVIDAD as readonly string[]).includes(accion.tipo) ? accion.tipo : 'tarea';
  /** Subtipo de la tarea o tipo del servicio; cambia si el tipo tiene que pasar a tarea. */
  let subtipo: string | null = accion.subtipo ?? (tipo === 'servicio' ? accion.tipoServicio : accion.subtipoTarea) ?? null;
  const pasarATarea = () => {
    const equivalente = subtipoEquivalente(tipo, subtipo, accion.titulo);
    // «Terminar el cableado» no es un correctivo aunque llegara como servicio correctivo.
    subtipo = tipoDelTitulo({ coreKind: 'tarea', ticketTypeCustom: equivalente, titulo: accion.titulo })?.ticketTypeCustom ?? equivalente;
    tipo = 'tarea';
  };
  // «Neto 611» es una sucursal de Venteks: el cliente y el lugar salen del padrón, no de lo que escribió la IA.
  const mensajesDelPedido = contexto.mensajes ?? (contexto.instruccion ? [contexto.instruccion] : []);
  const enTienda = tiendaDeAccion(accion, leerTiendas(mensajesDelPedido, catalogos.tiendas), Boolean(contexto.unSoloTrabajo));
  const fueraDeTienda = Boolean(enTienda?.fuera) || dijeronQueNoEsTienda(mensajesDelPedido.slice(1));
  if (enTienda) accion = { ...accion, cliente: enTienda.dueno.name, sitio: enTienda.fuera || (fueraDeTienda && !nombraAlDueno(accion.sitio, enTienda.dueno.name)) ? accion.sitio : null };
  const avisos: string[] = [];
  const preguntas: Array<Omit<Pregunta, 'indices'>> = [];
  const dichoAqui = accion.grupo?.dicho ?? (contexto.instruccion ? [contexto.instruccion] : []);
  const faltantes: string[] = [];
  const correcciones: Correccion[] = [];
  /** Palabras mal oídas → bien, para el título, las indicaciones y el lugar. */
  const pares: Corregido['pares'] = [];
  const anotar = (campo: Correccion['campo'], nombre: string, c: Corregido | null) => {
    if (!c) return;
    correcciones.push({ campo, de: c.de, a: nombre, como: c.como });
    pares.push(...c.pares);
  };
  const aproximado = { aproximado: true } as const;
  const historial = catalogos.actividades ?? [];
  // «Bodega» o «la oficina» no son un cliente aunque exista uno mal capturado que se llame así.
  const paraCliente = (texto: string | null) => (texto && !soloGiro(texto) && !SITIOS_PROPIOS.test(normalizar(texto)) ? texto : null);
  const clientesReales = catalogos.clientes.filter((c) => !soloGiro(c.name));

  // Cliente / sucursal: «Tox» puede ser el cliente o una de sus sucursales. Un sitio que no
  // se mencionó (la IA lo sacó del catálogo) no se usa.
  const sitio = lugarDicho(accion.sitio, contexto.instruccion) ? accion.sitio : null;
  const textoClienteDicho = paraCliente(accion.cliente);
  const textoCliente = textoClienteDicho || sitio;
  let cliente: Referencia | null = null;
  let sucursal: SucursalNexara | null = null;
  let clienteCandidatos: Referencia[] = [];
  const porCliente = elegirCliente(textoClienteDicho, clientesReales);
  if (porCliente.elegido) cliente = ref(porCliente.elegido.id, porCliente.elegido.name);
  // «Bodegas Luna Atlixco» puede llegar solo como sitio: el cliente también se busca ahí.
  if (!cliente && paraCliente(sitio)) {
    const porSitio = elegirCliente(sitio, clientesReales);
    if (porSitio.elegido) cliente = ref(porSitio.elegido.id, porSitio.elegido.name);
  }
  // La IA copió lo mal oído («Talk») y la instrucción sí nombra a un cliente («talks» =
  // Grupo Tox): con eso basta una letra de diferencia.
  if (!cliente && textoCliente && contexto.instruccion) {
    const mencionados = catalogoRelevante(contexto.instruccion, catalogos).clientes;
    const porMencion = elegirCliente(paraCliente(textoCliente), mencionados, 'holgada');
    if (porMencion.elegido) cliente = ref(porMencion.elegido.id, porMencion.elegido.name);
  }
  let notaCliente: string | null = null;
  // No está en el catálogo, pero sus actividades anteriores van a nombre de otro cliente.
  const nombreDicho = textoClienteDicho || paraCliente(sitio);
  if (!cliente && !porCliente.empatados.length && nombreDicho) {
    const delHistorial = clienteDeHistorial(nombreDicho, historial, clientesReales);
    if (delHistorial) {
      cliente = ref(delHistorial.id, delHistorial.name);
      notaCliente = `«${nombreDicho}» no es un cliente registrado; sus actividades anteriores van con ${delHistorial.name}: propongo ese cliente.`;
      avisos.push(notaCliente);
    }
  }
  // Dos clientes igual de parecidos: el que más ha trabajado la empresa, y se dice cuáles eran.
  if (!cliente && porCliente.empatados.length > 1) {
    const usos = (id: number) => historial.filter((a) => a.clientId === id).length;
    const [mejor] = [...porCliente.empatados].sort((a, b) => usos(b.id) - usos(a.id));
    cliente = ref(mejor.id, mejor.name);
    clienteCandidatos = porCliente.empatados.slice(0, 5).map((c) => ref(c.id, c.name));
    notaCliente = `«${textoCliente}» puede ser ${clienteCandidatos.slice(0, 3).map((c) => c.nombre).join(' o ')}: propongo ${cliente.nombre}. Cámbialo si era otro.`;
    avisos.push(notaCliente);
  }
  const sucursalesDelCliente = cliente
    ? catalogos.sucursales.filter((s) => s.clientId === cliente!.id)
    : catalogos.sucursales;
  const consultaSucursal = sitio || (cliente ? null : textoClienteDicho);
  const porSucursal = buscar(
    cliente ? sinPalabrasDe(consultaSucursal, cliente.nombre) : consultaSucursal,
    sucursalesDelCliente,
    (s) => s.name,
    5,
    aproximado,
  );
  if (porSucursal.elegido) {
    sucursal = porSucursal.elegido;
    if (!cliente) cliente = ref(sucursal.clientId, sucursal.clientName);
  }
  if (cliente) {
    if (!clienteCandidatos.length) anotar('cliente', cliente.nombre, corregido(cliente.nombre, contexto.instruccion, accion.cliente, sitio));
    // «Nivel Diez» es N10 para el comparador sin parecerse letra por letra: se dice qué se cambió.
    if (porCliente.porComparador && textoClienteDicho && !correcciones.some((c) => c.campo === 'cliente') && !mismoNombreDeCliente(textoClienteDicho, cliente.nombre)) {
      correcciones.push({ campo: 'cliente', de: textoClienteDicho, a: cliente.nombre, como: 'parecido' });
    }
  } else {
    const vistos = new Set<number>();
    for (const c of porCliente.candidatos) {
      if (!vistos.has(c.id)) clienteCandidatos.push(ref(c.id, c.name));
      vistos.add(c.id);
    }
    for (const s of porSucursal.candidatos) {
      if (!vistos.has(s.clientId)) clienteCandidatos.push(ref(s.clientId, s.clientName));
      vistos.add(s.clientId);
    }
    clienteCandidatos = /\b(es|cliente) nuevo\b|\bes un cliente nuevo\b/.test(llano(dichoAqui.slice(1).join(' '))) ? [] : clienteCandidatos.slice(0, 5);
  }
  // Contabilidad de Nexara: aunque nombre a un cliente, es de Operativo y no lleva cliente.
  const contable = esContabilidad(accion.titulo);
  const replicas = dichoAqui.slice(1);
  if (contable) {
    if (cliente) avisos.push(`Es contabilidad de Nexara: queda en Operativo, sin ligarla a ${cliente.nombre}.`);
    cliente = null;
    sucursal = null;
    clienteCandidatos = [];
  }
  // Contestaron de qué proyecto es («¿De qué proyecto vienen?») y no había cliente: es el de ese proyecto.
  if (!cliente && !contable && replicas.length && !textoClienteDicho) {
    const contestaron = nombradoEn(replicas, catalogos.proyectos, (p) => p.title, '', replicas.length);
    if (contestaron) cliente = ref(contestaron.clientId, contestaron.clientName);
  }
  // «Guardería» → ¿es Guardería Tlaxcala, otro o uno nuevo?
  const nuevoContestado = dijeronClienteNuevo(replicas);
  const otroContestado = dijeronOtroCliente(replicas);
  const aMedias = (nombre: string) => Boolean(nombreDicho) && dichoAMedias(nombreDicho, nombre) && !nombreCompletoDicho(dichoAqui, nombre);
  let confirmar: { nombre: string; obligatoria: boolean } | null = null;
  let cualCliente: string[] | null = null;
  if (cliente && !contable && aMedias(cliente.nombre)) {
    const { id, nombre } = cliente;
    if (nuevoContestado || otroContestado) {
      cliente = null;
      sucursal = null;
      clienteCandidatos = [];
      if (!nuevoContestado) cualCliente = porCliente.candidatos.filter((c) => c.id !== id).map((c) => c.name);
    } else confirmar = { nombre, obligatoria: !historial.some((a) => a.clientId === id) };
  }
  // La IA no puso la sucursal y sí la nombraron.
  const suyas = cliente ? catalogos.sucursales.filter((s) => s.clientId === cliente!.id) : [];
  const respuestas = Math.max(0, dichoAqui.length - 1);
  if (!sucursal && cliente) sucursal = nombradoEn(dichoAqui, suyas, (s) => s.name, cliente.nombre, respuestas);
  if (enTienda && !fueraDeTienda && cliente?.id === enTienda.dueno.id) sucursal = enTienda.elegida ?? null;
  if (sucursal) anotar('sucursal', sucursal.name, corregido(sucursal.name, sitio));

  // El tipo sale del cliente registrado y del trabajo, igual para todos los que hacen lo mismo. Lo que leyó la IA solo
  // cuenta si el cliente no está registrado o no tiene tipo.
  const proyectosDelCliente = cliente ? catalogos.proyectos.filter((p) => p.clientId === cliente!.id) : [];
  const puedenTodos = accion.grupo?.recibe && contexto.tiposPermitidos
    ? accion.grupo.recibe.filter((t) => contexto.tiposPermitidos!.includes(t))
    : (accion.grupo?.recibe ?? contexto.tiposPermitidos ?? null);
  // Un cliente comercial al que le van a instalar algo ya es de proyecto (Adam, 27-12-2026: «sigue dejándote elegir»): en
  // lugar de mandar a la persona a Proyectos, el proyecto se propone aquí y se abre al confirmar.
  const seccionDicha = !cliente && !contable && (textoClienteDicho || paraCliente(sitio)) ? sectorDicho(replicas.join(' ')) : null;
  let comercialDicho = !cliente && !contable && !seccionDicha && !cualCliente && !nuevoContestado && nombreDicho
    ? elegirCliente(nombreDicho, (catalogos.clientesComerciales ?? []).filter((c) => !soloGiro(c.name))).elegido
    : null;
  if (comercialDicho && aMedias(comercialDicho.name)) {
    if (otroContestado) {
      cualCliente = (catalogos.clientesComerciales ?? []).filter((c) => c.id !== comercialDicho!.id && dichoAMedias(nombreDicho, c.name) && palabrasUtiles(nombreDicho!).some((w) => palabrasUtiles(c.name).includes(w))).map((c) => c.name);
      comercialDicho = null;
    } else confirmar = { nombre: comercialDicho.name, obligatoria: true };
  }
  // Lo tienen con otro nombre y todavía no dicen cuál.
  if (otroContestado && !nuevoContestado && !cliente && !contable && !comercialDicho && !cualCliente && textoClienteDicho && !clienteCandidatos.length) cualCliente = [];
  // Un cliente que no está registrado: lo normal es Proyectos (Adam, 27-12-2026: «casi siempre mándalos a proyectos»). Una
  // licitación es de Comercial y lo que dijeron que es servicio, de Servicios.
  const trabajoDelTitulo = trabajoLeido({ titulo: accion.titulo, subtipo, tipo });
  const nuevoDicho: SectorCliente | null =
    seccionDicha ??
    (cliente || comercialDicho || cualCliente || contable || clienteCandidatos.length || !textoClienteDicho
      ? null
      : esLicitacion(accion.titulo)
        ? 'COMERCIAL'
        : ladoDicho(dichoAqui.join(' ')) === 'servicios'
          ? 'CORPORATIVO'
          : tipo === 'servicio' || tipo === 'proyecto' || tipo === 'obra' || esDeObra(trabajoDelTitulo, accion.titulo) || (!dijeronInterno(replicas) && (nuevoContestado || PARA_UN_CLIENTE.has(trabajoDelTitulo)))
            ? 'PROYECTO'
            : null);
  const sectoresDelCliente = nuevoDicho ? [nuevoDicho] : cliente ? catalogos.clientes.find((c) => c.id === cliente!.id)?.sectores : null;
  // Quien no puede abrirlo se lo pide a su superior: la propuesta es la misma.
  const proponeProyecto = contexto.puedeAbrirProyecto !== false || Boolean(contexto.darDeAlta);
  const soloComercial = Boolean(comercialDicho) || Boolean(cliente && sectoresDelCliente?.length && sectoresDelCliente.every((x) => x === 'COMERCIAL') && !proyectosDelCliente.length);
  const comercialDeObra =
    soloComercial && proponeProyecto && !dudaDeActividad({ titulo: accion.titulo, indicaciones: accion.indicaciones, tipo, conDestino: true, instruccion: contexto.instruccion, nombres: [cliente?.nombre, comercialDicho?.name, accion.cliente, accion.sitio] }) &&
    trabajoLeido({ titulo: accion.titulo, subtipo, tipo }) !== 'traslado' &&
    llevaObra(accion.titulo, contexto.mensajes ?? dichoAqui);
  const sectores = comercialDeObra ? ['PROYECTO'] : sectoresDelCliente;
  const tipoCon = (recibe: readonly TipoActividad[] | null) =>
    sectores
      ? tipoPorCliente({
          sectores,
          tieneProyecto: proyectosDelCliente.length > 0,
          titulo: accion.titulo,
          tipoIa: tipo,
          subtipoIa: subtipo,
          texto: dichoAqui.join(' '),
          recibe,
        })
      : null;
  let resuelto: TipoResuelto | null = tipoCon(puedenTodos);
  // Las apps de antes no saben abrir un proyecto: con «Proyecto» y sin uno que elegir la tarjeta quedaba trabada. Va como
  // tarea de Proyectos y el alta abre el proyecto (`propuesta-al-crear.service.ts`). Igual si quien asigna no puede abrirlos.
  // «Es un proyecto nuevo», aunque el cliente ya tenga otros.
  const pideNuevo = dijeronProyectoNuevo(replicas) || Boolean(nombreDeProyectoDicho(replicas));
  const sinProyectoQueElegir = Boolean(cliente || comercialDeObra || nuevoDicho === 'PROYECTO') && (!proyectosDelCliente.length || pideNuevo);
  if (resuelto && (resuelto.tipo === 'proyecto' || resuelto.tipo === 'obra') && sinProyectoQueElegir && (contexto.pantallaAbreProyectos === false || !proponeProyecto)) {
    resuelto = tipoCon(['tarea']);
  }
  const vaConProyectoNuevo = sinProyectoQueElegir && proponeProyecto && (comercialDeObra || resuelto?.catalogo.coreKind === 'proyecto' || resuelto?.catalogo.coreKind === 'obra');
  if (resuelto) {
    tipo = resuelto.tipo;
    subtipo = resuelto.subtipo;
    // El cliente solo tiene una sucursal registrada y el trabajo es en sitio: van a esa, y se dice.
    if (!sucursal && !sitio && suyas.length === 1 && resuelto.catalogo.lugar === 'campo') {
      sucursal = suyas[0]!;
      avisos.push(`Sucursal «${sucursal.name}»: es la única registrada de ${cliente!.nombre}. Cámbiala si es otro lugar.`);
    }
  } else if (contexto.tiposPermitidos && !contexto.tiposPermitidos.includes(tipo)) {
    avisos.push(`No puedes asignar ${ETIQUETA_TIPO[tipo].toLowerCase()}: quedó como tarea.`);
    pasarATarea();
  }

  // Un servicio solo es de un cliente que está en Servicios; con otro, el alta lo rechaza (Adam, 22-12-2026).
  if (tipo === 'servicio' && cliente && sectores && !(sectores as readonly string[]).includes('CORPORATIVO')) {
    pasarATarea();
    avisos.push(`${cliente.nombre} no está en Servicios: quedó como tarea de ${(sectores as readonly string[]).includes('PROYECTO') ? 'Proyectos' : 'Comercial'}.`);
  }

  // Proyecto (obra / proyecto): el del cliente si es uno solo, o por nombre.
  let proyecto: Referencia | null = null;
  let proyectoCandidatos: Referencia[] = [];
  if (tipo === 'obra' || tipo === 'proyecto') {
    const delCliente = cliente && !pideNuevo ? catalogos.proyectos.filter((p) => p.clientId === cliente!.id) : [];
    // Con el cliente ya reconocido, los proyectos de otros que se le parecen no son candidatos.
    const porNombre = buscar(accion.cliente || sitio || accion.titulo, comercialDeObra || pideNuevo || nuevoDicho ? [] : catalogos.proyectos, (p) => `${p.title} ${p.clientName}`, 5, aproximado);
    if (delCliente.length === 1) proyecto = ref(delCliente[0].id, delCliente[0].title);
    else if (delCliente.length > 1) {
      // Varios proyectos del cliente: el que nombran; si no, el último en que se trabajó con ese cliente
      // (medido 13-12-2026 en 31 actividades reales: acierta 28 de 29 con historial). Se puede cambiar en la tarjeta.
      const nombrado =
        nombradoEn([accion.titulo, ...dichoAqui], delCliente, (p) => p.title, cliente!.nombre, respuestas) ??
        (porNombre.elegido && delCliente.some((p) => p.id === porNombre.elegido!.id) ? porNombre.elegido : null);
      const ultimoId = nombrado ? null : (catalogos.actividades ?? []).find((a) => a.clientId === cliente!.id && a.projectId && delCliente.some((p) => p.id === a.projectId))?.projectId;
      const elegido = nombrado ?? delCliente.find((p) => p.id === ultimoId) ?? null;
      if (elegido) {
        proyecto = ref(elegido.id, elegido.title);
        proyectoCandidatos = delCliente.slice(0, 5).map((p) => ref(p.id, p.title));
        if (!nombrado) avisos.push(`Proyecto «${elegido.title}»: el último en que se trabajó con este cliente. Cámbialo si es otro.`);
      }
    } else if (!cliente && porNombre.elegido) {
      proyecto = ref(porNombre.elegido.id, porNombre.elegido.title);
      cliente = ref(porNombre.elegido.clientId, porNombre.elegido.clientName);
    }
    if (!proyecto) {
      proyectoCandidatos = (delCliente.length ? delCliente : porNombre.candidatos).slice(0, 5).map((p) => ref(p.id, p.title));
      // Sin proyecto activo: si hay cliente (o nombre para clienteNuevo) se propone proyectoNuevo; si no, tarea.
      if (proyectoCandidatos.length) faltantes.push('proyecto');
      else if (!(cliente || nombreDicho)) {
        pasarATarea();
        avisos.push('No encontré un proyecto activo para esto: quedó como tarea.');
      }
    }
  }

  // «Mudar los escritorios», «ir al SAT»: sin cliente, son de operación aunque la IA las lea como administrativas.
  if (!resuelto && !cliente && !textoClienteDicho && tipo === 'administrativa' && (subtipo === 'Trámite' || subtipo === 'Compra de material')) tipo = 'tarea';
  // «Cotización de IPADE» va dentro del proyecto de IPADE (Adam, 18-12-2026): en comercial, administrativa o tarea
  // de un cliente con proyectos activos se propone el que nombran o el último en que se trabajó. No es obligatorio.
  // Una llamada o una visita comercial no van ligadas a un proyecto: el alta las rechaza.
  const sinLigar = Boolean(resuelto?.tipoClave.startsWith('comercial.') && resuelto.trabajo !== 'cotizacion');
  if (!proyecto && cliente && !sinLigar && !pideNuevo && !resuelto?.tipoClave.startsWith('servicios.') && (tipo === 'comercial' || tipo === 'administrativa' || tipo === 'tarea')) {
    const delCliente = catalogos.proyectos.filter((p) => p.clientId === cliente!.id);
    if (delCliente.length) {
      const porNombre = buscar(accion.titulo, delCliente, (p) => p.title, 5, aproximado);
      const ultimoId = (catalogos.actividades ?? []).find((a) => a.clientId === cliente!.id && a.projectId && delCliente.some((p) => p.id === a.projectId))?.projectId;
      const elegido = nombradoEn([accion.titulo, ...dichoAqui], delCliente, (p) => p.title, cliente.nombre, respuestas) ?? porNombre.elegido ?? (delCliente.length === 1 ? delCliente[0] : delCliente.find((p) => p.id === ultimoId)) ?? null;
      proyectoCandidatos = delCliente.slice(0, 5).map((p) => ref(p.id, p.title));
      if (elegido) {
        proyecto = ref(elegido.id, elegido.title);
        avisos.push(`Va dentro del proyecto «${elegido.title}» de ${cliente.nombre}. Quítalo o cámbialo si no es de ese proyecto.`);
        // La cotización de un proyecto es del área de proyectos, aunque el cliente esté como comercial.
        if (resuelto?.tipoClave === 'comercial.cotizacion') resuelto = { ...resuelto, tipoClave: 'proyectos.cotizacion', catalogo: tipoPorClave('proyectos.cotizacion')!, etiqueta: 'Proyectos · Cotización' };
      }
    }
  }

  // Un servicio es en el sitio de un cliente: sin nadie a quien nombrar («la compu de recepción»)
  // o en un sitio propio («la oficina») es una tarea.
  if (tipo === 'servicio' && !cliente && !nombreDicho) pasarATarea();

  // Persona. Lo mal oído («Jair» por Yahir) se empata en código y se dice. Si lo dicho encaja con
  // varias («Antonio» con dos Antonio), o si nadie dijo quién, se propone a la más probable para
  // este trabajo y se dice por qué. Si nombraron a alguien que no existe no se le da a otra persona.
  // «Yo» es solo quien escribe, aunque otra persona se llame igual.
  const personas = accion.deQuienEscribe && contexto.yo ? [contexto.yo] : catalogos.personas;
  const persona = buscar(accion.responsable, personas, (p) => p.nombre, 5, aproximado);
  const trabajo = () => ({ tipo, subtipo, clienteId: cliente?.id ?? null });
  let notaResponsable: string | null = null;
  let elegida: PersonaAsignable | null = persona.elegido;
  let responsableOrigen: PropuestaActividad['responsableOrigen'] = elegida ? 'dicho' : null;
  let candidatosPersona = persona.candidatos;
  const empatadas = elegida && contexto.instruccion ? mencionAmbigua(elegida, personas, contexto.instruccion) : persona.empatados.length > 1 ? persona.empatados : null;
  if (empatadas) {
    const dichas = palabrasDe(contexto.instruccion ?? accion.responsable).map((d) => d.norm);
    const orden = ordenarPorProbabilidad(empatadas, trabajo(), historial, dichas);
    // En una misma instrucción el mismo nombre es la misma persona, aunque el otro trabajo le encaje a otra.
    const clave = empatadas.map((p) => p.id).sort((a, b) => a - b).join(',');
    const ya = contexto.elegidas?.get(clave);
    const mejor = orden.find((x) => x.persona.id === ya?.id) ?? orden[0];
    contexto.elegidas?.set(clave, mejor.persona);
    elegida = mejor.persona;
    responsableOrigen = 'probable';
    candidatosPersona = [mejor, ...orden.filter((x) => x !== mejor)].map((x) => x.persona);
    const comun = palabrasUtiles(elegida.nombre).find((w) => orden.every((x) => palabrasUtiles(x.persona.nombre).includes(w)));
    const dicho = comun ? `«${comun[0].toUpperCase()}${comun.slice(1)}»` : 'El nombre que dijeron';
    notaResponsable = `${dicho} puede ser ${candidatosPersona.map((p) => p.nombre).join(' o ')}: propongo a ${elegida.nombre} ${motivoDe(mejor, orden.filter((x) => x !== mejor), trabajo())}. Cámbialo si era otra persona.`;
    avisos.push(notaResponsable);
  } else if (!accion.responsable) {
    // El día que se dijo (o el de por omisión): quien falta ese día no se sugiere y, entre parecidas, va quien tiene tiempo.
    const diaSugerido = (esDia(accion.fecha) && accion.fecha) || (esDia(accion.fechaLimite) && accion.fechaLimite) || diaPorOmision(contexto.ahora, null);
    const orden = ordenarPorDisponibilidad(
      ordenarPorProbabilidad(catalogos.personas, trabajo(), historial).filter(tieneRespaldo),
      diaSugerido,
      catalogos.ausencias,
      catalogos.cargas,
    );
    if (orden.length) {
      elegida = orden[0].persona;
      responsableOrigen = 'sugerido';
      candidatosPersona = orden.slice(0, 4).map((x) => x.persona);
      notaResponsable = `No dijiste quién: propongo a ${elegida.nombre} ${motivoDe(orden[0], orden.slice(1), trabajo())}. Cámbialo si es otra persona.`;
      avisos.push(notaResponsable);
    }
  }
  const responsable = elegida ? ref(elegida.id, elegida.nombre) : null;
  if (responsable) {
    const c = responsableOrigen === 'dicho' && !accion.deQuienEscribe ? corregido(responsable.nombre, contexto.instruccion, accion.responsable) : null;
    // Los apodos no se cambian en el texto («Chava» puede quedarse en las indicaciones).
    if (c) anotar('responsable', responsable.nombre, c.como === 'apodo' ? { ...c, pares: [] } : c);
  } else {
    faltantes.push('responsable');
    if (accion.responsable && !candidatosPersona.length) {
      avisos.push(`No encontré a «${accion.responsable}» entre las personas que puedes asignar.`);
    } else if (accion.responsable && candidatosPersona.length > 1) {
      avisos.push(`«${accion.responsable}» puede ser ${candidatosPersona.slice(0, 3).map((p) => p.nombre).join(' o ')}: elige a la persona.`);
    }
  }

  // Lo que esa persona no puede recibir no se podría confirmar: pasa a la tarea equivalente, que
  // es como la empresa ya registra este trabajo (302 de 377 actividades son tareas).
  // Se decide para todos los del mismo trabajo a la vez: antes uno quedaba como proyecto y su compañero como tarea.
  const recibe = accion.grupo?.recibe ?? elegida?.recibe;
  if (recibe && !recibe.includes(tipo)) {
    const etiqueta = ETIQUETA_TIPO[tipo].toLowerCase();
    const aQuien = elegida?.recibe?.includes(tipo) ? 'todos los que hacen este trabajo' : (elegida?.nombre ?? 'esta persona');
    pasarATarea();
    if (!resuelto) {
      proyecto = null;
      proyectoCandidatos = [];
    }
    avisos.push(`A ${aQuien} no se le puede asignar ${etiqueta}: quedó como tarea.`);
  }

  // Lugar libre (no es una sucursal registrada): si suena igual a un nombre ya usado en
  // actividades («talks» = «Toks»), se escribe como siempre se ha escrito.
  let lugarLibre: string | null = !sucursal ? sitio || (textoCliente && !cliente ? textoCliente : null) : null;
  // «Sephora» a nombre de Tekserve: el nombre que se dijo sigue siendo el lugar.
  if (!sucursal && !lugarLibre && cliente && nombreDicho && sinPalabrasDe(nombreDicho, cliente.nombre)) lugarLibre = nombreDicho;
  if (lugarLibre && contexto.instruccion) {
    for (const usado of catalogos.nombresUsados ?? []) {
      const c = corregido(usado, contexto.instruccion, lugarLibre);
      if (!c || !c.pares.length) continue;
      const nuevo = corregirEnTexto(lugarLibre, c.pares, { primera: true });
      // La IA ya lo escribió bien («Toks» por «talks»): no cambia, pero se dice de dónde salió.
      const yaBien = palabrasUtiles(lugarLibre).includes(normalizar(usado));
      if (nuevo === lugarLibre && !yaBien) continue;
      correcciones.push({ campo: 'lugar', de: c.de, a: usado, como: 'parecido' });
      pares.push(...c.pares);
      lugarLibre = nuevo;
      break;
    }
  }
  if (lugarLibre) lugarLibre = corregirEnTexto(lugarLibre, pares, { primera: true });
  // El mismo nombre del cliente no es un lugar («ANFORA» en ANFORA).
  if (lugarLibre && cliente && !sinPalabrasDe(lugarLibre, cliente.nombre)) lugarLibre = null;

  // Cliente que no está registrado. Un servicio sí lo necesita (en producción, 5 de 5) y una
  // cotización también es para alguien: se propone darlo de alta al confirmar con el nombre ya
  // corregido; nada se crea antes. En una tarea (302 de 302 sin cliente) queda como lugar.
  // Lo dicho no es cliente de servicio ni proyecto: ¿es un cliente comercial (Operativo › Clientes)?
  let clienteComercial: Referencia | null = null;
  if (comercialDicho && !cliente && !proyecto && (comercialDeObra || tipo === 'comercial' || tipo === 'administrativa' || tipo === 'tarea')) {
    if (comercialDicho) {
      clienteComercial = ref(comercialDicho.id, comercialDicho.name);
      if (!comercialDeObra) avisos.push(`«${nombreDicho}» es cliente comercial: la actividad queda a su nombre (${clienteComercial.nombre}).`);
      if (lugarLibre && !sinPalabrasDe(lugarLibre, clienteComercial.nombre)) lugarLibre = null;
    }
  }
  const esLevantamiento = tipo === 'tarea' && normalizar(subtipo).startsWith('levantamiento');
  const nombreNuevo =
    !cliente && !clienteComercial && !clienteCandidatos.length && nombreDicho && !contable && !cualCliente && (tipo === 'servicio' || tipo === 'comercial' || tipo === 'administrativa' || tipo === 'proyecto' || tipo === 'obra' || esLevantamiento || Boolean(nuevoDicho))
      ? corregirEnTexto(nombreDicho, pares, { primera: true }).trim().slice(0, 200)
      : null;
  const clienteNuevo = nombreNuevo || null;
  // El nombre ya es el cliente: no se repite como lugar.
  if (clienteNuevo && lugarLibre && normalizar(lugarLibre) === normalizar(clienteNuevo)) lugarLibre = null;
  if (clienteNuevo) {
    notaCliente = `«${clienteNuevo}» no está registrado como cliente. Si ya lo tienes con otro nombre, elígelo; si es nuevo, ${contexto.puedeCrearCliente === false ? 'lo da de alta tu superior al autorizarlo' : 'se da de alta al confirmar'}.`;
    avisos.push(notaCliente);
  } else if (!cliente && clienteCandidatos.length > 1) {
    avisos.push(`«${textoCliente}» puede ser ${clienteCandidatos.slice(0, 3).map((c) => c.nombre).join(' o ')}: elige el cliente.`);
  } else if (!cliente && !clienteComercial && textoClienteDicho) {
    avisos.push(`«${lugarLibre ?? textoClienteDicho}» no es un cliente registrado: queda sin cliente${lugarLibre ? ' y como lugar de la actividad' : ''}.`);
  }

  // Fechas como el formulario «Asignar»: inicio = entrega = máxima; con plazo de varios días,
  // además el periodo (la API pone la máxima y la entrega al fin de su último día). Si no dijeron
  // cuándo se espera que hoy; una obra o proyecto toma después el periodo de su etapa, en la web.
  const entrada = elegida?.horaEntrada ?? null;
  const salida = elegida?.horaSalida ?? null;
  const diaDicho = esDia(accion.fecha) || esDia(accion.fechaLimite);
  const conDia = {
    ...inicioDeProximaSemana(accion, contexto.ahora, contexto.instruccion),
    horaLimite: horaLimiteDe(accion, salida, contexto.instruccion),
  };
  if (!diaDicho) conDia.fecha = diaPorOmision(contexto.ahora, salida);
  // El último tiempo que dijeron manda («dale 3 horas» corrige lo anterior). Con dos en la misma frase, decide la IA.
  const tiempos = [...dichoAqui].reverse().map(tiemposDichos).find((x) => x.length) ?? [];
  const tiempo = tiempos.length === 1 && !accion.grupo?.tiempoDeOtra ? tiempos[0]! : null;
  if (tiempo?.tipo === 'rango' && (!aHora(conDia.hora) || dichoAqui.length === 1)) conDia.hora = tiempo.inicio;
  const pedida = tiempo ? minutosPedidos(tiempo, { jornadaMin: jornadaNetaDe(elegida), horaInicio: aHora(conDia.hora) }) : null;
  // «Hasta las 2» es lo que dura, no otra hora de entrega.
  if (pedida != null && tiempo?.tipo === 'hasta') conDia.horaLimite = null;
  // «2 días desde el lunes»: del lunes al martes.
  const dias = [...dichoAqui].reverse().map(diasDichos).find((x) => x != null) ?? null;
  if (dias && dias > 1 && esDia(conDia.fecha)) conDia.fechaLimite = diaLaborable(conDia.fecha, Math.min(dias, 20));
  const agenda: Agenda = { ...agendaDe(corregirHoraPasada(conDia, contexto.ahora, contexto.instruccion), contexto.ahora, entrada), diaDicho };
  const fechaInicio = aFechaISO(agenda.dia, agenda.hora);
  const hoy = fechaLocalISO(contexto.ahora);
  if (agenda.hasta ? agenda.hasta < hoy : fechaInicio && new Date(fechaInicio).getTime() < contexto.ahora.getTime() - 15 * 60_000) {
    avisos.push('La fecha quedó en el pasado; revísala.');
  }

  // Ausencia y jornada llena del responsable ese día (dicho o sugerido): quien asigna decide, pero lo ve.
  if (elegida && agenda.dia) {
    const ausente = avisoAusencia(elegida.nombre, ausenciaDe(elegida.id, agenda.dia, catalogos.ausencias), agenda.dia, hoy);
    if (ausente) avisos.push(ausente);
  }

  // «A más tardar a las 6» el mismo día es la hora compromiso del formulario (fecha máxima y
  // entrega a esa hora). Con varios días no tiene columna: se escribe en las indicaciones.
  const fechaLimite = agenda.compromiso ? aFechaISO(agenda.dia, agenda.compromiso) : fechaInicio;
  const horaLimite = conDia.horaLimite;
  const diaLimite = esDia(accion.fechaLimite) ? accion.fechaLimite : agenda.dia;
  const notaLimite =
    horaLimite && diaLimite && !agenda.compromiso ? `Entregar a más tardar el ${diaLargo(diaLimite)} a las ${horaLimite}.` : null;
  const tituloFinal = sinPalabrasInformales(corregirEnTexto(recortar(accion.titulo, 200) || 'Actividad', pares));
  const propias = indicacionesSinEco(accion.indicaciones ? sinPalabrasInformales(corregirEnTexto(accion.indicaciones, pares)) : null, tituloFinal, [
    responsable?.nombre,
    accion.responsable,
    cliente?.nombre,
    accion.cliente,
    accion.sitio,
    sucursal?.name,
    lugarLibre,
  ], contexto.instruccion);
  const indicaciones = [propias, notaLimite].filter(Boolean).join(' ') || null;
  const prioridad = (['Alta', 'Media', 'Baja'] as const).includes(accion.prioridad) ? accion.prioridad : 'Media';
  // Sin decir que lo reparta, lo hace en persona (la web deja a cada quien lo que le toca).
  const encargo = accion.encargo === 'despacho' ? 'despacho' : 'ejecucion';

  const conProyecto = tipo === 'obra' || tipo === 'proyecto';
  const subtipoTarea = (SUBTIPOS_TAREA as readonly string[]).includes(subtipo ?? '') ? subtipo : accion.subtipoTarea;
  const tipoServicio = (TIPOS_SERVICIO as readonly string[]).includes(subtipo ?? '') ? subtipo : accion.tipoServicio;
  const vigente = resuelto && resuelto.tipo === tipo ? resuelto : null;
  const ticketType = vigente ? vigente.ticketType :
    tipo === 'obra'
      ? 'INSTALACION'
      : tipo === 'tarea' || tipo === 'comercial' || tipo === 'administrativa'
        ? 'OTRO'
        : tipoServicio || 'PREVENTIVO';
  const ticketTypeCustom = vigente ? vigente.ticketTypeCustom :
    tipo === 'comercial'
      ? 'COMERCIAL'
      : tipo === 'administrativa'
        ? 'ADMINISTRATIVA'
        : tipo === 'tarea'
          ? (trabajoLeido({ titulo: accion.titulo }) === 'traslado' ? 'Otro: Traslado' : subtipoTarea || SUBTIPO_RESPALDO)
          : undefined;

  // Duración: la que pidieron, dicha como sea («de 8 a 3», «hasta las 2», «toda la jornada»). Si no la dijeron, la suma de
  // todo lo que nombraron con las tarifas de la empresa, entre los que lo hacen. Los minutos nunca salen de la IA.
  const datosTipo = { coreKind: tipo, ticketType, ticketTypeCustom: ticketTypeCustom ?? null };
  const trabajo_ = resuelto?.trabajo ?? trabajoLeido({ titulo: tituloFinal, subtipo, tipo });
  const cuantos = Math.max(1, accion.grupo?.de ?? 1);
  const jornada = jornadaNetaDe(elegida);
  const dicha = pedida != null ? pedida : accion.duracionMin && accion.duracionMin > 0 && dijeronDuracion(contexto.instruccion) ? Math.round(accion.duracionMin) : null;
  const elementos = elementosFinales(accion.elementos, { titulo: tituloFinal, indicaciones: propias }, elementosDichos(dichoAqui, accion.elementos ?? null, accion.grupo?.deOtros));
  const modo = modoDe(trabajo_, tituloFinal);
  const partidas = modo && (tipo !== 'administrativa' && tipo !== 'comercial') ? partidasDe(elementos, modo) : [];
  // «Para el viernes» es un plazo, no trabajo de varios días: si cabe en un día es una sola actividad.
  const soloPlazo = Boolean(agenda.hasta && !esDia(accion.fecha) && !dias && !/\b(diario|cada dia|todos los dias|del? \w+ al? \w+)\b/.test(llano(dichoAqui.join(' '))));
  const diasDelRango = agenda.dia && agenda.hasta ? Math.max(1, fechasLaborablesEnRango(agenda.dia, agenda.hasta).length) : 1;
  let estimada: { totalMin: number; desglose: Array<{ concepto: string; minutos: number }> } | null = null;
  if (dicha == null) {
    if (partidas.length) {
      const t = minutosDelTrabajo(partidas);
      const viaje = tipo === 'servicio' ? [{ concepto: 'Ida', minutos: TRASLADO_APROX.idaMin }, { concepto: 'Vuelta', minutos: TRASLADO_APROX.vueltaMin }] : [];
      estimada = { totalMin: t.totalMin / cuantos + viaje.reduce((n, v) => n + v.minutos, 0), desglose: [...t.desglose, ...viaje] };
    } else {
      // «Proyecto» no tiene tarifa propia: se cuenta como el trabajo que es (instalación, configuración, planos…).
      const paraMedir = tipo === 'proyecto' && resuelto ? { coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: resuelto.subtipo } : datosTipo;
      estimada = estandarDeLectura(
        { ...paraMedir, titulo: tituloFinal, indicaciones },
        { complejidad: accion.complejidad ?? null, cantidad: accion.cantidad ?? cantidadDelTitulo(tituloFinal) },
        { tipicoMin: contexto.medianas?.get(claveDeTipo(datosTipo) ?? '') ?? null },
      );
    }
  }
  const cabeEnUnDia = soloPlazo && (dicha ?? estimada?.totalMin ?? 60) <= jornada;
  const diasDeTrabajo = cabeEnUnDia ? 1 : diasDelRango;
  // Lo pedido es por día; lo calculado es de todo el trabajo y se reparte en los días que dijeron.
  const porDia = dicha ?? (estimada?.totalMin ?? 60) / (partidas.length ? diasDeTrabajo : 1);
  const duracion = Math.min(jornada, dicha != null ? Math.max(5, dicha) : Math.max(5, Math.round(porDia / 5) * 5));
  if (porDia > jornada && !pidenUnSoloDia(dichoAqui.slice(1).join(' '))) {
    preguntas.push(preguntaDias({ totalMin: porDia * (dicha != null ? 1 : diasDeTrabajo) * (dicha != null ? 1 : cuantos), personas: dicha != null ? 1 : cuantos, jornadaMin: jornada, dicho: dicha != null }));
  }
  const reparto = [cuantos > 1 && partidas.length ? `entre ${cuantos} personas` : null, diasDeTrabajo > 1 && partidas.length ? `en ${diasDeTrabajo} días` : null].filter(Boolean).join(' y ');
  const duracionDetalle = estimada
    ? estimada.desglose.map((d) => `${d.concepto} ${formatearMinutos(d.minutos)}`).join(' + ') + (reparto ? ` · ${reparto}` : '') + (porDia > jornada ? ` · tope de la jornada: ${formatearMinutos(jornada)}` : '')
    : null;
  if (elegida && agenda.dia && !agenda.hasta) {
    const llena = avisoCarga(elegida.nombre, cargaDe(elegida.id, agenda.dia, catalogos.cargas), duracion, jornada, agenda.dia, hoy);
    if (llena) avisos.push(llena);
  }

  const payload: Record<string, unknown> = {
    titulo: tituloFinal,
    indicaciones: recortar(indicaciones, 4000),
    prioridad,
    estatus: 'Pendiente',
    coreKind: tipo,
    activityType: conProyecto ? 'CLIENT' : 'INTERNAL',
    ticketType,
    ticketTypeCustom,
    workType: 'ISSUE',
    creadoPorId: contexto.creadoPorId,
    evidencePhotoRequired: 4,
    tiempoEstimadoMin: duracion,
    fechaInicio: fechaInicio ?? undefined,
    fechaEntregaEsperada: fechaLimite ?? undefined,
    fechaMaxima: fechaLimite ?? undefined,
    // Sin periodo multi-día: construirPropuestas lo desglosa con expandirPropuestasMultiDia.
    assignmentCharge: encargo,
    clientId: cliente?.id,
    projectId: proyecto?.id,
  };
  if (responsable) payload.responsableId = responsable.id;
  if (vigente || resuelto) payload.tipoClave = resuelto!.tipoClave;
  const todoLoDicho = contexto.mensajes ?? dichoAqui;
  const pideSistema = Boolean(resuelto?.catalogo.pideSistema || modo);
  const sistemaDicho = pideSistema ? contestado('sistema', tituloFinal, todoLoDicho) : undefined;
  const sistema = !pideSistema || sistemaDicho === SIN_SISTEMA
    ? null
    : sistemaDicho
      ? ((leido) => (leido.ok ? leido.valor : null))(leerSistema(sistemaDicho))
      : sistemaLeido(tituloFinal, propias, elementos.map((e) => e.nombre).join(' '));
  if (sistema) payload.sistema = sistema;
  // Las apps ya instaladas quitan el proyecto de una tarea; el alta lo recupera de aquí si sigue siendo del cliente.
  if (proyecto && !conProyecto && resuelto?.tipoClave.startsWith('proyectos.')) payload.proyectoPropuestoId = proyecto.id;
  if (sucursal) {
    payload.branchName = recortar(sucursal.name, 160);
    payload.branchNumber = recortar(sucursal.branchNumber, 60);
    payload.branchCity = recortar(sucursal.city, 120);
    payload.branchState = recortar(sucursal.state, 120);
    payload.branchAddress = recortar(sucursal.address, 220);
  } else if (lugarLibre) {
    payload.branchName = recortar(lugarLibre, 160);
  }
  for (const k of Object.keys(payload)) if (payload[k] === undefined) delete payload[k];

  // Traslado: a la sucursal registrada (con su dirección y su punto en el mapa) o al lugar que dijeron.
  const sinTraslado = /\b(sin traslado|ya estan (ahi|alla|en)|ya esta (ahi|alla|en)|no se trasladan?)\b/.test(llano(dichoAqui.join(' ')));
  const enCampo = resuelto ? resuelto.catalogo.lugar === 'campo' : Boolean(modo && cliente);
  const direccion = sucursal ? [sucursal.address, sucursal.city].filter(Boolean).join(', ') || null : null;
  const traslado =
    enCampo && !sinTraslado && (sucursal || lugarLibre)
      ? { lugar: sucursal?.name ?? lugarLibre!, direccion, lat: sucursal?.lat ?? null, lng: sucursal?.lng ?? null, minutos: null }
      : null;
  if (traslado && traslado.lat != null && traslado.lng != null) {
    payload.destino = { direccion: (direccion ?? traslado.lugar).slice(0, 220), lat: traslado.lat, lng: traslado.lng };
    payload.trasladoModo = 'AUTO';
  }

  const lugarResumen = lugarLibre ?? textoCliente;
  const partes = [
    resuelto ? resuelto.etiqueta : ETIQUETA_TIPO[tipo] + (tipo === 'tarea' && ticketTypeCustom && ticketTypeCustom !== SUBTIPO_RESPALDO ? ` · ${ticketTypeCustom}` : ''),
    `para ${responsable?.nombre ?? accion.responsable ?? '(sin responsable)'}`,
    cliente ? `en ${cliente.nombre}${sucursal ? ` · ${sucursal.name}` : ''}` : lugarResumen ? `en ${lugarResumen}` : null,
    horaLegible(fechaInicio, contexto.ahora) +
      (agenda.compromiso ? ` · a más tardar ${agenda.compromiso}` : '') +
      (agenda.hasta ? ` · vence ${diaCorto(agenda.hasta)}` : ''),
  ].filter(Boolean);

  let proyectoNuevo: string | null = null;
  const clienteDelProyecto = cliente ?? (comercialDeObra ? clienteComercial : null);
  if (!proyecto && !proyectoCandidatos.length && proponeProyecto && ((clienteNuevo && (conProyecto || vaConProyectoNuevo)) || (clienteDelProyecto && (conProyecto || vaConProyectoNuevo)))) {
    proyectoNuevo = nombreDeProyectoDicho(replicas) ?? nombreDeProyectoNuevo(tituloFinal, clienteDelProyecto?.nombre ?? clienteNuevo!);
    if (clienteDelProyecto || contexto.darDeAlta || contexto.pantallaAbreProyectos === false) {
      payload.proyectoNuevo = proyectoNuevo;
      if (!cliente && clienteDelProyecto) payload.proyectoNuevoClienteFinalId = clienteDelProyecto.id;
    }
    avisos.push(avisoDeProyectoNuevo(proyectoNuevo, contexto.puedeAbrirProyecto !== false));
  }
  /** El cliente comercial al que se le abre el proyecto: ya no queda en Comercial. */
  const proyectoNuevoCliente = proyectoNuevo && !cliente && clienteComercial ? clienteComercial : null;
  if (proyectoNuevoCliente) clienteComercial = null;
  const subParaCampos =
    tipo === 'tarea' ? (ticketTypeCustom ?? null) : tipo === 'servicio' ? ((tipoServicio as string | null | undefined) ?? null) : null;
  // Cada quien documenta lo suyo: de 24 cámaras entre 2, una persona de la 1 a la 12 y la otra de la 13 a la 24.
  const suParte = modo === 'instalacion' || modo === 'mantenimiento' ? parteDe(elementos, accion.grupo?.i ?? 0, cuantos) : elementos;
  // Un levantamiento o una configuración de un proyecto no se documenta como instalación.
  const comoTarea = resuelto && tipo === 'proyecto' && modo !== 'instalacion' && trabajo_ !== 'pruebas';
  const camposEvidencia = camposDeElementos(
    { titulo: tituloFinal, indicaciones: propias, elementos: suParte.length ? suParte : accion.elementos },
    comoTarea ? 'tarea' : tipo,
    comoTarea ? resuelto!.subtipo : subParaCampos,
    { tramoMaxM: contexto.tramoMaxM },
  );
  const teToca = cuantos > 1 && modo && modo !== 'configuracion' ? textoDeParte(suParte) : null;
  const equipos = modo === 'configuracion' && elementos.length ? resumenDeElementos(elementos) : null;
  const avisoCantidad = avisoCantidadPorConfirmar(camposEvidencia);
  if (avisoCantidad) avisos.push(avisoCantidad);
  const alcance = lineaAlcanceEvidencia(camposEvidencia);
  const indicacionesConAlcance = [indicaciones, teToca ? `Te toca: ${teToca}.` : null, equipos ? `Equipos: ${equipos}.` : null, alcance].filter(Boolean).join('\n') || null;
  if (alcance || teToca || equipos) payload.indicaciones = recortar(indicacionesConAlcance, 4000);

  const complejidad =
    accion.complejidad === 'BASICA' ||
    accion.complejidad === 'ESTANDAR' ||
    accion.complejidad === 'COMPLEJA' ||
    accion.complejidad === 'CRITICA'
      ? accion.complejidad
      : null;
  if (complejidad) {
    payload.complejidad = complejidad;
    payload.complejidadSugerida = complejidad;
  }
  // Quien ya lleva su propia actividad en este pedido no es ayudante: salía «Van también» en las dos tarjetas.
  const yaVan = new Set(accion.grupo?.conActividad ?? []);
  const ayudantes = inferirAyudantes(dichoAqui.join(' '), catalogos.personas, responsable?.id ?? null).filter((a) => !yaVan.has(a.id));
  const herramientas = inferirHerramientas(contexto.instruccion ?? '');
  const cupo = inferirCupo(contexto.instruccion ?? '');
  if (ayudantes.length) {
    avisos.push(`Van también: ${ayudantes.map((a) => a.nombre).join(', ')}.`);
  }
  const { destino, area, etiqueta: destinoEtiqueta } = destinoDe({
    proyecto,
    proyectoNuevo,
    cliente,
    seccionDelCliente: seccionParaEtiqueta(resuelto?.tipoClave, sectores),
    clienteNuevo,
    clienteComercial,
  });
  // De obra y sin cliente: se pregunta de quién es, que es más útil que «¿qué instala y dónde?».
  const sinDueno = Boolean(contexto.modulos) && !cliente && !proyecto && !clienteNuevo && !clienteComercial && !proyectoNuevoCliente && !nombreDicho && !contable && !dijeronInterno(dichoAqui);
  const preguntaDueno = !sinDueno ? null : esRegreso(accion.titulo) ? 'regreso' : pareceDeCliente(tituloFinal) || esLicitacion(tituloFinal) ? 'cliente' : null;
  const duda = preguntaDueno && palabrasUtiles(accion.titulo).length > 1 ? null : dudaFinal(
    accion.duda,
    dudaDeActividad({
      titulo: tituloFinal,
      indicaciones: propias,
      tipo,
      conDestino: Boolean(proyecto || proyectoNuevo || cliente || clienteNuevo || clienteComercial || sucursal || lugarLibre || dijeronInterno(dichoAqui)),
      instruccion: contexto.instruccion,
      nombres: [cliente?.nombre, clienteNuevo, (clienteComercial ?? proyectoNuevoCliente)?.nombre, accion.cliente, accion.sitio, sucursal?.name, lugarLibre, responsable?.nombre],
    }),
  );
  // Lo que falta, para preguntarlo junto en el chat.
  if (!responsable) preguntas.push(preguntaQuien(accion.responsable, candidatosPersona.map((p) => p.nombre)));
  else if (responsableOrigen === 'sugerido') preguntas.push(preguntaQuienSugerido(responsable.nombre, candidatosPersona.map((p) => p.nombre)));
  if (!proyecto && proyectoCandidatos.length > 1 && cliente && (conProyecto || (resuelto?.tipoClave.startsWith('proyectos.') && enCampo))) {
    preguntas.push(preguntaProyecto(cliente.nombre, proyectoCandidatos.map((p) => p.nombre), proponeProyecto));
    if (!faltantes.includes('proyecto')) faltantes.push('proyecto');
  }
  const sinRegistrar = clienteNuevo ?? (!cliente && !clienteComercial && !proyectoNuevoCliente && !clienteCandidatos.length && modo ? textoClienteDicho : null);
  // Que se case: el cliente se confirma, el proyecto también, y lo que está en dos lados se aclara.
  if (cualCliente) {
    preguntas.push(preguntaCualCliente(nombreDicho ?? 'ese cliente', cualCliente));
    faltantes.push('cliente');
  } else if (confirmar) {
    preguntas.push(preguntaEsEsteCliente(nombreDicho!, confirmar.nombre, confirmar.obligatoria));
    if (confirmar.obligatoria) faltantes.push('cliente');
  }
  const nombraProyecto = proyecto && nombradoEn([accion.titulo, ...dichoAqui], proyectosDelCliente, (p) => p.title, cliente?.nombre ?? '', respuestas)?.id === proyecto.id;
  const enLosDos = Boolean(cliente && sectoresDelCliente?.includes('CORPORATIVO')) && (Boolean(sectoresDelCliente?.includes('PROYECTO')) || esDeObra(trabajoDelTitulo, accion.titulo));
  if (enLosDos && !nombraProyecto && !pideNuevo && !ladoDicho(dichoAqui.join(' '))) {
    preguntas.push(preguntaLado(cliente!.nombre));
    faltantes.push('aclaración');
  } else if (contexto.modulos && cliente && proyecto && !nombraProyecto && proponeProyecto) {
    preguntas.push(preguntaProyectoONuevo(cliente.nombre, proyecto.nombre, proyectosDelCliente.map((p) => p.title)));
  } else if (contexto.modulos && proyectoNuevo && contexto.pantallaAbreProyectos === false && !nombreDeProyectoDicho(replicas)) {
    preguntas.push(preguntaNombreDeProyecto(proyectoNuevo));
  }
  if (preguntaDueno && !duda) {
    if (preguntaDueno === 'regreso') {
      const vistos = new Set<number>();
      const recientes = historial.filter((a) => a.projectId && a.responsableId === responsable?.id && !vistos.has(a.projectId) && vistos.add(a.projectId));
      preguntas.push(preguntaDeDondeVienen(recientes.flatMap((a) => catalogos.proyectos.find((p) => p.id === a.projectId)?.title ?? [])));
      faltantes.push('proyecto');
    } else {
      preguntas.push(preguntaParaQuienEs(tituloFinal));
      faltantes.push('cliente');
    }
  }
  // Instalar, levantar o cablear ya dice de qué lado es: solo falta confirmar que es nuevo (Adam, 27-12-2026).
  const yaDiceElLado = Boolean(clienteNuevo && proyectoNuevo) && esDeObra(trabajoDelTitulo, accion.titulo);
  if (yaDiceElLado && !cualCliente && !seccionDicha) {
    if (!dijeronClienteNuevo(dichoAqui)) preguntas.push(preguntaSiEsNuevo(clienteNuevo!));
  } else if (sinRegistrar && !cualCliente && !seccionDicha && !proyectoNuevoCliente) preguntas.push(preguntaCliente(sinRegistrar));
  else if (!cliente && !clienteNuevo && !clienteComercial && !proyectoNuevoCliente && clienteCandidatos.length === 1 && textoClienteDicho && modo) preguntas.push(preguntaClienteParecido(textoClienteDicho, clienteCandidatos[0]!.nombre));
  else if (!cliente && !clienteNuevo && !clienteComercial && !proyectoNuevoCliente && clienteCandidatos.length > 1) preguntas.push(preguntaClienteAmbiguo(textoCliente ?? 'ese cliente', clienteCandidatos.slice(0, 4).map((c) => c.nombre)));
  const faltaTienda = Boolean(enTienda && !fueraDeTienda && !sucursal && cliente?.id === enTienda.dueno.id && (enCampo ? !sinTraslado : enTienda.entre.length));
  if (faltaTienda) {
    preguntas.push(preguntaTienda(cliente!.nombre, enTienda!.dicho, enTienda!.entre.map(etiquetaDeTienda), enCampo));
  } else if (cliente && enCampo && !sinTraslado && !sucursal && !lugarLibre) {
    preguntas.push(suyas.length > 1 ? preguntaSucursal(cliente.nombre, suyas.map((s) => s.name)) : preguntaLugar(cliente.nombre));
  }
  // Lo que en la práctica se queda vacío (de las últimas 500 reales: sin sistema todas, sin indicaciones 6 de 10). Solo lo
  // preguntan las pantallas que ya tienen los módulos; las de antes no sabrían darlo por resuelto en la tarjeta.
  if (contexto.modulos && !duda) {
    if (!diaDicho) preguntas.push(preguntaCuando());
    if (resuelto?.catalogo.pideSistema && !sistema && sistemaDicho === undefined && !OBRA_CIVIL.test(llano(tituloFinal))) preguntas.push(preguntaSistema(tituloFinal, SISTEMAS));
    if (enCampo && (modo === 'instalacion' || modo === 'mantenimiento') && !partidas.length && !OBRA_CIVIL.test(llano(tituloFinal)) && contestado('cantidad', tituloFinal, todoLoDicho) === undefined) {
      preguntas.push(preguntaCantidad(tituloFinal, UNIDAD_DE_SISTEMA[sistema ?? ''] ?? 'equipos'));
    }
    if ((trabajo_ === 'correctivo' || trabajo_ === 'emergencia') && (propias ?? '').trim().length < 20 && !DICE_LA_FALLA.test(llano(tituloFinal)) && contestado('falla', tituloFinal, todoLoDicho) === undefined) {
      preguntas.push(preguntaFalla(tituloFinal));
    }
  }
  // Comercial es solo suministro: lo que lleva instalación es de Proyectos y, si no se sabe, se pregunta.
  if (destino === 'COMERCIAL' && !duda && trabajo_ !== 'traslado') {
    const dicho = contestado('alcance', tituloFinal, todoLoDicho);
    const lleva = llevaObra(tituloFinal, todoLoDicho);
    if (lleva) {
      if (!faltantes.includes('proyecto')) faltantes.push('proyecto');
      if (!preguntas.some((q) => q.clave === 'proyecto')) preguntas.push(preguntaProyectoDeInstalacion(tituloFinal, proyectoCandidatos.map((x) => x.nombre)));
    } else if (dicho === undefined && puedeLlevarInstalacion(tituloFinal, propias)) {
      preguntas.unshift(preguntaAlcance(tituloFinal));
      faltantes.push('aclaración');
    }
  }
  if (duda) {
    preguntas.unshift({ clave: 'que', texto: duda, opciones: [], obligatoria: true });
    faltantes.unshift('aclaración');
    avisos.unshift(`Falta claridad: ${duda}`);
  }

  const deCatalogo =
    resuelto?.catalogo ??
    tipoDeActividad({
      coreKind: tipo,
      ticketType: String(payload.ticketType ?? ''),
      ticketTypeCustom: ticketTypeCustom ?? null,
      titulo: tituloFinal,
      projectId: proyecto?.id ?? (proyectoNuevo ? -1 : null),
      clientId: cliente?.id ?? null,
      clienteDeServicio: cliente ? Boolean(sectores?.includes('CORPORATIVO')) : null,
      clienteFinalId: clienteComercial?.id ?? null,
    });
  const unico = tipoPorClave(resuelto?.tipoClave) ?? deCatalogo;
  const falta =
    clienteNuevo && contexto.puedeCrearCliente === false ? ({ clase: 'cliente', nombre: clienteNuevo } as const)
    : proyectoNuevo && contexto.puedeAbrirProyecto === false ? ({ clase: 'proyecto', nombre: proyectoNuevo } as const)
    : null;
  const quienLoAbre = falta ? contexto.darDeAlta?.[unico.area] : null;
  if (falta?.clase === 'cliente' && quienLoAbre) payload.clienteNuevo = falta.nombre;
  // Una app de antes no trae «Solicitar»: que elija uno que exista o lo pida de viva voz.
  if (falta?.clase === 'cliente' && !quienLoAbre) {
    if (!faltantes.includes('cliente')) faltantes.push('cliente');
    avisos.push(`No puedes crear clientes: elige uno que ya exista o pide a tu superior que dé de alta «${falta.nombre}».`);
  }

  return {
    tipoUnico: { clave: unico.clave, nombre: unico.nombre, area: unico.area, areaNombre: NOMBRE_DE_AREA[unico.area], grupo: unico.grupo },
    solicitud: falta && quienLoAbre ? { ...falta, area: unico.area, a: quienLoAbre } : null,
    tipo,
    tipoEtiqueta: ETIQUETA_TIPO[tipo],
    tipoClave: resuelto?.tipoClave ?? null,
    tipoNombre: resuelto?.etiqueta ?? null,
    sistema,
    traslado,
    preguntas,
    razonTipo: accion.razonTipo || '',
    resumen: partes.join(' '),
    titulo: String(payload.titulo),
    textoResponsable: accion.responsable,
    responsable,
    responsableOrigen,
    notaResponsable,
    responsableCandidatos: responsableOrigen === 'dicho' ? [] : candidatosPersona.map((p) => ref(p.id, p.nombre)),
    clienteNuevo,
    proyectoNuevo,
    proyectoNuevoCliente,
    clienteComercial,
    destino,
    area,
    destinoEtiqueta,
    duda,
    camposEvidencia,
    complejidad,
    ayudantes,
    herramientas,
    cupo,
    notaCliente,
    textoCliente: textoCliente ?? null,
    cliente,
    clienteCandidatos,
    sucursal: sucursal ? ref(sucursal.id, sucursal.name) : null,
    proyecto,
    proyectoCandidatos,
    fechaInicio,
    agenda,
    duracionMin: duracion,
    duracionOrigen: dicha != null ? 'dicha' : 'estimada',
    duracionDetalle,
    ...(cabeEnUnDia ? { cabeEnUnDia } : {}),
    prioridad,
    encargo,
    indicaciones: (indicacionesConAlcance ? recortar(indicacionesConAlcance, 4000) : null) ?? null,
    faltantes,
    avisos,
    correcciones,
    payload,
  };
}
