import { cosasHechas, loQueHizoSola, type ConteoDeLoHecho } from './lo-que-hizo';

const NADA: ConteoDeLoHecho = {
  actividadesCerradas: 0, jornadasCerradas: 0, avisosJornada: 0, personasAvisadas: 0, motivosRecibidos: 0, recordatoriosPlan: 0,
  recordatoriosCierre: 0, evidenciasMiradas: 0, evidenciasConDuda: 0, incidencias: 0, cotizacionesArchivadas: 0, proyectosArchivados: 0,
};
const una = (c: Partial<ConteoDeLoHecho>) => cosasHechas({ ...NADA, ...c })[0]!;

describe('«¿Qué hizo sola?»', () => {
  it('lo que no pasó no se enseña', () => expect(cosasHechas(NADA)).toEqual([]));

  it('singular y plural', () => {
    expect(una({ actividadesCerradas: 1 })).toMatchObject({ titulo: 'Cerró 1 actividad sin entregar', detalle: 'Quedó como «No cumplida» al terminar el día.' });
    expect(una({ actividadesCerradas: 6 })).toMatchObject({ titulo: 'Cerró 6 actividades sin entregar', detalle: 'Quedaron como «No cumplida» al terminar el día.' });
  });

  it('los avisos dicen a cuántas personas y cuántos motivos llegaron', () => {
    expect(una({ avisosJornada: 41, personasAvisadas: 9, motivosRecibidos: 2 })).toMatchObject({
      titulo: 'Mandó 41 avisos de asistencia y actividad',
      detalle: 'A 9 personas. Recibió 2 motivos, que decide el jefe de cada quien.',
    });
    expect(una({ avisosJornada: 1, personasAvisadas: 1 }).detalle).toBe('A 1 persona. Nadie mandó un motivo.');
  });

  it('los recordatorios de plan y de cierre van juntos y solo nombran lo que hubo', () => {
    expect(una({ recordatoriosPlan: 2 }).titulo).toBe('Recordó 2 planes de mañana');
    expect(una({ recordatoriosPlan: 2, recordatoriosCierre: 1 }).titulo).toBe('Recordó 2 planes de mañana y 1 cierre del día');
  });

  it('dice cuántas evidencias traían una foto con problema', () => {
    expect(una({ evidenciasMiradas: 14, evidenciasConDuda: 3 }).detalle).toBe('En 3 encontró una foto borrosa o que no corresponde. Aprueba el jefe.');
  });

  it('cuenta solo lo de la empresa y lo de las últimas 24 horas; sin empresa no consulta nada', async () => {
    const wheres: Array<{ modelo: string; where: any }> = [];
    const cuenta = (modelo: string, salida: unknown) => jest.fn(async (a: { where: unknown }) => { wheres.push({ modelo, where: a.where }); return salida; });
    const prisma = {
      activityNonCompliance: { count: cuenta('noCumplidas', 2) },
      attendance: { count: cuenta('salidas', 0) },
      notification: { groupBy: cuenta('avisos', [{ userId: 1, _count: { _all: 3 } }, { userId: 2, _count: { _all: 1 } }]), count: cuenta('recordatorios', 0) },
      motivoAviso: { count: cuenta('motivos', 0) },
      activityEvidence: { findMany: cuenta('evidencias', []) },
      incidenciaPersonal: { count: cuenta('incidencias', 0) },
      cotizacion: { count: cuenta('cotizaciones', 0) },
      operationalProject: { count: cuenta('proyectos', 0) },
    };
    const ahora = new Date('2026-12-24T15:00:00Z');
    const r = await loQueHizoSola(prisma as never, 2, ahora);
    expect(r).toMatchObject({ desde: '2026-12-23T15:00:00.000Z', horas: 24 });
    expect(r.cosas.map((c) => c.titulo)).toEqual(['Cerró 2 actividades sin entregar', 'Mandó 4 avisos de asistencia y actividad']);
    for (const { modelo, where } of wheres) {
      const texto = JSON.stringify(where);
      expect(`${modelo}: ${texto.includes('"companyId":2')}`).toBe(`${modelo}: true`);
      expect(`${modelo}: ${texto.includes('2026-12-23T15:00:00.000Z')}`).toBe(`${modelo}: true`);
    }
    wheres.length = 0;
    expect((await loQueHizoSola(prisma as never, null, ahora)).cosas).toEqual([]);
    expect(wheres).toEqual([]);
  });
});
