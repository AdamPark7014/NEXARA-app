import { HorasExtraService } from './horas-extra.service';

function armar(o: { previa?: boolean; pagada?: boolean; cerrada?: boolean }) {
  const una = (si?: boolean) => jest.fn(async () => (si ? { id: 1 } : null));
  const upsert = jest.fn(async (_: any) => ({ userId: 50, fecha: new Date('2026-12-01T00:00:00Z'), minutos: 60, estado: 'APROBADO', updatedAt: new Date() }));
  const prisma: any = {
    overtimeApproval: { upsert, findFirst: una(o.previa) },
    employeePayment: { findFirst: una(false) },
    nominaPagoPeriodo: { findFirst: una(o.pagada) },
    nominaSemana: { findFirst: una(o.cerrada) },
  };
  const teamBoard: any = { resolveScope: async () => ({ scoped: [{ id: 50 }] }) };
  const s = new HorasExtraService(prisma, teamBoard, {} as any);
  return { upsert, decidir: () => s.decidir({ id: 1, roleKey: 'ceo' }, 1, { userId: 50, fecha: '2026-12-01', minutos: 60, estado: 'APROBADO' }) };
}

describe('Horas extra ya decididas', () => {
  it.each([
    [{ previa: true, pagada: true }, /ya se pagó/],
    [{ previa: true, cerrada: true }, /cerrada/],
  ])('lo pagado o cerrado no se reescribe: %o', async (o, por) => {
    const { decidir, upsert } = armar(o);
    await expect(decidir()).rejects.toThrow(por);
    expect(upsert).not.toHaveBeenCalled();
  });

  it('lo demás se decide o se cambia como siempre', async () => {
    await expect(armar({ previa: true }).decidir()).resolves.toMatchObject({ estado: 'APROBADO' });
    await expect(armar({ cerrada: true }).decidir()).resolves.toMatchObject({ estado: 'APROBADO' });
  });
});
