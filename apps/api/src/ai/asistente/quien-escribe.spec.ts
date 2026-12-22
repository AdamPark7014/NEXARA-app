import { catalogoRelevante, construirPropuestas, type AccionPlan, type CatalogosNexara, type PersonaAsignable } from './asistente-actividades';
import { conQuienEscribe, dondeEnPrimeraPersona } from './quien-escribe';

const yo: PersonaAsignable = { id: 40, nombre: 'Fernando Tovar Ruiz', recibe: ['tarea', 'proyecto', 'obra'] };
const personas: PersonaAsignable[] = [
  { id: 1, nombre: 'Bruno Lara Pérez', recibe: ['tarea', 'proyecto', 'obra'] },
  { id: 2, nombre: 'Nadia Cobos Vera', recibe: ['tarea', 'proyecto', 'obra'] },
];
const accion = (titulo: string, responsable: string | null, mas: Partial<AccionPlan> = {}): AccionPlan => ({
  tipo: 'tarea', subtipo: null, titulo, indicaciones: null, responsable, cliente: null, sitio: null, fecha: null, hora: null, fechaLimite: null, horaLimite: null, duracionMin: null, prioridad: 'Media', encargo: null, ...mas,
});
const quienes = (mensajes: string | string[], acciones: AccionPlan[], gente = personas) =>
  conQuienEscribe(acciones, yo, gente, [mensajes].flat()).map((a) => (a.deQuienEscribe ? 'YO' : a.responsable));

describe('«yo»: quien reparte también se asigna lo suyo', () => {
  it.each([
    'mañana voy a revisar el NVR de la bodega',
    'yo reviso el NVR de la bodega',
    'me toca revisar el NVR a las 10',
    'agéndame revisar el NVR el jueves',
    'tengo que revisar el NVR',
    'ponme para mí revisar el NVR, a las 9',
    'el jueves iré a revisar el NVR',
    'recuérdame revisar el NVR',
    'agéndame una junta para revisar el NVR',
    'asígname la revisión del NVR',
  ])('«%s»', (t) => expect(quienes(t, [accion('Revisar NVR', null)])).toEqual(['YO']));

  it.each([
    'que revisen el NVR de la bodega',
    'necesito que alguien revise el NVR',
    'yo quiero que revisen el NVR',
    'revisar el NVR de la bodega',
    'que instalen el NVR, yo voy a estar ahí a las 9',
    'voy a necesitar que revisen el NVR',
    'que revisen el NVR de mi oficina',
    'tengo que mandar a alguien a revisar el NVR',
    'voy a pedirle a la gente que revise el NVR',
    'agéndame una revisión del NVR para el martes',
    'manda revisar el NVR para mi cliente de Puebla',
  ])('«%s» no dice que sea suyo', (t) => expect(quienes(t, [accion('Revisar NVR', null)])).toEqual([null]));

  it('la IA puede escribir «yo», «mí» o su nombre completo', () => {
    expect(quienes('yo reviso el NVR', [accion('Revisar NVR', 'yo')])).toEqual(['YO']);
    expect(quienes('a mí ponme revisar el NVR', [accion('Revisar NVR', 'mí')])).toEqual(['YO']);
    expect(quienes('voy a revisar el NVR', [accion('Revisar NVR', 'Fernando Tovar Ruiz')])).toEqual(['YO']);
  });

  it('su nombre puesto por la IA sin que nadie lo dijera vuelve a «no dijeron quién»', () => {
    expect(quienes('que revisen el NVR', [accion('Revisar NVR', 'Fernando Tovar Ruiz')])).toEqual([null]);
  });

  it('si se llama por su nombre es él; si alguien más se llama así, es la otra persona', () => {
    expect(quienes('que Fernando revise el NVR', [accion('Revisar NVR', 'Fernando')])).toEqual(['YO']);
    const otro = [...personas, { id: 3, nombre: 'Fernando Salas Mota' }];
    expect(quienes('que Fernando revise el NVR', [accion('Revisar NVR', 'Fernando')], otro)).toEqual(['Fernando']);
  });

  it('cada quien lo suyo: solo la parte en primera persona es de quien escribe', () => {
    const t = 'que Bruno instale las cámaras y yo voy a cotizar el cableado';
    expect(quienes(t, [accion('Instalar cámaras', 'Bruno'), accion('Cotizar cableado', null)])).toEqual(['Bruno', 'YO']);
    const u = 'hay que instalar las cámaras del patio, y yo voy a cotizar el cableado';
    expect(quienes(u, [accion('Instalar cámaras del patio', null), accion('Cotizar cableado', null)])).toEqual([null, 'YO']);
  });

  it('«voy a revisar… y configurar…» son dos suyas', () => {
    expect(quienes('voy a revisar el NVR y configurar las lectoras', [accion('Revisar NVR', null), accion('Configurar lectoras', null)])).toEqual(['YO', 'YO']);
  });

  it('«Bruno y yo» son dos personas con el mismo trabajo', () => {
    expect(quienes('Bruno y yo instalamos 4 cámaras', [accion('Instalar 4 cámaras', 'Bruno y yo')])).toEqual(['Bruno', 'YO']);
  });

  it('contesta «yo» a la pregunta de quién', () => {
    expect(quienes(['revisar el NVR de la bodega', 'yo'], [accion('Revisar NVR', null)])).toEqual(['YO']);
    expect(quienes(['revisar el NVR de la bodega', 'a mí'], [accion('Revisar NVR', null)])).toEqual(['YO']);
    expect(quienes(['revisar el NVR de la bodega', 'Bruno'], [accion('Revisar NVR', 'Bruno')])).toEqual(['Bruno']);
  });

  it('no se confunde con «ya», «yoga» ni «mi equipo»', () => {
    expect(dondeEnPrimeraPersona('ya quedó la yoga de mi equipo')).toEqual([]);
  });
});

