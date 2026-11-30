import { ForbiddenException } from '@nestjs/common';
import { esDeTodaLaEmpresa, esDireccion } from './equipo-alcance';
import { veReunion } from '../meetings/visibilidad';
import { OvertimeApprovalsService } from '../overtime/overtime-approvals.service';
import { HorasExtraService } from './horas-extra.service';

/** Adam, 29-10 y 30-11-2026: RH ve métricas de todos, pero no decide extras ajenas ni ve juntas de solo dirección. */
describe('RH no es dirección para decidir ni para las juntas de dirección', () => {
  const tere = { id: 30, roleKey: 'rh', email: 'rh@ejemplo.test' };
  const usuarios = [
    { id: 1, managerId: null },
    { id: 30, managerId: 1 },
    { id: 31, managerId: 30 },
    { id: 50, managerId: 1 },
  ];

  it('sigue viendo a toda la empresa (métricas y nómina)', () => {
    expect(esDeTodaLaEmpresa(tere)).toBe(true);
    expect(esDireccion(tere)).toBe(false);
    expect(esDireccion({ ...tere, isSuperAdmin: true })).toBe(true);
    expect(esDireccion({ id: 2, roleKey: 'ceo' })).toBe(true);
  });

  it('no ve una junta de solo dirección; sí una donde estuvo su gente', () => {
    expect(veReunion(tere, { soloDireccion: true, facilitadorId: 1, asistentes: [{ userId: 50 }] }, usuarios)).toBe(false);
    expect(veReunion(tere, { soloDireccion: false, facilitadorId: 1, asistentes: [{ userId: 31 }] }, usuarios)).toBe(true);
    expect(veReunion(tere, { soloDireccion: false, facilitadorId: 1, asistentes: [{ userId: 50 }] }, usuarios)).toBe(false);
  });

  const prisma: any = {
    user: { findUnique: jest.fn(async ({ where }: any) => usuarios.find((u) => u.id === where.id) ?? null) },
  };

  it('no decide la extra de quien no es su gente (puerta /overtime-approvals)', async () => {
    const svc = new OvertimeApprovalsService(prisma, ...([] as any[]));
    await expect(svc.exigirSuperior(tere as any, 50)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.exigirSuperior(tere as any, 31)).resolves.toBeUndefined();
  });

  it('tampoco por la segunda puerta (/me/kpis/horas-extra)', async () => {
    const teamBoard: any = { resolveScope: jest.fn(async () => ({ scoped: usuarios })) };
    const svc = new HorasExtraService({ ...prisma, overtimeApproval: { upsert: jest.fn() } }, teamBoard, {} as any);
    await expect(
      svc.decidir(tere, 1, { userId: 50, fecha: '2026-11-27', minutos: 60, estado: 'APROBADO' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
