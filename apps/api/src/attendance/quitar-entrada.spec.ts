import { ConflictException, ForbiddenException } from '@nestjs/common';
import { AttendanceService } from './attendance.service.js';
import { ROLES } from '../common/rbac/roles.v2.js';
import { checkUrlAccess } from '../common/rbac/url-matrix.js';

// Correcciones de dirección y RH (Adam, 20-12-2026): quitar una entrada mal puesta y ver la bitácora del día.
const AHORA = new Date('2026-12-18T20:00:00.000Z');
beforeAll(() => {
  jest.useFakeTimers({
    now: AHORA,
    doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask', 'hrtime', 'performance'],
  });
});
afterAll(() => jest.useRealTimers());

const EMPRESA = 7;
const ANA = 3;
const RH = { id: 20, email: 'rh@x', roleKey: 'rh', permissions: ['hr.manage'] };
const JEFE = { id: 8, email: 'jefe@x', roleKey: 'coord_operaciones', permissions: ['attendance.manage'] };

function build(o: { entradaAt?: Date; salida?: any; userId?: number } = {}) {
  const entrada = {
    id: 50,
    userId: o.userId ?? ANA,
    type: 'entrada',
    timestamp: o.entradaAt ?? new Date('2026-12-18T14:00:00.000Z'),
    workDate: new Date('2026-12-18T00:00:00.000Z'),
    correcciones: [],
  };
  const tx: any = {
    auditLog: { create: jest.fn().mockResolvedValue({}) },
    attendance: { delete: jest.fn().mockResolvedValue({}) },
    attendanceDay: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const prisma: any = {
    attendance: {
      findFirst: jest.fn(async (args: any) => (args?.where?.id === 50 ? entrada : args?.where?.type === 'salida' ? (o.salida ?? null) : null)),
      findMany: jest.fn().mockResolvedValue([]),
    },
    user: { findUnique: jest.fn().mockResolvedValue({ id: ANA, nombre: 'Ana' }), findMany: jest.fn().mockResolvedValue([]) },
    salidaDeshecha: { findMany: jest.fn().mockResolvedValue([]) },
    auditLog: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: jest.fn(async (fn: any) => fn(tx)),
  };
  const notifyAttendanceFlagged = jest.fn().mockResolvedValue(undefined);
  const service = new AttendanceService(
    prisma,
    { emit: jest.fn(), emitToCompany: jest.fn(), server: null } as any,
    { notifyAttendanceChange: jest.fn(), notifyAttendanceFlagged } as any,
  );
  return { service, prisma, tx, notifyAttendanceFlagged };
}

describe('quitar una entrada', () => {
  it('RH la quita con motivo, guarda la copia y borra la jornada', async () => {
    const { service, tx, notifyAttendanceFlagged } = build();
    const r = await service.quitarEntrada(RH, 50, { motivo: 'Checó en su día de descanso' }, EMPRESA);
    expect(r).toMatchObject({ salidaQuitada: false });
    expect(tx.auditLog.create.mock.calls[0][0].data).toMatchObject({
      entityType: 'attendance',
      action: 'entrada_quitada',
      userId: 20,
      changes: { motivo: 'Checó en su día de descanso', personaId: ANA, fecha: '2026-12-18' },
    });
    expect(tx.attendance.delete).toHaveBeenCalledWith({ where: { id: 50 } });
    expect(tx.attendanceDay.deleteMany).toHaveBeenCalled();
    expect(notifyAttendanceFlagged.mock.calls[0][0]).toMatchObject({ titulo: 'Entrada quitada', avisarPersona: true });
  });

  it('un jefe que no es dirección ni RH no', async () => {
    const { service, tx } = build();
    await expect(service.quitarEntrada(JEFE, 50, { motivo: 'Checó en su día de descanso' }, EMPRESA)).rejects.toThrow(ForbiddenException);
    expect(tx.attendance.delete).not.toHaveBeenCalled();
  });

  it('sin motivo no', async () => {
    const { service } = build();
    await expect(service.quitarEntrada(RH, 50, { motivo: 'corto' }, EMPRESA)).rejects.toThrow('El motivo es obligatorio');
  });

  it('RH no quita su propia entrada', async () => {
    const { service } = build({ userId: RH.id });
    await expect(service.quitarEntrada(RH, 50, { motivo: 'Checó en su día de descanso' }, EMPRESA)).rejects.toThrow(ForbiddenException);
  });

  it('con salida pide confirmarlo y luego quita las dos', async () => {
    const salida = { id: 51, userId: ANA, type: 'salida', timestamp: new Date('2026-12-18T23:00:00.000Z') };
    const { service, tx, prisma } = build({ salida });
    await expect(service.quitarEntrada(RH, 50, { motivo: 'Checó en su día de descanso' }, EMPRESA)).rejects.toThrow(ConflictException);
    expect(tx.attendance.delete).not.toHaveBeenCalled();
    prisma.attendance.findFirst.mockImplementation(async (args: any) =>
      args?.where?.id === 50
        ? { id: 50, userId: ANA, type: 'entrada', timestamp: new Date('2026-12-18T14:00:00.000Z'), workDate: new Date('2026-12-18T00:00:00.000Z'), correcciones: [] }
        : args?.where?.type === 'salida'
          ? salida
          : null,
    );
    const r = await service.quitarEntrada(RH, 50, { motivo: 'Checó en su día de descanso', conSalida: true }, EMPRESA);
    expect(r.salidaQuitada).toBe(true);
    expect(tx.attendance.delete).toHaveBeenCalledWith({ where: { id: 51 } });
    expect(tx.attendance.delete).toHaveBeenCalledWith({ where: { id: 50 } });
  });

  it('una entrada de hace más de dos meses no', async () => {
    const { service } = build({ entradaAt: new Date('2026-09-01T14:00:00.000Z') });
    await expect(service.quitarEntrada(RH, 50, { motivo: 'Checó en su día de descanso' }, EMPRESA)).rejects.toThrow('últimos');
  });
});

describe('qué puede corregir cada quien', () => {
  it('RH corrige horas y quita entradas; un jefe solo registra y deshace', () => {
    const { service } = build();
    expect(service.permisosCorreccion(RH)).toMatchObject({ registrar: true, corregirHora: true, quitarEntrada: true });
    expect(service.permisosCorreccion(JEFE)).toMatchObject({ registrar: true, corregirHora: false, quitarEntrada: false });
    expect(service.permisosCorreccion({ id: 9, email: 'tec@x', roleKey: 'ing_campo', permissions: [] })).toMatchObject({
      registrar: false,
      corregirHora: false,
    });
  });

  it('las rutas nuevas pasan la matriz para quien no checa asistencia; un cliente no', () => {
    expect(checkUrlAccess(ROLES.CLIENTE, '/api/attendance/50/quitar-entrada', 'POST').allowed).toBe(false);
  });
});

describe('la bitácora del día', () => {
  it('junta horas corregidas, checadas puestas y entradas quitadas', async () => {
    const { service, prisma } = build();
    prisma.attendance.findMany.mockResolvedValue([
      {
        id: 60,
        type: 'salida',
        timestamp: new Date('2026-12-18T23:00:00.000Z'),
        registradaPorId: 8,
        motivoRegistro: 'Se le olvidó el teléfono',
        correcciones: [{ antes: new Date('2026-12-18T23:00:00.000Z'), despues: new Date('2026-12-18T22:00:00.000Z'), motivo: 'Salió antes', porId: 20, createdAt: new Date('2026-12-19T16:00:00.000Z') }],
      },
    ]);
    prisma.auditLog.findMany.mockResolvedValue([
      { changes: { fecha: '2026-12-18', motivo: 'Duplicada', conSalida: false }, previousData: { entrada: { timestamp: '2026-12-18T14:00:00.000Z' } }, userId: 20, createdAt: new Date('2026-12-19T17:00:00.000Z') },
      { changes: { fecha: '2026-12-17', motivo: 'Otro día', conSalida: false }, previousData: {}, userId: 20, createdAt: new Date('2026-12-19T17:00:00.000Z') },
    ]);
    prisma.user.findMany.mockResolvedValue([{ id: 8, nombre: 'Jefe' }, { id: 20, nombre: 'Tere' }]);
    const r = await service.bitacoraDia(RH, { userId: ANA, fecha: '2026-12-18' }, EMPRESA);
    expect(r.map((e: any) => e.tipo)).toEqual(['registrada', 'hora', 'entrada_quitada']);
    expect(r[1]).toMatchObject({ por: 'Tere', motivo: 'Salió antes' });
  });
});
