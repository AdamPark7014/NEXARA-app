import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { HikCentralArtemisClient } from '../hikvision-artemis/index';
import { encryptSecret } from './integra-secrets';
import { IntegraSiteService } from './integra-site.service';
import { IntegraSyncService } from './integra-sync.service';

/**
 * `POST /api/integra/sync?siteId=N` solo trabaja sobre un sitio de la empresa que pregunta (hallazgo H1 del
 * 29-11-2026).
 *
 * Antes, `syncSite` creaba la corrida y luego pedía el cliente con `resolveClient`, que si el sitio de la URL no es de
 * la empresa cae EN SILENCIO en el sitio por omisión de la empresa. Con ese cliente, `syncSite` seguía escribiendo y
 * borrando cámaras, puertas, personas, tarjetas, regiones, equipos y vehículos con el `siteId` de la URL: los del
 * sitio ajeno. Aquí se usa el `IntegraSiteService` de verdad (con ese retroceso incluido) sobre una base en memoria y
 * se mira qué se escribió.
 */

const HOST = 'https://artemis.prueba.invalid';

type Sitio = {
  id: number;
  companyId: number;
  name: string;
  host: string;
  appKeyEnc: string;
  appSecretEnc: string;
  provider: string;
  isActive: boolean;
  isDefault: boolean;
};

const sitio = (id: number, companyId: number, extra: Partial<Sitio> = {}): Sitio => ({
  id,
  companyId,
  name: `Sitio ${id}`,
  host: HOST,
  appKeyEnc: encryptSecret('llave'),
  appSecretEnc: encryptSecret('secreto'),
  provider: 'ARTEMIS',
  isActive: true,
  isDefault: true,
  ...extra,
});

/** Empresa 1: el sitio 1 (activo, por omisión) y el 3 (apagado). Empresa 2: el sitio 2. Empresa 3: ninguno. */
const SITIOS = [sitio(1, 1), sitio(2, 2), sitio(3, 1, { isActive: false, isDefault: false })];

function coincide(fila: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([k, v]) => fila[k] === v);
}

function montar(sitios: Sitio[] = SITIOS) {
  const escrituras: Array<{ op: string; args: any }> = [];
  const corridas: Array<Record<string, any>> = [];
  const registra = (op: string) =>
    jest.fn(async (args: unknown) => {
      escrituras.push({ op, args });
      return {};
    });

  const prisma = {
    integraSite: {
      findFirst: jest.fn(async ({ where, orderBy }: { where: Record<string, unknown>; orderBy?: unknown }) => {
        const filas = sitios.filter((s) => coincide(s as never, where));
        if (orderBy) filas.sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.id - b.id);
        return filas[0] ?? null;
      }),
      update: registra('integraSite.update'),
    },
    integraSyncRun: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const fila = { id: corridas.length + 1, ...data };
        corridas.push(fila);
        return fila;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => {
        const fila = corridas.find((c) => c.id === where.id)!;
        Object.assign(fila, data);
        return fila;
      }),
    },
    integraCamera: { upsert: registra('integraCamera.upsert'), deleteMany: registra('integraCamera.deleteMany') },
    integraDoor: { upsert: registra('integraDoor.upsert'), deleteMany: registra('integraDoor.deleteMany') },
    integraPerson: { upsert: registra('integraPerson.upsert'), deleteMany: registra('integraPerson.deleteMany') },
    integraDevice: { upsert: registra('integraDevice.upsert') },
    integraVehicle: { upsert: registra('integraVehicle.upsert') },
    integraRegion: { upsert: registra('integraRegion.upsert'), deleteMany: registra('integraRegion.deleteMany') },
  };

  const sites = new IntegraSiteService(prisma as never, { get: () => undefined } as unknown as ConfigService);
  const svc = new IntegraSyncService(prisma as never, sites);
  return { svc, prisma, escrituras, corridas };
}

/** Lo que responde el «terminal»: una de cada cosa. */
function terminal() {
  const pagina = (list: unknown[]) => jest.fn().mockResolvedValue({ list, total: list.length });
  return {
    cameras: jest.spyOn(HikCentralArtemisClient.prototype, 'cameras').mockImplementation(
      pagina([{ cameraIndexCode: 'c1', cameraName: 'Cámara 1', status: 1 }]) as never,
    ),
    doorList: jest.spyOn(HikCentralArtemisClient.prototype, 'doorList').mockImplementation(
      pagina([{ doorIndexCode: 'p1', doorName: 'Puerta 1', online: true }]) as never,
    ),
    personList: jest.spyOn(HikCentralArtemisClient.prototype, 'personList').mockImplementation(
      pagina([{ personId: 'u1', personName: 'Ana' }]) as never,
    ),
    acsDeviceList: jest.spyOn(HikCentralArtemisClient.prototype, 'acsDeviceList').mockImplementation(
      pagina([{ indexCode: 'a1', name: 'Lector' }]) as never,
    ),
    encodeDeviceList: jest.spyOn(HikCentralArtemisClient.prototype, 'encodeDeviceList').mockImplementation(
      pagina([{ indexCode: 'e1', name: 'NVR' }]) as never,
    ),
    vehicleList: jest.spyOn(HikCentralArtemisClient.prototype, 'vehicleList').mockImplementation(
      pagina([{ vehicleId: 'v1', plateNo: 'ABC123' }]) as never,
    ),
    regions: jest.spyOn(HikCentralArtemisClient.prototype, 'regions').mockImplementation(
      pagina([{ indexCode: 'r1', name: 'Región 1' }]) as never,
    ),
  };
}

