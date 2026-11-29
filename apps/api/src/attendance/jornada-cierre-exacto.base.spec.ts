import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { conBaseDesechable } from '../common/piloto/base-desechable';
import { AttendanceService } from './attendance.service.js';
import { PETICION_APP } from './peticion-de-app.testing.js';

/**
 * Los minutos de la jornada contra Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`, ver `common/piloto/base-desechable.ts`).
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:PUERTO/nexara_molde npx jest --runInBand src/attendance/jornada-cierre-exacto.base
 *
 * Lo mismo que `jornada-cierre-exacto.spec.ts` pero con el índice único de `Attendance` (una entrada y una salida por
 * persona y día de jornada), el `upsert` y el `updateMany` de verdad. Cada prueba arma su historia con el servicio real
 * y, donde hace falta, estropea la base a mano como la dejaban los errores viejos (una salida con el año mal puesto,
 * una fila de jornada cerrada a medias).
 *
 * Solo se falsea la fecha: los temporizadores siguen siendo reales para que Prisma trabaje normal.
 */

const SOLO_FECHA = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;

const FOTO = 'data:image/jpeg;base64,AAAA';
/** Hora de México (UTC-6, sin horario de verano) → Date. */
const mx = (y: number, m: number, d: number, hh: number, mm = 0) => new Date(Date.UTC(y, m - 1, d, hh + 6, mm));
const LUN = (hh: number, mm = 0) => mx(2026, 11, 30, hh, mm);
const MAR = (hh: number, mm = 0) => mx(2026, 12, 1, hh, mm);
const MIE = (hh: number, mm = 0) => mx(2026, 12, 2, hh, mm);
const fecha =(y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d));

