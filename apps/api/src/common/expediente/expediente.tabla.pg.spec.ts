import { Logger } from '@nestjs/common';
import { PERMISSIONS } from '../permissions';
import { conBaseDesechable } from '../piloto/base-desechable';
import { reiniciarCachePiloto } from '../piloto/interruptor-piloto';
import { runWithTenantAsync } from '../tenant/tenant-context';
import { PrismaService } from '../../prisma/prisma.service.js';
import { copiarExpAHistorial, devolverHistorialAExp, SQL_COMPARAR_OBSERVAR, SQL_DIAGNOSTICO_IDA } from './copiar-historial';
import { CLAVE_ENVIO_EN_CAMPOS, DESPLAZAMIENTO_ID_TABLA, idDeTablaDesdeVisible } from './expediente';
import { ExpedienteService } from './expediente.service';
import { CLAVE_HISTORIAL_TABLA } from './historial-tabla';

/**
 * `piloto.historial_tabla` contra Postgres de verdad y por el `PrismaService` de producción (aislamiento por empresa,
 * bitácora y tiempo real activos). Se salta sin `NEXARA_PRUEBAS_URL` (ver `common/piloto/base-desechable.ts`):
 *
 *   NEXARA_PRUEBAS_URL=postgresql://postgres@127.0.0.1:PUERTO/nexara_molde npx jest --runInBand src/common/expediente/expediente.tabla.pg
 *
 * La base molde debe tener TODAS las migraciones (incluida `20261129190500_piloto_tablas_bloque_a`).
 */

const CLAVE = 'a3f1c2d4-5b6e-4f70-8a91-0b2c3d4e5f60';
const OTRA = 'b7e2d3c4-6a5f-4e81-9b02-1c3d4e5f6a71';