const nadaSeLeyo = (t: ReturnType<typeof terminal>) =>
  Object.values(t).every((espia) => espia.mock.calls.length === 0);

describe('syncSite · solo el sitio de la empresa que lo pide (H1)', () => {
  let leer: ReturnType<typeof terminal>;
  beforeEach(() => {
    leer = terminal();
  });
  afterEach(() => jest.restoreAllMocks());

  it('MISMA empresa: sincroniza su sitio igual que siempre (mismas escrituras, con su sitio y su empresa)', async () => {
    const { svc, escrituras, corridas } = montar();

    const r = await svc.syncSite(2, 2);

    expect(r).toEqual({ runId: 1, cameras: 1, doors: 1, people: 1, devices: 2, vehicles: 1, regions: 1 });
    expect(escrituras.map((e) => e.op)).toEqual([
      'integraCamera.upsert',
      'integraDoor.upsert',
      'integraPerson.upsert',
      'integraDevice.upsert',
      'integraDevice.upsert',
      'integraVehicle.upsert',
      'integraRegion.upsert',
      'integraCamera.deleteMany',
      'integraDoor.deleteMany',
      'integraPerson.deleteMany',
      'integraRegion.deleteMany',
      'integraSite.update',
    ]);
    // Todo lo que escribe y borra es del sitio 2 y, al crear, de la empresa 2.
    for (const e of escrituras.filter((x) => x.op.endsWith('.upsert'))) {
      expect(e.args.create).toMatchObject({ companyId: 2, siteId: 2 });
    }
    for (const e of escrituras.filter((x) => x.op.endsWith('.deleteMany'))) {
      expect(e.args.where.siteId).toBe(2);
    }
    expect(escrituras.at(-1)!.args.where).toEqual({ id: 2 });
    expect(corridas).toEqual([expect.objectContaining({ companyId: 2, siteId: 2, status: 'OK', cameras: 1, devices: 2 })]);
  });

  it('OTRA empresa (con sitio propio): 404, sin escribir ni borrar nada, sin corrida y sin leer ningún terminal', async () => {
    // Empresa 1 tiene el sitio 1. Pide el sitio 2, que es de la empresa 2: antes `resolveClient` le daba el cliente
    // del sitio 1 y se escribía en el espejo del sitio 2.
    const { svc, escrituras, corridas, prisma } = montar();

    await expect(svc.syncSite(1, 2)).rejects.toBeInstanceOf(NotFoundException);

    expect(escrituras).toEqual([]);
    expect(corridas).toEqual([]);
    expect(prisma.integraSyncRun.create).not.toHaveBeenCalled();
    expect(nadaSeLeyo(leer)).toBe(true);
  });

  it('empresa SIN sitios que pide uno ajeno: 404 y tampoco deja una corrida con su empresa y el sitio de otra', async () => {
    // Esta parte sí estaba viva: la corrida se creaba antes de validar.
    const { svc, escrituras, corridas } = montar();

    await expect(svc.syncSite(3, 2)).rejects.toBeInstanceOf(NotFoundException);

    expect(corridas).toEqual([]);
    expect(escrituras).toEqual([]);
    expect(nadaSeLeyo(leer)).toBe(true);
  });

  it('un sitio que no existe: 404 sin corrida', async () => {
    const { svc, corridas, escrituras } = montar();
    await expect(svc.syncSite(1, 999)).rejects.toBeInstanceOf(NotFoundException);
    expect(corridas).toEqual([]);
    expect(escrituras).toEqual([]);
  });

  it('un sitio propio pero apagado no se llena con los equipos del sitio por omisión: 404, corrida en error y nada escrito', async () => {
    // Antes, `resolveClient` daba el cliente del sitio 1 y los equipos del 1 se guardaban como los del sitio 3.
    const { svc, escrituras, corridas } = montar();

    await expect(svc.syncSite(1, 3)).rejects.toBeInstanceOf(NotFoundException);

    expect(escrituras).toEqual([]);
    expect(corridas).toEqual([expect.objectContaining({ companyId: 1, siteId: 3, status: 'ERROR' })]);
    expect(nadaSeLeyo(leer)).toBe(true);
  });

  it('el cron sigue igual: cada sitio activo se sincroniza con su propia empresa', async () => {
    const { svc, escrituras, corridas } = montar([sitio(1, 1), sitio(2, 2)]);

    await svc.syncSite(1, 1);
    await svc.syncSite(2, 2);

    expect(corridas.map((c) => [c.companyId, c.siteId, c.status])).toEqual([
      [1, 1, 'OK'],
      [2, 2, 'OK'],
    ]);
    const sitiosEscritos = new Set(escrituras.filter((e) => e.op.endsWith('.upsert')).map((e) => e.args.create.siteId));
    expect(sitiosEscritos).toEqual(new Set([1, 2]));
  });
});