conBaseDesechable('minutos de la jornada contra Postgres', (base) => {
  let n = 0;
  let raizFotos = '';

  beforeAll(() => {
    raizFotos = mkdtempSync(join(tmpdir(), 'nexara-jornada-exacta-'));
    process.env.UPLOADS_ROOT = raizFotos;
  });
  afterAll(() => {
    rmSync(raizFotos, { recursive: true, force: true });
    delete process.env.UPLOADS_ROOT;
  });
  beforeEach(() => {
    jest.useFakeTimers({ now: LUN(9), doNotFake: [...SOLO_FECHA] });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  const checadas = (userId: number) => base.prisma.attendance.findMany({ where: { userId }, orderBy: { timestamp: 'asc' } });
  const jornadas = (userId: number) => base.prisma.attendanceDay.findMany({ where: { userId }, orderBy: { date: 'asc' } });
  /** Lo que importa de una jornada: de aquí sale la nómina. */
  const resumen = async (userId: number) =>
    (await jornadas(userId)).map((d) => ({ dia: d.date.toISOString().slice(0, 10), min: d.totalMinutes, abierta: d.isOpen, entrada: d.lastEntryAt }));

  async function sembrar() {
    n += 1;
    const empresa = await base.prisma.companyProfile.create({ data: { legalName: `Empresa ${n}`, rfc: `JJJ0101${String(n).padStart(2, '0')}JJJ` } });
    const rol = await base.prisma.role.create({ data: { nombre: `Rol de prueba ${n}` } });
    const dep = await base.prisma.department.create({ data: { nombre: 'General', companyId: empresa.id } });
    const persona = (email: string, roleKey = 'COLABORADOR') =>
      base.prisma.user.create({ data: { nombre: email.split('@')[0], email, passwordHash: 'no-es-una-contrasena', roleId: rol.id, roleKey, departmentId: dep.id } });
    const ana = await persona(`ana${n}@prueba-jornada.mx`);
    const rhPersona = await persona(`rh${n}@prueba-jornada.mx`, 'rh');
    const rh = { id: rhPersona.id, email: rhPersona.email, roleKey: 'rh' };
    const avisos = { notifyAttendanceChange: jest.fn().mockResolvedValue(undefined), notifyAttendanceFlagged: jest.fn().mockResolvedValue(undefined) };
    const eventos = { publish: jest.fn() };
    const service = new AttendanceService(
      base.prisma as never,
      { emit: jest.fn(), emitToCompany: jest.fn(), server: null } as never,
      avisos as never,
      undefined,
      eventos as never,
      undefined,
      undefined,
    );
    const a = (hora: Date) => jest.setSystemTime(hora);
    const entrar = (hora: Date) => {
      a(hora);
      return service.register({ type: 'entrada', photoBase64: FOTO } as never, ana.id, PETICION_APP, empresa.id) as Promise<any>;
    };
    const salir = (hora: Date) => {
      a(hora);
      return service.register({ type: 'salida', photoBase64: FOTO, confirmada: true } as never, ana.id, PETICION_APP, empresa.id) as Promise<any>;
    };
    const ultima = async (tipo: 'entrada' | 'salida') => {
      const filas = (await checadas(ana.id)).filter((f) => f.type === tipo);
      return filas[filas.length - 1];
    };
    return { empresa, ana, rh, service, entrar, salir, ultima, ponerHora: a };
  }

  describe('reabrir una jornada mal cerrada', () => {
    it('deshacer la salida de un turno de noche deja la jornada abierta con 0 y la salida de las 08:30 suma 630 (antes 1,110)', async () => {
      const { ana, rh, empresa, service, entrar, salir, ultima, ponerHora } = await sembrar();
      await entrar(LUN(22));
      await salir(MAR(6));
      expect(await resumen(ana.id)).toEqual([expect.objectContaining({ dia: '2026-11-30', min: 480, abierta: false })]);

      // El mismo día de la salida (martes 08:30) RH la deshace.
      ponerHora(MAR(8, 30));
      const salidaDeAnoche = await ultima('salida');
      await service.deshacerSalidaDe(rh, salidaDeAnoche.id, { motivo: 'Se fue antes de terminar, sigue trabajando' }, empresa.id);
      expect(await resumen(ana.id)).toEqual([{ dia: '2026-11-30', min: 0, abierta: true, entrada: LUN(22) }]);

      await salir(MAR(8, 30));

      expect(await resumen(ana.id)).toEqual([{ dia: '2026-11-30', min: 630, abierta: false, entrada: null }]);
      expect((await checadas(ana.id)).map((c) => c.type)).toEqual(['entrada', 'salida']);
    });

    it('la fila que dejaba el deshacer de antes (cerrada con 480 y sin salida) tampoco se arrastra: sale a las 08:30 y suma 630', async () => {
      const { ana, entrar, salir, ultima } = await sembrar();
      await entrar(LUN(22));
      await salir(MAR(6));
      await base.prisma.attendance.delete({ where: { id: (await ultima('salida')).id } });
      expect(await resumen(ana.id)).toEqual([expect.objectContaining({ min: 480, abierta: false })]);

      await salir(MAR(8, 30));

      expect(await resumen(ana.id)).toEqual([{ dia: '2026-11-30', min: 630, abierta: false, entrada: null }]);
    });

    it('con la salida ya guardada la jornada NO se reabre: un tramo cerrado (09:00 a 13:00, 240 min) conserva sus minutos', async () => {
      const { ana, entrar, salir } = await sembrar();
      await entrar(MAR(9));
      await salir(MAR(13));
      const antes = await resumen(ana.id);
      expect(antes).toEqual([expect.objectContaining({ dia: '2026-12-01', min: 240, abierta: false })]);

      const fallo = await salir(MAR(18)).catch((x) => x);

      expect(fallo).toBeInstanceOf(BadRequestException);
      expect(await resumen(ana.id)).toEqual(antes);
      expect((await checadas(ana.id)).filter((c) => c.type === 'salida')).toHaveLength(1);
    });
  });

  describe('una salida con hora futura (corrección con el año mal puesto)', () => {
    it('F1: la corrección de la hora a un año futuro ya no se acepta', async () => {
      const { ana, rh, empresa, service, entrar, salir, ultima, ponerHora } = await sembrar();
      await entrar(LUN(9));
      await salir(LUN(18));
      ponerHora(MAR(8));
      const lunes = await ultima('salida');

      const fallo = await service
        .corregirChecada(rh, lunes.id, { timestamp: mx(2027, 11, 30, 18).toISOString(), motivo: 'Corrección de la hora de salida' }, empresa.id)
        .catch((x) => x);

      expect(fallo).toBeInstanceOf(BadRequestException);
      expect((await ultima('salida')).timestamp).toEqual(LUN(18));
      expect(await resumen(ana.id)).toEqual([expect.objectContaining({ min: 540, abierta: false })]);
    });

    it('F1 con la base ya estropeada: la salida de lunes quedó en 2027, hoy entró y su fila quedó cerrada: sale a las 18:00 con 540 min', async () => {
      const { ana, entrar, salir, ultima } = await sembrar();
      await entrar(LUN(9));
      await salir(LUN(18));
      // Lo que dejaba `corregirChecada` con el año mal: la misma fila con la hora futura y el workDate del día nuevo.
      await base.prisma.attendance.update({ where: { id: (await ultima('salida')).id }, data: { timestamp: mx(2027, 11, 30, 18), workDate: fecha(2027, 11, 30) } });
      await entrar(MAR(9));
      await base.prisma.attendanceDay.updateMany({ where: { userId: ana.id, date: fecha(2026, 12, 1) }, data: { isOpen: false, lastEntryAt: null } });

      const r = await salir(MAR(18));

      expect(r.message).toBe('Salida registrada exitosamente');
      expect(await resumen(ana.id)).toEqual([
        { dia: '2026-11-30', min: 540, abierta: false, entrada: null },
        { dia: '2026-12-01', min: 540, abierta: false, entrada: null },
      ]);
    });

    it('si la salida futura conserva el workDate de la jornada (arreglo a mano) NO se reabre ni queda abierta a medias: se rechaza y la fila queda como estaba', async () => {
      const { ana, entrar, salir, ultima } = await sembrar();
      await entrar(LUN(9));
      await salir(LUN(18));
      await base.prisma.attendance.update({ where: { id: (await ultima('salida')).id }, data: { timestamp: mx(2027, 11, 30, 18) } });
      const antes = await resumen(ana.id);

      const fallo = await salir(MAR(8, 30)).catch((x) => x);

      expect(fallo).toBeInstanceOf(BadRequestException);
      expect(await resumen(ana.id)).toEqual(antes);
    });
  });

  describe('la salida de la mañana (fin del turno de ayer) no es la salida de la entrada de hoy', () => {
    it.each([
      ['cerrada con 0', { isOpen: false, lastEntryAt: null, totalMinutes: 0 }],
      ['abierta sin la hora de entrada', { isOpen: true, lastEntryAt: null, totalMinutes: 0 }],
    ])('anoche 22:00 a hoy 06:00 y hoy entró a las 09:00 con la fila de hoy %s: sale a las 10:00 con 60 min', async (_c, fila) => {
      const { ana, entrar, salir } = await sembrar();
      await entrar(LUN(22));
      await salir(MAR(6));
      await entrar(MAR(9));
      await base.prisma.attendanceDay.updateMany({ where: { userId: ana.id, date: fecha(2026, 12, 1) }, data: fila });

      const r = await salir(MAR(10));

      expect(r.message).toBe('Salida registrada exitosamente');
      expect(await resumen(ana.id)).toEqual([
        { dia: '2026-11-30', min: 480, abierta: false, entrada: null },
        { dia: '2026-12-01', min: 60, abierta: false, entrada: null },
      ]);
      expect((await checadas(ana.id)).filter((c) => c.type === 'salida')).toHaveLength(2);
    });

    it('límite conocido: la salida de la mañana que registró el jefe lleva el workDate de hoy y choca con la de hoy: se rechaza sin tocar nada', async () => {
      const { ana, rh, empresa, service, entrar, salir, ponerHora } = await sembrar();
      await entrar(LUN(22));
      ponerHora(MAR(8, 30));
      await service.registrarPorJefe(rh, { userId: ana.id, type: 'salida', timestamp: MAR(6).toISOString(), motivo: 'Se le olvidó checar su salida' }, empresa.id);
      await entrar(MAR(9));
      await base.prisma.attendanceDay.updateMany({ where: { userId: ana.id, date: fecha(2026, 12, 1) }, data: { isOpen: false, lastEntryAt: null, totalMinutes: 0 } });
      const antes = await resumen(ana.id);

      const fallo = await salir(MAR(10)).catch((x) => x);

      expect(fallo).toBeInstanceOf(BadRequestException);
      expect(await resumen(ana.id)).toEqual(antes);
    });

    // Mutante del revisor (29-11): sin `entry.workDate === dia` en `esDeEstaJornada` nada fallaba. Aquí la entrada de las
    // 22:30 del martes es de la jornada del MIÉRCOLES (segundo turno) y la única salida del martes (06:00) es de la jornada
    // del lunes: no hay salida con el workDate del martes que frene la reapertura, solo ese candado.
    it('una entrada que es de la jornada del miércoles y una salida anterior de la jornada del lunes: «el martes» no se reabre ni se inventa', async () => {
      const { ana, entrar, salir, ultima } = await sembrar();
      await entrar(LUN(22));
      await salir(MAR(6));
      await entrar(MAR(22, 30));
      await base.prisma.attendance.update({ where: { id: (await ultima('entrada')).id }, data: { workDate: fecha(2026, 12, 2) } });
      await base.prisma.attendanceDay.deleteMany({ where: { userId: ana.id, date: fecha(2026, 12, 1) } });
      const antes = await resumen(ana.id);
      expect(antes).toEqual([{ dia: '2026-11-30', min: 480, abierta: false, entrada: null }]);

      const fallo = await salir(MIE(6, 10)).catch((x) => x);

      // Como en 472d15552: se rechaza y no se escribe nada (la fila desfasada de la jornada del miércoles la arregla RH).
      expect(fallo).toBeInstanceOf(BadRequestException);
      expect(await resumen(ana.id)).toEqual(antes);
      expect((await checadas(ana.id)).filter((c) => c.type === 'salida')).toHaveLength(1);
    });
  });

  describe('corregir, registrar por jefe y deshacer en un turno de noche llegan a los minutos', () => {
    it('C: corregir la salida (06:00 → 06:30) deja 510 min', async () => {
      const { ana, rh, empresa, service, entrar, salir, ultima, ponerHora } = await sembrar();
      await entrar(LUN(22));
      await salir(MAR(6));
      ponerHora(MAR(9));

      await service.corregirChecada(rh, (await ultima('salida')).id, { timestamp: MAR(6, 30).toISOString(), motivo: 'Salió media hora después' }, empresa.id);

      expect(await resumen(ana.id)).toEqual([{ dia: '2026-11-30', min: 510, abierta: false, entrada: null }]);
    });

    it('B: corregir la entrada (22:00 → 21:30) deja 510 min y NO reabre la jornada con 0', async () => {
      const { ana, rh, empresa, service, entrar, salir, ultima, ponerHora } = await sembrar();
      await entrar(LUN(22));
      await salir(MAR(6));
      ponerHora(MAR(9));

      await service.corregirChecada(rh, (await ultima('entrada')).id, { timestamp: LUN(21, 30).toISOString(), motivo: 'Entró media hora antes' }, empresa.id);

      expect(await resumen(ana.id)).toEqual([{ dia: '2026-11-30', min: 510, abierta: false, entrada: null }]);
    });

    it('JEFE: el jefe registra la salida de las 06:00: la jornada de anoche se cierra con 480 min', async () => {
      const { ana, rh, empresa, service, entrar, ponerHora } = await sembrar();
      await entrar(LUN(22));
      ponerHora(MAR(8, 30));

      await service.registrarPorJefe(rh, { userId: ana.id, type: 'salida', timestamp: MAR(6).toISOString(), motivo: 'Se le olvidó checar su salida' }, empresa.id);

      expect(await resumen(ana.id)).toEqual([{ dia: '2026-11-30', min: 480, abierta: false, entrada: null }]);
    });

    it('turno de día: corregir la salida (17:00 → 17:30) y deshacerla se comportan como siempre', async () => {
      const { ana, rh, empresa, service, entrar, salir, ultima, ponerHora } = await sembrar();
      await entrar(MAR(9));
      await salir(MAR(17));
      ponerHora(MAR(18));
      await service.corregirChecada(rh, (await ultima('salida')).id, { timestamp: MAR(17, 30).toISOString(), motivo: 'Salió media hora después' }, empresa.id);
      expect(await resumen(ana.id)).toEqual([{ dia: '2026-12-01', min: 510, abierta: false, entrada: null }]);

      await service.deshacerSalidaDe(rh, (await ultima('salida')).id, { motivo: 'Sigue trabajando, no se había ido' }, empresa.id);
      expect(await resumen(ana.id)).toEqual([{ dia: '2026-12-01', min: 0, abierta: true, entrada: MAR(9) }]);

      await salir(MAR(19));
      expect(await resumen(ana.id)).toEqual([{ dia: '2026-12-01', min: 600, abierta: false, entrada: null }]);
    });

    // Mutante del revisor (29-11): sin la comprobación «hay una entrada nueva en medio» nada fallaba.
    it('una salida a menos de 24 h pero después de una entrada NUEVA del mismo día es del segundo turno: corregir la primera entrada la deja abierta con 0', async () => {
      const { ana, rh, empresa, service, entrar, ultima, ponerHora } = await sembrar();
      await entrar(LUN(9));
      const primera = await ultima('entrada');
      // El segundo turno (22:30, jornada de mañana) y su salida (06:10, 21 h 10 min después de la primera entrada).
      const datos = { userId: ana.id, companyId: empresa.id, workDate: fecha(2026, 12, 1) };
      await base.prisma.attendance.create({ data: { ...datos, type: 'entrada', timestamp: LUN(22, 30) } });
      await base.prisma.attendance.create({ data: { ...datos, type: 'salida', timestamp: MAR(6, 10) } });
      ponerHora(MAR(9));

      await service.corregirChecada(rh, primera.id, { timestamp: LUN(9, 5).toISOString(), motivo: 'Entró cinco minutos después' }, empresa.id);

      expect(await resumen(ana.id)).toEqual([{ dia: '2026-11-30', min: 0, abierta: true, entrada: LUN(9, 5) }]);
    });
  });

  // El tope de 24 h de `salidaDeLaJornada` solo dice «esa salida no es de esa entrada»: no prueba que la jornada no tenga
  // salida. La corregida SIGUE existiendo; reabrir la jornada con 0 sacaba sus minutos de la nómina y el siguiente toque de
  // salida pisaba la que corrigió RH. 472d15552 no escribía nada.
  describe('una corrección que manda la salida a más de 24 h de su entrada', () => {
    const MOTIVO = 'Corrección de la hora real de la salida';

    it('lun 09:00 → 17:00 corregida al mar 09:30 (24 h 30 min): la jornada del lunes sigue cerrada con 480 y la salida de la tarde se rechaza sin pisar la corregida', async () => {
      const { ana, rh, empresa, service, entrar, salir, ultima, ponerHora } = await sembrar();
      await entrar(LUN(9));
      await salir(LUN(17));
      ponerHora(MAR(10));

      await service.corregirChecada(rh, (await ultima('salida')).id, { timestamp: MAR(9, 30).toISOString(), motivo: MOTIVO }, empresa.id);

      const despuesDeCorregir = [{ dia: '2026-11-30', min: 480, abierta: false, entrada: null }];
      expect(await resumen(ana.id)).toEqual(despuesDeCorregir);

      const fallo = await salir(MAR(18)).catch((x) => x);

      expect(fallo).toBeInstanceOf(BadRequestException);
      expect(await resumen(ana.id)).toEqual(despuesDeCorregir);
      expect((await checadas(ana.id)).filter((c) => c.type === 'salida').map((c) => c.timestamp)).toEqual([MAR(9, 30)]);
    });

    it('olvido cerrado al otro día (lun 09:00 → mar 10:00, 1,500 min) y RH la mueve al mar 09:30: sigue cerrada con 1,500, no abierta con 0', async () => {
      const { ana, rh, empresa, service, entrar, salir, ultima, ponerHora } = await sembrar();
      await entrar(LUN(9));
      await salir(MAR(10));
      expect(await resumen(ana.id)).toEqual([{ dia: '2026-11-30', min: 1500, abierta: false, entrada: null }]);
      ponerHora(MAR(12));

      await service.corregirChecada(rh, (await ultima('salida')).id, { timestamp: MAR(9, 30).toISOString(), motivo: MOTIVO }, empresa.id);

      expect(await resumen(ana.id)).toEqual([{ dia: '2026-11-30', min: 1500, abierta: false, entrada: null }]);
    });

    it('a 23 h 30 min SÍ es de esa jornada (el tope no cambia): la corrección llega a los minutos', async () => {
      const { ana, rh, empresa, service, entrar, salir, ultima, ponerHora } = await sembrar();
      await entrar(LUN(9));
      await salir(LUN(17));
      ponerHora(MAR(12));

      await service.corregirChecada(rh, (await ultima('salida')).id, { timestamp: MAR(8, 30).toISOString(), motivo: MOTIVO }, empresa.id);

      expect(await resumen(ana.id)).toEqual([{ dia: '2026-11-30', min: 1410, abierta: false, entrada: null }]);
    });
  });
});
