import { elementosDichos, numerosADigitos } from './cantidades-dichas';
import { areaDelCliente } from './cliente-y-tipo';
import { MAX_LETRAS, mensajesDePersona, pedidoParaIa, respuestaDeAppAnterior } from './conversacion';
import { elementosDelTexto } from './elementos';
import { elegirCliente } from './elegir-cliente';
import { esPorPersona } from './mismo-trabajo';
import { diasDichos, minutosPedidos, tiemposDichos } from './tiempo-dicho';
import { construirPropuestas, planDeSalida, type AccionIA, type CatalogosNexara, type PropuestaActividad } from './asistente-actividades';
import { conPreguntaEnTarjeta, laQueContesto, recibeEnAsistente } from './asistente-actividades.service';

const min = (t: string, horaInicio: string | null = '09:00') => {
  const xs = tiemposDichos(t);
  return xs.length === 1 ? minutosPedidos(xs[0]!, { jornadaMin: 480, horaInicio }) : null;
};

describe('el tiempo pedido', () => {
  it.each([
    ['de 8 a 3', 420],
    ['de ocho a una en el campus', 300],
    ['mañana de 9 a 2 instalo 2 cámaras', 300],
    ['de 9 a 2 Héctor instala las cámaras', 300],
    ['de 9 a 1 y de 3 a 6 instala las cámaras', 420],
    ['tienen hasta las cuatro y media', 450],
    ['entran a las nueve y me salen a la una y media', 270],
    ['los quiero a las ocho y media y salen a la una y cuarto', 255],
    ['noventa minutitos', 90],
    ['una horita', 60],
    ['una hora cuarenta, no más', 100],
    ['hora y media', 90],
    ['3 horas y media', 210],
    ['todo el día', 480],
  ])('«%s» son %i min', (t, esperado) => expect(min(t)).toBe(esperado));

  it.each([
    'de 2 a 4 cámaras',
    'ampliar de 8 a 16 en el NVR',
    'mañana salen a las 8 a Farmacias Luna a instalar 4 cámaras',
    'a las 10 instalan 5 cámaras',
  ])('«%s» no dice cuánto dura', (t) => expect(tiemposDichos(t)).toEqual([]));

  it.each([
    ['tienen 2 días', 2],
    ['en tres días', 3],
    ['toda la semana', 5],
    ['el DVR lleva 3 días sin grabar', null],
    ['que guarde 30 días de grabación', null],
    ['me lo pidieron con 2 días de anticipación', null],
    ['hace 4 días que no abre', null],
  ])('días: «%s» → %s', (t, esperado) => expect(diasDichos(t)).toBe(esperado));
});

describe('las cantidades', () => {
  const de = (mensajes: string[], ia: Array<{ nombre: string; cantidad: number }> | null = null) =>
    Object.fromEntries(elementosDichos(mensajes, ia as never).map((e) => [e.nombre, e.cantidad]));

  it('una corrección en el mismo mensaje reemplaza, no suma', () => {
    expect(de(['instala 4 cámaras, no, perdón, 6 cámaras'])).toEqual({ Cámara: 6 });
    expect(de(['instalen 4 cámaras', 'perdón, son 6 cámaras'])).toEqual({ Cámara: 6 });
  });
  it('lo que quitan después ya no cuenta', () => expect(de(['doce cámaras y seis nodos', 'los nodos quítalos, esos ya quedaron'])).toEqual({ Cámara: 12 }));
  it('si solo corrigen el número, vale lo que entendió la IA', () => expect(de(['50 nodos', 'son 80'], [{ nombre: 'Nodo', cantidad: 80 }])).toEqual({}));
  it('la capacidad de un equipo no se instala y los decimales no se parten', () => {
    expect(elementosDelTexto('cambia el nvr de 16 camaras').map((e) => e.nombre)).toEqual([]);
    expect(elementosDelTexto(numerosADigitos('2.5 metros de canaleta'))).toEqual([{ nombre: 'Canaleta', cantidad: 3, unidad: 'm' }]);
  });
  it('«foto de cada una» habla de las cámaras; «cada uno instala 4», de las personas', () => {
    expect(esPorPersona('instalan 24 cámaras con foto antes y después de cada una')).toBe(false);
    expect(esPorPersona('cada uno instala 4 cámaras')).toBe(true);
    expect(esPorPersona('le tocan 4 a cada uno')).toBe(true);
  });
});

