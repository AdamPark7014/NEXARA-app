/**
 * Estudio de interpretación de «Asignar con IA» (Adam, 21-12-2026: «haz un estudio fuerte con prompts parecidos o
 * igual y más fuertes»). El resultado esperado de cada pedido se escribió ANTES de medir; empresa, personas, clientes
 * y sucursales son inventados (el repo es público).
 *
 * Dos usos del mismo archivo:
 * - `interpretacion.spec.ts`: sin llave ni costo. La lectura de la IA (`lectura`) está escrita a mano y además se
 *   ensucia a propósito (tipo equivocado, sin cantidades, sin tiempo, un título por persona). Mide lo que hace el
 *   código con esa lectura; NO mide al modelo.
 * - `correr.ts --funcion interpretacion`: el modelo real (Haiku 5.5, por la puerta) con el mismo esperado.
 */
import type { AccionIA, CatalogosNexara } from '../asistente/asistente-actividades.js';

/** Martes 10 de noviembre de 2026, 09:00 en Ciudad de México. */
export const AHORA_INTERPRETACION = new Date('2026-11-10T15:00:00Z');
export const HOY = '2026-11-10';
const MANANA = '2026-11-11';
const JUEVES = '2026-11-12';
const VIERNES = '2026-11-13';
const LUNES = '2026-11-16';

const CAMPO = { horaEntrada: '08:00', horaSalida: '17:00' } as const;

/** `recibe`: lo que hoy dice la lista por correo. `roleKey`: su rol. */
export const EQUIPO = [
  // Técnico de campo que nadie agregó a la lista: hoy solo «recibe» tarea y administrativa.
  { id: 1, nombre: 'Héctor Zamudio Prieto', puesto: 'Técnico instalador', roleKey: 'ing_campo', recibe: ['tarea', 'administrativa'], ...CAMPO },
  { id: 2, nombre: 'Bruno Alcázar Rey', puesto: 'Instalador', roleKey: 'ing_campo', recibe: ['tarea', 'proyecto', 'obra'], ...CAMPO },
  { id: 3, nombre: 'Nadia Quintero Sol', puesto: 'Ingeniera de soporte', roleKey: 'ing_soporte', recibe: ['tarea', 'proyecto', 'servicio'], horaEntrada: '10:00', horaSalida: '18:00' },
  { id: 4, nombre: 'Ulises Barrón Vela', puesto: 'Técnico de campo', roleKey: 'ing_campo', recibe: ['tarea', 'proyecto', 'obra'], ...CAMPO },
  { id: 5, nombre: 'Elisa Montero Paz', puesto: 'Auxiliar administrativa', roleKey: 'administrativo', recibe: ['tarea', 'administrativa'], horaEntrada: '10:00', horaSalida: '18:00' },
  { id: 6, nombre: 'Marisol Tejeda Ríos', puesto: 'Ejecutiva comercial', roleKey: 'vendedor', recibe: ['tarea', 'comercial', 'administrativa'], horaEntrada: '10:00', horaSalida: '18:00' },
  { id: 7, nombre: 'Gael Santoyo Mier', puesto: 'Ingeniero de soporte', roleKey: 'ing_soporte', recibe: ['tarea', 'proyecto', 'servicio'], horaEntrada: '10:00', horaSalida: '18:00' },
] as const;

const suc = (id: number, clientId: number, clientName: string, name: string, address: string | null, city: string, lat: number | null, lng: number | null) => ({
  id, clientId, clientName, name, branchNumber: null, address, city, state: 'Puebla', lat, lng,
});

export const CATALOGO_INTERPRETACION = {
  personas: EQUIPO.map((p) => ({ ...p, email: null })),
  clientes: [
    { id: 101, name: 'Instituto Alameda', sectores: ['PROYECTO'] },
    { id: 102, name: 'Universidad Valle Alto', sectores: ['PROYECTO'] },
    { id: 103, name: 'Cafés Mirador', sectores: ['CORPORATIVO'] },
    { id: 104, name: 'Farmacias Luna Clara', sectores: ['CORPORATIVO'] },
    { id: 105, name: 'Suministros Peñalba', sectores: ['COMERCIAL'] },
    { id: 106, name: 'Hotel Costa Azul', sectores: ['PROYECTO', 'CORPORATIVO'] },
    { id: 107, name: 'Textiles Nopalera', sectores: ['PROYECTO'] },
  ],
  sucursales: [
    suc(201, 101, 'Instituto Alameda', 'Campus Norte', 'Av. Las Torres 100', 'Puebla', 19.02, -98.2),
    suc(202, 102, 'Universidad Valle Alto', 'Campus Centro', 'Calle 5 Sur 300', 'Puebla', 19.04, -98.2),
    suc(203, 102, 'Universidad Valle Alto', 'Campus Lomas', 'Blvd. Lomas 45', 'San Andrés Cholula', 19.03, -98.28),
    suc(204, 103, 'Cafés Mirador', 'Plaza Dorada', 'Blvd. 5 de Mayo 20', 'Puebla', 19.03, -98.19),
    suc(205, 103, 'Cafés Mirador', 'Cholula', 'Calle 14 Poniente 8', 'San Pedro Cholula', 19.06, -98.3),
    suc(206, 103, 'Cafés Mirador', 'Atlixco', null, 'Atlixco', null, null),
    suc(207, 104, 'Farmacias Luna Clara', 'Matriz', 'Av. Juárez 900', 'Puebla', 19.05, -98.22),
    suc(208, 106, 'Hotel Costa Azul', 'Torre Mar', 'Paseo del Lago 12', 'Puebla', 19.0, -98.25),
  ],
  proyectos: [
    { id: 301, title: 'Videovigilancia Campus Norte', clientId: 101, clientName: 'Instituto Alameda' },
    { id: 302, title: 'Control de acceso bibliotecas', clientId: 102, clientName: 'Universidad Valle Alto' },
    { id: 303, title: 'Red del edificio de ciencias', clientId: 102, clientName: 'Universidad Valle Alto' },
    { id: 304, title: 'Renovación de red del hotel', clientId: 106, clientName: 'Hotel Costa Azul' },
  ],
  clientesComerciales: [{ id: 901, name: 'Suministros Peñalba' }],
  actividades: [],
} as unknown as CatalogosNexara;

