import { ForbiddenException } from '@nestjs/common';
import { AttendanceController } from '../../attendance/attendance.controller';
import { AttendanceHybridService } from '../../attendance/attendance-hybrid.service';
import { AttendanceJustificationsService } from '../../attendance/attendance-justifications.service';
import { AttendanceService } from '../../attendance/attendance.service';
import { puedeProgramarHorario, puedeVerHorario } from '../../attendance/horario/permisos-horario';
import { LunchBreaksService } from '../../attendance/lunch/lunch-breaks.service';
import { AuthService } from '../../auth/auth.service';
import { TeamBoardService } from '../../me/team-board.service';
import { PERMISSIONS } from '../permissions';
import { soloSuAsistencia } from './solo-lo-suyo';

/** Adam, 29-12-2026: el arquitecto ve «Solo la suya»; ni ve ni corrige la asistencia de los demás, aunque sea su jefe. */
const YO = 9;
const permisos = (roleKey: string): string[] =>
  (AuthService.prototype as any).resolveUserPermissions.call(Object.create(AuthService.prototype), { roleKey, email: 'alguien@ejemplo.test', role: null });
const quien = (roleKey: string) => ({ id: YO, email: 'alguien@ejemplo.test', roleKey, isSuperAdmin: false, departmentId: 1, permissions: permisos(roleKey) });
const arquitecto = quien('arquitecto');
/** La persona 20 le reporta: ni así la ve. */
const gente = [
  { id: 1, nombre: 'Jefa', email: 'jefa@ejemplo.test', managerId: null, roleKey: 'ceo' },
  { id: YO, nombre: 'Yo', email: 'alguien@ejemplo.test', managerId: 1, roleKey: 'arquitecto' },
  { id: 20, nombre: 'Campo', email: 'campo@ejemplo.test', managerId: YO, roleKey: 'ing_campo' },
];
const usuarios = () =>
  jest.fn(async ({ where }: any) => gente.filter((g) => (typeof where?.id === 'number' ? g.id === where.id : true)));

describe('Solo su asistencia', () => {
  it('es del arquitecto; los demás mandos siguen igual', () => {
    expect(soloSuAsistencia(arquitecto)).toBe(true);
    for (const rol of ['ceo', 'dir_operaciones', 'coord_operaciones', 'enc_soporte', 'ing_soporte', 'rh', 'dir_admin']) {
      expect(soloSuAsistencia(quien(rol))).toBe(false);
    }
    expect(soloSuAsistencia({ ...arquitecto, isSuperAdmin: true })).toBe(false);
  });

  it('pierde el permiso de gestionar asistencia y conserva el de la suya', () => {
    expect(arquitecto.permissions).toContain(PERMISSIONS.ATTENDANCE_VIEW);
    expect(arquitecto.permissions).not.toContain(PERMISSIONS.ATTENDANCE_MANAGE);
    expect(permisos('coord_operaciones')).toContain(PERMISSIONS.ATTENDANCE_MANAGE);
  });

  const asistencia = (mas: object = {}) => {
    const s = Object.create(AttendanceService.prototype);
    s.prisma = { user: { findMany: usuarios() }, ...mas };
    return s;
  };

  it('el tablero del equipo le contesta con él mismo; a los otros mandos, con todos', async () => {
    const ids = async (rol: string) => (await asistencia().getAccessibleUsers(quien(rol), 1)).map((u: { id: number }) => u.id);
    expect(await ids('arquitecto')).toEqual([YO]);
    expect(await ids('coord_operaciones')).toEqual([1, YO, 20]);
    await expect(asistencia().getAccessibleUsers(quien('ing_campo'), 1)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('no le cuenta como de toda la empresa aunque traiga el permiso de consola', () => {
    expect(arquitecto.permissions).toContain(PERMISSIONS.CONSOLE_ADMIN);
    expect(asistencia().isCompanyWideAttendanceViewer(arquitecto)).toBe(false);
  });

  it('no checa por otra persona, no le deshace la salida ni le ve la bitácora', async () => {
    const motivo = 'Se quedó sin batería el teléfono';
    const s = asistencia({
      attendance: { findFirst: jest.fn().mockResolvedValue({ id: 5, userId: 20, type: 'salida', timestamp: new Date(), correcciones: [] }) },
    });
    await expect(s.registrarPorJefe(arquitecto, { userId: 20, type: 'entrada', motivo }, 1)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.deshacerSalidaDe(arquitecto, 5, { motivo }, 1)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(s.bitacoraDia(arquitecto, { userId: 20, fecha: '2026-12-28' }, 1)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await s.alcanzaAPersona(quien('coord_operaciones'), 20, 1)).toBe(true);
  });

  it('en el contraste con las puertas y en las faltas, solo lo suyo', async () => {
    const hibrido = Object.create(AttendanceHybridService.prototype);
    hibrido.prisma = { user: { findMany: usuarios() } };
    expect((await hibrido.loadUsers(arquitecto, 1, false)).map((u: { id: number }) => u.id)).toEqual([YO]);
    const faltas = Object.create(AttendanceJustificationsService.prototype);
    await expect(faltas.listForUser(arquitecto, { userId: 20 }, 1)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('no sabe quién trabaja sin haber checado', async () => {
    const c = Object.create(AttendanceController.prototype);
    await expect(c.trabajandoSinEntrada({ user: arquitecto }, 1)).resolves.toEqual({ personas: [] });
  });

  it('ni ve ni programa el horario de otros; el suyo sí lo ve', () => {
    expect(puedeVerHorario(arquitecto, 20, gente)).toBe(false);
    expect(puedeVerHorario(arquitecto, YO, gente)).toBe(true);
    expect(puedeProgramarHorario(arquitecto, 20, gente).ok).toBe(false);
    expect(puedeProgramarHorario(quien('coord_operaciones'), 20, gente).ok).toBe(true);
  });

  it('las comidas: ni las ve ni las aprueba', async () => {
    const s = Object.create(LunchBreaksService.prototype);
    s.prisma = {
      user: { findMany: usuarios(), findUnique: jest.fn().mockResolvedValue({ managerId: YO }) },
      lunchBreak: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue({ id: 3, userId: 20, revisionEstado: 'PENDIENTE' }),
      },
    };
    const dia = await s.equipo(arquitecto, '2026-12-28', 1);
    expect(dia).toMatchObject({ alcance: 'propio', decide: false, filas: [] });
    await expect(s.revisar(arquitecto, 3, { decision: 'aprobar' }, 1)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('la pizarra y el desempeño, que salen de las checadas, solo lo traen a él', async () => {
    const s = Object.create(TeamBoardService.prototype);
    s.prisma = { user: { findMany: usuarios() } };
    const ids = async (rol: string) => (await s.resolveScope(quien(rol), 1)).scoped.map((u: { id: number }) => u.id);
    expect(await ids('arquitecto')).toEqual([YO]);
    expect(await ids('coord_operaciones')).toEqual([YO, 20]);
  });
});
