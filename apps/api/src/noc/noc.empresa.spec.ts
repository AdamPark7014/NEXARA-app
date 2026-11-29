import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { NocController } from './noc.controller';
import { NocService } from './noc.service';
import { IntegraNocAdapter } from './adapters/integra.adapter';

/**
 * El NOC solo lee lo de la empresa activa.
 *
 * Antes (hallazgo H2 del 29-11-2026) el controlador no mandaba la empresa y el adaptador leía los sitios, cámaras,
 * puertas y equipos de TODAS. Aquí la «base» es una lista en memoria con dos empresas y un filtro que de verdad
 * aplica el `where` que recibe: si una consulta se olvida de `companyId`, sus filas ajenas aparecen en el resultado
 * y la prueba falla.
 */

const AHORA = new Date('2026-11-29T12:00:00.000Z');

type Fila = Record<string, unknown>;

/** Aplica el `where` de Prisma que usa el NOC: igualdad, `{ in: [...] }`. Una clave que no conozca falla fuerte. */
function coincide(fila: Fila, where: Fila): boolean {
  return Object.entries(where).every(([clave, esperado]) => {
    if (esperado && typeof esperado === 'object' && 'in' in (esperado as Fila)) {
      return ((esperado as { in: unknown[] }).in).includes(fila[clave]);
    }
    if (esperado && typeof esperado === 'object') throw new Error(`where no soportado en la prueba: ${clave}`);
    return fila[clave] === esperado;
  });
}

const SITIOS: Fila[] = [
  { id: 1, companyId: 1, name: 'Matriz Real', isActive: true, lastSyncAt: AHORA },
  { id: 2, companyId: 2, name: 'Demo Norte', isActive: true, lastSyncAt: AHORA },
  { id: 3, companyId: 2, name: 'Demo apagado', isActive: false, lastSyncAt: AHORA },
];
const CAMARAS: Fila[] = [
  { id: 10, companyId: 1, siteId: 1, name: 'Cam Real 1', status: '1', syncedAt: AHORA, cameraIndexCode: 'r1', regionName: 'a' },
  { id: 20, companyId: 2, siteId: 2, name: 'Cam Demo 1', status: '0', syncedAt: AHORA, cameraIndexCode: 'd1', regionName: 'b' },
  { id: 21, companyId: 2, siteId: 2, name: 'Cam Demo 2', status: '1', syncedAt: AHORA, cameraIndexCode: 'd2', regionName: 'b' },
];
const PUERTAS: Fila[] = [
  { id: 30, companyId: 1, siteId: 1, name: 'Puerta Real', online: true, syncedAt: AHORA, doorIndexCode: 'pr', doorState: '0' },
  { id: 40, companyId: 2, siteId: 2, name: 'Puerta Demo', online: false, syncedAt: AHORA, doorIndexCode: 'pd', doorState: '1' },
];
const EQUIPOS: Fila[] = [
  { id: 50, companyId: 1, siteId: 1, name: 'NVR Real', kind: 'ENCODE', online: true, syncedAt: AHORA, ip: '10.0.0.1', deviceType: 'NVR', indexCode: 'er' },
  { id: 60, companyId: 2, siteId: 2, name: 'NVR Demo', kind: 'ENCODE', online: true, syncedAt: AHORA, ip: '10.9.9.1', deviceType: 'NVR', indexCode: 'ed' },
  { id: 61, companyId: 2, siteId: 2, name: 'Lector Demo', kind: 'ACS', online: false, syncedAt: AHORA, ip: '10.9.9.2', deviceType: 'ACS', indexCode: 'ld' },
];
const PROYECTOS: Fila[] = [
  { id: 1, companyId: 1, status: 'ACTIVE', title: 'P real', projectType: 'INSTALACION_CCTV', siteCount: 2, client: { id: 1, name: 'Cliente Real' } },
  { id: 2, companyId: 2, status: 'ACTIVE', title: 'P demo', projectType: 'REDES_WIFI', siteCount: 1, client: { id: 2, name: 'Cliente Demo' } },
];

