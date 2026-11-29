import { NotFoundException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import {
  clearHttpNotificationHost,
  disableFieldDetection,
  readHttpNotificationHosts,
  setHttpNotificationHost,
} from '../hikvision-isapi';
import { encryptSecret } from './integra-secrets';
import { exigirElSitioPedido, IntegraSiteService } from './integra-site.service';
import { IntegraPushService } from './integra-push.service';

jest.mock('../hikvision-isapi', () => ({
  ...jest.requireActual('../hikvision-isapi'),
  readHttpNotificationHosts: jest.fn(),
  setHttpNotificationHost: jest.fn(),
  clearHttpNotificationHost: jest.fn(),
  disableFieldDetection: jest.fn(),
}));

/**
 * `wire`, `unwire` (y `issueToken`) solo tocan el sitio de la empresa que los pide (hallazgo H1 del 29-11-2026).
 *
 * Antes usaban el `siteId` de la URL con el cliente que devolvía `resolveClient`, que si el sitio no es de la empresa
 * cae en el sitio por omisión de ESA empresa. Resultado: con la sesión de otra empresa se rotaba el token de push del
 * sitio ajeno (y se entregaba el nuevo, con el que se inyectan eventos falsos) o se borraba (y sus equipos dejaban de
 * reportar). Aquí el `IntegraSiteService` es el de verdad, sobre una base en memoria, y se mira el token de cada sitio
 * y a qué equipos se les escribió.
 */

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
  pushTokenHash: string | null;
  pushTokenAt: Date | null;
};

const sitio = (id: number, companyId: number, host: string, extra: Partial<Sitio> = {}): Sitio => ({
  id,
  companyId,
  name: `Sitio ${id}`,
  host,
  appKeyEnc: encryptSecret('usuario'),
  appSecretEnc: encryptSecret('clave'),
  provider: 'ISAPI',
  isActive: true,
  isDefault: true,
  pushTokenHash: `hash-original-${id}`,
  pushTokenAt: null,
  ...extra,
});

/** Empresa 2: sitio 1 (192.168.9.x). Empresa 1: sitio 7 (10.0.0.x). Empresa 3: ninguno. */
const equiposDe = (siteId: number) =>
  siteId === 1
    ? [
        { siteId: 1, ip: '192.168.9.163', name: 'Acceso General', kind: 'ACS' },
        { siteId: 1, ip: '192.168.9.173', name: 'Camara 03', kind: 'ENCODE' },
      ]
    : [
        { siteId: 7, ip: '10.0.0.9', name: 'Lector Real', kind: 'ACS' },
        { siteId: 7, ip: '10.0.0.10', name: 'Camara Real', kind: 'ENCODE' },
      ];

const escribir = setHttpNotificationHost as jest.Mock;
const leer = readHttpNotificationHosts as jest.Mock;
const limpiar = clearHttpNotificationHost as jest.Mock;
const apagarDeteccion = disableFieldDetection as jest.Mock;
/** El cliente ISAPI real trae `host` con esquema (`http://192.168.9.173`); aquí interesa solo la IP. */
type Cliente = { host: string };
const ipDe = (c: Cliente) => c.host.replace(/^https?:\/\//, '').replace(/[:/].*$/, '');

function montar() {
  const sitios: Sitio[] = [sitio(1, 2, 'http://192.168.9.34'), sitio(7, 1, 'http://10.0.0.5')];
  const escrituras: Array<{ where: Record<string, unknown>; data: Record<string, unknown> }> = [];

  const prisma = {
    integraSite: {
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const filas = sitios.filter((s) => Object.entries(where).every(([k, v]) => (s as never)[k] === v));
        return filas.sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || a.id - b.id)[0] ?? null;
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: number } }) => sitios.find((s) => s.id === where.id) ?? null),
      update: jest.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const fila = sitios.find((s) => Object.entries(where).every(([k, v]) => (s as never)[k] === v));
        // Como Prisma: sin fila con TODA la condición, P2025 y no se toca nada.
        if (!fila) throw Object.assign(new Error('An operation failed because it depends on a record that was not found'), { code: 'P2025' });
        escrituras.push({ where, data });
        Object.assign(fila, data);
        return fila;
      }),
    },
    integraDevice: {
      findMany: jest.fn(async ({ where }: { where: { siteId: number } }) => equiposDe(where.siteId)),
    },
  };
  const sites = new IntegraSiteService(prisma as never, { get: () => undefined } as unknown as ConfigService);
  const servicio = new IntegraPushService(prisma as never, sites, {} as never, {} as never, {} as never);
  const hash = (id: number) => sitios.find((s) => s.id === id)!.pushTokenHash;
  return { servicio, prisma, sitios, escrituras, hash };
}

