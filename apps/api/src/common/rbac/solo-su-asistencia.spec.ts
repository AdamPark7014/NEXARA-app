import { ForbiddenException } from '@nestjs/common';
import { AttendanceController } from '../../attendance/attendance.controller';
import { AttendanceHybridService } from '../../attendance/attendance-hybrid.service';
import { AttendanceJustificationsService } from '../../attendance/attendance-justifications.service';
import { AttendanceService } from '../../attendance/attendance.service';
import { puedeProgramarHorario, puedeVerHorario } from '../../attendance/horario/permisos-horario';
import { LunchBreaksService } from '../../attendance/lunch/lunch-breaks.service';
import { AuthService } from '../../auth/auth.service';
import { AsistenteChatService } from '../../ai/asistente-chat/asistente-chat.service';
import { PersonasCorreccionService } from '../../correcciones/personas.service';
import { puedeDescargar } from '../../exports/reportes/catalogo';
import { IntegraController } from '../../integra/integra.controller';
import { VisibilidadService } from '../visibilidad/visibilidad.service';
import { DecisionesService } from '../../me/decisiones.service';
import { NotificationHierarchyService } from '../../notifications/notification-hierarchy.service';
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

  it('el desempeño y el tiempo extra, que salen de las checadas, solo lo traen a él; la pizarra, para asignar, a su gente', async () => {
    const s = Object.create(TeamBoardService.prototype);
    s.prisma = { user: { findMany: usuarios() } };
    const ids = async (rol: string, conAsistencia = true) => (await s.resolveScope(quien(rol), 1, conAsistencia)).scoped.map((u: { id: number }) => u.id);
    expect(await ids('arquitecto')).toEqual([YO]);
    expect(await ids('arquitecto', false)).toEqual([YO, 20]);
    expect(await ids('coord_operaciones')).toEqual([YO, 20]);
  });

  it('«Corregir»: no manda en la asistencia de su gente y no se le piden esas correcciones', () => {
    const s = new PersonasCorreccionService({} as any);
    expect(s.mandaSobre(arquitecto as any, 20, gente)).toBe(true);
    expect(s.mandaEnAsistencia(arquitecto as any, 20, gente)).toBe(false);
    expect(s.mandaEnAsistencia(quien('coord_operaciones') as any, 20, gente)).toBe(true);
    expect(s.jefeDeAsistencia(20, gente)).toEqual([1]);
    expect(s.jefeDe(20, gente)).toEqual([YO]);
  });

  it('la liga directa a la foto de una checada ajena no abre; la que es foto de perfil, sí', async () => {
    const servicio = (hay: { checada?: boolean; perfil?: boolean }) => {
      const s = Object.create(VisibilidadService.prototype);
      s.activas = jest.fn().mockResolvedValue(false);
      s.prisma = {
        attendance: { findFirst: jest.fn().mockResolvedValue(hay.checada ? { id: 1 } : null) },
        lunchBreak: { findFirst: jest.fn().mockResolvedValue(null) },
        user: { findFirst: jest.fn().mockResolvedValue(hay.perfil ? { id: 20 } : null) },
      };
      return s;
    };
    const ruta = '/attendance/a.jpg';
    expect(await servicio({ checada: true }).puedeAbrirArchivo(ruta, arquitecto)).toBe(false);
    expect(await servicio({ checada: true, perfil: true }).puedeAbrirArchivo(ruta, arquitecto)).toBe(true);
    expect(await servicio({}).puedeAbrirArchivo('/activities/b.jpg', arquitecto)).toBe(true);
    const otro = servicio({ checada: true });
    expect(await otro.puedeAbrirArchivo(ruta, quien('coord_operaciones'))).toBe(true);
    expect(otro.prisma.attendance.findFirst).not.toHaveBeenCalled();
  });

  it('INTEGRA: no ve quién pasó por las puertas', async () => {
    const c = Object.create(IntegraController.prototype);
    expect(() => c.events(arquitecto, 1)).toThrow(ForbiddenException);
    expect(() => c.eventPicture(arquitecto, 1, { picUri: 'x' })).toThrow(ForbiddenException);
    expect(() => c.eventsStream(arquitecto, 1)).toThrow(ForbiddenException);
    expect(() => c.pushStream(1, '1', arquitecto)).toThrow(ForbiddenException);
    for (const via of ['pushEvents', 'attendance', 'occupancy', 'presenceDetail']) {
      await expect(c[via](arquitecto, 1)).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it('ni el asistente, ni los avisos, ni «Te toca decidir», ni los reportes se lo cuentan', async () => {
    const chat = Object.create(AsistenteChatService.prototype);
    chat.chat = { resolveChatScope: jest.fn().mockResolvedValue({ isOmniscient: true, reportIds: [20] }) };
    expect(await chat.jornada(arquitecto, 1, 'en-jornada')).toMatch(/lo ven el CEO y los jefes/);

    const avisos = Object.create(NotificationHierarchyService.prototype);
    avisos.prisma = { user: { findMany: jest.fn().mockResolvedValue([gente[1]]) } };
    expect(await avisos.losQueVenAsistencia([1, YO])).toEqual([1]);

    expect(await (DecisionesService.prototype as any).motivosMios.call({ prisma: {} }, arquitecto, YO, 1)).toEqual([]);

    const alcance = { tieneEquipo: true, soloSuAsistencia: true, esRh: false } as any;
    expect(puedeDescargar('asistencia', alcance)).toBe(false);
    expect(puedeDescargar('indicadores', alcance)).toBe(false);
    expect(puedeDescargar('actividades', alcance)).toBe(true);
  });
});