/** Lo que se espera para una persona. Lo que no se indica no se revisa. */
export type EsperadaPersona = {
  persona: number;
  /** Tipo que se guarda (Área · Tipo). Varios = cualquiera vale. */
  clave?: string | string[];
  cliente?: number | null;
  proyecto?: number | null;
  sucursal?: number | null;
  /** Minutos: exactos (los pidieron) o un rango (se calculan). */
  min?: number | [number, number];
  dia?: string;
  hora?: string;
};

export type { ClavePregunta } from '../asistente/preguntas.js';
import type { ClavePregunta } from '../asistente/preguntas.js';

export type CasoInterpretacion = {
  id: string;
  grupo: string;
  /** Mensajes de la persona en el chat, en orden. */
  mensajes: string[];
  /** La lectura correcta, escrita a mano (`quien` con varios = el mismo trabajo para todos). */
  lectura: Lectura[];
  esperado: EsperadaPersona[];
  /** Todos los de `esperado` hacen el mismo trabajo: mismo tipo, título y tiempo. */
  igual?: boolean;
  /** Cantidades del pedido completo que no se pueden perder (Cámara: 24, Tubería: 100 m…). */
  cantidades?: Record<string, number>;
  /** Preguntas que debe hacer. [] = tiene todo y no debe frenar con ninguna obligatoria. */
  pregunta?: ClavePregunta[];
};

type Lectura = Omit<AccionIA, 'quien'> & { quien: string[] };

const L = (quien: string[], tipo: AccionIA['tipo'], titulo: string, x: Partial<Lectura> = {}): Lectura => ({
  tipo, sub: null, titulo, detalle: null, quien, cliente: null, lugar: null, inicio: null, limite: null, min: null,
  prio: 'Media', encargo: null, comp: null, cant: null, elem: null, duda: null, ...x,
});
const e = (n: string, c: number, u: 'pza' | 'm' = 'pza') => ({ n, c, u, f: null });

const H = 'Héctor Zamudio Prieto';
const B = 'Bruno Alcázar Rey';
const N = 'Nadia Quintero Sol';
const U = 'Ulises Barrón Vela';
const E = 'Elisa Montero Paz';
const M = 'Marisol Tejeda Ríos';
const G = 'Gael Santoyo Mier';
const ALA = 'Instituto Alameda';
const VAL = 'Universidad Valle Alto';
const MIR = 'Cafés Mirador';
const LUN = 'Farmacias Luna Clara';
const PEN = 'Suministros Peñalba';
const COS = 'Hotel Costa Azul';
const NOP = 'Textiles Nopalera';

const INST = 'proyectos.instalacion';
const CABL = 'proyectos.cableado';
const DOCU = 'proyectos.documentacion';
const obra = [INST, CABL];