describe('cliente y tipo', () => {
  const area = (sectores: string[], trabajo: string, tieneProyecto = false) => areaDelCliente(sectores, { trabajo: trabajo as never, tieneProyecto, texto: '' });
  it('el tipo del cliente manda', () => {
    expect(area(['PROYECTO'], 'instalacion')).toBe('proyectos');
    expect(area(['CORPORATIVO'], 'instalacion')).toBe('servicios');
    expect(area(['COMERCIAL'], 'cotizacion')).toBe('comercial');
    // Está en los dos lados: se pregunta y mientras va a Proyectos (Adam, 27-12-2026).
    expect(area(['PROYECTO', 'CORPORATIVO'], 'correctivo', true)).toBe('proyectos');
  });
  it('reparar en un cliente que no está en Servicios se queda en Proyectos, tenga o no proyecto vigente (22-12-2026)', () => {
    expect(area(['PROYECTO'], 'correctivo')).toBe('proyectos');
    expect(area(['PROYECTO'], 'correctivo', true)).toBe('proyectos');
  });
  it('el seguimiento de un proyecto se queda en su proyecto, aunque el cliente también compre (27-12-2026)', () => {
    expect(area(['PROYECTO', 'COMERCIAL'], 'seguimiento', true)).toBe('proyectos');
    expect(area(['PROYECTO', 'COMERCIAL'], 'seguimiento')).toBe('comercial');
  });
  it('una llamada es comercial si el cliente es comercial; si no, es de la sección del cliente (22-12-2026)', () => {
    expect(area(['CORPORATIVO', 'COMERCIAL'], 'seguimiento')).toBe('comercial');
    expect(area(['CORPORATIVO'], 'seguimiento')).toBe('servicios');
    expect(area(['PROYECTO'], 'seguimiento')).toBe('proyectos');
  });
  it('«Hotel Costa Brava» no es «Hotel Costa Azul»: se sugiere, no se elige', () => {
    const r = elegirCliente('Hotel Costa Brava', [{ id: 1, name: 'Hotel Costa Azul' }]);
    expect(r.elegido).toBeNull();
    expect(r.candidatos.map((c) => c.id)).toEqual([1]);
  });
});

const PERSONAS = [
  { id: 1, nombre: 'Héctor Zamudio Prieto', roleKey: 'ing_campo', horaEntrada: '08:00', horaSalida: '17:00' },
  { id: 2, nombre: 'Bruno Alcázar Rey', roleKey: 'ing_campo', horaEntrada: '08:00', horaSalida: '17:00' },
  { id: 3, nombre: 'Nadia Quintero Sol', roleKey: 'ing_campo', horaEntrada: '08:00', horaSalida: '17:00' },
];
const CATALOGO = {
  personas: PERSONAS,
  clientes: [
    { id: 10, name: 'Instituto Alameda', sectores: ['PROYECTO'] },
    { id: 11, name: 'Suministros Peñalba', sectores: ['COMERCIAL'] },
  ],
  sucursales: [{ id: 20, clientId: 10, clientName: 'Instituto Alameda', name: 'Campus Centro' }],
  proyectos: [
    { id: 30, title: 'Videovigilancia Alameda', clientId: 10, clientName: 'Instituto Alameda' },
    { id: 31, title: 'Red Peñalba', clientId: 11, clientName: 'Suministros Peñalba' },
  ],
} as unknown as CatalogosNexara;
const accion = (quien: string[], titulo: string, x: Partial<AccionIA> = {}): AccionIA =>
  ({ tipo: 'tarea', sub: null, titulo, detalle: null, quien, cliente: null, lugar: null, inicio: null, limite: null, min: null, prio: 'Media', encargo: null, comp: null, cant: null, elem: null, duda: null, ...x }) as AccionIA;
const proponer = (texto: string, acciones: AccionIA[]) =>
  construirPropuestas(planDeSalida({ acciones, aclaracion: null }).acciones, CATALOGO, { creadoPorId: 9, ahora: new Date('2026-11-10T15:00:00Z'), instruccion: texto, mensajes: [texto] });

