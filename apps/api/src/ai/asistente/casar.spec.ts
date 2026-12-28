import { tipoPorClave } from '../../activities/tipos-actividad.js';
import { construirPropuestas, preguntasDe, type AccionPlan, type CatalogosNexara, type ContextoPropuesta } from './asistente-actividades.js';
import { dichoAMedias, esContabilidad, esRegreso, nombreDeProyectoDicho, pareceDeCliente } from './casar.js';
import { esDeObra, ladoDicho } from './cliente-y-tipo.js';

/** «Que se case» (Adam, 27-12-2026): cliente confirmado, proyecto nuevo o existente y un solo tipo. Nombres inventados. */
const TODOS = ['tarea', 'proyecto', 'obra', 'servicio', 'comercial', 'administrativa'] as const;
const catalogos: CatalogosNexara = {
  personas: [{ id: 8, nombre: 'Héctor Zamudio Prieto', recibe: [...TODOS] }],
  clientes: [
    { id: 10, name: 'Instituto Alameda', sectores: ['PROYECTO'] },
    { id: 12, name: 'Cadena Mirasur', sectores: ['CORPORATIVO', 'PROYECTO'] },
    { id: 13, name: 'Textiles Lunaria', sectores: ['CORPORATIVO'] },
  ],
  clientesComerciales: [{ id: 4, name: 'Guardería Tlaxcala' }],
  sucursales: [],
  proyectos: [
    { id: 30, title: 'Videovigilancia Alameda', clientId: 10, clientName: 'Instituto Alameda' },
    { id: 31, title: 'Red Alameda', clientId: 10, clientName: 'Instituto Alameda' },
  ],
};
const base: AccionPlan = {
  tipo: 'tarea', subtipo: 'Instalación', titulo: 'Instalar 4 cámaras', indicaciones: null, responsable: 'Héctor', cliente: null, sitio: null,
  fecha: '2026-12-28', hora: null, fechaLimite: null, horaLimite: null, duracionMin: null, prioridad: 'Media', encargo: null,
};
const leer = (mensajes: string[], a: Partial<AccionPlan>, c: Partial<ContextoPropuesta> = {}) => {
  const ps = construirPropuestas([{ ...base, ...a }], catalogos, {
    creadoPorId: 1, ahora: new Date('2026-12-27T22:00:00Z'), instruccion: mensajes.join('. '), mensajes, tiposPermitidos: TODOS as never,
    modulos: true, puedeAbrirProyecto: true, puedeCrearCliente: true, pantallaAbreProyectos: true, ...c,
  });
  return { p: ps[0]!, preguntas: preguntasDe(ps), obligatorias: preguntasDe(ps).filter((q) => q.obligatoria).map((q) => q.clave) };
};

describe('el cliente se confirma cuando lo dicen a medias', () => {
  const pedido = 'Héctor instala 4 cámaras en la guardería mañana';
  it('«guardería» pregunta si es Guardería Tlaxcala, otro o uno nuevo', () => {
    const { preguntas, p } = leer([pedido], { cliente: 'Guardería' });
    expect(preguntas[0]).toMatchObject({ clave: 'cliente', obligatoria: true, opciones: ['Guardería Tlaxcala', 'Es otro cliente', 'Es un cliente nuevo'] });
    expect(p.faltantes).toContain('cliente');
  });
  it('«es otro» pide cuál; «es nuevo» lo propone con su proyecto', () => {
    expect(leer([pedido, 'Es otro cliente'], { cliente: 'Guardería' }).obligatorias).toEqual(['cliente']);
    expect(leer([pedido, 'Es un cliente nuevo'], { cliente: 'Guardería' }).p).toMatchObject({ clienteNuevo: 'Guardería', destino: 'PROYECTO', clienteComercial: null });
  });
  it('dicho con su nombre no se confirma', () => {
    expect(dichoAMedias('Alameda', 'Instituto Alameda')).toBe(false);
    expect(dichoAMedias('la guardería', 'Guardería Tlaxcala')).toBe(true);
    expect(leer(['Héctor instala 4 cámaras en Guardería Tlaxcala'], { cliente: 'Guardería Tlaxcala' }).obligatorias).toEqual([]);
  });
});

describe('el proyecto: uno que ya está o uno nuevo', () => {
  const pedido = 'Héctor instala 4 cámaras en Instituto Alameda mañana';
  it('con varios abiertos se elige y se ofrece uno nuevo', () => {
    const q = leer([pedido], { cliente: 'Instituto Alameda', titulo: 'Colocar equipo' }).preguntas.find((x) => x.clave === 'proyecto');
    expect(q?.opciones).toEqual(expect.arrayContaining(['Videovigilancia Alameda', 'Red Alameda', 'Es un proyecto nuevo']));
  });
  it('«es un proyecto nuevo» lo abre aunque haya otros, con el nombre que escriban', () => {
    const { p } = leer([pedido, 'Es un proyecto nuevo\nEl proyecto nuevo se llama Estacionamiento norte'], { cliente: 'Instituto Alameda' });
    expect(p).toMatchObject({ proyectoNuevo: 'Estacionamiento norte', tipoUnico: { clave: 'proyectos.instalacion' } });
    expect(p.payload.projectId).toBeUndefined();
    expect(nombreDeProyectoDicho(['Hoy\nEl proyecto nuevo se llama Bodega 3'])).toBe('Bodega 3');
  });
});