function montar(opts: { sitios?: Fila[] } = {}) {
  const sitios = opts.sitios ?? SITIOS;
  const consultas: Array<{ tabla: string; where: Fila }> = [];
  const tabla = (nombre: string, filas: Fila[]) => ({
    findMany: jest.fn(async ({ where }: { where: Fila }) => {
      consultas.push({ tabla: nombre, where });
      return filas.filter((f) => coincide(f, where));
    }),
    count: jest.fn(async ({ where }: { where: Fila }) => {
      consultas.push({ tabla: nombre, where });
      return filas.filter((f) => coincide(f, where)).length;
    }),
  });
  const prisma = {
    integraSite: tabla('integraSite', sitios),
    integraCamera: tabla('integraCamera', CAMARAS),
    integraDoor: tabla('integraDoor', PUERTAS),
    integraDevice: tabla('integraDevice', EQUIPOS),
    operationalProject: {
      findMany: jest.fn(async ({ where }: { where: Fila }) => {
        consultas.push({ tabla: 'operationalProject', where });
        const { clientId: _c, ...resto } = where;
        return PROYECTOS.filter((p) => coincide(p, resto as Fila));
      }),
    },
  };
  const adaptador = new IntegraNocAdapter(prisma as never);
  const servicio = new NocService(prisma as never, adaptador);
  return { prisma, adaptador, servicio, consultas };
}

const nombres = (devices: Array<{ name: string }>) => devices.map((d) => d.name).sort();

describe('NOC · cada empresa ve solo lo suyo (H2)', () => {
  it('la empresa 1 ve su cámara, su puerta y su equipo, y nada de la 2', async () => {
    const { servicio } = montar();
    const lista = await servicio.listDevices({ companyId: 1 });
    const integra = lista.filter((d) => d.metadata?.source === 'integra');
    expect(nombres(integra)).toEqual(['Cam Real 1', 'NVR Real', 'Puerta Real']);
    expect(lista.some((d) => /Demo/.test(d.name))).toBe(false);
    expect(lista.some((d) => d.clientName === 'company-2')).toBe(false);
  });

  it('la empresa 2 ve solo lo suyo (y su sitio apagado no cuenta)', async () => {
    const { servicio } = montar();
    const lista = await servicio.listDevices({ companyId: 2 });
    const integra = lista.filter((d) => d.metadata?.source === 'integra');
    expect(nombres(integra)).toEqual(['Cam Demo 1', 'Cam Demo 2', 'Lector Demo', 'NVR Demo', 'Puerta Demo']);
    expect(lista.some((d) => /Real/.test(d.name))).toBe(false);
  });

  it('los equipos de muestra también son de la empresa: los de la 1 no salen en la 2', async () => {
    const { servicio } = montar();
    const lista = await servicio.listDevices({ companyId: 2 });
    const muestra = lista.filter((d) => d.metadata?.source === 'synthetic');
    expect(muestra.length).toBeGreaterThan(0);
    expect(muestra.every((d) => d.clientName === 'Cliente Demo')).toBe(true);
  });

  it('sin empresa (null) no devuelve nada, ni equipos ni resumen ni alertas', async () => {
    const { servicio } = montar();
    expect(await servicio.listDevices({ companyId: null })).toEqual([]);
    const resumen = await servicio.getSummary(null);
    expect(resumen).toMatchObject({ total: 0, criticalCount: 0, avgUptime: 0, integraLive: false });
    expect(resumen.offlineDevices).toEqual([]);
    expect(await servicio.listAlerts(null)).toEqual([]);
  });

  it('una empresa sin sitios Integra no ve los de otra: lista vacía y sin espejo', async () => {
    const { servicio } = montar();
    expect(await servicio.listDevices({ companyId: 3 })).toEqual([]);
    expect((await servicio.getSummary(3)).integraLive).toBe(false);
  });

  it('el resumen y las alertas de cada empresa cuentan solo lo suyo', async () => {
    const { servicio } = montar();
    const r1 = await servicio.getSummary(1);
    const r2 = await servicio.getSummary(2);
    expect(r1.integraLive).toBe(true);
    expect(r2.integraLive).toBe(true);
    // La 1: dos de video (cámara y NVR) y una puerta. La 2: tres de video, dos de acceso y el router de muestra.
    expect(r1.total).toBe(3);
    expect(r1.byType).toEqual({ CCTV: 2, ACCESS_CONTROL: 1 });
    expect(r2.total).toBe(6);
    expect(r2.byType).toEqual({ CCTV: 3, ACCESS_CONTROL: 2, ROUTER: 1 });
    const alertas1 = await servicio.listAlerts(1);
    const alertas2 = await servicio.listAlerts(2);
    expect(alertas1.some((a) => /Demo/.test(a.deviceName))).toBe(false);
    expect(alertas2.some((a) => /Real/.test(a.deviceName))).toBe(false);
    expect(alertas2.map((a) => a.deviceName)).toEqual(expect.arrayContaining(['Cam Demo 1', 'Puerta Demo', 'Lector Demo']));
  });

  it('TODA consulta a las tablas de Integra lleva la empresa, también las hijas', async () => {
    const { servicio, consultas } = montar();
    await servicio.listDevices({ companyId: 2 });
    await servicio.getSummary(2);
    const deIntegra = consultas.filter((c) => c.tabla.startsWith('integra'));
    expect(deIntegra.length).toBeGreaterThan(0);
    for (const c of deIntegra) expect({ tabla: c.tabla, companyId: c.where.companyId }).toEqual({ tabla: c.tabla, companyId: 2 });
    expect(consultas.filter((c) => c.tabla === 'operationalProject').every((c) => c.where.companyId === 2)).toBe(true);
  });

  it('con empresa nula la consulta sale con companyId -1 (cierra), nunca sin filtro', async () => {
    const { servicio, consultas } = montar();
    await servicio.listDevices({ companyId: null });
    await servicio.getSummary(null);
    const deIntegra = consultas.filter((c) => c.tabla.startsWith('integra'));
    expect(deIntegra.length).toBeGreaterThan(0);
    for (const c of deIntegra) expect(c.where.companyId).toBe(-1);
  });

  it('cada empresa DUEÑA recibe lo mismo que antes: lo de su empresa, con la misma forma', async () => {
    // Con una sola empresa en la base, el resultado nuevo es el que daba el código anterior (que no filtraba por
    // empresa y leía todo): solo se agrega el filtro, no cambia la forma de ningún equipo.
    const soloLaDos = (filas: Fila[]) => filas.filter((f) => f.companyId === 2);
    const filtrar = <T extends Fila>(filas: T[]) => soloLaDos(filas);
    const { servicio } = montar({ sitios: filtrar(SITIOS) });
    const lista = await servicio.listDevices({ companyId: 2 });
    const cam = lista.find((d) => d.name === 'Cam Demo 1');
    expect(cam).toEqual({
      id: 'integra-cam-20',
      name: 'Cam Demo 1',
      type: 'CCTV',
      status: 'OFFLINE',
      branch: 'Demo Norte',
      clientName: 'company-2',
      lastSeen: AHORA.toISOString(),
      uptimePct30d: 72,
      metadata: { source: 'integra', cameraIndexCode: 'd1', region: 'b' },
    });
    const lector = lista.find((d) => d.name === 'Lector Demo');
    expect(lector).toMatchObject({ type: 'ACCESS_CONTROL', status: 'OFFLINE', ipAddress: '10.9.9.2', uptimePct30d: 68 });
    // Y los filtros por tipo y estado siguen funcionando igual.
    const soloOffline = await servicio.listDevices({ companyId: 2, status: 'OFFLINE' });
    expect(soloOffline.every((d) => d.status === 'OFFLINE')).toBe(true);
    const soloPuertas = await servicio.listDevices({ companyId: 2, type: 'ACCESS_CONTROL' });
    expect(soloPuertas.every((d) => d.type === 'ACCESS_CONTROL')).toBe(true);
  });
});

