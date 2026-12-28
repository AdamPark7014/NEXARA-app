import { construirPropuestas, nombreDeProyectoNuevo, preguntasDe, type AccionPlan, type CatalogosNexara, type ContextoPropuesta } from './asistente-actividades.js';

/** La captura de Adam del 27-12-2026: «Asignar 0 de 2» para un cliente comercial sin proyecto, y lo mandaba a Proyectos. */
const TODOS = ['tarea', 'proyecto', 'obra', 'servicio', 'comercial', 'administrativa'] as const;
const catalogos: CatalogosNexara = {
  personas: [
    { id: 8, nombre: 'David Morales Zenón', recibe: ['tarea', 'proyecto', 'obra', 'comercial', 'administrativa'] },
    { id: 39, nombre: 'José Antonio Ramírez Salazar', recibe: ['tarea', 'proyecto', 'servicio', 'comercial', 'administrativa'] },
  ],
  clientes: [
    { id: 50, name: 'Colegio Montebello', sectores: ['COMERCIAL'] },
    { id: 51, name: 'Parque Industrial Finsa', sectores: ['PROYECTO'] },
  ],
  clientesComerciales: [{ id: 4, name: 'Guardería Tlaxcala' }],
  sucursales: [],
  proyectos: [{ id: 300, title: 'CCTV nave 2', clientId: 99, clientName: 'Guardería Los Pinos' }],
};
const base: AccionPlan = {
  tipo: 'tarea', subtipo: 'Instalación', titulo: 'Instalar cámaras en guardería', indicaciones: null, responsable: 'David Morales', cliente: 'Guardería', sitio: null,
  fecha: '2026-12-28', hora: null, fechaLimite: null, horaLimite: null, duracionMin: null, prioridad: 'Media', encargo: null,
};
const instruccion = 'David y José Antonio van a instalar cámaras en la guardería mañana';
const ctx: ContextoPropuesta = { creadoPorId: 1, ahora: new Date('2026-12-27T22:00:00Z'), instruccion, mensajes: [instruccion], tiposPermitidos: TODOS as never, modulos: true, puedeAbrirProyecto: true };
const dos = (c: Partial<ContextoPropuesta> = {}, a: Partial<AccionPlan> = {}) =>
  construirPropuestas([{ ...base, ...a }, { ...base, ...a, responsable: 'José Antonio' }], catalogos, { ...ctx, ...c });

/** Tocaron «Guardería Tlaxcala» en «¿«Guardería» es Guardería Tlaxcala?». */
const confirmada: Partial<ContextoPropuesta> = { instruccion: `${instruccion}. Guardería Tlaxcala`, mensajes: [instruccion, 'Guardería Tlaxcala'] };

