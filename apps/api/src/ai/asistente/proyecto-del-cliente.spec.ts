import { construirPropuestas, type CatalogosNexara } from './asistente-actividades';

/** Proyecto cuando el cliente tiene varios: el que nombran o el último en que se trabajó (13-12-2026). */
describe('proyecto del cliente al asignar con IA', () => {
  const catalogos = (actividades: CatalogosNexara['actividades'] = []): CatalogosNexara => ({
    personas: [{ id: 1, nombre: 'Roberto Ruiz', puesto: 'Técnico Instalador', horaEntrada: '10:00', horaSalida: '18:00' }],
    clientes: [{ id: 50, name: 'Grupo Toks' }],
    sucursales: [],
    proyectos: [
      { id: 7, title: 'CCTV Toks Angelópolis', clientId: 50, clientName: 'Grupo Toks' },
      { id: 8, title: 'Red Toks Las Ánimas', clientId: 50, clientName: 'Grupo Toks' },
    ],
    actividades,
  });
  const accion = (titulo: string) => ({
    tipo: 'proyecto' as const,
    subtipo: null,
    titulo,
    indicaciones: null,
    responsable: 'Roberto',
    cliente: 'Toks',
    sitio: null,
    fecha: '2026-12-15',
    hora: '11:00',
    fechaLimite: null,
    horaLimite: null,
    duracionMin: null,
    prioridad: 'Media' as const,
    encargo: null,
  });
  const contexto = { creadoPorId: 9, ahora: new Date('2026-12-13T17:00:00Z'), instruccion: 'que Roberto avance en Toks el martes a las 11' };
  const pasada = (projectId: number) => ({ responsableId: 1, coreKind: 'proyecto', ticketType: null, ticketTypeCustom: null, clientId: 50, projectId });

  it('sin nombrarlo propone el último proyecto usado con ese cliente, avisa y deja elegir otro', () => {
    const [p] = construirPropuestas([accion('Avance en Toks')], catalogos([pasada(8), pasada(7)]), contexto);
    expect(p.payload.projectId).toBe(8);
    expect(p.faltantes).not.toContain('proyecto');
    expect(p.proyectoCandidatos.map((c) => c.id)).toEqual([7, 8]);
    expect(p.avisos.join(' ')).toContain('el último en que se trabajó con este cliente');
  });

  it('sin historial con ese cliente no adivina: pide elegir', () => {
    const [p] = construirPropuestas([accion('Avance en Toks')], catalogos([]), contexto);
    expect(p.payload.projectId).toBeUndefined();
    expect(p.faltantes).toContain('proyecto');
  });
});