describe('NOC · el controlador manda la empresa de la sesión', () => {
  const fabrica = (handler: 'summary' | 'devices' | 'alerts') => {
    const meta = Reflect.getMetadata(ROUTE_ARGS_METADATA, NocController, handler) as Record<
      string,
      { index: number; factory: (data: unknown, ctx: unknown) => unknown }
    >;
    return Object.values(meta).find((m) => m.index === 0)!;
  };
  const contexto = (companyId: number | undefined) => ({
    switchToHttp: () => ({ getRequest: () => ({ companyId }) }),
  });

  it.each(['summary', 'devices', 'alerts'] as const)('%s: su primer parámetro es la empresa activa de la petición', (handler) => {
    const param = fabrica(handler);
    expect(param).toBeDefined();
    expect(param.factory(undefined, contexto(7))).toBe(7);
    expect(param.factory(undefined, contexto(undefined))).toBeNull();
  });

  it('pasa la empresa al servicio en las tres rutas', () => {
    const servicio = {
      getSummary: jest.fn().mockResolvedValue('resumen'),
      listDevices: jest.fn().mockResolvedValue('equipos'),
      listAlerts: jest.fn().mockResolvedValue('alertas'),
    };
    const controlador = new NocController(servicio as unknown as NocService);

    void controlador.summary(5);
    void controlador.devices(5, 'CCTV', 'ONLINE');
    void controlador.alerts(5);
    void controlador.summary(null);

    expect(servicio.getSummary).toHaveBeenNthCalledWith(1, 5);
    expect(servicio.listDevices).toHaveBeenCalledWith({ type: 'CCTV', status: 'ONLINE', companyId: 5 });
    expect(servicio.listAlerts).toHaveBeenCalledWith(5);
    expect(servicio.getSummary).toHaveBeenNthCalledWith(2, null);
  });
});
