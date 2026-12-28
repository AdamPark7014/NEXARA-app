/**
 * Juego CIEGO de «Asignar con IA»: 40 pedidos hablados, más difíciles que los de `casos-interpretacion.ts`. Quien los
 * escribió no vio cómo los resuelve el código ni corrió la medición; el esperado sale solo de las reglas del dueño.
 * No ajustar un esperado para que pase: si uno está mal, corregirlo explicando por qué. Usa el mismo catálogo
 * inventado y el mismo «hoy» (martes 10 de noviembre de 2026, 09:00 en Ciudad de México).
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

const MIERCOLES = '2026-11-11';
const MANANA = MIERCOLES;
const JUEVES = '2026-11-12';
const VIERNES = '2026-11-13';
const LUNES = '2026-11-16';
const MARTES_17 = '2026-11-17';
const MIERCOLES_18 = '2026-11-18';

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

export const CASOS_CIEGOS: CasoInterpretacion[] = [
  // ── 1. De 2 a 4 personas, el mismo trabajo ──────────────────────────────────────────────────────────────────
  {
    // (12 dispositivos × 45 + 30) ÷ 2 = 285
    id: 'c01', grupo: 'Mismo trabajo',
    mensajes: ['Mándate a Ulises y a Bruno ahí al Alameda pasado mañana, que me dejen puestas nueve cámaras y tres lectoras, que lleguen a las ocho'],
    lectura: [L([U, B], 'proyecto', 'Instalar 9 cámaras y 3 lectoras en Instituto Alameda', { cliente: ALA, inicio: `${JUEVES} 08:00`, cant: 12, elem: [e('Cámara', 9), e('Lector', 3)] })],
    esperado: todos([4, 2], { clave: INST, ...alameda, min: [275, 295], dia: JUEVES, hora: '08:00' }),
    igual: true, cantidades: { 'Cámara': 9, Lector: 3 }, pregunta: [],
  },
  {
    // 120 × 4 + 200 × 2 + 2 × 45 + 30 = 1000 ÷ 3 = 333
    id: 'c02', grupo: 'Mismo trabajo',
    mensajes: ['Héctor, Bruno y Ulises que se jalen el viernes temprano al Costa Azul a meter 120 metros de canaleta, 200 de fibra y dos switches'],
    lectura: [L([H, B, U], 'obra', 'Meter canaleta, fibra y 2 switches en Hotel Costa Azul', { cliente: COS, inicio: VIERNES, elem: [e('Canaleta', 120, 'm'), e('Fibra', 200, 'm'), e('Switch', 2)] })],
    esperado: todos([1, 2, 4], { clave: obra, ...hotel, min: [323, 343], dia: VIERNES }),
    igual: true, cantidades: { Canaleta: 120, 'Fibra óptica': 200, Switch: 2 }, pregunta: ['que'],
  },
  {
    // 18 × 45 + 30 + 10 × 45 + 60 × 4 = 1530 ÷ 4 = 382.5
    id: 'c03', grupo: 'Mismo trabajo',
    mensajes: ['a ver, el lunes van los cuatro, Héctor, Bruno, Ulises y Gael, al Alameda: son dieciocho cámaras, diez nodos y unos sesenta metros de tubería, todos parejo'],
    lectura: [L([H, B, U, G], 'proyecto', 'Instalar 18 cámaras y 10 nodos con tubería en Instituto Alameda', { cliente: ALA, inicio: LUNES, elem: [e('Cámara', 18), e('Nodo', 10), e('Tubería', 60, 'm')] })],
    esperado: todos([1, 2, 4, 7], { clave: INST, ...alameda, min: [372, 393], dia: LUNES }),
    igual: true, cantidades: { 'Cámara': 18, Nodo: 10, 'Tubería': 60 }, pregunta: [],
  },
  {
    // Cliente de los dos tipos; configurar no es mantener ni reparar. (6 × 10 + 15) ÷ 2 = 37.5
    id: 'c04', grupo: 'Mismo trabajo',
    mensajes: ['Gael y Nadia me configuran los cinco switches y el controlador del Costa Azul, el miércoles a las doce'],
    lectura: [L([G, N], 'proyecto', 'Configurar 5 switches y el controlador en Hotel Costa Azul', { sub: 'Configuración y soporte remoto', cliente: COS, inicio: `${MIERCOLES} 12:00`, cant: 6, elem: [e('Switch', 5), e('Controlador', 1)] })],
    esperado: todos([7, 3], { clave: CONF, cliente: 106, proyecto: 304, min: [27, 48], dia: MIERCOLES, hora: '12:00' }),
    igual: true, cantidades: { Switch: 5 }, pregunta: ['que'],
  },
  {
    // (13 × 15 + 20) ÷ 2 + 60 = 167.5
    id: 'c05', grupo: 'Mismo trabajo',
    mensajes: ["en la de Cholula, la de los cafés, mándame a Nadia y a Gael el jueves a las once pa' darle mante a 12 cámaras y al grabador"],
    lectura: [L([N, G], 'servicio', 'Dar mantenimiento a 12 cámaras y un grabador en Cafés Mirador Cholula', { sub: 'PREVENTIVO', cliente: MIR, lugar: 'Cholula', inicio: `${JUEVES} 11:00`, cant: 13, elem: [e('Cámara', 12), e('Grabador', 1)] })],
    esperado: todos([3, 7], { clave: mante, cliente: 103, sucursal: 205, min: [157, 178], dia: JUEVES, hora: '11:00' }),
    igual: true, cantidades: { 'Cámara': 12 }, pregunta: [],
  },
  // ── 2. Papeles repartidos ───────────────────────────────────────────────────────────────────────────────────
  {
    // Nadia 2 × 10 + 15 = 35; los tres (15 × 45 + 30) ÷ 3 = 235
    id: 'c06', grupo: 'Papeles repartidos',
    mensajes: ['Mañana en el Alameda son cinco: Elisa lleva el reporte con las fotos del avance, Nadia programa los dos grabadores y el resto, o sea Héctor, Bruno y Ulises, montan quince cámaras'],
    lectura: [
      L([E], 'proyecto', 'Hacer el reporte con fotos del avance en Instituto Alameda', { sub: 'Reporte / documentación', cliente: ALA, inicio: MANANA }),
      L([N], 'proyecto', 'Programar 2 grabadores en Instituto Alameda', { sub: 'Configuración y soporte remoto', cliente: ALA, inicio: MANANA, cant: 2, elem: [e('Grabador', 2)] }),
      L([H, B, U], 'proyecto', 'Montar 15 cámaras en Instituto Alameda', { cliente: ALA, inicio: MANANA, cant: 15, elem: [e('Cámara', 15)] }),
    ],
    esperado: [
      { persona: 5, clave: 'proyectos.documentacion', cliente: 101, proyecto: 301, dia: MANANA },
      { persona: 3, clave: CONF, cliente: 101, proyecto: 301, min: [25, 45], dia: MANANA },
      ...todos([1, 2, 4], { clave: INST, ...alameda, min: [225, 245], dia: MANANA }),
    ],
    cantidades: { 'Cámara': 15 }, pregunta: [],
  },
  {
    // 6 → 300, 5 → 255, el resto (3) → 165
    id: 'c07', grupo: 'Papeles repartidos',
    mensajes: ['De las 14 cámaras del Alameda, seis las pone Bruno, cinco Ulises y el resto Héctor, el jueves a las ocho'],
    lectura: [
      L([B], 'proyecto', 'Instalar 6 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${JUEVES} 08:00`, cant: 6, elem: [e('Cámara', 6)] }),
      L([U], 'proyecto', 'Instalar 5 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${JUEVES} 08:00`, cant: 5, elem: [e('Cámara', 5)] }),
      L([H], 'proyecto', 'Instalar 3 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${JUEVES} 08:00`, cant: 3, elem: [e('Cámara', 3)] }),
    ],
    esperado: [
      { persona: 2, clave: INST, ...alameda, min: [290, 310], dia: JUEVES, hora: '08:00' },
      { persona: 4, clave: INST, ...alameda, min: [245, 265], dia: JUEVES, hora: '08:00' },
      { persona: 1, clave: INST, ...alameda, min: [155, 175], dia: JUEVES, hora: '08:00' },
    ],
    cantidades: { 'Cámara': 14 }, pregunta: [],
  },
  {
    // 80 × 4 = 320; 150 × 2 = 300; 4 × 10 + 15 = 55
    id: 'c08', grupo: 'Papeles repartidos',
    mensajes: ['Costa Azul, viernes: Ulises que tire los 80 metros de tubería, Bruno que meta 150 de cable y Gael que deje configurados los 4 access points'],
    lectura: [
      L([U], 'proyecto', 'Tirar 80 m de tubería en Hotel Costa Azul', { sub: 'Cableado y canalización', cliente: COS, inicio: VIERNES, elem: [e('Tubería', 80, 'm')] }),
      L([B], 'proyecto', 'Meter 150 m de cable en Hotel Costa Azul', { sub: 'Cableado y canalización', cliente: COS, inicio: VIERNES, elem: [e('Cable', 150, 'm')] }),
      L([G], 'proyecto', 'Configurar 4 access points en Hotel Costa Azul', { sub: 'Configuración y soporte remoto', cliente: COS, inicio: VIERNES, cant: 4, elem: [e('Access point', 4)] }),
    ],
    esperado: [
      { persona: 4, clave: CABL, ...hotel, min: [310, 330], dia: VIERNES },
      { persona: 2, clave: CABL, ...hotel, min: [290, 310], dia: VIERNES },
      { persona: 7, clave: CONF, cliente: 106, proyecto: 304, min: [45, 65], dia: VIERNES },
    ],
    cantidades: { 'Tubería': 80, Cable: 150 }, pregunta: ['que'],
  },
  {
    // Nadia 8 × 15 + 20 + 60 = 200
    id: 'c09', grupo: 'Papeles repartidos',
    mensajes: ['En Plaza Dorada, de Cafés Mirador, el viernes a las 10, Gael cambia el switch que ya tronó y Nadia mientras le da mantenimiento a ocho cámaras'],
    lectura: [
      L([G], 'servicio', 'Cambiar el switch dañado en Cafés Mirador Plaza Dorada', { sub: 'CORRECTIVO', cliente: MIR, lugar: 'Plaza Dorada', inicio: `${VIERNES} 10:00`, cant: 1, elem: [e('Switch', 1)] }),
      L([N], 'servicio', 'Dar mantenimiento a 8 cámaras en Cafés Mirador Plaza Dorada', { sub: 'PREVENTIVO', cliente: MIR, lugar: 'Plaza Dorada', inicio: `${VIERNES} 10:00`, cant: 8, elem: [e('Cámara', 8)] }),
    ],
    esperado: [
      { persona: 7, clave: CORR, cliente: 103, sucursal: 204, dia: VIERNES, hora: '10:00' },
      { persona: 3, clave: mante, cliente: 103, sucursal: 204, min: [190, 210], dia: VIERNES, hora: '10:00' },
    ],
    cantidades: { 'Cámara': 8 }, pregunta: [],
  },
  {
    // 100 × 4 ÷ 2 = 200; (8 × 45 + 30) ÷ 2 = 195
    id: 'c10', grupo: 'Papeles repartidos',
    mensajes: ['Bruno y Héctor canalizan, son 100 metros de charola, y Ulises con Nadia van atrás montando 8 lectoras, todo eso mañana en la uni, la Valle Alto, campus Centro, lo de bibliotecas'],
    lectura: [
      L([B, H], 'proyecto', 'Canalizar 100 m de charola en Universidad Valle Alto Campus Centro, control de acceso bibliotecas', { sub: 'Cableado y canalización', cliente: VAL, lugar: 'Campus Centro', inicio: MANANA, elem: [e('Charola', 100, 'm')] }),
      L([U, N], 'proyecto', 'Montar 8 lectoras en Universidad Valle Alto Campus Centro, control de acceso bibliotecas', { cliente: VAL, lugar: 'Campus Centro', inicio: MANANA, cant: 8, elem: [e('Lector', 8)] }),
    ],
    esperado: [
      ...todos([2, 1], { clave: CABL, cliente: 102, proyecto: 302, sucursal: 202, min: [190, 210], dia: MANANA }),
      ...todos([4, 3], { clave: INST, cliente: 102, proyecto: 302, sucursal: 202, min: [185, 205], dia: MANANA }),
    ],
    cantidades: { Charola: 100, Lector: 8 }, pregunta: [],
  },
  // ── 3. Tiempo pedido ────────────────────────────────────────────────────────────────────────────────────────
  {
    // De 9:00 a 13:30 = 270. Cliente sin sucursal registrada, pero dijeron la dirección.
    id: 'c11', grupo: 'Tiempo pedido',
    mensajes: ['Ulises con Héctor en la Nopalera, es Camino Real 55, el jueves entran a las nueve y me salen a la una y media, van a tirar 70 metros de tubería'],
    lectura: [L([U, H], 'proyecto', 'Tirar 70 m de tubería en Textiles Nopalera', { sub: 'Cableado y canalización', cliente: NOP, lugar: 'Camino Real 55', inicio: `${JUEVES} 09:00`, min: 270, elem: [e('Tubería', 70, 'm')] })],
    esperado: todos([4, 1], { clave: CABL, cliente: 107, min: 270, dia: JUEVES, hora: '09:00' }),
    igual: true, cantidades: { 'Tubería': 70 }, pregunta: [],
  },
  {
    // De 11:00 a 16:30 = 330
    id: 'c12', grupo: 'Tiempo pedido',
    mensajes: ['Nadia mañana llega a las 11 a Luna Clara y tiene hasta las cuatro y media para dejar con mantenimiento las diez cámaras y los dos grabadores'],
    lectura: [L([N], 'servicio', 'Dar mantenimiento a 10 cámaras y 2 grabadores en Farmacias Luna Clara', { sub: 'PREVENTIVO', cliente: LUN, inicio: `${MANANA} 11:00`, limite: `${MANANA} 16:30`, min: 330, cant: 12, elem: [e('Cámara', 10), e('Grabador', 2)] })],
    esperado: [{ persona: 3, clave: mante, cliente: 104, sucursal: 207, min: 330, dia: MANANA, hora: '11:00' }],
    cantidades: { 'Cámara': 10 }, pregunta: [],
  },
  {
    id: 'c13', grupo: 'Tiempo pedido',
    mensajes: ["Elisa, noventa minutitos hoy a las cuatro pa' capturar las facturas del mes"],
    lectura: [L([E], 'administrativa', 'Capturar las facturas del mes', { inicio: `${HOY} 16:00`, min: 90 })],
    esperado: [{ persona: 5, clave: 'operativo.oficina', cliente: null, proyecto: null, min: 90, dia: HOY, hora: '16:00' }],
    pregunta: [],
  },
  {
    id: 'c14', grupo: 'Tiempo pedido',
    mensajes: ['Bruno se me queda todo el santo día el viernes en el Costa Azul poniendo las cinco bocinas'],
    lectura: [L([B], 'proyecto', 'Instalar 5 bocinas en Hotel Costa Azul', { cliente: COS, inicio: VIERNES, min: 480, cant: 5, elem: [e('Bocina', 5)] })],
    esperado: [{ persona: 2, clave: INST, ...hotel, min: 480, dia: VIERNES }],
    cantidades: { Bocina: 5 }, pregunta: ['que'],
  },
  {
    // «A media mañana» es cuándo llegan, no cuánto tardan. (4 × 45 + 30) ÷ 2 = 105
    id: 'c15', grupo: 'Tiempo pedido',
    mensajes: ['Héctor y Ulises caen a media mañana al Alameda el viernes a poner cuatro cámaras'],
    lectura: [L([H, U], 'proyecto', 'Instalar 4 cámaras en Instituto Alameda', { cliente: ALA, inicio: VIERNES, cant: 4, elem: [e('Cámara', 4)] })],
    esperado: todos([1, 4], { clave: INST, ...alameda, min: [95, 115], dia: VIERNES }),
    igual: true, cantidades: { 'Cámara': 4 }, pregunta: [],
  },
  {
    id: 'c16', grupo: 'Tiempo pedido',
    mensajes: ['Gael y Nadia, hora y cuarto cada quien, mañana a las cuatro de la tarde, haciendo las pruebas de las cámaras del Alameda'],
    lectura: [L([G, N], 'proyecto', 'Hacer las pruebas de las cámaras en Instituto Alameda', { cliente: ALA, inicio: `${MANANA} 16:00`, min: 75 })],
    esperado: todos([7, 3], { clave: 'proyectos.pruebas', cliente: 101, proyecto: 301, min: 75, dia: MANANA, hora: '16:00' }),
    igual: true, pregunta: [],
  },
  // ── 4. Cliente que no existe ────────────────────────────────────────────────────────────────────────────────
  {
    // (6 × 45 + 30) ÷ 2 = 150
    // Ya dijeron que es nuevo y qué se le pone: no se vuelve a elegir nada (Adam, 27-12-2026).
    id: 'c17', grupo: 'Cliente sin registrar o parecido',
    mensajes: ['el viernes a las diez Gael y Bruno van con un cliente nuevo, Muebles Tepeyac, a ponerle seis cámaras'],
    lectura: [L([G, B], 'proyecto', 'Instalar 6 cámaras en Muebles Tepeyac', { cliente: 'Muebles Tepeyac', inicio: `${VIERNES} 10:00`, cant: 6, elem: [e('Cámara', 6)] })],
    esperado: todos([7, 2], { cliente: null, proyecto: null, min: [140, 160], dia: VIERNES, hora: '10:00' }),
    igual: true, cantidades: { 'Cámara': 6 }, pregunta: [],
  },
  // ── 5. Varios días ──────────────────────────────────────────────────────────────────────────────────────────
  {
    // (40 × 45 + 150 × 4) ÷ 3 personas ÷ 3 días = 267
    id: 'c18', grupo: 'Varios días',
    mensajes: ['Bruno, Ulises y Héctor están de miércoles a viernes en el Costa Azul, tienen que sacar 40 nodos y 150 metros de tubería'],
    lectura: [L([B, U, H], 'proyecto', 'Dejar 40 nodos y 150 m de tubería en Hotel Costa Azul', { cliente: COS, inicio: MIERCOLES, limite: VIERNES, elem: [e('Nodo', 40), e('Tubería', 150, 'm')] })],
    esperado: [2, 4, 1].flatMap((p) => [MIERCOLES, JUEVES, VIERNES].flatMap((dia) => todos([p], { clave: obra, ...hotel, min: [257, 277], dia }))),
    cantidades: { Nodo: 40, 'Tubería': 150 }, pregunta: ['que'],
  },
  {
    // (30 × 45 + 30 + 200 × 4) ÷ 2 personas ÷ 3 días = 363
    id: 'c19', grupo: 'Varios días',
    mensajes: ['Héctor y Bruno se avientan tres días en el Alameda a partir del lunes, son treinta cámaras y doscientos metros de tubería'],
    lectura: [L([H, B], 'proyecto', 'Instalar 30 cámaras y 200 m de tubería en Instituto Alameda', { cliente: ALA, inicio: LUNES, limite: MIERCOLES_18, elem: [e('Cámara', 30), e('Tubería', 200, 'm')] })],
    esperado: [1, 2].flatMap((p) => [LUNES, MARTES_17, MIERCOLES_18].flatMap((dia) => todos([p], { clave: INST, ...alameda, min: [353, 374], dia }))),
    cantidades: { 'Cámara': 30, 'Tubería': 200 }, pregunta: [],
  },
  {
    // (35 × 45 + 30 + 15 × 45) ÷ 2 = 1140: no cabe en un día y no dijeron cuántos.
    id: 'c20', grupo: 'Varios días',
    mensajes: ['Ulises y Bruno le entran a las 35 cámaras y los 15 nodos del Alameda arrancando el jueves'],
    lectura: [L([U, B], 'proyecto', 'Instalar 35 cámaras y 15 nodos en Instituto Alameda', { cliente: ALA, inicio: JUEVES, elem: [e('Cámara', 35), e('Nodo', 15)] })],
    esperado: todos([4, 2], { clave: INST, ...alameda, min: [420, 480], dia: JUEVES }),
    igual: true, cantidades: { 'Cámara': 35, Nodo: 15 }, pregunta: ['dias'],
  },
  {
    // El horario dicho es de cada día: 240 el jueves y 240 el viernes.
    id: 'c21', grupo: 'Varios días',
    mensajes: ['jueves y viernes, de 10 a 2 cada día, Nadia y Gael en Farmacias Luna Clara dándole mantenimiento a 30 cámaras'],
    lectura: [L([N, G], 'servicio', 'Dar mantenimiento a 30 cámaras en Farmacias Luna Clara', { sub: 'PREVENTIVO', cliente: LUN, inicio: `${JUEVES} 10:00`, limite: VIERNES, min: 240, cant: 30, elem: [e('Cámara', 30)] })],
    esperado: [3, 7].flatMap((p) => [JUEVES, VIERNES].flatMap((dia) => todos([p], { clave: mante, cliente: 104, sucursal: 207, min: 240, dia, hora: '10:00' }))),
    cantidades: { 'Cámara': 30 }, pregunta: [],
  },
  {
    // Días separados: 5 × 45 + 30 = 255 cada día.
    id: 'c22', grupo: 'Varios días',
    mensajes: ['Ulises va el jueves al Alameda y regresa el lunes, cinco cámaras cada día'],
    lectura: [
      L([U], 'proyecto', 'Instalar 5 cámaras en Instituto Alameda', { cliente: ALA, inicio: JUEVES, cant: 5, elem: [e('Cámara', 5)] }),
      L([U], 'proyecto', 'Instalar 5 cámaras en Instituto Alameda', { cliente: ALA, inicio: LUNES, cant: 5, elem: [e('Cámara', 5)] }),
    ],
    esperado: [JUEVES, LUNES].flatMap((dia) => todos([4], { clave: INST, ...alameda, min: [245, 265], dia })),
    pregunta: [],
  },
  // ── 6. Plazos ───────────────────────────────────────────────────────────────────────────────────────────────
  {
    id: 'c23', grupo: 'Plazo',
    mensajes: ['necesito para el viernes la cotización de los access points del hotel, que la saque Marisol con Elisa'],
    lectura: [L([M, E], 'comercial', 'Hacer la cotización de los access points de Hotel Costa Azul', { cliente: COS, limite: VIERNES })],
    esperado: todos([6, 5], { clave: 'proyectos.cotizacion', cliente: 106 }),
    igual: true, pregunta: ['que'],
  },
  {
    // (8 × 45 + 30) ÷ 2 = 195
    id: 'c24', grupo: 'Plazo',
    mensajes: ['Las ocho cámaras que faltan del Alameda tienen que quedar a más tardar el viernes, que las pongan Héctor y Bruno'],
    lectura: [L([H, B], 'proyecto', 'Instalar las 8 cámaras que faltan en Instituto Alameda', { cliente: ALA, limite: VIERNES, cant: 8, elem: [e('Cámara', 8)] })],
    esperado: todos([1, 2], { clave: INST, ...alameda, min: [185, 205] }),
    igual: true, cantidades: { 'Cámara': 8 }, pregunta: [],
  },
  // ── 7. Corregir o contestar en el segundo y tercer mensaje ──────────────────────────────────────────────────
  {
    // (10 × 45 + 30) ÷ 2 = 240
    id: 'c25', grupo: 'Corregir o contestar',
    mensajes: ['Bruno y Ulises instalan 10 cámaras en el Alameda el jueves a las 8', 'no, espérate, mejor el viernes', 'y en lugar de Ulises que vaya Héctor'],
    lectura: [L([B, H], 'proyecto', 'Instalar 10 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${VIERNES} 08:00`, cant: 10, elem: [e('Cámara', 10)] })],
    esperado: todos([2, 1], { clave: INST, ...alameda, min: [230, 250], dia: VIERNES, hora: '08:00' }),
    igual: true, cantidades: { 'Cámara': 10 }, pregunta: [],
  },
  {
    id: 'c26', grupo: 'Corregir o contestar',
    mensajes: ['Mándame a Nadia a Cafés Mirador mañana a las 12, hay unas cámaras que no prenden', 'en la de Atlixco', 'son tres, y dale dos horas'],
    lectura: [L([N], 'servicio', 'Revisar 3 cámaras que no prenden en Cafés Mirador Atlixco', { sub: 'CORRECTIVO', cliente: MIR, lugar: 'Atlixco', inicio: `${MANANA} 12:00`, min: 120, cant: 3, elem: [e('Cámara', 3)] })],
    esperado: [{ persona: 3, clave: CORR, cliente: 103, sucursal: 206, min: 120, dia: MANANA, hora: '12:00' }],
    cantidades: { 'Cámara': 3 }, pregunta: [],
  },
  {
    // 2 × 45 + 30 = 120
    id: 'c27', grupo: 'Corregir o contestar',
    mensajes: ['Héctor pone dos lectoras en el hotel mañana a las 10', 'perdón, me equivoqué, no es en el hotel, es en el Alameda'],
    lectura: [L([H], 'proyecto', 'Instalar 2 lectoras en Instituto Alameda', { cliente: ALA, inicio: `${MANANA} 10:00`, cant: 2, elem: [e('Lector', 2)] })],
    esperado: [{ persona: 1, clave: INST, ...alameda, min: [110, 130], dia: MANANA, hora: '10:00' }],
    cantidades: { Lector: 2 }, pregunta: [],
  },
  {
    // (80 × 4 + 6 × 45) ÷ 3 = 197
    id: 'c28', grupo: 'Corregir o contestar',
    mensajes: ['Ulises y Héctor tiran 50 metros de tubería en el Alameda el viernes a las 9', 'son 80, y agrégale seis nodos', 'ah, y que también vaya Bruno a lo mismo'],
    lectura: [L([U, H, B], 'proyecto', 'Tirar 80 m de tubería y 6 nodos en Instituto Alameda', { sub: 'Cableado y canalización', cliente: ALA, inicio: `${VIERNES} 09:00`, elem: [e('Tubería', 80, 'm'), e('Nodo', 6)] })],
    esperado: todos([4, 1, 2], { clave: CABL, ...alameda, min: [187, 207], dia: VIERNES, hora: '09:00' }),
    igual: true, cantidades: { 'Tubería': 80, Nodo: 6 }, pregunta: [],
  },
  {
    // 12 × 45 ÷ 2 = 270
    id: 'c29', grupo: 'Corregir o contestar',
    mensajes: ['Bruno y Héctor van a dejar 12 nodos en la Valle Alto el lunes a las 9', 'en Centro', 'en el de la red de ciencias'],
    lectura: [L([B, H], 'proyecto', 'Dejar 12 nodos en Universidad Valle Alto Campus Centro, red del edificio de ciencias', { cliente: VAL, lugar: 'Campus Centro', inicio: `${LUNES} 09:00`, cant: 12, elem: [e('Nodo', 12)] })],
    esperado: todos([2, 1], { clave: obra, cliente: 102, proyecto: 303, sucursal: 202, min: [260, 280], dia: LUNES, hora: '09:00' }),
    igual: true, cantidades: { Nodo: 12 }, pregunta: [],
  },
  {
    // Elisa ya no va: solo quedan dos. (6 × 45 + 30) ÷ 2 = 150
    id: 'c30', grupo: 'Corregir o contestar',
    mensajes: ['Elisa documenta y Bruno y Ulises instalan seis cámaras en el Alameda mañana a las 9', 'Elisa siempre no va, déjame nomás a los otros dos'],
    lectura: [L([B, U], 'proyecto', 'Instalar 6 cámaras en Instituto Alameda', { cliente: ALA, inicio: `${MANANA} 09:00`, cant: 6, elem: [e('Cámara', 6)] })],
    esperado: todos([2, 4], { clave: INST, ...alameda, min: [140, 160], dia: MANANA, hora: '09:00' }),
    igual: true, cantidades: { 'Cámara': 6 }, pregunta: [],
  },
  // ── 8. Falta un dato: preguntar ─────────────────────────────────────────────────────────────────────────────
  {
    // Se parece a «Instituto Alameda» y no es. (4 × 45 + 30) ÷ 2 = 105
    id: 'c31', grupo: 'Cliente sin registrar o parecido',
    mensajes: ['Héctor y Ulises instalan cuatro cámaras en el Instituto Alborada mañana a las nueve'],
    lectura: [L([H, U], 'proyecto', 'Instalar 4 cámaras en Instituto Alborada', { cliente: 'Instituto Alborada', inicio: `${MANANA} 09:00`, cant: 4, elem: [e('Cámara', 4)] })],
    esperado: todos([1, 4], { cliente: null, proyecto: null, min: [95, 115], dia: MANANA, hora: '09:00' }),
    igual: true, cantidades: { 'Cámara': 4 }, pregunta: ['cliente'],
  },
  {
    id: 'c32', grupo: 'Falta un dato: preguntar',
    mensajes: ['urge que alguien se lance hoy a Plaza Dorada, la de Cafés Mirador, se quedaron sin internet'],
    lectura: [L([], 'servicio', 'Atender falla de internet en Cafés Mirador Plaza Dorada', { sub: 'EMERGENCIA', cliente: MIR, lugar: 'Plaza Dorada', inicio: HOY, prio: 'Alta' })],
    esperado: [],
    pregunta: ['quien'],
  },
  {
    // Dos campus y dos proyectos, y no dijeron ninguno. (10 × 45 + 30) ÷ 2 = 240
    id: 'c33', grupo: 'Falta un dato: preguntar',
    mensajes: ['que Bruno y Ulises pongan diez cámaras en la Valle Alto el jueves'],
    lectura: [L([B, U], 'proyecto', 'Instalar 10 cámaras en Universidad Valle Alto', { cliente: VAL, inicio: JUEVES, cant: 10, elem: [e('Cámara', 10)] })],
    esperado: todos([2, 4], { clave: INST, cliente: 102, min: [230, 250], dia: JUEVES }),
    igual: true, cantidades: { 'Cámara': 10 }, pregunta: ['proyecto', 'lugar'],
  },
  {
    id: 'c34', grupo: 'Falta un dato: preguntar',
    mensajes: ['Nadia mañana a las 11 en Luna Clara, para lo que te platiqué'],
    lectura: [L([N], 'servicio', 'Ir a Farmacias Luna Clara', { cliente: LUN, inicio: `${MANANA} 11:00` })],
    esperado: [{ persona: 3, cliente: 104, dia: MANANA, hora: '11:00' }],
    pregunta: ['que'],
  },
  {
    // Cliente sin sucursal ni dirección. (4 × 45 + 30) ÷ 2 = 105
    id: 'c35', grupo: 'Falta un dato: preguntar',
    mensajes: ['que Héctor y Bruno dejen puestas tres bocinas y un switch en la Nopalera el lunes a las diez'],
    lectura: [L([H, B], 'proyecto', 'Instalar 3 bocinas y un switch en Textiles Nopalera', { cliente: NOP, inicio: `${LUNES} 10:00`, cant: 4, elem: [e('Bocina', 3), e('Switch', 1)] })],
    esperado: todos([1, 2], { clave: INST, cliente: 107, min: [95, 115], dia: LUNES, hora: '10:00' }),
    igual: true, cantidades: { Bocina: 3, Switch: 1 }, pregunta: ['lugar'],
  },
  // ── 9. Comercial e interno ──────────────────────────────────────────────────────────────────────────────────
  {
    id: 'c36', grupo: 'Comercial e interno',
    mensajes: ['Marisol, márcale a los de Peñalba hoy a la una a ver qué pasó con la cotización, veinte minutos'],
    lectura: [L([M], 'comercial', 'Llamar a Suministros Peñalba para dar seguimiento a la cotización', { cliente: PEN, inicio: `${HOY} 13:00`, min: 20 })],
    esperado: [{ persona: 6, clave: 'comercial.seguimiento', min: 20, dia: HOY, hora: '13:00' }],
    pregunta: [],
  },
  {
    id: 'c37', grupo: 'Comercial e interno',
    mensajes: ['Que Marisol y Gael le caigan a Suministros Peñalba el viernes de 11 a 12:30 a presentarles el catálogo, están en Reforma 210'],
    lectura: [L([M, G], 'comercial', 'Visitar a Suministros Peñalba para presentar el catálogo', { cliente: PEN, lugar: 'Reforma 210', inicio: `${VIERNES} 11:00`, min: 90 })],
    esperado: todos([6, 7], { clave: 'comercial.visita', min: 90, dia: VIERNES, hora: '11:00' }),
    igual: true, pregunta: [],
  },
  {
    id: 'c38', grupo: 'Comercial e interno',
    mensajes: ['Gael y Nadia mañana a las cuatro denle una checada al wifi de aquí de la oficina, una horita'],
    lectura: [L([G, N], 'tarea', 'Revisar el wifi de la oficina', { sub: 'Configuración y soporte remoto', lugar: 'oficina', inicio: `${MANANA} 16:00`, min: 60 })],
    esperado: todos([7, 3], { clave: ['operativo.soporte', 'operativo.sitio'], cliente: null, proyecto: null, min: 60, dia: MANANA, hora: '16:00' }),
    igual: true, pregunta: [],
  },
  {
    id: 'c39', grupo: 'Comercial e interno',
    mensajes: ['Héctor con Ulises, el viernes de ocho a diez, acomoden en la bodega los tubos y las cajas que llegaron'],
    lectura: [L([H, U], 'tarea', 'Acomodar en la bodega los tubos y las cajas que llegaron', { sub: 'Recolección', lugar: 'bodega', inicio: `${VIERNES} 08:00`, min: 120 })],
    esperado: todos([1, 4], { clave: 'operativo.almacen', cliente: null, proyecto: null, min: 120, dia: VIERNES, hora: '08:00' }),
    igual: true, pregunta: [],
  },
  // ── 10. Mismo cliente, un trabajo de servicio y otro de proyecto ────────────────────────────────────────────
  {
    // Los nodos: (12 × 45 + 60 × 4) ÷ 2 = 390
    id: 'c40', grupo: 'Cliente de proyecto y de servicio',
    mensajes: ['lo del Costa Azul el jueves: Nadia a las diez va a ver por qué no jala la cámara del lobby, dos horas, y Bruno y Ulises le siguen con la red, doce nodos y sesenta metros de canaleta'],
    lectura: [
      L([N], 'servicio', 'Revisar la cámara del lobby que no funciona en Hotel Costa Azul', { sub: 'CORRECTIVO', cliente: COS, inicio: `${JUEVES} 10:00`, min: 120, cant: 1, elem: [e('Cámara', 1)] }),
      L([B, U], 'proyecto', 'Dejar 12 nodos y 60 m de canaleta en Hotel Costa Azul', { cliente: COS, inicio: JUEVES, elem: [e('Nodo', 12), e('Canaleta', 60, 'm')] }),
    ],
    esperado: [
      { persona: 3, clave: 'proyectos.correccion', cliente: 106, sucursal: 208, min: 120, dia: JUEVES, hora: '10:00' },
      ...todos([2, 4], { clave: obra, ...hotel, min: [380, 400], dia: JUEVES }),
    ],
    cantidades: { Nodo: 12, Canaleta: 60 }, pregunta: ['que'],
  },
];