conBaseDesechable('historial en su tabla (piloto.historial_tabla) contra Postgres real', (base) => {
  const abiertos: PrismaService[] = [];
  let urlPrevia: string | undefined;
  let aviso: jest.SpyInstance;

  beforeEach(() => {
    reiniciarCachePiloto();
    delete process.env['EXPEDIENTE'];
    aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    urlPrevia = process.env['DATABASE_URL'];
  });
  afterEach(async () => {
    // Vuelca el último lote de la bitácora de Prisma y cierra las conexiones antes de que se borre la copia.
    while (abiertos.length) await abiertos.pop()!.onModuleDestroy();
    if (urlPrevia === undefined) delete process.env['DATABASE_URL'];
    else process.env['DATABASE_URL'] = urlPrevia;
    jest.restoreAllMocks();
  });

  /** Un `PrismaService` de producción contra la copia de esta prueba (Prisma lee `DATABASE_URL` en la primera consulta). */
  const abrirReal = () => {
    process.env['DATABASE_URL'] = base.url;
    const real = new PrismaService({ emit: jest.fn(), emitToCompany: jest.fn() } as never);
    abiertos.push(real);
    return real;
  };

  async function sembrar() {
    const p = base.prisma;
    const e1 = await p.companyProfile.create({ data: { legalName: 'Empresa Uno', rfc: 'AAA010101AAA' } });
    const e2 = await p.companyProfile.create({ data: { legalName: 'Empresa Dos', rfc: 'BBB010101BBB' } });
    const rol = await p.role.create({ data: { nombre: 'Rol de prueba' } });
    const dep = await p.department.create({ data: { nombre: 'General', companyId: e1.id } });
    const persona = (nombre: string, email: string) =>
      p.user.create({ data: { nombre, email, passwordHash: 'no-es-una-contrasena', roleId: rol.id, roleKey: 'COLABORADOR', departmentId: dep.id } });
    const marco = await persona('Marco Antonio Rosales', 'marco@prueba-historial.mx');
    const luis = await persona('Luis García', 'luis@prueba-historial.mx');
    const paty = await persona('Ex empleada Paty', 'paty@prueba-historial.mx');
    // Cuenta de plataforma: puede ver y comentar la actividad, pero NO es miembro de la empresa (sin fila en UserCompany).
    const plat = await persona('Adam Plataforma', 'plataforma@prueba-historial.mx');
    await p.userCompany.create({ data: { userId: marco.id, companyId: e1.id } });
    await p.userCompany.create({ data: { userId: luis.id, companyId: e1.id } });
    const act = (n: number) =>
      p.activity.create({ data: { anNumber: `AN-000${n}`, titulo: `Actividad ${n}`, creadoPorId: marco.id, responsableId: marco.id, companyId: e1.id } });
    const a1 = await act(1);
    const a2 = await act(2);
    const sesion = (u: { id: number }) => ({ id: u.id, permissions: [PERMISSIONS.ACTIVITIES_VIEW] });
    return { e1, e2, marco, luis, paty, plat, a1, a2, sesionMarco: sesion(marco), sesionLuis: sesion(luis), sesionPlat: sesion(plat) };
  }

  const poner = async (modo: string | null) => {
    await base.prisma.systemSetting.deleteMany({ where: { key: CLAVE_HISTORIAL_TABLA } });
    if (modo !== null) await base.prisma.systemSetting.create({ data: { key: CLAVE_HISTORIAL_TABLA, value: modo, category: 'piloto' } });
    reiniciarCachePiloto();
  };
  const enEmpresa = <T>(companyId: number, userId: number, fn: () => Promise<T>) => runWithTenantAsync({ companyId, userId }, fn);
  const tabla = () => base.prisma.historialRegistro.findMany({ orderBy: { id: 'asc' } });
  const exp = () => base.prisma.auditLog.findMany({ where: { action: 'EXP' }, orderBy: { id: 'asc' } });
  const avisosDeTabla = () => aviso.mock.calls.map((c) => String(c[0])).filter((m) => m.includes('historial_registros'));

  it('ACTIVO por el PrismaService real: escribe y lee la tabla, con nombres, ids desplazados y sin tocar la bitácora', async () => {
    const s = await sembrar();
    await poner('activo');
    const real = abrirReal();
    const servicio = new ExpedienteService(real as never);

    await enEmpresa(s.e1.id, s.marco.id, async () => {
      expect(await servicio.registrar({ tipo: 'actividades', registroId: s.a1.id, companyId: s.e1.id, autorId: s.marco.id, antes: { estatus: 'Pendiente' }, despues: { estatus: 'En Proceso' } })).toBe(1);
      await servicio.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, clase: 'sistema', nota: 'La regla R7 la reasignó', origen: 'regla', motor: 'R7' });
      const nota = await servicio.comentar('Activity', s.a1.id, 'Llegan el lunes.', s.e1.id, s.sesionMarco);
      expect(nota).toMatchObject({ clase: 'comentario', nota: 'Llegan el lunes.', autor: { id: s.marco.id, nombre: 'Marco Antonio Rosales' }, titulo: 'comentó' });
      expect(nota.id).toBeGreaterThan(DESPLAZAMIENTO_ID_TABLA);

      const contrato = await servicio.consultar('Activity', s.a1.id, s.e1.id, s.sesionMarco, 100, new Date());
      expect(contrato.entradas.map((e) => e.titulo)).toEqual(['comentó', 'dejó un aviso', 'la empezó']);
      expect(contrato.entradas.map((e) => e.autor?.nombre ?? null)).toEqual(['Marco Antonio Rosales', null, 'Marco Antonio Rosales']);
      expect(contrato.entradas[1]).toMatchObject({ origen: 'regla', motor: 'R7' });
      expect(contrato.puedeComentar).toBe(true);
    });
    await real.onModuleDestroy();
    abiertos.pop();

    const filas = await tabla();
    expect(filas).toHaveLength(3);
    expect(filas[0]).toMatchObject({ companyId: s.e1.id, tipo: 'Activity', registroId: s.a1.id, clase: 'cambio', origen: 'web', autorId: s.marco.id, campos: { estatus: { antes: 'Pendiente', despues: 'En Proceso' } } });
    expect(idDeTablaDesdeVisible(DESPLAZAMIENTO_ID_TABLA + filas[2]!.id)).toBe(filas[2]!.id);
    // Nada de esto va a la bitácora: ni filas EXP, ni el ruido de auditar la tabla nueva.
    expect(await exp()).toHaveLength(0);
    expect(await base.prisma.auditLog.count({ where: { entityType: { in: ['HistorialRegistro', 'historial_registros'] } } })).toBe(0);
    expect(avisosDeTabla()).toHaveLength(0);
  });

  it('ACTIVO: una empresa no ve el historial de otra, ni pidiendo el mismo tipo y número de registro', async () => {
    const s = await sembrar();
    await poner('activo');
    const real = abrirReal();
    const servicio = new ExpedienteService(real as never);
    await enEmpresa(s.e1.id, s.marco.id, () => servicio.registrar({ tipo: 'Activity', registroId: 1, companyId: s.e1.id, autorId: s.marco.id, antes: { estatus: 'A' }, despues: { estatus: 'B' } }));
    await enEmpresa(s.e2.id, s.luis.id, () => servicio.registrar({ tipo: 'Activity', registroId: 1, companyId: s.e2.id, autorId: s.luis.id, antes: { estatus: 'A' }, despues: { estatus: 'C' } }));
    const uno = await enEmpresa(s.e1.id, s.marco.id, () => servicio.historial('Activity', 1, s.e1.id));
    const dos = await enEmpresa(s.e2.id, s.luis.id, () => servicio.historial('Activity', 1, s.e2.id));
    expect(uno.entradas.map((e) => e.campos[0]!.despues)).toEqual(['B']);
    expect(dos.entradas.map((e) => e.campos[0]!.despues)).toEqual(['C']);
  });

  it('ACTIVO: el autor que ya no es de la empresa conserva su nombre; el que ya no existe sale como #id', async () => {
    const s = await sembrar();
    await poner('activo');
    const real = abrirReal();
    const servicio = new ExpedienteService(real as never);
    await enEmpresa(s.e1.id, s.marco.id, async () => {
      for (const autorId of [s.marco.id, s.paty.id, 987654]) {
        await servicio.registrar({ tipo: 'Activity', registroId: 1, companyId: s.e1.id, autorId, antes: { estatus: 'A' }, despues: { estatus: `de ${autorId}` } });
      }
      const { entradas } = await servicio.historial('Activity', 1, s.e1.id);
      expect(entradas.map((e) => e.autor?.nombre).sort()).toEqual(['#987654', 'Ex empleada Paty', 'Marco Antonio Rosales']);
    });
  });

  it('ACTIVO: diez envíos simultáneos con la misma clave desde DOS pools: una sola nota en la tabla y todos contestan la misma', async () => {
    const s = await sembrar();
    await poner('activo');
    const a = new ExpedienteService(abrirReal() as never);
    const b = new ExpedienteService(abrirReal() as never);
    const salidas = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        enEmpresa(s.e1.id, s.marco.id, () => (i % 2 ? a : b).comentar('Activity', s.a1.id, 'Doble toque.', s.e1.id, s.sesionMarco, new Date(), CLAVE)),
      ),
    );
    expect(new Set(salidas.map((x) => x.id)).size).toBe(1);
    const filas = await tabla();
    expect(filas.filter((f) => f.clase === 'comentario')).toHaveLength(1);
    const huella = (filas[0]!.campos as Record<string, string>)[CLAVE_ENVIO_EN_CAMPOS]!;
    expect(huella).toMatch(/^[0-9a-f]{32}$/);
    // La clave jamás se guarda tal cual ni sale en lo que se ve.
    expect(JSON.stringify(filas)).not.toContain(CLAVE);
    expect(JSON.stringify(salidas)).not.toContain(huella);
    // Otra clave con la misma nota y otra persona: notas aparte.
    const deLuis = await enEmpresa(s.e1.id, s.luis.id, () => a.comentar('Activity', s.a1.id, 'Doble toque.', s.e1.id, s.sesionLuis, new Date(), CLAVE));
    expect(deLuis.id).not.toBe(salidas[0]!.id);
    expect(deLuis.autor).toMatchObject({ id: s.luis.id, nombre: 'Luis García' });
    expect(await base.prisma.historialRegistro.count()).toBe(2);
    void OTRA;
  });

  it('ACTIVO con la tabla que no existe (P2021): todo sigue por audit_logs, la nota con clave se repite entera tras deshacer la transacción, y avisa una vez', async () => {
    const s = await sembrar();
    await poner('activo');
    await base.prisma.$executeRawUnsafe('ALTER TABLE historial_registros RENAME TO historial_registros_fuera');
    const servicio = new ExpedienteService(abrirReal() as never);
    await enEmpresa(s.e1.id, s.marco.id, async () => {
      expect(await servicio.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.marco.id, antes: { estatus: 'A' }, despues: { estatus: 'B' } })).toBe(1);
      const sinClave = await servicio.comentar('Activity', s.a1.id, 'Sin clave.', s.e1.id, s.sesionMarco, new Date());
      const conClave = await servicio.comentar('Activity', s.a1.id, 'Con clave.', s.e1.id, s.sesionMarco, new Date(), CLAVE);
      const repetida = await servicio.comentar('Activity', s.a1.id, 'Con clave.', s.e1.id, s.sesionMarco, new Date(Date.now() + 3_600_000), CLAVE);
      expect(repetida).toEqual(conClave);
      expect(sinClave.id).not.toBe(conClave.id);
      const { entradas } = await servicio.historial('Activity', s.a1.id, s.e1.id);
      expect(entradas).toHaveLength(3);
      expect(entradas.every((e) => e.id < DESPLAZAMIENTO_ID_TABLA)).toBe(true);
    });
    const filas = await exp();
    expect(filas).toHaveLength(3);
    expect((filas[2]!.changes as Record<string, unknown>)['claveEnvio']).toMatch(/^[0-9a-f]{32}$/);
    expect(avisosDeTabla().length).toBeGreaterThanOrEqual(1);
    expect(avisosDeTabla().length).toBeLessThanOrEqual(2); // una por operación (escribir / leer), nunca una por llamada
    expect(avisosDeTabla()[0]).toMatch(/P2021|42P01/);
  });

  it('ACTIVO con la tabla que lee bien pero RECHAZA escribir: la falla ocurre DENTRO de la transacción real (candado), se deshace y la nota se repite entera por audit_logs', async () => {
    const s = await sembrar();
    await poner('activo');
    // Las búsquedas funcionan; cada INSERT rompe la restricción (23514) y, dentro de la transacción, la deja abortada.
    await base.prisma.$executeRawUnsafe('ALTER TABLE historial_registros ADD CONSTRAINT rechaza_todo CHECK (false) NOT VALID');
    const servicio = new ExpedienteService(abrirReal() as never);
    await enEmpresa(s.e1.id, s.marco.id, async () => {
      const a = await servicio.comentar('Activity', s.a1.id, 'Con clave.', s.e1.id, s.sesionMarco, new Date(), CLAVE);
      expect(a).toMatchObject({ clase: 'comentario', nota: 'Con clave.', autor: { id: s.marco.id } });
      expect(a.id).toBeLessThan(DESPLAZAMIENTO_ID_TABLA);
      // El reenvío se encuentra: la tabla no tiene la nota (no pudo guardarla) pero la bitácora sí, y ahí se busca.
      // En `activo` la búsqueda va primero por la tabla (sin la nota) y, como la escritura sigue rota, cae otra vez a la bitácora.
      const b = await servicio.comentar('Activity', s.a1.id, 'Con clave.', s.e1.id, s.sesionMarco, new Date(Date.now() + 60_000), CLAVE);
      expect(b).toEqual(a);
      await servicio.comentar('Activity', s.a1.id, 'Sin clave.', s.e1.id, s.sesionMarco, new Date());
      expect(await servicio.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.marco.id, antes: { estatus: 'A' }, despues: { estatus: 'B' } })).toBe(1);
    });
    expect(await tabla()).toHaveLength(0);
    const filas = await exp();
    expect(filas).toHaveLength(3);
    expect((filas[0]!.changes as Record<string, unknown>)['claveEnvio']).toMatch(/^[0-9a-f]{32}$/);
    expect(avisosDeTabla().filter((m) => m.includes('escribir'))).toHaveLength(1);
  });

  it('OBSERVAR: dos escrituras con la MISMA hora; la nota con clave deja la huella en los dos lados; con la tabla caída la nota queda en audit_logs', async () => {
    const s = await sembrar();
    await poner('observar');
    const servicio = new ExpedienteService(abrirReal() as never);
    await enEmpresa(s.e1.id, s.marco.id, async () => {
      await servicio.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.marco.id, antes: { estatus: 'A' }, despues: { estatus: 'B' } });
      const a = await servicio.comentar('Activity', s.a1.id, 'Con clave.', s.e1.id, s.sesionMarco, new Date(), CLAVE);
      const b = await servicio.comentar('Activity', s.a1.id, 'Con clave.', s.e1.id, s.sesionMarco, new Date(Date.now() + 3_600_000), CLAVE);
      expect(b).toEqual(a);
      expect(a.id).toBeLessThan(DESPLAZAMIENTO_ID_TABLA); // se sigue leyendo de audit_logs
    });
    const bit = await exp();
    const esp = await tabla();
    expect(bit).toHaveLength(2);
    expect(esp).toHaveLength(2);
    for (let i = 0; i < 2; i += 1) expect(esp[i]!.createdAt.getTime()).toBe(bit[i]!.createdAt.getTime());
    // La consulta de comparación (solo lectura) da 0 y 0 en observar sano, y avisa cuando una fila se queda sola.
    const desde = new Date(Date.now() - 3_600_000);
    const comparar = async () => ((await base.prisma.$queryRawUnsafe(SQL_COMPARAR_OBSERVAR, desde)) as Array<Record<string, number>>)[0];
    expect(await comparar()).toEqual({ faltan_en_tabla: 0, sobran_en_tabla: 0 });
    await base.prisma.historialRegistro.create({ data: { companyId: s.e1.id, tipo: 'Activity', registroId: s.a1.id, clase: 'alta', origen: 'web', autorId: s.marco.id } });
    await base.prisma.historialRegistro.delete({ where: { id: esp[0]!.id } });
    expect(await comparar()).toEqual({ faltan_en_tabla: 1, sobran_en_tabla: 1 });
    await base.prisma.historialRegistro.deleteMany({ where: { clase: 'alta' } });
    const { id: _id, revierteId: _rev, campos, ...resto } = esp[0]!;
    await base.prisma.historialRegistro.create({ data: { ...resto, campos: campos as never } });
    expect(await comparar()).toEqual({ faltan_en_tabla: 0, sobran_en_tabla: 0 });
    const huella = (bit[1]!.changes as Record<string, string>)['claveEnvio'];
    expect(huella).toMatch(/^[0-9a-f]{32}$/);
    expect(esp[1]!.campos).toEqual({ [CLAVE_ENVIO_EN_CAMPOS]: huella });

    // Con la tabla caída, la persona no se entera y la bitácora sí guarda.
    await base.prisma.$executeRawUnsafe('ALTER TABLE historial_registros RENAME TO historial_registros_fuera');
    const antes = await base.prisma.auditLog.count({ where: { action: 'EXP' } });
    const c = await enEmpresa(s.e1.id, s.marco.id, () => servicio.comentar('Activity', s.a1.id, 'Otra nota.', s.e1.id, s.sesionMarco, new Date(), OTRA));
    expect(c).toMatchObject({ clase: 'comentario', nota: 'Otra nota.' });
    expect(await base.prisma.auditLog.count({ where: { action: 'EXP' } })).toBe(antes + 1);
    expect(avisosDeTabla().length).toBeGreaterThanOrEqual(1);
  });

  it('APAGADO: lo mismo de siempre por el PrismaService real, y la tabla queda vacía', async () => {
    const s = await sembrar();
    const servicio = new ExpedienteService(abrirReal() as never);
    await enEmpresa(s.e1.id, s.marco.id, async () => {
      await servicio.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.marco.id, antes: { estatus: 'A' }, despues: { estatus: 'B' } });
      const a = await servicio.comentar('Activity', s.a1.id, 'Hola.', s.e1.id, s.sesionMarco, new Date(), CLAVE);
      expect(await servicio.comentar('Activity', s.a1.id, 'Hola.', s.e1.id, s.sesionMarco, new Date(Date.now() + 60_000), CLAVE)).toEqual(a);
    });
    expect(await exp()).toHaveLength(2);
    expect(await tabla()).toHaveLength(0);
  });

  it('COPIA DE IDA: copia lo viejo, es idempotente, no repite lo espejado en observar y la clave de envío se reconoce después en activo', async () => {
    const s = await sembrar();
    // Lo escrito con el interruptor apagado (audit_logs) …
    const apagado = new ExpedienteService(abrirReal() as never);
    await enEmpresa(s.e1.id, s.marco.id, async () => {
      await apagado.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.marco.id, antes: { estatus: 'A' }, despues: { estatus: 'B' } });
      await apagado.comentar('Activity', s.a1.id, 'Con clave.', s.e1.id, s.sesionMarco, new Date(), CLAVE);
    });
    // … más tres filas EXP que la copia NO debe llevarse: sin empresa, otra versión del sobre y clase desconocida.
    const ahora = new Date();
    await base.prisma.auditLog.createMany({
      data: [
        { entityType: 'Activity', entityId: s.a1.id, action: 'EXP', source: 'expediente', companyId: null, changes: { v: 1, clase: 'cambio', origen: 'web', campos: { estatus: { antes: 'x', despues: 'y' } } }, createdAt: ahora },
        { entityType: 'Activity', entityId: s.a1.id, action: 'EXP', source: 'expediente', companyId: s.e1.id, changes: { v: 2, clase: 'cambio', origen: 'web' }, createdAt: ahora },
        { entityType: 'Activity', entityId: s.a1.id, action: 'EXP', source: 'expediente', companyId: s.e1.id, changes: { v: 1, clase: 'rara', origen: 'web' }, createdAt: ahora },
      ],
    });
    const [dx] = (await base.prisma.$queryRawUnsafe(SQL_DIAGNOSTICO_IDA)) as Array<Record<string, number>>;
    expect(dx).toMatchObject({ total: 5, sin_empresa: 1, otra_version: 1, clase_desconocida: 1 });

    // Observar: una nota nueva queda en los dos lados.
    await poner('observar');
    const obs = new ExpedienteService(abrirReal() as never);
    await enEmpresa(s.e1.id, s.marco.id, () => obs.comentar('Activity', s.a1.id, 'Ya espejada.', s.e1.id, s.sesionMarco, new Date()));
    expect(await tabla()).toHaveLength(1);

    expect(await copiarExpAHistorial(base.prisma)).toBe(2); // el cambio y la nota con clave; la espejada NO se repite
    expect(await copiarExpAHistorial(base.prisma)).toBe(0);
    const filas = await tabla();
    expect(filas).toHaveLength(3);
    expect(filas.map((f) => f.clase).sort()).toEqual(['cambio', 'comentario', 'comentario']);

    // Activo: se ve todo, y el reenvío de la nota con clave contesta la ya guardada (no escribe otra).
    await poner('activo');
    const act = new ExpedienteService(abrirReal() as never);
    const { entradas } = await enEmpresa(s.e1.id, s.marco.id, () => act.historial('Activity', s.a1.id, s.e1.id));
    expect(entradas).toHaveLength(3);
    expect(entradas.map((e) => e.nota ?? e.campos[0]?.despues).sort()).toEqual(['B', 'Con clave.', 'Ya espejada.']);
    const reenvio = await enEmpresa(s.e1.id, s.marco.id, () => act.comentar('Activity', s.a1.id, 'Con clave.', s.e1.id, s.sesionMarco, new Date(Date.now() + 86_400_000), CLAVE));
    expect(reenvio.nota).toBe('Con clave.');
    expect(await tabla()).toHaveLength(3);
    expect(JSON.stringify(entradas)).not.toContain('claveEnvio');
  });

  it('COPIA DE VUELTA: devuelve lo escrito en activo, es idempotente, deja sin autor al que ya no existe, omite la empresa que ya no existe, y la clave de envío se reconoce en apagado', async () => {
    const s = await sembrar();
    await poner('activo');
    const act = new ExpedienteService(abrirReal() as never);
    await enEmpresa(s.e1.id, s.marco.id, async () => {
      await act.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.marco.id, antes: { estatus: 'A' }, despues: { estatus: 'B' } });
      await act.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, clase: 'sistema', nota: 'La regla R7 la reasignó', origen: 'regla', motor: 'R7' });
      await act.comentar('Activity', s.a1.id, 'Con clave.', s.e1.id, s.sesionMarco, new Date(), CLAVE);
      await act.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.paty.id, antes: { estatus: 'B' }, despues: { estatus: 'C' } });
    });
    // Una fila de una empresa que ya no existe (la tabla no tiene llave foránea), y un autor que se borra después.
    await base.prisma.historialRegistro.create({ data: { companyId: 987654, tipo: 'Activity', registroId: 1, clase: 'alta', origen: 'web', autorId: null } });
    await base.prisma.userCompany.deleteMany({ where: { userId: s.paty.id } });
    await base.prisma.user.delete({ where: { id: s.paty.id } });
    expect(await exp()).toHaveLength(0);

    // Se baja a apagado y se devuelve.
    await poner('apagado');
    expect(await devolverHistorialAExp(base.prisma)).toBe(4);
    expect(await devolverHistorialAExp(base.prisma)).toBe(0);
    const filas = await exp();
    expect(filas).toHaveLength(4);
    expect(filas.some((f) => f.userId === null && (f.changes as Record<string, any>)['campos']?.estatus?.despues === 'C')).toBe(true); // autor borrado → sin autor
    expect((filas.find((f) => (f.changes as Record<string, any>)['nota'] === 'Con clave.')!.changes as Record<string, unknown>)['claveEnvio']).toMatch(/^[0-9a-f]{32}$/);
    expect(JSON.stringify(filas.map((f) => f.changes))).not.toContain(CLAVE_ENVIO_EN_CAMPOS);

    const ap = new ExpedienteService(abrirReal() as never);
    const { entradas } = await enEmpresa(s.e1.id, s.marco.id, () => ap.historial('Activity', s.a1.id, s.e1.id));
    expect(entradas).toHaveLength(4);
    expect(entradas.every((e) => e.id < DESPLAZAMIENTO_ID_TABLA)).toBe(true);
    // El reenvío de la nota con clave se encuentra en la bitácora tras la vuelta: no se escribe otra.
    const antes = await base.prisma.auditLog.count({ where: { action: 'EXP' } });
    const reenvio = await enEmpresa(s.e1.id, s.marco.id, () => ap.comentar('Activity', s.a1.id, 'Con clave.', s.e1.id, s.sesionMarco, new Date(Date.now() + 86_400_000), CLAVE));
    expect(reenvio.nota).toBe('Con clave.');
    expect(await base.prisma.auditLog.count({ where: { action: 'EXP' } })).toBe(antes);
  });

  it('el contrato de GET es el mismo por la bitácora y por la tabla (mismas llaves, mismo orden, mismos textos)', async () => {
    const s = await sembrar();
    const vista = async (modo: string | null) => {
      await poner(modo);
      const servicio = new ExpedienteService(abrirReal() as never);
      return enEmpresa(s.e1.id, s.marco.id, async () => {
        const registro = s.a2.id;
        await servicio.registrar({ tipo: 'Activity', registroId: registro, companyId: s.e1.id, autorId: s.marco.id, origen: 'app', antes: { estatus: 'Pendiente' }, despues: { estatus: 'En Proceso' } });
        await servicio.comentar('Activity', registro, `Nota ${modo ?? 'apagado'}.`, s.e1.id, s.sesionMarco, new Date());
        return servicio.consultar('Activity', registro, s.e1.id, s.sesionMarco, 100, new Date('2026-12-01T00:00:00Z'));
      });
    };
    const porBitacora = await vista(null);
    await base.prisma.auditLog.deleteMany({ where: { action: 'EXP' } });
    const porTabla = await vista('activo');
    const normal = (c: typeof porTabla) => ({ ...c, entradas: c.entradas.map(({ id: _id, at: _at, nota, ...resto }) => ({ ...resto, nota: nota?.replace(/ (apagado|activo)\./, '.') ?? null })) });
    expect(normal(porTabla)).toEqual(normal(porBitacora));
    expect(Object.keys(porTabla.entradas[0]!)).toEqual(Object.keys(porBitacora.entradas[0]!));
  });

  // ── Autor borrado de verdad: audit_logs.userId es llave foránea con SET NULL y historial_registros.autorId no tiene llave ──

  it('IDA TRAS VUELTA con el autor borrado: la ida reconoce la fila ya devuelta (no la duplica) y las dos copias siguen idempotentes', async () => {
    const s = await sembrar();
    await poner('activo');
    const act = new ExpedienteService(abrirReal() as never);
    await enEmpresa(s.e1.id, s.marco.id, async () => {
      await act.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.paty.id, antes: { estatus: 'A' }, despues: { estatus: 'B' } });
      await act.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.marco.id, antes: { estatus: 'B' }, despues: { estatus: 'C' } });
    });
    expect(await tabla()).toHaveLength(2);
    // Se borra a Paty de verdad (como `UsersService.remove`): la tabla conserva su id viejo.
    await base.prisma.user.delete({ where: { id: s.paty.id } });

    // Se baja a apagado y se devuelve: la fila de Paty vuelve sin autor (llave foránea).
    await poner('apagado');
    expect(await devolverHistorialAExp(base.prisma)).toBe(2);
    expect((await exp()).filter((f) => f.userId === null)).toHaveLength(1);

    // Se vuelve a subir: la ida NO debe copiar otra vez el mismo evento (en la tabla sigue con el id de Paty).
    await poner('observar');
    expect(await copiarExpAHistorial(base.prisma)).toBe(0);
    expect(await copiarExpAHistorial(base.prisma)).toBe(0);
    expect(await devolverHistorialAExp(base.prisma)).toBe(0);
    const filas = await tabla();
    expect(filas).toHaveLength(2);
    expect(filas.map((f) => f.autorId).sort()).toEqual([s.marco.id, s.paty.id].sort());

    // En activo el evento se ve UNA vez (y no «#id» más otro sin autor).
    await poner('activo');
    const { entradas } = await enEmpresa(s.e1.id, s.marco.id, () => new ExpedienteService(abrirReal() as never).historial('Activity', s.a1.id, s.e1.id));
    expect(entradas).toHaveLength(2);
  });

  it('OBSERVAR con un autor que se borra después: la comparación sigue en 0/0 y la ida no copia nada (sin falsa alarma)', async () => {
    const s = await sembrar();
    await poner('observar');
    const servicio = new ExpedienteService(abrirReal() as never);
    await enEmpresa(s.e1.id, s.marco.id, async () => {
      await servicio.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.paty.id, antes: { estatus: 'A' }, despues: { estatus: 'B' } });
      await servicio.registrar({ tipo: 'Activity', registroId: s.a1.id, companyId: s.e1.id, autorId: s.marco.id, antes: { estatus: 'B' }, despues: { estatus: 'C' } });
    });
    const desde = new Date(Date.now() - 3_600_000);
    const comparar = async () => ((await base.prisma.$queryRawUnsafe(SQL_COMPARAR_OBSERVAR, desde)) as Array<Record<string, number>>)[0];
    expect(await comparar()).toEqual({ faltan_en_tabla: 0, sobran_en_tabla: 0 });

    await base.prisma.user.delete({ where: { id: s.paty.id } });
    expect((await exp()).filter((f) => f.userId === null)).toHaveLength(1); // audit_logs la dejó sin autor
    expect((await tabla()).map((f) => f.autorId)).toContain(s.paty.id); // la tabla conserva el id viejo
    expect(await comparar()).toEqual({ faltan_en_tabla: 0, sobran_en_tabla: 0 });
    expect(await copiarExpAHistorial(base.prisma)).toBe(0);
    expect(await devolverHistorialAExp(base.prisma)).toBe(0);
    expect(await tabla()).toHaveLength(2);
    expect(await exp()).toHaveLength(2);
  });

  it('el deduplicado tolerante NO confunde eventos distintos: una fila sin autor y otra de un autor que SÍ existe son dos eventos', async () => {
    const s = await sembrar();
    const hora = new Date('2026-11-29T18:00:00.000Z');
    const comun = { entityType: 'Activity', entityId: s.a1.id, action: 'EXP', source: 'expediente', companyId: s.e1.id, createdAt: hora };
    // La bitácora tiene el aviso de una regla (sin autor) …
    await base.prisma.auditLog.create({ data: { ...comun, userId: null, changes: { v: 1, clase: 'sistema', origen: 'regla', nota: 'Aviso' } } });
    // … y la tabla tiene, a la misma hora y con la misma clase, otro evento de Marco (que existe, no es un autor borrado).
    await base.prisma.historialRegistro.create({ data: { companyId: s.e1.id, tipo: 'Activity', registroId: s.a1.id, clase: 'sistema', origen: 'regla', autorId: s.marco.id, nota: 'Otro', createdAt: hora } });
    const [antes] = (await base.prisma.$queryRawUnsafe(SQL_COMPARAR_OBSERVAR, new Date(0))) as Array<Record<string, number>>;
    expect(antes).toEqual({ faltan_en_tabla: 1, sobran_en_tabla: 1 });
    expect(await copiarExpAHistorial(base.prisma)).toBe(1);
    expect(await devolverHistorialAExp(base.prisma)).toBe(1);
  });

  // ── El autor de una nota que NO es miembro de la empresa (cuenta de plataforma) ──

  it('NOTA de quien no es de la empresa: el POST contesta con su nombre real en apagado, observar y activo, y el GET siguiente lo repite', async () => {
    const s = await sembrar();
    const nombres: Record<string, unknown> = {};
    for (const modo of [null, 'observar', 'activo'] as const) {
      await poner(modo);
      const servicio = new ExpedienteService(abrirReal() as never);
      await enEmpresa(s.e1.id, s.plat.id, async () => {
        const nota = await servicio.comentar('Activity', s.a1.id, `Desde plataforma ${modo ?? 'apagado'}.`, s.e1.id, s.sesionPlat, new Date());
        nombres[modo ?? 'apagado'] = nota.autor;
        const { entradas } = await servicio.historial('Activity', s.a1.id, s.e1.id);
        expect(entradas.find((e) => e.nota === `Desde plataforma ${modo ?? 'apagado'}.`)?.autor).toEqual({ id: s.plat.id, nombre: 'Adam Plataforma' });
      });
    }
    expect(nombres).toEqual({
      apagado: { id: s.plat.id, nombre: 'Adam Plataforma' },
      observar: { id: s.plat.id, nombre: 'Adam Plataforma' },
      activo: { id: s.plat.id, nombre: 'Adam Plataforma' },
    });
  });
});