describe('un solo tipo, según el cliente', () => {
  it('en los dos lados se aclara siempre, y mientras va a Proyectos', () => {
    const pedido = 'Héctor revisa la cámara que no graba en Cadena Mirasur';
    const a = { cliente: 'Cadena Mirasur', titulo: 'Revisar cámara que no graba', subtipo: 'Correctivo y diagnóstico' };
    const r = leer([pedido], a);
    expect(r.preguntas.find((q) => q.titulo === 'Proyecto o servicio')).toMatchObject({ obligatoria: true, opciones: ['Es de proyecto', 'Es de servicio'] });
    expect(r.p.tipoUnico.area).toBe('proyectos');
    const servicio = leer([pedido, 'Es de servicio'], a);
    expect(servicio.p.tipoUnico).toMatchObject({ clave: 'servicios.correctivo', area: 'servicios' });
    expect(servicio.obligatorias).toEqual([]);
  });
  it('una falla en un cliente de proyecto es corrección o soporte, no servicio', () => {
    const { p } = leer(['Héctor revisa la cámara que no graba en Videovigilancia Alameda'], { cliente: 'Instituto Alameda', titulo: 'Revisar cámara que no graba', subtipo: 'Correctivo y diagnóstico' });
    expect(p.tipoUnico).toMatchObject({ clave: 'proyectos.correccion', nombre: 'Corrección o soporte' });
  });
  it('capacitar en un cliente de servicio es su arranque', () => {
    const { p } = leer(['Héctor toma la capacitación de Textiles Lunaria'], { cliente: 'Textiles Lunaria', titulo: 'Capacitación en Textiles Lunaria', subtipo: 'Capacitación' });
    expect(p.tipoUnico).toMatchObject({ clave: 'servicios.capacitacion', area: 'servicios', grupo: 'arranque' });
  });
  it('la junta con un cliente va en lo suyo', () => {
    const { p } = leer(['Héctor tiene junta con Instituto Alameda por Red Alameda'], { cliente: 'Instituto Alameda', titulo: 'Junta por Red Alameda', subtipo: 'Junta' });
    expect(p.tipoUnico.clave).toBe('proyectos.junta');
  });
  it('contabilidad que nombra a un cliente es de Operativo', () => {
    const { p } = leer(['Héctor haga la factura de Instituto Alameda'], { cliente: 'Instituto Alameda', titulo: 'Factura de Instituto Alameda', subtipo: 'Facturación y contabilidad' });
    expect(p.cliente).toBeNull();
    expect(p.tipoUnico).toMatchObject({ area: 'operativo', grupo: 'administrativo' });
    expect(esContabilidad('Instalar equipo de facturación')).toBe(false);
  });
  it('los tipos nuevos existen en el catálogo', () => {
    for (const c of ['proyectos.correccion', 'proyectos.junta', 'servicios.junta', 'servicios.capacitacion', 'servicios.levantamiento', 'servicios.accesos']) expect(tipoPorClave(c)?.clave).toBe(c);
  });
});

describe('nada de obra se queda sin cliente', () => {
  it('cámaras sin cliente preguntan de quién son o si es interno', () => {
    const r = leer(['Héctor instala 4 cámaras mañana'], {});
    expect(r.preguntas.find((q) => q.clave === 'cliente')).toMatchObject({ obligatoria: true, opciones: ['Es interno, de la oficina'] });
    expect(leer(['Héctor instala 4 cámaras mañana', 'Es interno, de la oficina'], {}).obligatorias).toEqual([]);
  });
  it('el regreso pregunta de qué proyecto vienen', () => {
    expect(leer(['Héctor regresa a la oficina'], { titulo: 'Traslado a oficina', subtipo: 'Entrega' }).obligatorias).toEqual(['proyecto']);
    expect(esRegreso('Regreso a Puebla')).toBe(true);
  });
  it('lo de la oficina no pregunta', () => {
    expect(pareceDeCliente('Configurar switch de oficina')).toBe(false);
    expect(pareceDeCliente('Etiquetar nodos del rack')).toBe(true);
  });
  it('de qué lado va, por lo último que dijeron', () => {
    expect(ladoDicho('es de proyecto. Es de servicio')).toBe('servicios');
    expect(ladoDicho('instalar cámaras')).toBeNull();
    expect(esDeObra('levantamiento', '')).toBe(true);
  });
});

describe('quien no puede dar de alta lo solicita', () => {
  const sin = { puedeAbrirProyecto: false, puedeCrearCliente: false, darDeAlta: { proyectos: { id: 80, nombre: 'Coordinador' } } };
  it('un proyecto nuevo lleva a quién le llega', () => {
    const { p } = leer(['Héctor instala 4 cámaras en Guardería Tlaxcala'], { cliente: 'Guardería Tlaxcala' }, sin);
    expect(p.solicitud).toEqual({ clase: 'proyecto', nombre: p.proyectoNuevo, area: 'proyectos', a: { id: 80, nombre: 'Coordinador' } });
  });
  it('un cliente nuevo pide el cliente', () => {
    const { p } = leer(['Héctor instala 4 cámaras en Hotel Miranda'], { cliente: 'Hotel Miranda' }, sin);
    expect(p.solicitud).toMatchObject({ clase: 'cliente', nombre: 'Hotel Miranda' });
    expect(p.payload).toMatchObject({ clienteNuevo: 'Hotel Miranda' });
    expect(p.avisos.join(' ')).toContain('lo da de alta tu superior al autorizarlo');
  });
  it('quien sí puede no lo ve', () => {
    expect(leer(['Héctor instala 4 cámaras en Hotel Miranda'], { cliente: 'Hotel Miranda' }).p.solicitud).toBeNull();
  });
});
