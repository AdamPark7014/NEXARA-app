import { KpisEquipoService } from './kpis-equipo.service.js';

/** Hora de México (UTC−6). */
const M = (dia: string, hhmm: string) => new Date(`2026-09-${dia}T${hhmm}:00-06:00`);

const ana = { id: 20, email: 'ana@nexara.com.mx', roleKey: 'ing_campo' };

function build(usuario: Record<string, unknown> = { id: 20, isActive: true, roleKey: 'ing_campo', tipoContrato: null, fechaIngreso: null, role: { orgRoleKey: null } }) {
  const prisma: any = {
    user: { findMany: jest.fn().mockResolvedValue([usuario]) },
    attendance: {
      findMany: jest.fn().mockResolvedValue([
        // Ana (contratista, entra 10:00): llega 10:30 → retardo; sale 19:30.
        { id: 1, userId: 20, type: 'entrada', timestamp: M('15', '10:30'), cierreAutomatico: false, uniformeOk: true },
        { id: 2, userId: 20, type: 'salida', timestamp: M('15', '19:30'), cierreAutomatico: false, uniformeOk: null },
      ]),
    },
    lunchBreak: { findMany: jest.fn().mockResolvedValue([{ userId: 20, checkinTime: M('15', '15:00'), checkoutTime: M('15', '16:00') }]) },
    activityAssignee: { findMany: jest.fn().mockResolvedValue([]) },
    activityEvidence: { findMany: jest.fn().mockResolvedValue([]) },
    activity: { findMany: jest.fn().mockResolvedValue([]) },
    attendanceJustification: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const teamBoard: any = {
    resolveRange: jest.fn(),
    // Si `getMios` pasara por el alcance de la pizarra, un viewer de toda la empresa NO se vería a sí mismo.
    resolveScope: jest.fn().mockResolvedValue({ companyWide: true, scoped: [], now: M('18', '12:00') }),
  };
  return { service: new KpisEquipoService(prisma, teamBoard), prisma, teamBoard };
}

const rango = { desde: '2026-09-15', hasta: '2026-09-15' };

describe('KpisEquipoService.getMios', () => {
  it('da los totales de la propia persona con el mismo cálculo que el tablero del jefe', async () => {
    const { service } = build();
    const r = await service.getMios(ana, 7, rango, M('18', '12:00'));
    expect(r.seMide).toBe(true);
    if (!r.seMide) return;
    expect(r.horario).toMatchObject({ clave: 'contractor', entrada: '10:00', salida: '18:00' });
    // 10:30–19:30 menos la comida = 8 h (mismo número que `kpis-equipo.service.spec.ts` para Ana).
    expect(r.totales).toMatchObject({ retardos: 1, minutosTarde: 30, minutosLaborados: 480 });
    expect(r.totales.asistenciaPuntual).toMatchObject({ esperados: 1, puntuales: 0 });
    expect(r.dias).toHaveLength(1);
    expect(r.justificadas).toEqual([]);
    expect(r.fechaIngreso).toBeNull();
  });

  it('no pasa por el alcance de la pizarra: quien ve a toda la empresa también puede verse a sí mismo', async () => {
    const { service, teamBoard, prisma } = build();
    await service.getMios({ id: 20, roleKey: 'ceo', email: 'valeria@nexara.com.mx' }, 7, rango, M('18', '12:00'));
    expect(teamBoard.resolveScope).not.toHaveBeenCalled();
    // Solo lee a esa persona.
    expect(prisma.user.findMany.mock.calls[0][0].where).toEqual({ id: { in: [20] } });
    expect(prisma.attendance.findMany.mock.calls[0][0].where.userId).toEqual({ in: [20] });
  });

  it('filtra por la empresa activa en las lecturas', async () => {
    const { service, prisma } = build();
    await service.getMios(ana, 7, rango, M('18', '12:00'));
    for (const q of [prisma.attendance.findMany, prisma.lunchBreak.findMany, prisma.activityEvidence.findMany, prisma.attendanceJustification.findMany]) {
      expect(q.mock.calls[0][0].where.companyId).toBe(7);
    }
  });

  it('las cuentas que no se miden (RH externa, coordinación administrativa) vuelven sin cifras y sin tocar la base', async () => {
    for (const viewer of [
      { id: 30, roleKey: 'rh', email: 'rh@nexara.com.mx' },
      { id: 31, roleKey: 'coord_admin', email: 'liz@nexara.com.mx' },
    ]) {
      const { service, prisma } = build();
      expect(await service.getMios(viewer, 7, rango, M('18', '12:00'))).toEqual({ seMide: false });
      expect(prisma.user.findMany).not.toHaveBeenCalled();
      expect(prisma.attendance.findMany).not.toHaveBeenCalled();
    }
  });

  it('sin checadas ni nada: ceros y sin reventar', async () => {
    const { service, prisma } = build();
    prisma.attendance.findMany.mockResolvedValue([]);
    prisma.lunchBreak.findMany.mockResolvedValue([]);
    const r = await service.getMios(ana, 7, rango, M('18', '12:00'));
    expect(r.seMide).toBe(true);
    if (r.seMide) expect(r.totales).toMatchObject({ retardos: 0, minutosLaborados: 0 });
  });
});