export const CASOS_INTERPRETACION: CasoInterpretacion[] = [
  // ── 1. El pedido de Adam y parecidos: dos o más personas, el mismo trabajo, cliente de proyecto ─────────────
  {
    id: 'i01', grupo: 'Mismo trabajo, cliente de proyecto',
    mensajes: ['Héctor y Bruno van a instalar 24 cámaras y 8 nuevos puntos de red en Instituto Alameda, con 100 m de tubería, mañana'],
    lectura: [L([H, B], 'proyecto', 'Instalar 24 cámaras y 8 puntos de red en Instituto Alameda', { cliente: ALA, inicio: MANANA, cant: 24, detalle: '100 m de tubería.', elem: [e('Cámara', 24), e('Punto de red', 8), e('Tubería', 100, 'm')] })],
    esperado: [
      { persona: 1, clave: INST, cliente: 101, proyecto: 301, sucursal: 201, min: [420, 480], dia: MANANA },
      { persona: 2, clave: INST, cliente: 101, proyecto: 301, sucursal: 201, min: [420, 480], dia: MANANA },
    ],
    igual: true, cantidades: { 'Cámara': 24, Nodo: 8, 'Tubería': 100 }, pregunta: ['dias'],
  },
  {
    id: 'i02', grupo: 'Mismo trabajo, cliente de proyecto',
    mensajes: ['que Bruno y Ulises pongan 6 cámaras en el Alameda el jueves a las 9'],
    lectura: [L([B, U], 'obra', 'Instalar 6 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${JUEVES} 09:00`, cant: 6, elem: [e('Cámara', 6)] })],
    esperado: [2, 4].map((persona) => ({ persona, clave: INST, cliente: 101, proyecto: 301, sucursal: 201, min: [140, 160] as [number, number], dia: JUEVES, hora: '09:00' })),
    igual: true, cantidades: { 'Cámara': 6 }, pregunta: [],
  },
  {
    id: 'i03', grupo: 'Mismo trabajo, cliente de proyecto',
    mensajes: ['Héctor, Bruno y Ulises van a tirar 90 metros de tubería y 12 nodos en Alameda mañana a las 8'],
    lectura: [L([H, B, U], 'tarea', 'Tirar tubería y 12 nodos en Instituto Alameda', { sub: 'Cableado y canalización', cliente: ALA, inicio: `${MANANA} 08:00`, cant: 12, elem: [e('Tubería', 90, 'm'), e('Nodo', 12)] })],
    esperado: [1, 2, 4].map((persona) => ({ persona, clave: CABL, cliente: 101, proyecto: 301, min: [290, 310] as [number, number], dia: MANANA, hora: '08:00' })),
    igual: true, cantidades: { Nodo: 12, 'Tubería': 90 }, pregunta: [],
  },
  {
    id: 'i04', grupo: 'Mismo trabajo, cliente de proyecto',
    mensajes: ['Manda a Héctor con Nadia a configurar los 3 grabadores del Alameda, hoy a las 12, les toma 2 horas'],
    lectura: [L([H, N], 'proyecto', 'Configurar 3 grabadores en Instituto Alameda', { cliente: ALA, inicio: `${HOY} 12:00`, min: 120, cant: 3, elem: [e('Grabador', 3)] })],
    esperado: [1, 3].map((persona) => ({ persona, clave: 'proyectos.configuracion', cliente: 101, proyecto: 301, min: 120, dia: HOY, hora: '12:00' })),
    igual: true, pregunta: [],
  },
  {
    id: 'i05', grupo: 'Mismo trabajo, cliente de proyecto',
    mensajes: ['Bruno y Ulises: puesta en marcha y pruebas de las 10 cámaras del Alameda, viernes 10 am, 3 horas'],
    lectura: [L([B, U], 'proyecto', 'Pruebas y puesta en marcha de 10 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${VIERNES} 10:00`, min: 180, cant: 10, elem: [e('Cámara', 10)] })],
    esperado: [2, 4].map((persona) => ({ persona, clave: 'proyectos.pruebas', cliente: 101, proyecto: 301, min: 180, dia: VIERNES, hora: '10:00' })),
    igual: true, pregunta: [],
  },
  // ── 2. Papeles distintos en el mismo pedido ─────────────────────────────────────────────────────────────────
  {
    id: 'i06', grupo: 'Papeles repartidos',
    mensajes: ['En Instituto Alameda mañana: Elisa va a documentar todo y Bruno y Ulises van a hacer todo el tema de instalación de 8 cámaras'],
    lectura: [
      L([E], 'proyecto', 'Documentar la instalación en Instituto Alameda', { cliente: ALA, inicio: MANANA }),
      L([B, U], 'proyecto', 'Instalar 8 cámaras en Instituto Alameda', { cliente: ALA, inicio: MANANA, cant: 8, elem: [e('Cámara', 8)] }),
    ],
    esperado: [
      { persona: 5, clave: DOCU, cliente: 101, proyecto: 301, dia: MANANA },
      { persona: 2, clave: INST, cliente: 101, proyecto: 301, min: [180, 210], dia: MANANA },
      { persona: 4, clave: INST, cliente: 101, proyecto: 301, min: [180, 210], dia: MANANA },
    ],
    cantidades: { 'Cámara': 8 }, pregunta: [],
  },
  {
    id: 'i07', grupo: 'Papeles repartidos',
    mensajes: ['Héctor tira la tubería, 60 metros, y Nadia configura el NVR, los dos mañana en Alameda'],
    lectura: [
      L([H], 'tarea', 'Tirar 60 m de tubería en Instituto Alameda', { sub: 'Cableado y canalización', cliente: ALA, inicio: MANANA, elem: [e('Tubería', 60, 'm')] }),
      L([N], 'tarea', 'Configurar el NVR en Instituto Alameda', { sub: 'Configuración y soporte remoto', cliente: ALA, inicio: MANANA, elem: [e('NVR', 1)] }),
    ],
    esperado: [
      { persona: 1, clave: CABL, cliente: 101, proyecto: 301, min: [230, 250], dia: MANANA },
      { persona: 3, clave: 'proyectos.configuracion', cliente: 101, proyecto: 301, min: [20, 60], dia: MANANA },
    ],
    cantidades: { 'Tubería': 60 }, pregunta: [],
  },
  {
    id: 'i08', grupo: 'Papeles repartidos',
    mensajes: ['Bruno instala 4 cámaras y Ulises instala 6 cámaras en el Alameda mañana'],
    lectura: [
      L([B], 'proyecto', 'Instalar 4 cámaras en Instituto Alameda', { cliente: ALA, inicio: MANANA, cant: 4, elem: [e('Cámara', 4)] }),
      L([U], 'proyecto', 'Instalar 6 cámaras en Instituto Alameda', { cliente: ALA, inicio: MANANA, cant: 6, elem: [e('Cámara', 6)] }),
    ],
    esperado: [
      { persona: 2, clave: INST, proyecto: 301, min: [205, 215], dia: MANANA },
      { persona: 4, clave: INST, proyecto: 301, min: [295, 305], dia: MANANA },
    ],
    pregunta: [],
  },
  {
    id: 'i09', grupo: 'Papeles repartidos',
    mensajes: ['Mañana en Farmacias Luna Clara Nadia hace el mantenimiento de 10 cámaras y Elisa entrega el reporte del servicio'],
    lectura: [
      L([N], 'servicio', 'Dar mantenimiento a 10 cámaras en Farmacias Luna Clara', { sub: 'PREVENTIVO', cliente: LUN, inicio: MANANA, cant: 10, elem: [e('Cámara', 10)] }),
      L([E], 'administrativa', 'Hacer el reporte del servicio de Farmacias Luna Clara', { cliente: LUN, inicio: MANANA }),
    ],
    esperado: [
      { persona: 3, clave: 'servicios.preventivo', cliente: 104, sucursal: 207, min: [165, 235], dia: MANANA },
      { persona: 5, clave: 'servicios.documentacion', cliente: 104, dia: MANANA },
    ],
    pregunta: [],
  },
  {
    id: 'i10', grupo: 'Papeles repartidos',
    mensajes: ['Cada uno instala 4 cámaras: Bruno y Ulises, mañana en Alameda'],
    lectura: [L([B, U], 'proyecto', 'Instalar 4 cámaras en Instituto Alameda', { cliente: ALA, inicio: MANANA, cant: 4, elem: [e('Cámara', 4)] })],
    esperado: [2, 4].map((persona) => ({ persona, clave: INST, proyecto: 301, min: [205, 215] as [number, number], dia: MANANA })),
    igual: true, pregunta: [],
  },
  // ── 3. Cliente de servicio ──────────────────────────────────────────────────────────────────────────────────
  {
    id: 'i11', grupo: 'Cliente de servicio',
    mensajes: ['Héctor y Nadia vayan a revisar por qué no graban las cámaras de Farmacias Luna Clara, hoy a las 11'],
    lectura: [L([H, N], 'servicio', 'Revisar cámaras que no graban en Farmacias Luna Clara', { sub: 'CORRECTIVO', cliente: LUN, inicio: `${HOY} 11:00`, elem: null })],
    esperado: [1, 3].map((persona) => ({ persona, clave: 'servicios.correctivo', cliente: 104, sucursal: 207, dia: HOY, hora: '11:00' })),
    igual: true, pregunta: [],
  },
  {
    id: 'i12', grupo: 'Cliente de servicio',
    mensajes: ['Gael y Nadia mantenimiento preventivo a 16 cámaras y 2 grabadores en Cafés Mirador Plaza Dorada, viernes de 10 a 2'],
    lectura: [L([G, N], 'servicio', 'Mantenimiento preventivo a 16 cámaras y 2 grabadores en Cafés Mirador Plaza Dorada', { sub: 'PREVENTIVO', cliente: MIR, lugar: 'Plaza Dorada', inicio: `${VIERNES} 10:00`, cant: 16, elem: [e('Cámara', 16), e('Grabador', 2)] })],
    esperado: [7, 3].map((persona) => ({ persona, clave: 'servicios.preventivo', cliente: 103, sucursal: 204, min: 240, dia: VIERNES, hora: '10:00' })),
    igual: true, cantidades: { 'Cámara': 16 }, pregunta: [],
  },
  {
    id: 'i13', grupo: 'Cliente de servicio',
    mensajes: ['Se cayó todo el sistema en Cafés Mirador de Cholula, que Gael vaya ya'],
    lectura: [L([G], 'servicio', 'Atender caída del sistema en Cafés Mirador Cholula', { sub: 'EMERGENCIA', cliente: MIR, lugar: 'Cholula', inicio: `${HOY} 09:00`, prio: 'Alta', comp: 'CRITICA' })],
    esperado: [{ persona: 7, clave: 'servicios.emergencia', cliente: 103, sucursal: 205, dia: HOY }],
    pregunta: [],
  },
  {
    id: 'i14', grupo: 'Cliente de servicio',
    mensajes: ['Nadia cambia 2 cámaras dañadas en Luna Clara mañana a las 4'],
    lectura: [L([N], 'servicio', 'Cambiar 2 cámaras dañadas en Farmacias Luna Clara', { sub: 'CORRECTIVO', cliente: LUN, inicio: `${MANANA} 16:00`, cant: 2, elem: [e('Cámara', 2)] })],
    esperado: [{ persona: 3, clave: 'servicios.correctivo', cliente: 104, sucursal: 207, dia: MANANA, hora: '16:00' }],
    cantidades: { 'Cámara': 2 }, pregunta: [],
  },
  {
    id: 'i15', grupo: 'Cliente de servicio',
    mensajes: ['Héctor lleva el traslado de refacciones a Cafés Mirador Atlixco el jueves a las 9'],
    lectura: [L([H], 'tarea', 'Traslado de refacciones a Cafés Mirador Atlixco', { sub: 'Entrega', cliente: MIR, lugar: 'Atlixco', inicio: `${JUEVES} 09:00` })],
    esperado: [{ persona: 1, clave: 'servicios.traslado', cliente: 103, sucursal: 206, dia: JUEVES, hora: '09:00' }],
    pregunta: [],
  },
  // ── 4. Cliente con los dos tipos: decide el trabajo ─────────────────────────────────────────────────────────
  {
    // Adam, 27-12-2026: con proyecto y servicio a la vez «siempre se debe de aclarar»; mientras, Proyectos.
    id: 'i16', grupo: 'Cliente de proyecto y de servicio',
    mensajes: ['Bruno y Ulises instalan 10 access points en Hotel Costa Azul mañana'],
    lectura: [L([B, U], 'proyecto', 'Instalar 10 access points en Hotel Costa Azul', { cliente: COS, inicio: MANANA, cant: 10, elem: [e('Access point', 10)] })],
    esperado: [2, 4].map((persona) => ({ persona, clave: INST, cliente: 106, proyecto: 304, sucursal: 208, min: [230, 250] as [number, number], dia: MANANA })),
    igual: true, cantidades: { 'Access point': 10 }, pregunta: ['que'],
  },
  {
    id: 'i17', grupo: 'Cliente de proyecto y de servicio',
    mensajes: ['En el Costa Azul no abre la puerta del control de acceso, que la vea Nadia hoy a la 1'],
    lectura: [L([N], 'servicio', 'Revisar puerta del control de acceso que no abre en Hotel Costa Azul', { sub: 'CORRECTIVO', cliente: COS, inicio: `${HOY} 13:00`, elem: [e('Control de acceso', 1)] })],
    esperado: [{ persona: 3, clave: 'proyectos.correccion', cliente: 106, sucursal: 208, dia: HOY, hora: '13:00' }],
    pregunta: ['que'],
  },
  // ── 5. Varios proyectos, sin proyecto o sin registrar: preguntar ────────────────────────────────────────────
  {
    id: 'i18', grupo: 'Falta un dato: preguntar',
    mensajes: ['Héctor y Bruno instalan 5 lectoras en la Universidad Valle Alto campus Lomas mañana a las 9'],
    lectura: [L([H, B], 'proyecto', 'Instalar 5 lectoras en Universidad Valle Alto', { cliente: VAL, lugar: 'Campus Lomas', inicio: `${MANANA} 09:00`, cant: 5, elem: [e('Lector', 5)] })],
    esperado: [1, 2].map((persona) => ({ persona, clave: INST, cliente: 102, sucursal: 203, min: [120, 145] as [number, number], dia: MANANA, hora: '09:00' })),
    igual: true, cantidades: { Lector: 5 }, pregunta: ['proyecto'],
  },
  {
    id: 'i19', grupo: 'Falta un dato: preguntar',
    mensajes: ['Nadia da mantenimiento a las cámaras de Cafés Mirador el jueves'],
    lectura: [L([N], 'servicio', 'Dar mantenimiento a las cámaras de Cafés Mirador', { sub: 'PREVENTIVO', cliente: MIR, inicio: JUEVES })],
    esperado: [{ persona: 3, clave: 'servicios.preventivo', cliente: 103, dia: JUEVES }],
    pregunta: ['lugar'],
  },
  {
    id: 'i20', grupo: 'Falta un dato: preguntar',
    mensajes: ['Bruno instala 3 cámaras en Plásticos Orizaba mañana'],
    lectura: [L([B], 'proyecto', 'Instalar 3 cámaras en Plásticos Orizaba', { cliente: 'Plásticos Orizaba', inicio: MANANA, cant: 3, elem: [e('Cámara', 3)] })],
    esperado: [{ persona: 2, cliente: null, min: [160, 170], dia: MANANA }],
    cantidades: { 'Cámara': 3 }, pregunta: ['cliente'],
  },
  {
    id: 'i21', grupo: 'Falta un dato: preguntar',
    mensajes: ['Hay que instalar 4 cámaras en el Alameda mañana'],
    lectura: [L([], 'proyecto', 'Instalar 4 cámaras en Instituto Alameda', { cliente: ALA, inicio: MANANA, cant: 4, elem: [e('Cámara', 4)] })],
    esperado: [],
    pregunta: ['quien'],
  },
  {
    id: 'i22', grupo: 'Falta un dato: preguntar',
    mensajes: ['Que Elisa haga la cotización'],
    lectura: [L([E], 'comercial', 'Hacer la cotización')],
    esperado: [{ persona: 5 }],
    pregunta: ['que'],
  },
  {
    id: 'i23', grupo: 'Falta un dato: preguntar',
    mensajes: ['Bruno y Ulises van a cablear en Textiles Nopalera, 200 metros de cable, el viernes'],
    lectura: [L([B, U], 'proyecto', 'Cablear 200 m de cable en Textiles Nopalera', { cliente: NOP, inicio: VIERNES, elem: [e('Cable', 200, 'm')] })],
    esperado: [2, 4].map((persona) => ({ persona, clave: CABL, cliente: 107, min: [195, 205] as [number, number], dia: VIERNES })),
    igual: true, cantidades: { Cable: 200 }, pregunta: ['lugar'],
  },
  // ── 6. Sucursal, ubicación y traslado ───────────────────────────────────────────────────────────────────────
  {
    id: 'i24', grupo: 'Sucursal y traslado',
    mensajes: ['Héctor y Bruno se trasladan a la Universidad Valle Alto campus Centro a instalar 2 cámaras del proyecto de control de acceso bibliotecas, mañana 10 am'],
    lectura: [L([H, B], 'proyecto', 'Instalar 2 cámaras en Universidad Valle Alto Campus Centro, control de acceso bibliotecas', { cliente: VAL, lugar: 'Campus Centro', inicio: `${MANANA} 10:00`, cant: 2, elem: [e('Cámara', 2)] })],
    esperado: [1, 2].map((persona) => ({ persona, clave: INST, cliente: 102, proyecto: 302, sucursal: 202, dia: MANANA, hora: '10:00' })),
    igual: true, pregunta: [],
  },
  {
    id: 'i25', grupo: 'Sucursal y traslado',
    mensajes: ['Gael va a la sucursal de Cholula de Cafés Mirador a cambiar el switch hoy a las 5'],
    lectura: [L([G], 'servicio', 'Cambiar el switch en Cafés Mirador Cholula', { sub: 'CORRECTIVO', cliente: MIR, lugar: 'Cholula', inicio: `${HOY} 17:00`, elem: [e('Switch', 1)] })],
    esperado: [{ persona: 7, clave: 'servicios.correctivo', cliente: 103, sucursal: 205, dia: HOY, hora: '17:00' }],
    pregunta: [],
  },
  {
    id: 'i26', grupo: 'Sucursal y traslado',
    mensajes: ['Bruno instala 2 bocinas en Textiles Nopalera, la ubicación es Camino Real 55, San Martín, mañana a las 9'],
    lectura: [L([B], 'proyecto', 'Instalar 2 bocinas en Textiles Nopalera', { cliente: NOP, lugar: 'Camino Real 55, San Martín', inicio: `${MANANA} 09:00`, cant: 2, elem: [e('Bocina', 2)] })],
    esperado: [{ persona: 2, clave: INST, cliente: 107, min: [115, 125], dia: MANANA, hora: '09:00' }],
    cantidades: { Bocina: 2 }, pregunta: [],
  },
  // ── 7. Tiempo pedido, dicho de muchas formas ────────────────────────────────────────────────────────────────
  {
    id: 'i27', grupo: 'Tiempo pedido',
    mensajes: ['Héctor y Bruno en Alameda mañana de 8 a 3 instalando 12 cámaras'],
    lectura: [L([H, B], 'proyecto', 'Instalar 12 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${MANANA} 08:00`, cant: 12, elem: [e('Cámara', 12)] })],
    esperado: [1, 2].map((persona) => ({ persona, clave: INST, proyecto: 301, min: 420, dia: MANANA, hora: '08:00' })),
    igual: true, cantidades: { 'Cámara': 12 }, pregunta: [],
  },
  {
    id: 'i28', grupo: 'Tiempo pedido',
    mensajes: ['Ulises y Bruno, el viernes a las 9 en Alameda, tienen hasta las 2 para dejar los 6 nodos'],
    lectura: [L([U, B], 'proyecto', 'Dejar 6 nodos en Instituto Alameda', { cliente: ALA, inicio: `${VIERNES} 09:00`, limite: `${VIERNES} 14:00`, cant: 6, elem: [e('Nodo', 6)] })],
    esperado: [4, 2].map((persona) => ({ persona, clave: obra, proyecto: 301, min: 300, dia: VIERNES, hora: '09:00' })),
    igual: true, cantidades: { Nodo: 6 }, pregunta: [],
  },
  {
    id: 'i29', grupo: 'Tiempo pedido',
    mensajes: ['Nadia 3 horas y media en Farmacias Luna Clara mañana a las 11 dando mantenimiento a 20 cámaras'],
    lectura: [L([N], 'servicio', 'Dar mantenimiento a 20 cámaras en Farmacias Luna Clara', { sub: 'PREVENTIVO', cliente: LUN, inicio: `${MANANA} 11:00`, cant: 20, elem: [e('Cámara', 20)] })],
    esperado: [{ persona: 3, clave: 'servicios.preventivo', cliente: 104, min: 210, dia: MANANA, hora: '11:00' }],
    cantidades: { 'Cámara': 20 }, pregunta: [],
  },
  {
    id: 'i30', grupo: 'Tiempo pedido',
    mensajes: ['Héctor y Ulises se avientan toda la jornada mañana en el Alameda montando 7 cámaras'],
    lectura: [L([H, U], 'proyecto', 'Montar 7 cámaras en Instituto Alameda', { cliente: ALA, inicio: MANANA, cant: 7, elem: [e('Cámara', 7)] })],
    esperado: [1, 4].map((persona) => ({ persona, clave: INST, proyecto: 301, min: 480, dia: MANANA })),
    igual: true, cantidades: { 'Cámara': 7 }, pregunta: [],
  },
  {
    id: 'i31', grupo: 'Tiempo pedido',
    mensajes: ['Gael medio día el jueves en Hotel Costa Azul revisando el switch que falla'],
    lectura: [L([G], 'servicio', 'Revisar el switch que falla en Hotel Costa Azul', { sub: 'CORRECTIVO', cliente: COS, inicio: JUEVES, elem: [e('Switch', 1)] })],
    esperado: [{ persona: 7, clave: 'proyectos.correccion', cliente: 106, min: 240, dia: JUEVES }],
    pregunta: ['que'],
  },
  {
    id: 'i32', grupo: 'Tiempo pedido',
    mensajes: ['Elisa 45 minutos hoy a las 12 para el reporte del proyecto del Alameda, y Bruno 2 horas a las 3 ahí mismo probando las cámaras'],
    lectura: [
      L([E], 'administrativa', 'Hacer el reporte del proyecto de Instituto Alameda', { cliente: ALA, inicio: `${HOY} 12:00`, min: 45 }),
      L([B], 'proyecto', 'Probar las cámaras en Instituto Alameda', { cliente: ALA, inicio: `${HOY} 15:00`, min: 120 }),
    ],
    esperado: [
      { persona: 5, clave: DOCU, proyecto: 301, min: 45, dia: HOY, hora: '12:00' },
      { persona: 2, clave: 'proyectos.pruebas', proyecto: 301, min: 120, dia: HOY, hora: '15:00' },
    ],
    pregunta: [],
  },
  // ── 8. Varios días ──────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'i33', grupo: 'Varios días',
    mensajes: ['Bruno y Ulises instalan 20 cámaras en Alameda del jueves al viernes'],
    lectura: [L([B, U], 'proyecto', 'Instalar 20 cámaras en Instituto Alameda', { cliente: ALA, inicio: JUEVES, limite: VIERNES, cant: 20, elem: [e('Cámara', 20)] })],
    esperado: [2, 4].flatMap((persona) => [JUEVES, VIERNES].map((dia) => ({ persona, clave: INST, proyecto: 301, min: [225, 245] as [number, number], dia }))),
    cantidades: { 'Cámara': 20 }, pregunta: [],
  },
  {
    id: 'i34', grupo: 'Varios días',
    mensajes: ['Héctor y Bruno van a estar 2 días en el Alameda desde el lunes metiendo 300 metros de cable'],
    lectura: [L([H, B], 'proyecto', 'Meter 300 m de cable en Instituto Alameda', { cliente: ALA, inicio: LUNES, elem: [e('Cable', 300, 'm')] })],
    esperado: [1, 2].flatMap((persona) => [LUNES, '2026-11-17'].map((dia) => ({ persona, clave: CABL, proyecto: 301, min: [145, 155] as [number, number], dia }))),
    cantidades: { Cable: 300 }, pregunta: [],
  },
  // ── 9. Comercial e interno ──────────────────────────────────────────────────────────────────────────────────
  {
    id: 'i35', grupo: 'Comercial e interno',
    mensajes: ['Marisol manda la cotización de 50 cámaras a Suministros Peñalba hoy'],
    lectura: [L([M], 'comercial', 'Enviar cotización de 50 cámaras a Suministros Peñalba', { cliente: PEN, inicio: HOY, cant: 50, elem: [e('Cámara', 50)] })],
    esperado: [{ persona: 6, clave: 'comercial.cotizacion', dia: HOY }],
    pregunta: [],
  },
  {
    id: 'i36', grupo: 'Comercial e interno',
    mensajes: ['Marisol y Elisa hacen la cotización del proyecto del Alameda para mañana'],
    lectura: [L([M, E], 'comercial', 'Hacer la cotización del proyecto de Instituto Alameda', { cliente: ALA, limite: MANANA })],
    esperado: [6, 5].map((persona) => ({ persona, clave: 'proyectos.cotizacion', cliente: 101, proyecto: 301 })),
    igual: true, pregunta: [],
  },
  {
    id: 'i37', grupo: 'Comercial e interno',
    mensajes: ['Elisa y Marisol acomoden la bodega hoy de 4 a 6'],
    lectura: [L([E, M], 'tarea', 'Acomodar la bodega', { sub: 'Preparación de equipo', lugar: 'bodega', inicio: `${HOY} 16:00` })],
    esperado: [5, 6].map((persona) => ({ persona, clave: 'operativo.almacen', cliente: null, min: 120, dia: HOY, hora: '16:00' })),
    igual: true, pregunta: [],
  },
  // ── 10. Contestar o corregir en un segundo mensaje ──────────────────────────────────────────────────────────
  {
    id: 'i38', grupo: 'Contestar en el chat',
    mensajes: ['Héctor y Bruno instalan 5 lectoras en la Universidad Valle Alto mañana a las 9', 'es del proyecto de control de acceso, en campus Lomas'],
    lectura: [L([H, B], 'proyecto', 'Instalar 5 lectoras en Universidad Valle Alto, control de acceso bibliotecas', { cliente: VAL, lugar: 'Campus Lomas', inicio: `${MANANA} 09:00`, cant: 5, elem: [e('Lector', 5)] })],
    esperado: [1, 2].map((persona) => ({ persona, clave: INST, cliente: 102, proyecto: 302, sucursal: 203, dia: MANANA, hora: '09:00' })),
    igual: true, cantidades: { Lector: 5 }, pregunta: [],
  },
  {
    id: 'i39', grupo: 'Contestar en el chat',
    mensajes: ['Bruno y Ulises ponen 8 cámaras en el Alameda mañana a las 9', 'perdón, son 6 cámaras, y que empiecen a las 11'],
    lectura: [L([B, U], 'proyecto', 'Instalar 6 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${MANANA} 11:00`, cant: 6, elem: [e('Cámara', 6)] })],
    esperado: [2, 4].map((persona) => ({ persona, clave: INST, proyecto: 301, min: [140, 160] as [number, number], dia: MANANA, hora: '11:00' })),
    igual: true, cantidades: { 'Cámara': 6 }, pregunta: [],
  },
  {
    id: 'i40', grupo: 'Contestar en el chat',
    mensajes: ['Nadia da mantenimiento a 8 cámaras de Cafés Mirador el jueves a las 10', 'en la de Plaza Dorada, y dale 3 horas'],
    lectura: [L([N], 'servicio', 'Dar mantenimiento a 8 cámaras en Cafés Mirador Plaza Dorada', { sub: 'PREVENTIVO', cliente: MIR, lugar: 'Plaza Dorada', inicio: `${JUEVES} 10:00`, cant: 8, min: 180, elem: [e('Cámara', 8)] })],
    esperado: [{ persona: 3, clave: 'servicios.preventivo', cliente: 103, sucursal: 204, min: 180, dia: JUEVES, hora: '10:00' }],
    cantidades: { 'Cámara': 8 }, pregunta: [],
  },
  // ── 11. Dictado con muletillas, cantidades en palabras y desorden ───────────────────────────────────────────
  {
    id: 'i41', grupo: 'Dictado desordenado',
    mensajes: ['este, a ver, mañana Héctor y Bruno, o sea los dos, van a ir al Alameda y van a poner veinticuatro cámaras, ocho puntos de red y como cien metros de tubería, de ocho a cinco'],
    lectura: [L([H, B], 'obra', 'Instalar cámaras y puntos de red en Instituto Alameda', { cliente: ALA, inicio: `${MANANA} 08:00`, elem: [e('Cámara', 24), e('Punto de red', 8), e('Tubería', 100, 'm')] })],
    esperado: [1, 2].map((persona) => ({ persona, clave: INST, cliente: 101, proyecto: 301, sucursal: 201, min: 480, dia: MANANA, hora: '08:00' })),
    igual: true, cantidades: { 'Cámara': 24, Nodo: 8, 'Tubería': 100 }, pregunta: [],
  },
  {
    id: 'i42', grupo: 'Dictado desordenado',
    mensajes: ['oye y lo del Costa Azul, eso que vaya Ulises con Bruno el lunes temprano a dejar treinta nodos'],
    lectura: [L([U, B], 'proyecto', 'Dejar 30 nodos en Hotel Costa Azul', { cliente: COS, inicio: LUNES, cant: 30, elem: [e('Nodo', 30)] })],
    esperado: [4, 2].map((persona) => ({ persona, clave: obra, cliente: 106, proyecto: 304, min: [420, 480] as [number, number], dia: LUNES })),
    igual: true, cantidades: { Nodo: 30 }, pregunta: ['que', 'dias'],
  },
  {
    id: 'i43', grupo: 'Dictado desordenado',
    mensajes: ['Gael y Nadia, chequen en Luna Clara una cámara que se ve borrosa y de paso denle mante a otras 5, el viernes a las 10'],
    lectura: [L([G, N], 'servicio', 'Revisar una cámara borrosa y dar mantenimiento a 5 cámaras en Farmacias Luna Clara', { sub: 'PREVENTIVO', cliente: LUN, inicio: `${VIERNES} 10:00`, cant: 6, elem: [e('Cámara', 6)] })],
    esperado: [7, 3].map((persona) => ({ persona, clave: ['servicios.preventivo', 'servicios.correctivo'], cliente: 104, sucursal: 207, dia: VIERNES, hora: '10:00' })),
    igual: true, pregunta: [],
  },
  {
    id: 'i44', grupo: 'Dictado desordenado',
    mensajes: ['Levantamiento en Textiles Nopalera con Héctor y Ulises, Camino Real 55, el jueves de 9 a 12'],
    lectura: [L([H, U], 'tarea', 'Levantamiento en Textiles Nopalera', { sub: 'Levantamiento', cliente: NOP, lugar: 'Camino Real 55', inicio: `${JUEVES} 09:00` })],
    esperado: [1, 4].map((persona) => ({ persona, clave: 'proyectos.levantamiento', cliente: 107, min: 180, dia: JUEVES, hora: '09:00' })),
    igual: true, pregunta: [],
  },
];