const ipsEscritas = () => escribir.mock.calls.map(([c]: [Cliente]) => ipDe(c));
const ipsLimpiadas = () => limpiar.mock.calls.map(([c]: [Cliente]) => ipDe(c));

beforeEach(() => {
  leer.mockReset().mockResolvedValue([]);
  escribir.mockReset().mockResolvedValue(undefined);
  limpiar.mockReset().mockResolvedValue(undefined);
  apagarDeteccion.mockReset().mockResolvedValue(true);
});

describe('exigirElSitioPedido', () => {
  it('deja pasar el mismo sitio y lanza 404 con otro', () => {
    expect(() => exigirElSitioPedido({ siteId: 4 }, 4)).not.toThrow();
    expect(() => exigirElSitioPedido({ siteId: 4 }, 5)).toThrow(NotFoundException);
    expect(() => exigirElSitioPedido({ siteId: 4 }, 5)).toThrow('Sitio Integra no encontrado');
  });

  it('un cliente sin sitio no se compara (los llamadores ya exigen que sea ISAPI)', () => {
    expect(() => exigirElSitioPedido({ siteId: null }, 4)).not.toThrow();
    expect(() => exigirElSitioPedido({}, 4)).not.toThrow();
  });
});

describe('wireDevices · solo el sitio de la empresa que lo pide (H1)', () => {
  it('MISMA empresa: rota el token de SU sitio, entrega la URL con ese token y escribe solo en sus equipos', async () => {
    const { servicio, hash, escrituras } = montar();

    const r = await servicio.wireDevices(2, 1, { detection: false });

    expect(r.token).toMatch(/^[0-9a-f]{24}$/);
    expect(r.url).toBe(`https://api.nexara.com.mx/api/integra/hik/1/${r.token}`);
    expect(hash(1)).not.toBe('hash-original-1');
    expect(hash(7)).toBe('hash-original-7');
    expect(escrituras).toEqual([{ where: { id: 1, companyId: 2 }, data: expect.objectContaining({ pushTokenHash: expect.any(String) }) }]);
    expect(ipsEscritas().sort()).toEqual(['192.168.9.163', '192.168.9.173', '192.168.9.34']);
    expect(r.ok).toBe(r.total);
  });

  it('MISMA empresa, sin rotar: reutiliza la URL viva y no toca ningún token (como siempre)', async () => {
    const viva = 'https://integra.nexara.com.mx:443/api/integra/hik/1/0123456789abcdef01234567';
    leer.mockImplementation(async (c: Cliente) =>
      ipDe(c) === '192.168.9.173' ? [{ id: 1, url: viva, host: 'integra.nexara.com.mx', protocol: 'https' }] : [],
    );
    const { servicio, hash, prisma } = montar();

    const r = await servicio.wireDevices(2, 1, { rotateToken: false });

    expect(r.token).toBeNull();
    expect(prisma.integraSite.update).not.toHaveBeenCalled();
    expect(hash(1)).toBe('hash-original-1');
    expect(escribir.mock.calls.every(([, o]: [Cliente, { url: string }]) => o.url === viva)).toBe(true);
  });

  it('OTRA empresa con sitio propio: 404, el token del sitio ajeno NO rota, no sale token y no se escribe en ningún equipo', async () => {
    // Empresa 1 (dueña del sitio 7) pide el sitio 1, de la empresa 2. Antes `resolveClient` le daba el sitio 7 y se
    // rotaba el token del sitio 1.
    const { servicio, hash, prisma } = montar();

    await expect(servicio.wireDevices(1, 1, { detection: false })).rejects.toBeInstanceOf(NotFoundException);

    expect(hash(1)).toBe('hash-original-1');
    expect(hash(7)).toBe('hash-original-7');
    expect(prisma.integraSite.update).not.toHaveBeenCalled();
    expect(escribir).not.toHaveBeenCalled();
    expect(leer).not.toHaveBeenCalled();
  });

  it('OTRA empresa también sin rotar (con reapuntado): 404 sin leer ni escribir ningún equipo', async () => {
    const { servicio, prisma } = montar();

    await expect(servicio.wireDevices(1, 1, { rotateToken: false, alOrigenPublico: true })).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.integraSite.update).not.toHaveBeenCalled();
    expect(escribir).not.toHaveBeenCalled();
    expect(leer).not.toHaveBeenCalled();
  });

  it('empresa SIN sitios: sigue dando 404 (lo decide resolveClient) y no toca nada', async () => {
    const { servicio, hash } = montar();
    await expect(servicio.wireDevices(3, 1)).rejects.toBeInstanceOf(NotFoundException);
    expect(hash(1)).toBe('hash-original-1');
    expect(escribir).not.toHaveBeenCalled();
  });

  it('un sitio propio pero apagado tampoco se cablea con los equipos del sitio por omisión', async () => {
    const { servicio, sitios, hash } = montar();
    sitios.push(sitio(8, 1, 'http://10.0.0.77', { isActive: false, isDefault: false }));

    await expect(servicio.wireDevices(1, 8)).rejects.toBeInstanceOf(NotFoundException);

    expect(hash(8)).toBe('hash-original-8');
    expect(hash(7)).toBe('hash-original-7');
    expect(escribir).not.toHaveBeenCalled();
  });
});

