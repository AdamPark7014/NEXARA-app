import { ForbiddenException } from '@nestjs/common';
import { AttendanceService } from './attendance.service';

/**
 * Asistencia del equipo (GET /attendance/hierarchy/range): cada persona del listado trae el `telefono` del perfil
 * (`UserProfile.telefono`). Lo recibe solo quien ya puede abrir este listado (gestión de asistencia, RH o consola),
 * y el listado sigue siendo el mismo: las personas de la empresa, sin dirección ni RH (no checan).
 */
const EMPRESA = 7;

const rol = { nombre: 'Técnico', accesoConsole: false, accesoConsoleAdmin: false };
const persona = (id: number, nombre: string, perfil: { telefono: string | null } | null) => ({
  id,
  nombre,
  email: `p${id}@demo.invalid`,
  roleKey: 'ing_campo',
  employeeNumber: null,
  avatarUrl: null,
  departmentId: 1,
  department: { nombre: 'Operaciones' },
  role: rol,
  perfil,
});

function armar() {
  const prisma: any = {
    user: {
      findMany: jest.fn().mockResolvedValue([
        persona(10, 'Ana', { telefono: ' 222 111 0010 ' }),
        persona(11, 'Beto', { telefono: null }),
        persona(12, 'Caro', null),
      ]),
    },
    evidence: { findMany: jest.fn().mockResolvedValue([]) },
    attendanceDay: { findMany: jest.fn().mockResolvedValue([]) },
    attendance: { findMany: jest.fn().mockResolvedValue([]) },
    activity: { findMany: jest.fn().mockResolvedValue([]) },
    locationTracking: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const service = new AttendanceService(prisma, { emit: jest.fn(), emitToCompany: jest.fn(), server: null } as any, {} as any);
  jest.spyOn(service as any, 'justificacionesPorPersona').mockResolvedValue(new Map());
  jest.spyOn(service as any, 'correccionesDe').mockResolvedValue(new Map());
  return { service, prisma };
}

const RH = { id: 69, departmentId: 1, roleKey: 'rh', email: 'rh@demo.invalid', permissions: ['hr.view'] };
const GESTOR = { id: 5, departmentId: 1, roleKey: 'coord_operaciones', email: 'op@demo.invalid', permissions: ['attendance.manage'] };
const PERSONAL = { id: 9, departmentId: 1, roleKey: 'ing_campo', email: 'tec@demo.invalid', permissions: [] as string[] };

describe('Asistencia del equipo · teléfono', () => {
  it('cada persona trae su teléfono (recortado) o null; el resto del listado queda igual', async () => {
    const { service } = armar();
    const r = await service.getHierarchyAttendanceRange(GESTOR, '2026-12-14', '2026-12-20', undefined, EMPRESA);

    const tel = Object.fromEntries(r.users.map((u: any) => [u.userId, u.telefono]));
    expect(tel).toEqual({ 10: '222 111 0010', 11: null, 12: null });
    expect(r.users[0]).toMatchObject({ userId: 10, userName: 'Ana', email: 'p10@demo.invalid', department: 'Operaciones', roleName: 'Técnico' });
    expect(r.totalUsers).toBe(3);
  });

  it('RH también lo recibe (puede abrir este listado)', async () => {
    const { service } = armar();
    const r = await service.getHierarchyAttendanceRange(RH, '2026-12-14', '2026-12-20', undefined, EMPRESA);
    expect(r.users.find((u: any) => u.userId === 10)?.telefono).toBe('222 111 0010');
  });

  it('pide el teléfono con la misma consulta de personas (no una por persona)', async () => {
    const { service, prisma } = armar();
    await service.getHierarchyAttendanceRange(GESTOR, '2026-12-14', '2026-12-20', undefined, EMPRESA);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.user.findMany.mock.calls[0][0].include.perfil).toEqual({ select: { telefono: true } });
    expect(prisma.user.findMany.mock.calls[0][0].where.companyMemberships).toEqual({ some: { companyId: EMPRESA } });
  });

  it('quien no puede ver estadísticas de otros no recibe nada: 403 antes de leer personas', async () => {
    const { service, prisma } = armar();
    await expect(service.getHierarchyAttendanceRange(PERSONAL, '2026-12-14', '2026-12-20', undefined, EMPRESA)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });
});
