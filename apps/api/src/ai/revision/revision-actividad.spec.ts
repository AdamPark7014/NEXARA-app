import { hechosDe, peticionRevision, salidaSegura, type DatosRevision } from './revision-actividad.js';

const base: DatosRevision = {
  titulo: 'Instalar 4 cámaras en Hotel Aurora',
  tipo: 'proyecto',
  subtipo: null,
  indicaciones: null,
  estatus: 'Finalizada',
  limite: new Date('2026-11-10T00:00:00Z'),
  entregadaAt: new Date('2026-11-09T22:00:00Z'),
  tiempoEstimadoMin: 240,
  minutosReales: null,
  campos: [
    { nombre: 'Cámara 1', pedidos: 3, subidos: 3 },
    { nombre: 'Cámara 2', pedidos: 3, subidos: 3 },
  ],
  fotosLibres: 0,
  incidencias: [],
  revision: { decision: 'APROBADA', calificacion: 5, nota: 'Bien', revisor: 'Revisora Uno' },
};

const ahora = new Date('2026-11-15T12:00:00Z');

describe('hechosDe', () => {
  it('a tiempo y completa: todo en verde y la calificación se dice tal cual', () => {
    const h = hechosDe(base, ahora);
    expect(h.map((x) => x.texto)).toEqual([
      'Se entregó a tiempo.',
      'Fotos completas: 6 de 6 en 2 elementos.',
      'Calificación: aprobada, 5 de 5 (Revisora Uno). Nota: «Bien».',
    ]);
    expect(h.filter((x) => x.tono === 'mal')).toHaveLength(0);
  });

  it('tarde, fotos faltantes e incidencia sin resolver salen como problemas', () => {
    const h = hechosDe(
      {
        ...base,
        entregadaAt: new Date('2026-11-10T02:30:00Z'),
        campos: [{ nombre: 'Cámara 1', pedidos: 3, subidos: 1 }],
        incidencias: [{ tipo: 'FALTA_MATERIAL', severidad: 'ALTA', descripcion: 'No llegó el cable', resuelta: false }],
      },
      ahora,
    );
    const malos = h.filter((x) => x.tono === 'mal').map((x) => x.texto);
    expect(malos).toEqual([
      'Se entregó 2 h 30 min después del límite.',
      'Faltan fotos: 1 de 3 (Cámara 1).',
      'Incidencia alta: Falta de material («No llegó el cable»), sin resolver.',
    ]);
  });

  it('sin entregar y vencida; sin calificación', () => {
    const h = hechosDe({ ...base, entregadaAt: null, revision: null, campos: [], fotosLibres: 0 }, ahora);
    expect(h[0]!.texto).toMatch(/^No se ha entregado y el límite venció hace/);
    expect(h.at(-1)!.texto).toBe('Todavía no tiene calificación.');
  });
});

describe('peticionRevision y salidaSegura', () => {
  it('a la IA solo le llegan los hechos medidos, con Haiku', () => {
    const p = peticionRevision(base, hechosDe(base, ahora));
    expect(p.modelo).toBe('claude-haiku-5-5');
    expect(p.usuario).toContain('- Se entregó a tiempo.');
    expect(p.usuario).not.toContain('undefined');
  });

  it('recorta y sanea lo que regresa la IA', () => {
    expect(salidaSegura({ veredicto: 'otra', calificacionSugerida: 9, porque: ['a', '', 'b', 'c', 'd'], incidencias: 'x', recomendacion: '  ' })).toEqual({
      veredicto: 'revisar',
      calificacionSugerida: null,
      porque: ['a', 'b', 'c'],
      incidencias: [],
      recomendacion: null,
    });
  });
});

describe('veredicto por regla (IA-07)', () => {
  const { veredictoPorRegla } = jest.requireActual('./revision-actividad') as typeof import('./revision-actividad');
  const ahora = new Date('2026-11-12T00:00:00Z');
  const base = {
    titulo: 'x', tipo: 'tarea', subtipo: null, indicaciones: null, estatus: 'Finalizada',
    limite: new Date('2026-11-10T00:00:00Z'), entregadaAt: new Date('2026-11-09T20:00:00Z'),
    tiempoEstimadoMin: null, minutosReales: null,
    campos: [{ nombre: 'Cámara 1', pedidos: 2, subidos: 2 }], fotosLibres: 0, incidencias: [],
    revision: { decision: 'APROBADA', calificacion: 5, nota: '', revisor: 'Luis' },
  };

  it('aprobada, a tiempo y completa: correcta con 5', () => {
    expect(veredictoPorRegla(base, ahora)).toMatchObject({ veredicto: 'correcta', calificacionSugerida: 5 });
  });
  it('aprobada con 5 pero tarde: incorrecta, le corresponde 3', () => {
    const r = veredictoPorRegla({ ...base, entregadaAt: new Date('2026-11-10T05:00:00Z') }, ahora);
    expect(r).toMatchObject({ veredicto: 'incorrecta', calificacionSugerida: 3 });
  });
  it('devuelta aunque todo estaba bien: incorrecta', () => {
    const r = veredictoPorRegla({ ...base, revision: { ...base.revision, decision: 'DEVUELTA_PASOS', calificacion: 2 } }, ahora);
    expect(r?.veredicto).toBe('incorrecta');
  });
  it('devuelta y faltan fotos: correcta', () => {
    const r = veredictoPorRegla({ ...base, campos: [{ nombre: 'Cámara 1', pedidos: 2, subidos: 1 }], revision: { ...base.revision, decision: 'DEVUELTA_PASOS', calificacion: null } }, ahora);
    expect(r?.veredicto).toBe('correcta');
  });
  it('el clima sin resolver no cuenta contra quien la hizo', () => {
    const r = veredictoPorRegla({ ...base, incidencias: [{ tipo: 'CLIMA', severidad: 'MEDIA', descripcion: '', resuelta: false }] }, ahora);
    expect(r?.veredicto).toBe('correcta');
  });
  it('aprobada con 3 es dudosa: decide la IA', () => {
    expect(veredictoPorRegla({ ...base, revision: { ...base.revision, calificacion: 3 } }, ahora)).toBeNull();
  });
  it('sin calificación: revisar con la sugerida', () => {
    expect(veredictoPorRegla({ ...base, revision: null }, ahora)).toMatchObject({ veredicto: 'revisar', calificacionSugerida: 5 });
  });
});
