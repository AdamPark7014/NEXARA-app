import { ausenciaDe, avisoAusencia, avisoCarga, cargaDe, jornadaMin, ordenarPorDisponibilidad } from './disponibilidad';
import { construirPropuestas, type CatalogosNexara } from './asistente-actividades';

describe('disponibilidad al asignar con IA', () => {
  const ausencias = [{ userId: 2, desde: '2026-12-14', hasta: '2026-12-18', tipo: 'VACATION' }];
  const cargas = [{ userId: 1, dia: '2026-12-15', minutos: 420, actividades: 3 }];

  it('encuentra la ausencia que cubre el día, con los dos extremos incluidos', () => {
    expect(ausenciaDe(2, '2026-12-14', ausencias)).not.toBeNull();
    expect(ausenciaDe(2, '2026-12-18', ausencias)).not.toBeNull();
    expect(ausenciaDe(2, '2026-12-19', ausencias)).toBeNull();
    expect(ausenciaDe(1, '2026-12-15', ausencias)).toBeNull();
    expect(ausenciaDe(2, null, ausencias)).toBeNull();
  });

  it('jornada: 10 a 18 son 8 h sin la comida; sin horario, 8 h', () => {
    expect(jornadaMin('10:00', '18:00')).toBe(480);
    expect(jornadaMin('08:00', '17:00')).toBe(480);
    expect(jornadaMin(null, null)).toBe(480);
    expect(jornadaMin('09:00', '13:00')).toBe(240);
  });

  it('avisa la ausencia en palabras', () => {
    expect(avisoAusencia('Ana López', ausencias[0], '2026-12-15', '2026-12-13')).toBe(
      'Ana López está de vacaciones el martes, 15 de diciembre: cambia la persona o la fecha.',
    );
    expect(avisoAusencia('Ana López', ausencias[0], '2026-12-15', '2026-12-15')).toContain('vacaciones hoy');
  });

  it('avisa la carga solo cuando la jornada se pasa', () => {
    const carga = cargaDe(1, '2026-12-15', cargas);
    expect(avisoCarga('Luis', carga, 30, 480, '2026-12-15', '2026-12-15')).toBeNull();
    expect(avisoCarga('Luis', carga, 120, 480, '2026-12-15', '2026-12-15')).toBe(
      'Luis ya tiene 3 actividades (7 h) hoy; con esta suma 9 h y su jornada es de 8 h.',
    );
    expect(avisoCarga('Luis', null, 600, 480, '2026-12-15', '2026-12-15')).toBeNull();
  });

  it('al sugerir: fuera quien falta; en empate, primero quien tiene tiempo', () => {
    const e = (id: number, puntos: number) => ({ persona: { id }, puntos });
    const orden = ordenarPorDisponibilidad([e(1, 1110), e(2, 1150), e(3, 1105)], '2026-12-15', ausencias, cargas.map((c) => ({ ...c, minutos: 500 })));
    expect(orden.map((x) => x.persona.id)).toEqual([3, 1]);
    // Sin empate cercano manda el mérito aunque esté cargado.
    const lejos = ordenarPorDisponibilidad([e(1, 1200), e(3, 1100)], '2026-12-15', [], cargas.map((c) => ({ ...c, minutos: 500 })));
    expect(lejos.map((x) => x.persona.id)).toEqual([1, 3]);
  });

  describe('en la propuesta', () => {
    const catalogos = (extra: Partial<CatalogosNexara> = {}): CatalogosNexara => ({
      personas: [
        { id: 1, nombre: 'Roberto Ruiz', puesto: 'Técnico Instalador', horaEntrada: '10:00', horaSalida: '18:00' },
        { id: 2, nombre: 'Ana López', puesto: 'Técnico Instalador', horaEntrada: '10:00', horaSalida: '18:00' },
      ],
      clientes: [],
      sucursales: [],
      proyectos: [],
      actividades: [
        { responsableId: 2, coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Cableado y canalización', clientId: null },
        { responsableId: 2, coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Cableado y canalización', clientId: null },
        { responsableId: 1, coreKind: 'tarea', ticketType: 'OTRO', ticketTypeCustom: 'Cableado y canalización', clientId: null },
      ],
      ...extra,
    });
    const accion = (responsable: string | null) => ({
      tipo: 'tarea' as const,
      subtipo: 'Cableado y canalización',
      titulo: 'Cablear nodos en la bodega',
      indicaciones: null,
      responsable,
      cliente: null,
      sitio: null,
      fecha: '2026-12-15',
      hora: '11:00',
      fechaLimite: null,
      horaLimite: null,
      duracionMin: null,
      prioridad: 'Media' as const,
      encargo: null,
    });
    const contexto = { creadoPorId: 9, ahora: new Date('2026-12-13T17:00:00Z'), instruccion: 'cablear nodos en la bodega el martes a las 11' };

    it('sin decir quién, no sugiere a quien está de vacaciones ese día', () => {
      const [sin] = construirPropuestas([accion(null)], catalogos(), contexto);
      expect(sin.payload.responsableId).toBe(2);
      const [con] = construirPropuestas([accion(null)], catalogos({ ausencias }), contexto);
      expect(con.payload.responsableId).toBe(1);
    });

    it('si la nombraron se respeta, pero avisa que falta', () => {
      const [p] = construirPropuestas([accion('Ana')], catalogos({ ausencias }), { ...contexto, instruccion: 'que Ana cablee nodos en la bodega el martes a las 11' });
      expect(p.payload.responsableId).toBe(2);
      expect(p.avisos.join(' ')).toContain('Ana López está de vacaciones');
    });

    it('avisa cuando la jornada de la persona ya está llena', () => {
      const [p] = construirPropuestas([accion('Roberto')], catalogos({ cargas: [{ userId: 1, dia: '2026-12-15', minutos: 460, actividades: 4 }] }), {
        ...contexto,
        instruccion: 'que Roberto cablee nodos en la bodega el martes a las 11',
      });
      expect(p.avisos.join(' ')).toContain('Roberto Ruiz ya tiene 4 actividades');
    });
  });
});
