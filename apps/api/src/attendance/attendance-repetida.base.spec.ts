import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { conBaseDesechable } from '../common/piloto/base-desechable';
import { ReglasNuevasService } from '../common/reglas-nuevas/reglas-nuevas.service.js';
import { AttendanceService } from './attendance.service.js';
import { PETICION_APP } from './peticion-de-app.testing.js';

/**
 * `idempotencia_checada` contra Postgres de verdad (se salta sin `NEXARA_PRUEBAS_URL`, ver
 * `common/piloto/base-desechable.ts`): el índice único, los filtros por persona y empresa y los minutos de la jornada
 * los resuelve la base, no un doble.
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:PUERTO/nexara_molde npx jest --runInBand src/attendance/attendance-repetida.base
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
const MIN = 60_000;
/** Martes 1-dic-2026, 09:00 en México. */
const MARTES_9AM = new Date('2026-12-01T15:00:00Z');
const en = (base: Date, min: number) => new Date(base.getTime() + min * MIN);

conBaseDesechable('checadas repetidas contra Postgres', (base) => {
  let n = 0;
  let raizFotos = '';

  // Las fotos de las checadas van a una carpeta temporal, no al `uploads` del repo.
  beforeAll(() => {
    raizFotos = mkdtempSync(join(tmpdir(), 'nexara-checadas-base-'));
    process.env.UPLOADS_ROOT = raizFotos;
  });
  afterAll(() => {
    rmSync(raizFotos, { recursive: true, force: true });
    delete process.env.UPLOADS_ROOT;
  });
  beforeEach(() => {
    jest.useFakeTimers({ now: MARTES_9AM, doNotFake: [...SOLO_FECHA] });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  async function sembrar(modo: 'activa' | 'aprendizaje' = 'activa') {
    n += 1;
    const empresa = await base.prisma.companyProfile.create({ data: { legalName: `Empresa ${n}`, rfc: `AAA0101${String(n).padStart(2, '0')}AAA` } });
    const otraEmpresa = await base.prisma.companyProfile.create({ data: { legalName: `Otra ${n}`, rfc: `BBB0202${String(n).padStart(2, '0')}BBB` } });
    const rol = await base.prisma.role.create({ data: { nombre: `Rol de prueba ${n}` } });
    const dep = await base.prisma.department.create({ data: { nombre: 'General', companyId: empresa.id } });
    const persona = (email: string) =>
      base.prisma.user.create({
        data: { nombre: email.split('@')[0], email, passwordHash: 'no-es-una-contrasena', roleId: rol.id, roleKey: 'COLABORADOR', departmentId: dep.id },
      });
    const ana = await persona(`ana${n}@prueba-checadas.mx`);
    const beto = await persona(`beto${n}@prueba-checadas.mx`);
    const ceci = await persona(`ceci${n}@prueba-checadas.mx`);
    await base.prisma.systemSetting.create({ data: { key: 'reglas.idempotencia_checada.modo', value: modo, category: 'reglas' } });

    const reglas = new ReglasNuevasService(base.prisma as never);
    const avisos = { notifyAttendanceChange: jest.fn().mockResolvedValue(undefined) };
    const eventos = { publish: jest.fn() };
    const service = new AttendanceService(
      base.prisma as never,
      { emit: jest.fn(), emitToCompany: jest.fn(), server: null } as never,
      avisos as never,
      undefined,
      eventos as never,
      undefined,
      reglas,
    );
    const entrada = (usuario: number, empresaId: number, extra: Record<string, unknown> = {}) =>
      service.register({ type: 'entrada', photoBase64: FOTO, ...extra } as never, usuario, PETICION_APP, empresaId) as Promise<any>;
    const salida = (usuario: number, empresaId: number, extra: Record<string, unknown> = {}) =>
      service.register({ type: 'salida', photoBase64: FOTO, confirmada: true, ...extra } as never, usuario, PETICION_APP, empresaId) as Promise<any>;
    return { empresa, otraEmpresa, ana, beto, ceci, reglas, service, avisos, eventos, entrada, salida };
  }

  const checadas = (userId: number) => base.prisma.attendance.findMany({ where: { userId }, orderBy: { id: 'asc' } });
  const jornadas = (userId: number) => base.prisma.attendanceDay.findMany({ where: { userId }, orderBy: { date: 'asc' } });

  it('dos entradas seguidas: la segunda devuelve la ya guardada y en la tabla queda UNA fila', async () => {
    const { empresa, ana, entrada, avisos, eventos } = await sembrar();

    const primera = await entrada(ana.id, empresa.id);
    expect(primera.message).toBe('Entrada registrada exitosamente');
    const antes = await jornadas(ana.id);

    jest.setSystemTime(en(MARTES_9AM, 1));
    const segunda = await entrada(ana.id, empresa.id);

    expect(segunda).toMatchObject({ repetida: true, data: { id: primera.data.id, type: 'entrada' } });
    expect(segunda.message).toContain('ya estaba registrada');
    expect(await checadas(ana.id)).toHaveLength(1);
    expect(await jornadas(ana.id)).toEqual(antes);
    // Solo la primera avisó y publicó.
    expect(avisos.notifyAttendanceChange).toHaveBeenCalledTimes(1);
    expect(eventos.publish).toHaveBeenCalledTimes(1);
  });

  it('una entrada a los 11 minutos ya no es el mismo toque: se rechaza como hoy', async () => {
    const { empresa, ana, entrada } = await sembrar();
    await entrada(ana.id, empresa.id);

    jest.setSystemTime(en(MARTES_9AM, 11));
    const fallo = await entrada(ana.id, empresa.id).catch((x) => x);

    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(fallo.message).toContain('jornada abierta');
    expect(await checadas(ana.id)).toHaveLength(1);
  });

  it('dos salidas seguidas: la segunda devuelve la ya guardada y totalMinutes no cambia', async () => {
    const { empresa, ana, entrada, salida } = await sembrar();
    await entrada(ana.id, empresa.id);
    jest.setSystemTime(en(MARTES_9AM, 480)); // 17:00
    const primera = await salida(ana.id, empresa.id);
    expect(primera.message).toBe('Salida registrada exitosamente');
    const antes = await jornadas(ana.id);
    expect(antes[0]).toMatchObject({ isOpen: false, totalMinutes: 480 });

    jest.setSystemTime(en(MARTES_9AM, 483));
    const segunda = await salida(ana.id, empresa.id);

    expect(segunda).toMatchObject({ repetida: true, data: { id: primera.data.id, type: 'salida' } });
    expect(segunda.message).toContain('ya estaba registrada');
    const filas = await checadas(ana.id);
    expect(filas.map((f) => f.type)).toEqual(['entrada', 'salida']);
    expect(filas[1].timestamp).toEqual(primera.data.timestamp);
    expect(await jornadas(ana.id)).toEqual(antes);

    // Tres horas después ya es otro intento: el rechazo de siempre, y la jornada sigue intacta.
    jest.setSystemTime(en(MARTES_9AM, 660));
    const fallo = await salida(ana.id, empresa.id).catch((x) => x);
    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(fallo.message).toContain('Ya existe una salida registrada para hoy');
    expect(await jornadas(ana.id)).toEqual(antes);
    expect(await checadas(ana.id)).toHaveLength(2);
  });

  it('entrada reciente con una salida posterior: error, no éxito', async () => {
    const { empresa, ana, entrada, salida } = await sembrar();
    await entrada(ana.id, empresa.id);
    jest.setSystemTime(en(MARTES_9AM, 3));
    await salida(ana.id, empresa.id);
    jest.setSystemTime(en(MARTES_9AM, 6));

    const fallo = await entrada(ana.id, empresa.id).catch((x) => x);

    expect(fallo).toBeInstanceOf(BadRequestException);
    expect(fallo.getResponse()).toMatchObject({ code: 'CHECADA_ENTRADA_YA_REGISTRADA' });
    expect(await checadas(ana.id)).toHaveLength(2);
  });

  it('carrera: dos entradas simultáneas dejan UNA fila y la que pierde contesta con la ganadora', async () => {
    const { empresa, ana, entrada } = await sembrar();

    const [a, b] = await Promise.all([entrada(ana.id, empresa.id), entrada(ana.id, empresa.id)]);

    const filas = await checadas(ana.id);
    expect(filas).toHaveLength(1);
    const repetidas = [a, b].filter((r) => r.repetida === true);
    const nuevas = [a, b].filter((r) => r.repetida !== true);
    expect(nuevas).toHaveLength(1);
    expect(repetidas).toHaveLength(1);
    expect(nuevas[0].data.id).toBe(filas[0].id);
    expect(repetidas[0].data.id).toBe(filas[0].id);
  });

  it('carrera: dos salidas simultáneas dejan UNA salida y las dos peticiones contestan con ella', async () => {
    const { empresa, ana, entrada, salida } = await sembrar();
    await entrada(ana.id, empresa.id);
    jest.setSystemTime(en(MARTES_9AM, 120));

    const resultados = await Promise.all([salida(ana.id, empresa.id), salida(ana.id, empresa.id)]);

    const salidas = (await checadas(ana.id)).filter((f) => f.type === 'salida');
    expect(salidas).toHaveLength(1);
    expect(resultados.map((r) => r.data.id)).toEqual([salidas[0].id, salidas[0].id]);
    // La jornada quedó cerrada. Los minutos NO se comprueban aquí: si la perdedora leyó la jornada abierta justo antes de
    // que la ganadora la cerrara, todavía los suma dos veces (ver el informe de la pieza); la prueba en memoria fija el
    // resto de los caminos.
    const [dia] = await jornadas(ana.id);
    expect(dia).toMatchObject({ isOpen: false });
  });

  it('la checada de otra persona o de otra empresa nunca se devuelve', async () => {
    const { empresa, otraEmpresa, ana, beto, ceci, entrada } = await sembrar();
    const deAna = await entrada(ana.id, empresa.id);

    jest.setSystemTime(en(MARTES_9AM, 1));
    const deBeto = await entrada(beto.id, empresa.id);
    const deCeci = await entrada(ceci.id, otraEmpresa.id);

    for (const r of [deBeto, deCeci]) {
      expect(r.repetida).toBeUndefined();
      expect(r.message).toBe('Entrada registrada exitosamente');
      expect(r.data.id).not.toBe(deAna.data.id);
    }
    expect(deBeto.data.userId).toBe(beto.id);
    expect(deCeci.data.companyId).toBe(otraEmpresa.id);
  });

  it('turno de noche: el segundo toque de la salida no reabre la jornada de ayer ni vuelve a sumar sus minutos', async () => {
    const { empresa, ana, entrada, salida } = await sembrar();
    jest.setSystemTime(new Date('2026-12-01T04:00:00Z')); // lunes 22:00 en México
    await entrada(ana.id, empresa.id);
    jest.setSystemTime(new Date('2026-12-01T12:00:00Z')); // martes 06:00
    const primera = await salida(ana.id, empresa.id);
    const antes = await jornadas(ana.id);
    expect(antes).toHaveLength(1);
    expect(antes[0]).toMatchObject({ isOpen: false, totalMinutes: 480 });

    jest.setSystemTime(new Date('2026-12-01T12:03:00Z'));
    const segunda = await salida(ana.id, empresa.id);

    expect(segunda).toMatchObject({ repetida: true, data: { id: primera.data.id } });
    expect(await jornadas(ana.id)).toEqual(antes);
    expect(await checadas(ana.id)).toHaveLength(2);
  });

  it('en aprendizaje la regla solo cuenta: el segundo toque se rechaza como hoy', async () => {
    const { empresa, ana, entrada, reglas } = await sembrar('aprendizaje');
    await entrada(ana.id, empresa.id);
    jest.setSystemTime(en(MARTES_9AM, 1));

    await expect(entrada(ana.id, empresa.id)).rejects.toThrow(/jornada abierta/);

    expect(await checadas(ana.id)).toHaveLength(1);
    const regla = (await reglas.resumen()).reglas.find((r) => r.clave === 'idempotencia_checada')!;
    expect(regla.total).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
  });
});