describe('las propuestas de quien escribe', () => {
  const catalogos = { personas: [...personas, { id: 3, nombre: 'Fernando Salas Mota', recibe: ['tarea'] }], clientes: [], sucursales: [], proyectos: [] } as unknown as CatalogosNexara;
  const armar = (instruccion: string, acciones: AccionPlan[]) =>
    construirPropuestas(acciones, catalogos, { creadoPorId: 40, ahora: new Date('2026-12-22T16:00:00Z'), instruccion, mensajes: [instruccion], tiposPermitidos: ['tarea', 'proyecto', 'obra'], yo });

  it('«Fernando y yo»: cada nombre va con su persona aunque se llamen igual', () => {
    const p = armar('Fernando y yo llevamos el DVR a la bodega', [accion('Llevar DVR a la bodega', 'Fernando'), accion('Llevar DVR a la bodega', 'yo')]);
    expect(p.map((x) => x.responsable?.id)).toEqual([3, 40]);
    expect(p.map((x) => x.responsableOrigen)).toEqual(['dicho', 'dicho']);
  });

  it('el mismo trabajo sale igual para los dos y se reparte la cantidad', () => {
    const p = armar('Bruno y yo instalamos 24 cámaras', [accion('Instalar 24 cámaras', 'Bruno'), accion('Instalar 24 cámaras', 'yo')]);
    expect(p.map((x) => x.responsable?.id)).toEqual([1, 40]);
    expect(new Set(p.map((x) => x.titulo)).size).toBe(1);
    expect(p[0]!.duracionMin).toBe(p[1]!.duracionMin);
  });
});

describe('lo que se nombró completo va primero', () => {
  const clientes = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `Suministros Ramal${String.fromCharCode(97 + (i % 26))}${i}` }));
  clientes.push({ id: 99, name: 'Suministros Fresnedo' });
  const sucursales = clientes.map((c) => ({ id: 1000 + c.id, clientId: c.id, name: 'Campus Centro', clientName: c.name }));
  it('con 30 clientes que empiezan igual, el nombrado y su sucursal sí llegan a la IA', () => {
    const r = catalogoRelevante('instalar 4 cámaras en Suministros Fresnedo, Campus Centro', { personas: [], clientes, sucursales, proyectos: [] } as unknown as CatalogosNexara);
    expect(r.clientes[0]?.id).toBe(99);
    expect(r.sucursales[0]?.id).toBe(1099);
  });
});
