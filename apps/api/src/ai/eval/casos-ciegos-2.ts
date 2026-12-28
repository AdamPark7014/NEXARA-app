/**
 * Segunda tanda CIEGA de «Asignar con IA»: 40 pedidos hablados, distintos de los de `casos-ciegos.ts`. Quien los
 * escribió no vio cómo los resuelve el código ni corrió la medición; el esperado sale solo de las reglas del dueño y de
 * las cuentas ya documentadas en los otros dos archivos. No ajustar un esperado para que pase: si uno está mal,
 * corregirlo explicando por qué. Usa el mismo catálogo inventado y el mismo «hoy» (martes 10 de noviembre de 2026,
 * 09:00 en Ciudad de México).
 *
 * Cuentas que se usan: instalar = 45 por equipo + 30; nodo = 45; tubería, canaleta y charola = 4 por metro; cable y
 * fibra = 2 por metro; configurar = 10 por equipo + 15; mantenimiento = 15 por equipo + 20. Todo se divide entre las
 * personas; al mantenimiento se le suman 60 a cada una. El rango es la cuenta ± 10.
 */
import { HOY, type CasoInterpretacion, type EsperadaPersona } from './casos-interpretacion.js';

type Lectura = CasoInterpretacion['lectura'][number];

const L = (quien: string[], tipo: Lectura['tipo'], titulo: string, x: Partial<Lectura> = {}): Lectura => ({
  tipo, sub: null, titulo, detalle: null, quien, cliente: null, lugar: null, inicio: null, limite: null, min: null,
  prio: 'Media', encargo: null, comp: null, cant: null, elem: null, duda: null, ...x,
});
const e = (n: string, c: number, u: 'pza' | 'm' = 'pza') => ({ n, c, u, f: null });
/** Lo mismo para cada persona. */
const todos = (personas: number[], x: Omit<EsperadaPersona, 'persona'>): EsperadaPersona[] => personas.map((persona) => ({ persona, ...x }));

const MANANA = '2026-11-11';
const JUEVES = '2026-11-12';
const VIERNES = '2026-11-13';
const LUNES = '2026-11-16';
const MIERCOLES_18 = '2026-11-18';
const JUEVES_19 = '2026-11-19';
const VIERNES_20 = '2026-11-20';
const SEMANA_QUE_ENTRA = [LUNES, '2026-11-17', MIERCOLES_18, JUEVES_19, VIERNES_20];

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
const CONF = 'proyectos.configuracion';
const CORR = 'servicios.correctivo';
/** Nodos o canalización junto con equipos: cualquiera de los dos es correcto. */
const obra = [INST, CABL];
/** Mantenimiento con cantidad de equipos: el catálogo tiene dos tipos que lo describen. */
const mante = ['servicios.preventivo', 'servicios.mantenimiento'];
const alameda = { cliente: 101, proyecto: 301, sucursal: 201 } as const;
const hotel = { cliente: 106, proyecto: 304, sucursal: 208 } as const;