describe('el proyecto que no existe se propone, no se pide (Adam, 27-12-2026)', () => {
  it.each([true, false])('las dos quedan listas, en el mismo proyecto nuevo (pantalla nueva: %s)', (pantallaAbreProyectos) => {
    const ps = dos({ pantallaAbreProyectos, ...confirmada });
    expect(ps).toHaveLength(2);
    expect(preguntasDe(ps).filter((q) => q.obligatoria)).toEqual([]);
    for (const p of ps) {
      expect(p.faltantes).toEqual([]);
      expect(p).toMatchObject({
        tipo: pantallaAbreProyectos ? 'proyecto' : 'tarea',
        tipoClave: 'proyectos.instalacion',
        destino: 'PROYECTO',
        clienteComercial: null,
        proyectoNuevo: 'Instalar cámaras en Guardería Tlaxcala',
        proyectoNuevoCliente: { id: 4, nombre: 'Guardería Tlaxcala' },
        payload: { proyectoNuevo: 'Instalar cámaras en Guardería Tlaxcala', proyectoNuevoClienteFinalId: 4, tipoClave: 'proyectos.instalacion' },
      });
    }
  });

  it('una app anterior la puede crear: es tarea, con su subtipo del catálogo', () => {
    expect(dos({ pantallaAbreProyectos: false })[0]!.payload).toMatchObject({ coreKind: 'tarea', ticketTypeCustom: 'Instalación' });
  });

  it('igual con un cliente comercial que ya es de operación, y con uno de proyecto sin proyecto abierto', () => {
    for (const [cliente, id] of [['Colegio Montebello', 50], ['Parque Industrial Finsa', 51]] as const) {
      const p = dos({ pantallaAbreProyectos: false }, { cliente, titulo: 'Instalar 4 cámaras' })[0]!;
      expect(p).toMatchObject({ tipo: 'tarea', destino: 'PROYECTO', faltantes: [], payload: { clientId: id, proyectoNuevo: `Instalar 4 cámaras en ${cliente}` } });
      expect(p.payload).not.toHaveProperty('proyectoNuevoClienteFinalId');
    }
  });

  it('cliente nuevo que se va a instalar: no vuelve a preguntar si es de proyecto, servicio o comercial', () => {
    const nuevo = { instruccion: `${instruccion}. Es un cliente nuevo. Se llama Colegio Nogal`, mensajes: [instruccion, 'Es un cliente nuevo', 'Se llama Colegio Nogal'], puedeCrearCliente: true, pantallaAbreProyectos: true };
    const claves = (titulo: string) => preguntasDe(dos(nuevo, { cliente: 'Colegio Nogal', titulo })).map((q) => q.clave);
    expect(claves('Instalar 4 cámaras en Colegio Nogal')).not.toContain('cliente');
    // Sin haber dicho que es nuevo, solo se confirma eso; «Es otro cliente» pide el nombre.
    const pide = (respuestas: string[]) => preguntasDe(dos({ ...nuevo, mensajes: [instruccion, ...respuestas] }, { cliente: 'Colegio Nogal', titulo: 'Instalar 4 cámaras en Colegio Nogal' })).find((q) => q.clave === 'cliente');
    expect(pide([])).toMatchObject({ opciones: ['Es un cliente nuevo', 'Es otro cliente'], obligatoria: false });
    expect(pide(['Es otro cliente'])).toMatchObject({ texto: '¿Con qué nombre está registrado «Colegio Nogal»? Escríbelo o elígelo.', obligatoria: true });
    // Una revisión sí puede ser de cualquiera de los dos lados.
    expect(claves('Revisar la cámara del patio en Colegio Nogal')).toContain('cliente');
  });

  it('una venta de equipo sigue en Comercial, sin proyecto', () => {
    const p = dos({}, { titulo: 'Entregar 4 cámaras, solo suministro', subtipo: 'Entrega' })[0]!;
    expect(p).toMatchObject({ destino: 'COMERCIAL', proyectoNuevo: null, clienteComercial: { id: 4 } });
  });

  it('dos trabajos distintos para el mismo cliente van en un solo proyecto', () => {
    const ps = construirPropuestas([base, { ...base, titulo: 'Tender cableado de red en guardería', responsable: 'José Antonio', subtipo: 'Cableado y canalización' }], catalogos, ctx);
    expect(new Set(ps.map((p) => p.payload.proyectoNuevo))).toEqual(new Set(['Instalar cámaras en Guardería Tlaxcala']));
  });

  it('sin permiso de abrir proyectos se pregunta de cuál es', () => {
    const ps = dos({ puedeAbrirProyecto: false, ...confirmada });
    expect(ps[0]!.proyectoNuevo).toBeNull();
    expect(preguntasDe(ps).filter((q) => q.obligatoria).map((q) => q.clave)).toEqual(['proyecto']);
  });

  it('el nombre no repite al cliente', () => {
    expect(nombreDeProyectoNuevo('Instalar 4 cámaras en IPADE', 'IPADE')).toBe('Instalar 4 cámaras en IPADE');
    expect(nombreDeProyectoNuevo('Instalar cámaras en bodega norte', 'Guardería Tlaxcala')).toBe('Instalar cámaras en bodega norte · Guardería Tlaxcala');
  });
});