describe('las propuestas', () => {
  it('un padecimiento en días es una sola actividad', () => {
    expect(proponer('Héctor revise el DVR de Instituto Alameda que lleva 3 días sin grabar', [accion(['Héctor'], 'Revisar DVR que no graba', { cliente: 'Instituto Alameda' })])).toHaveLength(1);
  });
  it('la entrada para uno y la salida para el otro no se funden', () => {
    const ps = proponer('Héctor revisa la cámara de la entrada y Bruno la de la salida en Instituto Alameda', [
      accion(['Héctor'], 'Revisar cámara de la entrada', { cliente: 'Instituto Alameda' }),
      accion(['Bruno'], 'Revisar cámara de la salida', { cliente: 'Instituto Alameda' }),
    ]);
    expect(ps.map((p) => p.titulo)).toEqual(['Revisar cámara de la entrada', 'Revisar cámara de la salida']);
  });
  it('dos títulos de la IA para el mismo trabajo salen iguales', () => {
    const ps = proponer('Héctor y Bruno mañana instalan 24 cámaras y 8 nodos en Instituto Alameda', [
      accion(['Héctor'], 'Instalar 24 cámaras y 8 nodos en Instituto Alameda', { tipo: 'proyecto', cliente: 'Instituto Alameda' }),
      accion(['Bruno'], 'Instalar cámaras y nodos', { cliente: 'Instituto Alameda' }),
    ]);
    expect(new Set(ps.map((p) => [p.titulo, p.payload.tipoClave, p.duracionMin, p.payload.projectId].join('|'))).size).toBe(1);
    expect(ps[0]!.payload.tipoClave).toBe('proyectos.instalacion');
  });
  it('la cotización de un cliente comercial con proyecto se puede crear: es del área de proyectos', () => {
    const [p] = proponer('Nadia haga la cotización de Suministros Peñalba', [accion(['Nadia'], 'Cotización de Suministros Peñalba', { tipo: 'comercial', cliente: 'Suministros Peñalba' })]);
    expect(p!.payload).toMatchObject({ projectId: 31, tipoClave: 'proyectos.cotizacion' });
  });
  it('una llamada a ese cliente va sin proyecto, porque el alta la rechazaría', () => {
    const [p] = proponer('Nadia llame a Suministros Peñalba', [accion(['Nadia'], 'Llamar a Suministros Peñalba para dar seguimiento', { tipo: 'comercial', cliente: 'Suministros Peñalba' })]);
    expect(p!.payload.tipoClave).toBe('comercial.seguimiento');
    expect(p!.payload.projectId).toBeUndefined();
  });
});

describe('el chat', () => {
  it('conserva el pedido original y lo último, con un tope de letras', () => {
    const previos = Array.from({ length: 24 }, (_, i) => ({ de: 'persona' as const, texto: `mensaje ${i} ${'x'.repeat(400)}` }));
    const ms = mensajesDePersona('lo último', previos);
    expect(ms[0]).toContain('mensaje 0 ');
    expect(ms[ms.length - 1]).toBe('lo último');
    expect(ms.join('').length).toBeLessThanOrEqual(MAX_LETRAS + 10);
    expect(pedidoParaIa('lo último', previos)).toContain('mensaje 0 ');
  });
  it('la app anterior contesta una tarjeta y recibe solo esa', () => {
    const p = (titulo: string, nombre = 'Nadia Quintero Sol') => ({ titulo, responsable: { id: 3, nombre }, textoResponsable: null }) as unknown as PropuestaActividad;
    const reciente = { mensajes: ['un curso e instalar'], titulos: ['Curso', 'Instalar cámaras'], hasta: 100 };
    const r = respuestaDeAppAnterior('Curso — de Hik-Connect', reciente, 1)!;
    expect(r.mensajes).toEqual(['un curso e instalar', 'de Hik-Connect']);
    expect(laQueContesto([p('Curso de Hik-Connect'), p('Instalar cámaras')], r).map((x) => x.titulo)).toEqual(['Curso de Hik-Connect']);
    const otra = respuestaDeAppAnterior('Que Nadia Quintero Sol: Instalar cámaras — en Campus Centro', reciente, 1)!;
    expect(laQueContesto([p('Curso'), p('Instalar cámaras')], otra).map((x) => x.titulo)).toEqual(['Instalar cámaras']);
    expect(respuestaDeAppAnterior('Curso — de algo', reciente, 200)).toBeNull();
  });
  it('a la app anterior la pregunta obligatoria le llega en la tarjeta', () => {
    const q = (clave: string, obligatoria: boolean) => ({ clave, texto: `¿${clave}?`, opciones: [], obligatoria });
    const p = { preguntas: [q('proyecto', true), q('lugar', false), q('quien', false)], avisos: [], faltantes: [], duda: null } as unknown as PropuestaActividad;
    expect(conPreguntaEnTarjeta(p)).toMatchObject({ duda: '¿proyecto?', faltantes: ['aclaración'], avisos: ['¿lugar?'] });
  });
  it('un técnico fuera de la lista recibe lo de su puesto solo con las pantallas nuevas', () => {
    const t = { email: 'tecnico@ejemplo.test', roleKey: 'ing_campo', puesto: null };
    expect(recibeEnAsistente(t, 'ceo', true)).toEqual(expect.arrayContaining(['proyecto', 'obra', 'servicio']));
    expect(recibeEnAsistente(t, 'ceo', false)).not.toContain('proyecto');
  });
});