export const CASOS_CIEGOS_2: CasoInterpretacion[] = [
  // ── 1. Varias personas, el mismo trabajo ────────────────────────────────────────────────────────────────────
  {
    // La misma pieza en dos lugares se suma: 6 + 7 = 13. (13 × 45 + 30) ÷ 2 = 307.5
    id: 'd01', grupo: 'Mismo trabajo',
    mensajes: ['oye, para el lunes que viene necesito que Bruno con Héctor me dejen en el Alameda media docena de cámaras en la planta baja y otras siete arriba, que lleguen cuarto para las nueve'],
    lectura: [L([B, H], 'proyecto', 'Instalar 13 cámaras en Instituto Alameda', { detalle: '6 en planta baja y 7 arriba.', cliente: ALA, inicio: `${LUNES} 08:45`, cant: 13, elem: [e('Cámara', 6), e('Cámara', 7)] })],
    esperado: todos([2, 1], { clave: INST, ...alameda, min: [297, 318], dia: LUNES, hora: '08:45' }),
    igual: true, cantidades: { 'Cámara': 13 }, pregunta: [],
  },
  {
    // 100 × 4 + 40 × 4 + 8 × 45 + 30 = 950 ÷ 3 = 316.7
    id: 'd02', grupo: 'Mismo trabajo',
    mensajes: ['En el Costa Azul, el jueves a las nueve y cuarto, este… Ulises, Gael y Bruno: cien metros de charola, otros cuarenta de canaleta y ya con eso me cuelgan los ocho access points'],
    lectura: [L([U, G, B], 'obra', 'Meter charola y canaleta y colgar 8 access points en Hotel Costa Azul', { cliente: COS, inicio: `${JUEVES} 09:15`, cant: 8, elem: [e('Charola', 100, 'm'), e('Canaleta', 40, 'm'), e('Access point', 8)] })],
    esperado: todos([4, 7, 2], { clave: obra, ...hotel, min: [307, 327], dia: JUEVES, hora: '09:15' }),
    igual: true, cantidades: { Charola: 100, Canaleta: 40, 'Access point': 8 }, pregunta: ['que'],
  },
  {
    // Ayudar no es otro papel: es el mismo trabajo entre dos. (5 × 45 + 30) ÷ 2 = 127.5
    id: 'd03', grupo: 'Mismo trabajo',
    mensajes: ['Héctor va mañana al instituto, el Alameda, a poner cinco bocinas, y que Ulises le eche la mano'],
    lectura: [
      L([H], 'proyecto', 'Instalar 5 bocinas en Instituto Alameda', { cliente: ALA, inicio: MANANA, cant: 5, elem: [e('Bocina', 5)] }),
      L([U], 'proyecto', 'Ayudar a instalar 5 bocinas en Instituto Alameda', { cliente: ALA, inicio: MANANA, cant: 5, elem: [e('Bocina', 5)] }),
    ],
    esperado: todos([1, 4], { clave: INST, ...alameda, min: [117, 138], dia: MANANA }),
    igual: true, cantidades: { Bocina: 5 }, pregunta: [],
  },
  {
    // «Dentro de tres días» desde el martes = viernes. (11 × 15 + 20) ÷ 2 + 60 = 152.5
    id: 'd04', grupo: 'Mismo trabajo',
    mensajes: ['dentro de tres días, al mediodía, Nadia y Gael tienen mantenimiento en el Mirador de Atlixco, son once cámaras'],
    lectura: [L([N, G], 'servicio', 'Dar mantenimiento a 11 cámaras en Cafés Mirador Atlixco', { sub: 'PREVENTIVO', cliente: MIR, lugar: 'Atlixco', inicio: `${VIERNES} 12:00`, cant: 11, elem: [e('Cámara', 11)] })],
    esperado: todos([3, 7], { clave: mante, cliente: 103, sucursal: 206, min: [142, 163], dia: VIERNES, hora: '12:00' }),
    igual: true, cantidades: { 'Cámara': 11 }, pregunta: [],
  },
  {
    // No dicen el cliente, pero el proyecto solo es de uno. (7 × 10 + 15) ÷ 2 = 42.5
    id: 'd05', grupo: 'Mismo trabajo',
    mensajes: ['Gael con Nadia, el jueves a las once, a programar los siete switches de la red del edificio de ciencias, allá en campus Centro'],
    lectura: [L([G, N], 'proyecto', 'Programar 7 switches de la red del edificio de ciencias', { sub: 'Configuración y soporte remoto', lugar: 'Campus Centro', inicio: `${JUEVES} 11:00`, cant: 7, elem: [e('Switch', 7)] })],
    esperado: todos([7, 3], { clave: CONF, cliente: 102, proyecto: 303, sucursal: 202, min: [32, 53], dia: JUEVES, hora: '11:00' }),
    igual: true, cantidades: { Switch: 7 }, pregunta: [],
  },
  {
    // No dijeron cuántos equipos: la duración no se revisa.
    id: 'd06', grupo: 'Mismo trabajo',
    mensajes: ['El diecinueve a las diez, Nadia y Gael levantan todo el inventario de Luna Clara, marca, modelo y serie, y de una vez le dan su mantenimiento a cada equipo'],
    lectura: [L([N, G], 'servicio', 'Levantar inventario y dar mantenimiento a cada equipo en Farmacias Luna Clara', { sub: 'PREVENTIVO', detalle: 'Marca, modelo y serie.', cliente: LUN, inicio: `${JUEVES_19} 10:00` })],
    esperado: todos([3, 7], { clave: 'servicios.inventario', cliente: 104, sucursal: 207, dia: JUEVES_19, hora: '10:00' }),
    igual: true, pregunta: [],
  },
  // ── 2. Papeles repartidos ───────────────────────────────────────────────────────────────────────────────────
  {
    // Bruno 8 × 45 = 360; Héctor y Ulises 8 × 45 ÷ 2 = 180
    id: 'd07', grupo: 'Papeles repartidos',
    mensajes: ['son dieciséis nodos en el Alameda, el viernes a las ocho: la mitad los saca Bruno solo y la otra mitad entre Héctor y Ulises'],
    lectura: [
      L([B], 'proyecto', 'Dejar 8 nodos en Instituto Alameda', { cliente: ALA, inicio: `${VIERNES} 08:00`, cant: 8, elem: [e('Nodo', 8)] }),
      L([H, U], 'proyecto', 'Dejar 8 nodos en Instituto Alameda', { cliente: ALA, inicio: `${VIERNES} 08:00`, cant: 8, elem: [e('Nodo', 8)] }),
    ],
    esperado: [
      { persona: 2, clave: obra, ...alameda, min: [350, 370], dia: VIERNES, hora: '08:00' },
      ...todos([1, 4], { clave: obra, ...alameda, min: [170, 190], dia: VIERNES, hora: '08:00' }),
    ],
    cantidades: { Nodo: 16 }, pregunta: [],
  },
  {
    // Nadia: lo que dijeron. Bruno y Ulises: (13 × 45 + 30) ÷ 2 = 307.5
    id: 'd08', grupo: 'Papeles repartidos',
    mensajes: ['El lunes en el hotel, el Costa Azul, Bruno y Ulises instalan once access points y dos switches, y Nadia nomás va a supervisarme la obra, unas tres horas'],
    lectura: [
      L([B, U], 'proyecto', 'Instalar 11 access points y 2 switches en Hotel Costa Azul', { cliente: COS, inicio: LUNES, cant: 13, elem: [e('Access point', 11), e('Switch', 2)] }),
      L([N], 'proyecto', 'Supervisar la obra en Hotel Costa Azul', { cliente: COS, inicio: LUNES, min: 180 }),
    ],
    esperado: [
      ...todos([2, 4], { clave: INST, ...hotel, min: [297, 318], dia: LUNES }),
      { persona: 3, clave: 'proyectos.supervision', cliente: 106, proyecto: 304, min: 180, dia: LUNES },
    ],
    cantidades: { 'Access point': 11, Switch: 2 }, pregunta: ['que'],
  },
  {
    // «De mañana en ocho» = miércoles 18.
    id: 'd09', grupo: 'Papeles repartidos',
    mensajes: ["De mañana en ocho, a las once, Gael les da la capacitación a los del Alameda, hora y media, y ese mismo día Héctor y Ulises me desmontan las cuatro cámaras viejas, échales tres horas"],
    lectura: [
      L([G], 'proyecto', 'Dar capacitación al personal de Instituto Alameda', { sub: 'Capacitación', cliente: ALA, inicio: `${MIERCOLES_18} 11:00`, min: 90 }),
      L([H, U], 'proyecto', 'Desmontar 4 cámaras viejas en Instituto Alameda', { cliente: ALA, inicio: MIERCOLES_18, min: 180, cant: 4, elem: [e('Cámara', 4)] }),
    ],
    esperado: [
      { persona: 7, clave: 'proyectos.capacitacion', cliente: 101, proyecto: 301, min: 90, dia: MIERCOLES_18, hora: '11:00' },
      ...todos([1, 4], { clave: 'proyectos.retiro', ...alameda, min: 180, dia: MIERCOLES_18 }),
    ],
    cantidades: { 'Cámara': 4 }, pregunta: [],
  },
  {
    id: 'd10', grupo: 'Papeles repartidos',
    mensajes: ['Lo de Luna Clara del jueves: Gael a las diez y media repara el grabador que ya no prende, dos horas y cuarto, y Elisa acá me arma la cotización de las baterías, tres cuartos de hora'],
    lectura: [
      L([G], 'servicio', 'Reparar el grabador que no prende en Farmacias Luna Clara', { sub: 'CORRECTIVO', cliente: LUN, inicio: `${JUEVES} 10:30`, min: 135, cant: 1, elem: [e('Grabador', 1)] }),
      L([E], 'comercial', 'Hacer la cotización de las baterías de Farmacias Luna Clara', { cliente: LUN, inicio: JUEVES, min: 45 }),
    ],
    esperado: [
      { persona: 7, clave: CORR, cliente: 104, sucursal: 207, min: 135, dia: JUEVES, hora: '10:30' },
      { persona: 5, clave: 'servicios.cotizacion', cliente: 104, min: 45, dia: JUEVES },
    ],
    pregunta: [],
  },
  {
    // Ulises 90 × 4 = 360; Héctor 60 × 4 = 240; Bruno 9 × 45 + 30 = 435
    id: 'd11', grupo: 'Papeles repartidos',
    mensajes: ['jueves, ocho de la mañana, Alameda: de los ciento cincuenta metros de tubería noventa son de Ulises y lo demás de Héctor, y Bruno se queda con las nueve lectoras'],
    lectura: [
      L([U], 'obra', 'Tirar 90 m de tubería en Instituto Alameda', { cliente: ALA, inicio: `${JUEVES} 08:00`, elem: [e('Tubería', 90, 'm')] }),
      L([H], 'obra', 'Tirar 60 m de tubería en Instituto Alameda', { cliente: ALA, inicio: `${JUEVES} 08:00`, elem: [e('Tubería', 60, 'm')] }),
      L([B], 'proyecto', 'Instalar 9 lectoras en Instituto Alameda', { cliente: ALA, inicio: `${JUEVES} 08:00`, cant: 9, elem: [e('Lector', 9)] }),
    ],
    esperado: [
      { persona: 4, clave: CABL, ...alameda, min: [350, 370], dia: JUEVES, hora: '08:00' },
      { persona: 1, clave: CABL, ...alameda, min: [230, 250], dia: JUEVES, hora: '08:00' },
      { persona: 2, clave: INST, ...alameda, min: [425, 445], dia: JUEVES, hora: '08:00' },
    ],
    cantidades: { 'Tubería': 150, Lector: 9 }, pregunta: [],
  },
  // ── 3. Tiempo pedido ────────────────────────────────────────────────────────────────────────────────────────
  {
    // De 8:30 a 13:15 = 285. Su horario empieza a las 10, pero la hora pedida manda.
    id: 'd12', grupo: 'Tiempo pedido',
    mensajes: ['Ya sé que Nadia y Gael entran a las diez, pero el jueves los quiero a las ocho y media en Plaza Dorada, en el café, y salen a la una y cuarto, les tocan catorce cámaras de mantenimiento'],
    lectura: [L([N, G], 'servicio', 'Dar mantenimiento a 14 cámaras en Cafés Mirador Plaza Dorada', { sub: 'PREVENTIVO', cliente: MIR, lugar: 'Plaza Dorada', inicio: `${JUEVES} 08:30`, limite: `${JUEVES} 13:15`, cant: 14, elem: [e('Cámara', 14)] })],
    esperado: todos([3, 7], { clave: mante, cliente: 103, sucursal: 204, min: 285, dia: JUEVES, hora: '08:30' }),
    igual: true, cantidades: { 'Cámara': 14 }, pregunta: [],
  },
  {
    // «Veinte para las tres» = 14:40; una hora cuarenta = 100
    id: 'd13', grupo: 'Tiempo pedido',
    mensajes: ['Hoy a veinte para las tres, Héctor y Bruno en el Costa Azul prueban que suenen las ocho bocinas, una hora cuarenta, no más'],
    lectura: [L([H, B], 'proyecto', 'Probar las 8 bocinas en Hotel Costa Azul', { cliente: COS, inicio: `${HOY} 14:40`, min: 100, cant: 8, elem: [e('Bocina', 8)] })],
    esperado: todos([1, 2], { clave: 'proyectos.pruebas', ...hotel, min: 100, dia: HOY, hora: '14:40' }),
    igual: true, pregunta: ['que'],
  },
  {
    // La cuenta daría 16 × 45 + 30 = 750, pero pidieron cinco horas: 300 y no se pregunta por los días.
    id: 'd14', grupo: 'Tiempo pedido',
    mensajes: ['Ulises me saca las dieciséis cámaras del Alameda en cinco horas, el viernes desde las ocho, él puede'],
    lectura: [L([U], 'proyecto', 'Instalar 16 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${VIERNES} 08:00`, min: 300, cant: 16, elem: [e('Cámara', 16)] })],
    esperado: [{ persona: 4, clave: INST, ...alameda, min: 300, dia: VIERNES, hora: '08:00' }],
    cantidades: { 'Cámara': 16 }, pregunta: [],
  },
  {
    // Trabajo de escritorio con el proyecto dicho: que haya dos campus no obliga a preguntar el lugar.
    id: 'd15', grupo: 'Tiempo pedido',
    mensajes: ['que Elisa y Gael hagan los planos de lo de ciencias, de la Valle Alto, el jueves a la una, y no se me tarden más de dos horas y media'],
    lectura: [L([E, G], 'proyecto', 'Hacer los planos de la red del edificio de ciencias, Universidad Valle Alto', { sub: 'Diseño, CAD y memoria técnica', cliente: VAL, inicio: `${JUEVES} 13:00`, min: 150 })],
    esperado: todos([5, 7], { clave: 'proyectos.planos', cliente: 102, proyecto: 303, min: 150, dia: JUEVES, hora: '13:00' }),
    igual: true, pregunta: [],
  },
  {
    // El mismo trabajo, pero a cada quien le dieron su tiempo: el tiempo pedido manda.
    id: 'd16', grupo: 'Tiempo pedido',
    mensajes: ['Bruno y Ulises mañana a las ocho a meter cable al Costa Azul, son como doscientos cincuenta metros entre los dos, Bruno cuatro horas porque tiene cita y Ulises seis'],
    lectura: [
      L([B], 'proyecto', 'Meter cable en Hotel Costa Azul', { detalle: '250 m entre los dos.', cliente: COS, inicio: `${MANANA} 08:00`, min: 240, elem: [e('Cable', 250, 'm')] }),
      L([U], 'proyecto', 'Meter cable en Hotel Costa Azul', { detalle: '250 m entre los dos.', cliente: COS, inicio: `${MANANA} 08:00`, min: 360, elem: [e('Cable', 250, 'm')] }),
    ],
    esperado: [
      { persona: 2, clave: CABL, ...hotel, min: 240, dia: MANANA, hora: '08:00' },
      { persona: 4, clave: CABL, ...hotel, min: 360, dia: MANANA, hora: '08:00' },
    ],
    pregunta: ['que'],
  },
  // ── 4. El tipo sale del cliente, salvo que el trabajo diga otra cosa ────────────────────────────────────────
  {
    // Cliente de proyecto, pero es una reparación clara. Corregido tras medir: decía «servicios.correctivo», y el alta
    // no guarda un tipo de servicio para un cliente que solo es de proyecto; queda en su proyecto.
    id: 'd17', grupo: 'Tipo según cliente y trabajo',
    mensajes: ['se nos ahogó con la lluvia una cámara del patio del Alameda, que Ulises la repare mañana a las diez, hora y media'],
    lectura: [L([U], 'proyecto', 'Reparar una cámara del patio en Instituto Alameda', { cliente: ALA, inicio: `${MANANA} 10:00`, min: 90, cant: 1, elem: [e('Cámara', 1)] })],
    esperado: [{ persona: 4, clave: 'proyectos.correccion', ...alameda, min: 90, dia: MANANA, hora: '10:00' }],
    pregunta: [],
  },
  {
    // Cliente de servicio: poner equipo nuevo se aclara (proyecto o servicio); mientras, de servicio. En ese catálogo, el trabajo en sitio que no es
    // mantenimiento ni urgencia es el correctivo.
    id: 'd18', grupo: 'Tipo según cliente y trabajo',
    mensajes: ['El lunes a las nueve Héctor y Bruno le ponen a Luna Clara tres cámaras nuevas que pidió, dales tres horas'],
    lectura: [L([H, B], 'proyecto', 'Instalar 3 cámaras nuevas en Farmacias Luna Clara', { cliente: LUN, inicio: `${LUNES} 09:00`, min: 180, cant: 3, elem: [e('Cámara', 3)] })],
    esperado: todos([1, 2], { clave: CORR, cliente: 104, proyecto: null, sucursal: 207, min: 180, dia: LUNES, hora: '09:00' }),
    igual: true, cantidades: { 'Cámara': 3 }, pregunta: ['que'],
  },
  {
    // Una llamada a un cliente que solo está en Servicios se queda en Servicios: cada sección usa sus clientes (22-12-2026).
    id: 'd19', grupo: 'Tipo según cliente y trabajo',
    mensajes: ['Elisa, háblales por teléfono a los de Luna Clara hoy a las doce y cuarto para darle seguimiento a la renovación de su póliza, diez minutitos'],
    lectura: [L([E], 'administrativa', 'Llamar a Farmacias Luna Clara para dar seguimiento a la renovación de la póliza', { cliente: LUN, inicio: `${HOY} 12:15`, min: 10 })],
    esperado: [{ persona: 5, clave: 'servicios.documentacion', min: 10, dia: HOY, hora: '12:15' }],
    pregunta: [],
  },
  // ── 5. Cliente parecido o sin registrar ─────────────────────────────────────────────────────────────────────
  {
    // Se parece a «Hotel Costa Azul» y no es. (7 × 45 + 30) ÷ 2 = 172.5
    id: 'd20', grupo: 'Cliente sin registrar o parecido',
    mensajes: ['Ulises y Héctor instalan siete access points en el Hotel Costa Brava, el viernes a las diez'],
    lectura: [L([U, H], 'proyecto', 'Instalar 7 access points en Hotel Costa Brava', { cliente: 'Hotel Costa Brava', inicio: `${VIERNES} 10:00`, cant: 7, elem: [e('Access point', 7)] })],
    esperado: todos([4, 1], { cliente: null, proyecto: null, min: [162, 183], dia: VIERNES, hora: '10:00' }),
    igual: true, cantidades: { 'Access point': 7 }, pregunta: ['cliente'],
  },
  {
    id: 'd21', grupo: 'Cliente sin registrar o parecido',
    mensajes: ['Gael, mañana a las doce y media, dos horas, en una refaccionaria que se llama El Pistón, dicen que no les graba el equipo'],
    lectura: [L([G], 'servicio', 'Revisar el equipo que no graba en refaccionaria El Pistón', { sub: 'CORRECTIVO', cliente: 'Refaccionaria El Pistón', inicio: `${MANANA} 12:30`, min: 120, elem: [e('Grabador', 1)] })],
    esperado: [{ persona: 7, cliente: null, proyecto: null, min: 120, dia: MANANA, hora: '12:30' }],
    pregunta: ['cliente'],
  },
  // ── 6. Dos trabajos en un solo pedido ───────────────────────────────────────────────────────────────────────
  {
    // Alameda 40 × 4 ÷ 2 = 80; Costa Azul (3 × 45 + 30) ÷ 2 = 82.5
    id: 'd22', grupo: 'Dos trabajos en un pedido',
    mensajes: ['Bruno y Ulises mañana a las ocho tiran cuarenta metros de tubería en el Alameda y ya que acaben se pasan al Costa Azul a colgar tres access points'],
    lectura: [
      L([B, U], 'obra', 'Tirar 40 m de tubería en Instituto Alameda', { cliente: ALA, inicio: `${MANANA} 08:00`, elem: [e('Tubería', 40, 'm')] }),
      L([B, U], 'proyecto', 'Instalar 3 access points en Hotel Costa Azul', { cliente: COS, inicio: MANANA, cant: 3, elem: [e('Access point', 3)] }),
    ],
    esperado: [
      ...todos([2, 4], { clave: CABL, ...alameda, min: [70, 90], dia: MANANA, hora: '08:00' }),
      ...todos([2, 4], { clave: INST, ...hotel, min: [72, 93], dia: MANANA }),
    ],
    cantidades: { 'Tubería': 40, 'Access point': 3 }, pregunta: ['que'],
  },
  {
    id: 'd23', grupo: 'Dos trabajos en un pedido',
    mensajes: ['Dos cosas: Nadia el jueves a las once va al Mirador de Cholula porque se les va la imagen de una cámara, hora y media, y Marisol me tiene mañana la cotización de veinte lectoras para Peñalba'],
    lectura: [
      L([N], 'servicio', 'Revisar cámara que pierde la imagen en Cafés Mirador Cholula', { sub: 'CORRECTIVO', cliente: MIR, lugar: 'Cholula', inicio: `${JUEVES} 11:00`, min: 90, cant: 1, elem: [e('Cámara', 1)] }),
      L([M], 'comercial', 'Hacer la cotización de 20 lectoras para Suministros Peñalba', { cliente: PEN, limite: MANANA, cant: 20, elem: [e('Lector', 20)] }),
    ],
    esperado: [
      { persona: 3, clave: CORR, cliente: 103, sucursal: 205, min: 90, dia: JUEVES, hora: '11:00' },
      { persona: 6, clave: 'comercial.cotizacion' },
    ],
    pregunta: [],
  },
  {
    // Jueves 130 × 4 ÷ 2 = 260; viernes (10 × 45 + 30) ÷ 2 = 240
    id: 'd24', grupo: 'Dos trabajos en un pedido',
    mensajes: ['Héctor y Bruno el jueves meten los ciento treinta metros de tubería en el Alameda y al otro día ya me montan las diez cámaras'],
    lectura: [
      L([H, B], 'proyecto', 'Meter 130 m de tubería en Instituto Alameda', { cliente: ALA, inicio: JUEVES, elem: [e('Tubería', 130, 'm')] }),
      L([H, B], 'proyecto', 'Montar 10 cámaras en Instituto Alameda', { cliente: ALA, inicio: VIERNES, cant: 10, elem: [e('Cámara', 10)] }),
    ],
    esperado: [
      ...todos([1, 2], { clave: CABL, ...alameda, min: [250, 270], dia: JUEVES }),
      ...todos([1, 2], { clave: INST, ...alameda, min: [230, 250], dia: VIERNES }),
    ],
    cantidades: { 'Tubería': 130, 'Cámara': 10 }, pregunta: [],
  },
  {
    // Cliente de los dos tipos: una reparación y luego algo del proyecto. Configurar 5 × 10 + 15 = 65
    id: 'd25', grupo: 'Dos trabajos en un pedido',
    mensajes: ['Gael el viernes a las diez en el Costa Azul arregla la puerta que se quedó pegada, una hora, y de ahí se sigue configurando las cinco lectoras nuevas'],
    lectura: [
      L([G], 'servicio', 'Arreglar la puerta que se quedó pegada en Hotel Costa Azul', { sub: 'CORRECTIVO', cliente: COS, inicio: `${VIERNES} 10:00`, min: 60 }),
      L([G], 'proyecto', 'Configurar 5 lectoras nuevas en Hotel Costa Azul', { sub: 'Configuración y soporte remoto', cliente: COS, inicio: VIERNES, cant: 5, elem: [e('Lector', 5)] }),
    ],
    esperado: [
      { persona: 7, clave: 'proyectos.correccion', cliente: 106, sucursal: 208, min: 60, dia: VIERNES, hora: '10:00' },
      { persona: 7, clave: CONF, cliente: 106, proyecto: 304, min: [55, 75], dia: VIERNES },
    ],
    cantidades: { Lector: 5 }, pregunta: ['que'],
  },
  // ── 7. Varios días ──────────────────────────────────────────────────────────────────────────────────────────
  {
    // Tres días sueltos, sin el fin de semana. (24 × 45 + 30) ÷ 2 ÷ 3 = 185; si los 30 se cuentan cada día, 195.
    id: 'd26', grupo: 'Varios días',
    mensajes: ['Ulises y Héctor van jueves, viernes y lunes al Costa Azul, en esos tres días tienen que quedar los veinticuatro access points'],
    lectura: [L([U, H], 'proyecto', 'Instalar 24 access points en Hotel Costa Azul', { detalle: 'Jueves, viernes y lunes.', cliente: COS, inicio: JUEVES, limite: LUNES, cant: 24, elem: [e('Access point', 24)] })],
    esperado: [4, 1].flatMap((p) => [JUEVES, VIERNES, LUNES].flatMap((dia) => todos([p], { clave: INST, ...hotel, min: [175, 205], dia }))),
    cantidades: { 'Access point': 24 }, pregunta: ['que'],
  },
  {
    // El horario es de cada día: 240 por cinco días.
    id: 'd27', grupo: 'Varios días',
    mensajes: ['Toda la semana que entra, de lunes a viernes, Bruno y Héctor de nueve a una en el Alameda, a ver si así acaban las cuarenta cámaras'],
    lectura: [L([B, H], 'proyecto', 'Instalar 40 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${LUNES} 09:00`, limite: VIERNES_20, min: 240, cant: 40, elem: [e('Cámara', 40)] })],
    esperado: [2, 1].flatMap((p) => SEMANA_QUE_ENTRA.flatMap((dia) => todos([p], { clave: INST, ...alameda, min: 240, dia, hora: '09:00' }))),
    cantidades: { 'Cámara': 40 }, pregunta: [],
  },
  {
    // 60 × 15 + 20 + 60 = 980: no cabe en un día y no dijeron cuántos.
    id: 'd28', grupo: 'Varios días',
    mensajes: ['Gael solito le va a dar mantenimiento a las sesenta cámaras de Luna Clara, empieza el lunes a las diez'],
    lectura: [L([G], 'servicio', 'Dar mantenimiento a 60 cámaras en Farmacias Luna Clara', { sub: 'PREVENTIVO', cliente: LUN, inicio: `${LUNES} 10:00`, cant: 60, elem: [e('Cámara', 60)] })],
    esperado: [{ persona: 7, clave: mante, cliente: 104, sucursal: 207, min: [420, 480], dia: LUNES, hora: '10:00' }],
    cantidades: { 'Cámara': 60 }, pregunta: ['dias'],
  },
  {
    // (22 × 45 + 30 + 90 × 4) ÷ 2 personas ÷ 2 días = 345
    id: 'd29', grupo: 'Varios días',
    mensajes: ['Héctor y Ulises le entran a partir del jueves a veintidós cámaras y noventa metros de canaleta en el Alameda', 'dos días'],
    lectura: [L([H, U], 'proyecto', 'Instalar 22 cámaras y 90 m de canaleta en Instituto Alameda', { cliente: ALA, inicio: JUEVES, limite: VIERNES, cant: 22, elem: [e('Cámara', 22), e('Canaleta', 90, 'm')] })],
    esperado: [1, 4].flatMap((p) => [JUEVES, VIERNES].flatMap((dia) => todos([p], { clave: INST, ...alameda, min: [335, 355], dia }))),
    cantidades: { 'Cámara': 22, Canaleta: 90 }, pregunta: [],
  },
  // ── 8. Corregir o contestar en el segundo y tercer mensaje ──────────────────────────────────────────────────
  {
    // Empieza parejo y luego se reparte: Ulises 50 × 4 = 200; Bruno 7 × 45 + 30 = 345
    id: 'd30', grupo: 'Corregir o contestar',
    mensajes: ['Bruno y Ulises van al Alameda el jueves a las ocho, siete cámaras y cincuenta metros de tubería', 'no, mejor repárteselos: Ulises la tubería y Bruno las cámaras'],
    lectura: [
      L([U], 'obra', 'Tirar 50 m de tubería en Instituto Alameda', { cliente: ALA, inicio: `${JUEVES} 08:00`, elem: [e('Tubería', 50, 'm')] }),
      L([B], 'proyecto', 'Instalar 7 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${JUEVES} 08:00`, cant: 7, elem: [e('Cámara', 7)] }),
    ],
    esperado: [
      { persona: 4, clave: CABL, ...alameda, min: [190, 210], dia: JUEVES, hora: '08:00' },
      { persona: 2, clave: INST, ...alameda, min: [335, 355], dia: JUEVES, hora: '08:00' },
    ],
    cantidades: { 'Tubería': 50, 'Cámara': 7 }, pregunta: [],
  },
  {
    // (9 × 15 + 20) ÷ 2 + 60 = 137.5
    id: 'd31', grupo: 'Corregir o contestar',
    mensajes: ['Nadia y Gael mañana a las doce, mantenimiento a nueve cámaras en Luna Clara', 'ay no, no es Luna Clara, es de los Mirador', 'Cholula'],
    lectura: [L([N, G], 'servicio', 'Dar mantenimiento a 9 cámaras en Cafés Mirador Cholula', { sub: 'PREVENTIVO', cliente: MIR, lugar: 'Cholula', inicio: `${MANANA} 12:00`, cant: 9, elem: [e('Cámara', 9)] })],
    esperado: todos([3, 7], { clave: mante, cliente: 103, sucursal: 205, min: [127, 148], dia: MANANA, hora: '12:00' }),
    igual: true, cantidades: { 'Cámara': 9 }, pregunta: [],
  },
  {
    // Cambian la cantidad y luego el tiempo: manda el último.
    id: 'd32', grupo: 'Corregir o contestar',
    mensajes: ['Héctor pone cuatro access points en el Costa Azul el viernes a las nueve, dale tres horas', 'siempre son seis', 'entonces que sean cinco horas'],
    lectura: [L([H], 'proyecto', 'Instalar 6 access points en Hotel Costa Azul', { cliente: COS, inicio: `${VIERNES} 09:00`, min: 300, cant: 6, elem: [e('Access point', 6)] })],
    esperado: [{ persona: 1, clave: INST, ...hotel, min: 300, dia: VIERNES, hora: '09:00' }],
    cantidades: { 'Access point': 6 }, pregunta: ['que'],
  },
  {
    // Sin los nodos: (12 × 45 + 30) ÷ 3 = 190. Un día después del jueves, a la misma hora.
    id: 'd33', grupo: 'Corregir o contestar',
    mensajes: ['Ulises, Bruno y Héctor, el jueves a las ocho y media en el Alameda, doce cámaras y seis nodos', 'los nodos quítalos, esos ya quedaron', 'y recórremelo un día'],
    lectura: [L([U, B, H], 'proyecto', 'Instalar 12 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${VIERNES} 08:30`, cant: 12, elem: [e('Cámara', 12)] })],
    esperado: todos([4, 2, 1], { clave: INST, ...alameda, min: [180, 200], dia: VIERNES, hora: '08:30' }),
    igual: true, cantidades: { 'Cámara': 12 }, pregunta: [],
  },
  {
    // No dicen el cliente, pero Plaza Dorada solo es de uno. «A las cinco» es de la tarde.
    id: 'd34', grupo: 'Corregir o contestar',
    mensajes: ['hay que cambiar mañana una cámara que se quemó en Plaza Dorada', 'Nadia', 'a las cinco, una hora'],
    lectura: [L([N], 'servicio', 'Cambiar una cámara quemada en Plaza Dorada', { sub: 'CORRECTIVO', lugar: 'Plaza Dorada', inicio: `${MANANA} 17:00`, min: 60, cant: 1, elem: [e('Cámara', 1)] })],
    esperado: [{ persona: 3, clave: CORR, cliente: 103, sucursal: 204, min: 60, dia: MANANA, hora: '17:00' }],
    cantidades: { 'Cámara': 1 }, pregunta: [],
  },
  {
    // La dirección contesta lo que faltaba. (10 × 45 + 30) ÷ 2 = 240
    id: 'd35', grupo: 'Corregir o contestar',
    mensajes: ['que Ulises y Bruno cuelguen diez bocinas en la Nopalera el lunes a las ocho', 'es en calle Telares 18, en Huejotzingo'],
    lectura: [L([U, B], 'proyecto', 'Instalar 10 bocinas en Textiles Nopalera', { cliente: NOP, lugar: 'Calle Telares 18, Huejotzingo', inicio: `${LUNES} 08:00`, cant: 10, elem: [e('Bocina', 10)] })],
    esperado: todos([4, 2], { clave: INST, cliente: 107, min: [230, 250], dia: LUNES, hora: '08:00' }),
    igual: true, cantidades: { Bocina: 10 }, pregunta: [],
  },
  // ── 9. Falta un dato: preguntar ─────────────────────────────────────────────────────────────────────────────
  {
    // Toño no está en el equipo: no se le asigna a otro.
    id: 'd36', grupo: 'Falta un dato: preguntar',
    mensajes: ['mándame a Toño al Alameda el viernes a las nueve a poner cinco cámaras'],
    lectura: [L(['Toño'], 'proyecto', 'Instalar 5 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${VIERNES} 09:00`, cant: 5, elem: [e('Cámara', 5)] })],
    esperado: [],
    pregunta: ['quien'],
  },
  {
    // El proyecto sí lo dijeron; falta en cuál de los dos campus. (12 × 45 + 30) ÷ 2 = 285
    id: 'd37', grupo: 'Falta un dato: preguntar',
    mensajes: ['Gael y Ulises me ponen el lunes a las diez las doce lectoras de la Valle Alto, las del control de acceso de las bibliotecas'],
    lectura: [L([G, U], 'proyecto', 'Instalar 12 lectoras en Universidad Valle Alto, control de acceso bibliotecas', { cliente: VAL, inicio: `${LUNES} 10:00`, cant: 12, elem: [e('Lector', 12)] })],
    esperado: todos([7, 4], { clave: INST, cliente: 102, proyecto: 302, min: [275, 295], dia: LUNES, hora: '10:00' }),
    igual: true, cantidades: { Lector: 12 }, pregunta: ['lugar'],
  },
  // ── 10. Comercial e interno ─────────────────────────────────────────────────────────────────────────────────
  {
    id: 'd38', grupo: 'Comercial e interno',
    mensajes: ['Marisol y Héctor le llevan a Peñalba las treinta cámaras que nos compró, el viernes a las doce y media, una hora, es en Calzada del Sur 77'],
    lectura: [L([M, H], 'comercial', 'Entregar 30 cámaras a Suministros Peñalba', { cliente: PEN, lugar: 'Calzada del Sur 77', inicio: `${VIERNES} 12:30`, min: 60, cant: 30, elem: [e('Cámara', 30)] })],
    esperado: todos([6, 1], { clave: 'comercial.entrega', min: 60, dia: VIERNES, hora: '12:30' }),
    igual: true, pregunta: [],
  },
  {
    // Mudanza interna: de 8 a 12 = 240
    id: 'd39', grupo: 'Comercial e interno',
    mensajes: ['El viernes, de ocho a doce, Bruno, Héctor y Ulises me hacen la mudanza, hay que pasar los escritorios y los archiveros de la oficina vieja a la nueva'],
    lectura: [L([B, H, U], 'tarea', 'Mudar escritorios y archiveros de la oficina vieja a la nueva', { sub: 'Traslado', lugar: 'oficina nueva', inicio: `${VIERNES} 08:00`, min: 240 })],
    esperado: todos([2, 1, 4], { clave: 'operativo.traslado', cliente: null, proyecto: null, min: 240, dia: VIERNES, hora: '08:00' }),
    igual: true, pregunta: [],
  },
  {
    id: 'd40', grupo: 'Comercial e interno',
    mensajes: ['Hoy Elisa a las once va al SAT por la constancia, hora y media, y Marisol a la una que le pida al proveedor tres bobinas de cable, media hora'],
    lectura: [
      L([E], 'administrativa', 'Ir al SAT por la constancia', { sub: 'Trámite', lugar: 'SAT', inicio: `${HOY} 11:00`, min: 90 }),
      L([M], 'tarea', 'Pedir al proveedor 3 bobinas de cable', { sub: 'Compra de material', inicio: `${HOY} 13:00`, min: 30, cant: 3 }),
    ],
    esperado: [
      { persona: 5, clave: 'operativo.tramite', cliente: null, proyecto: null, min: 90, dia: HOY, hora: '11:00' },
      { persona: 6, clave: 'operativo.compra', cliente: null, proyecto: null, min: 30, dia: HOY, hora: '13:00' },
    ],
    pregunta: [],
  },
];