describe('unwireDevices · solo el sitio de la empresa que lo pide (H1)', () => {
  it('MISMA empresa: apaga los avisos de SUS equipos y borra el token de SU sitio', async () => {
    const { servicio, hash } = montar();

    const r = await servicio.unwireDevices(2, 1, { detection: true });

    expect(ipsLimpiadas().sort()).toEqual(['192.168.9.163', '192.168.9.173']);
    expect(r.devices.map((d) => [d.ip, d.push, d.detection])).toEqual([
      ['192.168.9.163', 'ok', 'ok'],
      ['192.168.9.173', 'ok', 'ok'],
    ]);
    expect(hash(1)).toBeNull();
    expect(hash(7)).toBe('hash-original-7');
  });

  it('OTRA empresa con sitio propio: 404, el token ajeno sigue vivo y ningún equipo deja de avisar', async () => {
    const { servicio, hash, prisma } = montar();

    await expect(servicio.unwireDevices(1, 1, { detection: true })).rejects.toBeInstanceOf(NotFoundException);

    expect(limpiar).not.toHaveBeenCalled();
    expect(apagarDeteccion).not.toHaveBeenCalled();
    expect(prisma.integraSite.update).not.toHaveBeenCalled();
    expect(hash(1)).toBe('hash-original-1');
    expect(hash(7)).toBe('hash-original-7');
  });
});

describe('equiposParaAviso (ayudante de los scripts)', () => {
  it('MISMA empresa: lista sus equipos; OTRA empresa: 404 sin listar los ajenos', async () => {
    const { servicio } = montar();
    const propios = await servicio.equiposParaAviso(2, 1);
    expect(propios.map((e) => e.ip).sort()).toEqual(['192.168.9.163', '192.168.9.173', '192.168.9.34']);
    await expect(servicio.equiposParaAviso(1, 1)).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('issueToken · la escritura va sobre la pareja sitio y empresa', () => {
  it('con la empresa dueña emite el token y lo guarda', async () => {
    const { servicio, hash, escrituras } = montar();
    const r = await servicio.issueToken(1, 2);
    expect(r.url).toBe(`https://api.nexara.com.mx/api/integra/hik/1/${r.token}`);
    expect(hash(1)).not.toBe('hash-original-1');
    expect(escrituras[0]!.where).toEqual({ id: 1, companyId: 2 });
  });

  it('con otra empresa: 404, no se rota el token y no sale token ni URL', async () => {
    const { servicio, hash, escrituras } = montar();
    await expect(servicio.issueToken(1, 1)).rejects.toBeInstanceOf(NotFoundException);
    expect(hash(1)).toBe('hash-original-1');
    expect(escrituras).toEqual([]);
  });

  it('un sitio que no existe sigue dando 404 con su mensaje de siempre', async () => {
    const { servicio } = montar();
    await expect(servicio.issueToken(99, 2)).rejects.toThrow('Sitio 99 no existe');
  });

  it('sin empresa queda como era (por id): lo usan solo las pruebas viejas que la llaman suelta', async () => {
    const { servicio, escrituras } = montar();
    await servicio.issueToken(1);
    expect(escrituras[0]!.where).toEqual({ id: 1 });
  });

  it('un error de base que no es «no existe» NO se disfraza de 404', async () => {
    const { servicio, prisma } = montar();
    prisma.integraSite.update.mockRejectedValueOnce(Object.assign(new Error('conexión caída'), { code: 'P1001' }));
    await expect(servicio.issueToken(1, 2)).rejects.toThrow('conexión caída');
  });
});
