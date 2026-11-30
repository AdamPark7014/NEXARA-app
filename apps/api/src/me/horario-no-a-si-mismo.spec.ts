import { ForbiddenException } from '@nestjs/common';
import { HorasExtraService } from './horas-extra.service';

/** Auditoría de módulos 29-11-2026, asistencia fila 1: `POST /me/kpis/horarios` dejaba a cualquiera escribirse su horario. */
describe('horario propio por /me/kpis/horarios', () => {
  const prisma: any = { workSchedule: { upsert: jest.fn(), deleteMany: jest.fn() } };
  const teamBoard: any = { resolveScope: jest.fn(async () => ({ scoped: [{ id: 5 }, { id: 9 }] })) };
  const svc = new HorasExtraService(prisma, teamBoard, {} as any);

  it('nadie se escribe su propio horario, aunque esté en su alcance', async () => {
    await expect(
      svc.guardarHorario({ id: 5, roleKey: 'ing_campo' }, 1, { userId: 5, horaEntrada: '11:00' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.workSchedule.upsert).not.toHaveBeenCalled();
  });

  it('tampoco dirección sobre sí misma (misma regla que /attendance/horarios/programar)', async () => {
    await expect(
      svc.guardarHorario({ id: 9, isSuperAdmin: true }, 1, { userId: 9, graciaMin: 180 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
