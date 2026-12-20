import { ActivityNonComplianceService } from './activity-non-compliance.service';

/** Christian (dirección) manda sobre todo; Erick (20) es técnico de Luis (5). */
const usuarios = [
  { id: 1, managerId: null, nombre: 'Christian', roleKey: 'ceo' },
  { id: 5, managerId: 1, nombre: 'Luis', roleKey: 'dir_operaciones' },
  { id: 20, managerId: 5, nombre: 'Erick', roleKey: 'ing_campo' },
  { id: 30, managerId: 1, nombre: 'Otra', roleKey: 'ing_campo' },
];

function actividad(id: number, responsableId: number) {
  return {
    id,
    companyId: 1,
    titulo: `Revisar cámaras ${id}`,
    estatus: 'No cumplida',
    responsableId,
    creadoPorId: 1,
    assignmentCharge: null,
    assignees: [],
    fechaInicio: new Date('2026-12-18T16:30:00Z'),
    fechaMaxima: new Date('2026-12-18T16:30:00Z'),
    responsable: { id: responsableId, nombre: 'x', avatarUrl: null },
    nonCompliances: [{ causa: 'CIERRE_JORNADA', registradoAt: new Date('2026-12-19T01:00:00Z'), limite: null }],
  };
}

function armar() {
  const filas = [actividad(11, 20), actividad(12, 30)];
  const prisma: any = {
    activity: {
      findMany: jest.fn().mockResolvedValue(filas),
      findFirst: jest.fn(async ({ where }: any) => filas.find((f) => f.id === where.id) ?? null),
    },
    user: { findMany: jest.fn().mockResolvedValue(usuarios) },
  };
  const service = new ActivityNonComplianceService(prisma, {} as any, {} as any);
  return { service, prisma };
}

describe('no cumplidas por reprogramar y en lote', () => {
  it('la lista solo trae las que manda quien pregunta, con la fecha sugerida', async () => {
    const { service, prisma } = armar();
    const r = await service.porReprogramar({ id: 5, email: 'luis@x' }, 1);
    expect(r.items.map((i) => i.id)).toEqual([11]);
    expect(r.items[0].fechaSugerida).toMatch(/T16:30:00\.000Z$/);
    expect(r.items[0].causa).toBe('CIERRE_JORNADA');
    // El organigrama se lee una sola vez para toda la lista.
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
  });

  it('el lote reprograma cada una con su hora y reporta las que fallan sin frenar las demás', async () => {
    const { service } = armar();
    const reprogramar = jest
      .spyOn(service, 'reprogramar')
      .mockImplementationOnce(async () => ({}) as any)
      .mockImplementationOnce(async () => {
        throw new Error('Solo los superiores…');
      });
    const r = await service.reprogramarLote(
      { ids: [11, 12, 11], fecha: '2026-12-22', motivo: 'Se cruzó con la obra de IPADE' },
      { id: 5, email: 'luis@x' },
      1,
    );
    expect(reprogramar).toHaveBeenCalledTimes(2);
    expect(reprogramar.mock.calls[0][1]).toEqual({ fecha: '2026-12-22T16:30:00.000Z', motivo: 'Se cruzó con la obra de IPADE' });
    expect(r).toEqual({
      reprogramadas: 1,
      fallidas: 1,
      resultados: [
        { id: 11, ok: true, fecha: '2026-12-22T16:30:00.000Z' },
        { id: 12, ok: false, error: 'Solo los superiores…' },
      ],
    });
  });

  it('pide motivo y al menos una actividad', async () => {
    const { service } = armar();
    await expect(service.reprogramarLote({ ids: [], motivo: 'motivo suficiente' }, { id: 5 }, 1)).rejects.toThrow('al menos una');
    await expect(service.reprogramarLote({ ids: [11], motivo: 'corto' }, { id: 5 }, 1)).rejects.toThrow('motivo');
    const muchos = Array.from({ length: 51 }, (_, i) => i + 1);
    await expect(service.reprogramarLote({ ids: muchos, motivo: 'motivo suficiente' }, { id: 5 }, 1)).rejects.toThrow('hasta 50');
  });
});
