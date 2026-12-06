import { EmployeePaymentsService } from './employee-payments.service';

/**
 * PAR-04: el cálculo crudo de la prenómina (`previewPeriod`) esperaba L–V 8 h para todos. Ahora usa
 * el horario de la persona, como la sugerencia buena y el control semanal.
 */
function armar(horario: any, extra: Partial<{ roleKey: string; jornada: any }> = {}) {
  const prisma: any = {
    attendanceDay: {
      findMany: jest.fn(async () => [
        { date: new Date('2026-11-30T12:00:00Z'), totalMinutes: 600, isOpen: false },
        { date: new Date('2026-12-05T12:00:00Z'), totalMinutes: 600, isOpen: false },
      ]),
    },
    userProfile: { findUnique: jest.fn(async () => ({ sueldoSemanal: 4800 })) },
    overtimeApproval: { findMany: jest.fn(async () => []) },
    user: {
      findUnique: jest.fn(async () => ({ isActive: true, roleKey: extra.roleKey ?? 'ing_campo', tipoContrato: null, role: null, horario })),
    },
  };
  const parametros: any = { jornadaDeUsuario: jest.fn(async () => extra.jornada ?? { entrada: '10:00', salida: '18:00', graciaMin: 15 }) };
  const s = new EmployeePaymentsService(prisma, {} as any, {} as any, {} as any, parametros);
  return (s as any).calculoCrudoDePeriodo(7, new Date('2026-11-30T00:00:00Z'), new Date('2026-12-06T00:00:00Z'), 1);
}

describe('prenomina cruda con el horario de la persona', () => {
  it('sin horario propio sigue esperando L–V de 8 h (nada cambia para la plantilla de oficina)', async () => {
    const r = await armar(null);
    // 1,200 min laborados; semana ordinaria de 40 h: 1,200 × 4,800 / 2,400 = 2,400.
    expect(r.totalMinutes).toBe(1200);
    expect(r.suggestedAmount).toBe(2400);
  });

  it('con horario propio de lunes a sábado espera 6 días y paga el minuto con su semana de 48 h', async () => {
    const lv = await armar(null);
    const ls = await armar({ horaEntrada: '08:00', horaSalida: '17:00', dias: [1, 2, 3, 4, 5, 6], graciaMin: 10, jornadaOrdinariaMin: 480 });
    // Misma gente, mismas horas: con semana de 48 h el minuto ordinario vale menos que con 40 h.
    expect(lv.suggestedAmount).toBe(2400);
    // 1,200 × 4,800 / 2,880 = 2,000.
    expect(ls.suggestedAmount).toBe(2000);
  });

  it('si leer el horario falla, se queda con la jornada de oficina', async () => {
    const prisma: any = {
      attendanceDay: { findMany: jest.fn(async () => []) },
      userProfile: { findUnique: jest.fn(async () => ({ sueldoSemanal: 4800 })) },
      overtimeApproval: { findMany: jest.fn(async () => []) },
      user: { findUnique: jest.fn(async () => { throw new Error('caída'); }) },
    };
    const s = new EmployeePaymentsService(prisma, {} as any, {} as any, {} as any);
    await expect((s as any).calculoCrudoDePeriodo(7, new Date('2026-11-30T00:00:00Z'), new Date('2026-12-06T00:00:00Z'), 1)).resolves.toBeTruthy();
  });
});
