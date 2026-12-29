import { AttendanceService } from './attendance.service';

/** El tablero de hoy (`hierarchy/range` de un solo día) pasada la medianoche: 00:30 del 29 de diciembre en México. */
const AHORA = new Date('2026-12-29T06:30:00.000Z');
const ANOCHE = new Date('2026-12-29T05:38:00.000Z');
const RH = { id: 69, departmentId: 1, roleKey: 'rh', email: 'rh@demo.invalid', permissions: ['hr.view'] };

function armar(jornada: { lastEntryAt: Date } | null) {
  const ana = {
    id: 10, nombre: 'Ana', email: 'p10@demo.invalid', roleKey: 'ing_campo', employeeNumber: null, avatarUrl: null, departmentId: 1,
    department: { nombre: 'Operaciones' }, role: { nombre: 'Técnico', accesoConsole: false, accesoConsoleAdmin: false }, perfil: null,
  };
  const vacio = () => ({ findMany: jest.fn().mockResolvedValue([]) });
  const prisma: any = {
    user: { findMany: jest.fn().mockResolvedValue([ana]) },
    evidence: vacio(), activity: vacio(), locationTracking: vacio(),
    attendanceDay: { ...vacio(), findFirst: jest.fn().mockResolvedValue(jornada) },
    attendance: { ...vacio(), findFirst: jest.fn().mockResolvedValue({ id: 1, type: 'entrada', timestamp: ANOCHE }) },
  };
  const service = new AttendanceService(prisma, { emit: jest.fn(), emitToCompany: jest.fn(), server: null } as any, {} as any);
  jest.spyOn(service as any, 'justificacionesPorPersona').mockResolvedValue(new Map());
  jest.spyOn(service as any, 'correccionesDe').mockResolvedValue(new Map());
  return { service, prisma };
}

describe('Asistencia del equipo · turno de noche', () => {
  beforeEach(() => { jest.useFakeTimers({ now: AHORA, doNotFake: ['nextTick', 'setImmediate'] }); });
  afterEach(() => { jest.useRealTimers(); });

  it('quien entró anoche y sigue dentro sale con esa entrada', async () => {
    const { service } = armar({ lastEntryAt: ANOCHE });
    const r = await service.getHierarchyAttendanceRange(RH, '2026-12-29', '2026-12-29', undefined, 7);
    expect(r.users[0].attendances).toEqual([expect.objectContaining({ type: 'entrada', timestamp: ANOCHE.toISOString() })]);
  });

  it('sin jornada abierta sigue sin entrada', async () => {
    const { service } = armar(null);
    const r = await service.getHierarchyAttendanceRange(RH, '2026-12-29', '2026-12-29', undefined, 7);
    expect(r.users[0].attendances).toEqual([]);
  });

  it('un día pasado o un rango no cambian', async () => {
    const { service, prisma } = armar({ lastEntryAt: ANOCHE });
    await service.getHierarchyAttendanceRange(RH, '2026-12-20', '2026-12-20', undefined, 7);
    await service.getHierarchyAttendanceRange(RH, '2026-12-28', '2026-12-29', undefined, 7);
    expect(prisma.attendanceDay.findFirst).not.toHaveBeenCalled();
  });
});
