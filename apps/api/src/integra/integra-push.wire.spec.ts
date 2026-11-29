import { BadRequestException } from '@nestjs/common';
import { IsapiAuthRejectedError, readHttpNotificationHosts, setHttpNotificationHost } from '../hikvision-isapi';
import { IntegraPushService, equiposDeAviso, publicBase } from './integra-push.service';

jest.mock('../hikvision-isapi', () => ({
  ...jest.requireActual('../hikvision-isapi'),
  readHttpNotificationHosts: jest.fn(),
  setHttpNotificationHost: jest.fn(),
}));

/**
 * Cablear los equipos y reapuntarlos al origen público.
 *
 * Lo que fijan estas pruebas: el reapuntado solo ocurre si quien llama lo pide
 * (`alOrigenPublico`, que el endpoint no expone), conserva el token, no rota
 * nada, y se detiene al primer rechazo de credenciales. Sin esa opción, el
 * cableado de siempre queda idéntico.
 */

const TOKEN = '0123456789abcdef01234567';
const HEX_24 = /[0-9a-f]{24}/i;
const VIVA = `https://integra.nexara.com.mx:443/api/integra/hik/1/${TOKEN}`;

const DISPOSITIVOS = [
  { ip: '192.168.9.163', name: 'Acceso General', kind: 'ACS' },
  { ip: '192.168.9.173', name: 'Camara 03', kind: 'ENCODE' },
  { ip: '192.168.9.179', name: 'PTZ', kind: 'ENCODE' },
  { ip: '192.168.254.2', name: 'PoE interno', kind: 'ENCODE' },
];

const leer = readHttpNotificationHosts as jest.Mock;
const escribir = setHttpNotificationHost as jest.Mock;
type Cliente = { ip: string };

function montar(opts: { devices?: typeof DISPOSITIVOS } = {}) {
  const prisma = {
    integraSite: {
      findUnique: jest.fn().mockResolvedValue({ id: 1 }),
      update: jest.fn().mockResolvedValue({}),
    },
    integraDevice: { findMany: jest.fn().mockResolvedValue(opts.devices ?? DISPOSITIVOS) },
  };
  const resolveClient = jest.fn().mockResolvedValue({
    host: 'http://192.168.9.34',
    isapiForHost: (ip: string): Cliente => ({ ip }),
  });
  const servicio = new IntegraPushService(
    prisma as never,
    { resolveClient } as never,
    {} as never,
    {} as never,
    {} as never,
  );
  return { servicio, prisma, resolveClient };
}

/** El equipo `.179` (la PTZ) trae la URL viva con el nombre viejo. */
const conUrlViva = (url = VIVA) =>
  leer.mockImplementation(async (c: Cliente) =>
    c.ip === '192.168.9.179' ? [{ id: 1, url, host: new URL(url).hostname, protocol: 'https' }] : [],
  );

/** Lo que recibió cada IP, en el orden en que se le escribió. */
const escritos = () => escribir.mock.calls.map(([c, o]: [Cliente, { url: string; withImages: boolean }]) => ({ ip: c.ip, ...o }));

describe('wireDevices · reapuntar al origen público', () => {
  let previo: string | undefined;

  beforeEach(() => {
    previo = process.env.PUBLIC_API_URL;
    delete process.env.PUBLIC_API_URL;
    leer.mockReset();
    escribir.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    if (previo === undefined) delete process.env.PUBLIC_API_URL;
    else process.env.PUBLIC_API_URL = previo;
  });

  it('(a) alOrigenPublico: cada equipo recibe la URL en api. con el MISMO token y no se toca la base', async () => {
    conUrlViva();
    const { servicio, prisma } = montar();

    const r = await servicio.wireDevices(2, 1, { detection: false, rotateToken: false, alOrigenPublico: true });

    const llamadas = escritos();
    // NVR cabecera + 3 equipos de la LAN; el PoE interno no existe en la LAN.
    expect(llamadas.map((c) => c.ip).sort()).toEqual(
      ['192.168.9.163', '192.168.9.173', '192.168.9.179', '192.168.9.34'].sort(),
    );
    for (const c of llamadas) {
      expect(c.url).toBe(`https://api.nexara.com.mx/api/integra/hik/1/${TOKEN}`);
    }
    expect(prisma.integraSite.update).not.toHaveBeenCalled();
    expect(r.token).toBeNull();
    expect(r.ok).toBe(4);
    expect(r.total).toBe(5);
    expect(r.devices.find((d) => d.ip === '192.168.254.2')?.push).toBe('skip-plugplay');
  });

  it('(a) respeta PUBLIC_API_URL, con y sin barra final', async () => {
    for (const valor of ['https://otro.nexara.com.mx', 'https://otro.nexara.com.mx/']) {
      process.env.PUBLIC_API_URL = valor;
      leer.mockReset();
      escribir.mockReset().mockResolvedValue(undefined);
      conUrlViva();
      await montar().servicio.wireDevices(2, 1, { rotateToken: false, alOrigenPublico: true });
      expect(escritos().every((c) => c.url === `https://otro.nexara.com.mx/api/integra/hik/1/${TOKEN}`)).toBe(true);
    }
  });

  it('SIN alOrigenPublico el cableado sin rotar sigue escribiendo la URL viva tal cual (wire-parking-nvr no cambia)', async () => {
    conUrlViva();
    const { servicio, prisma } = montar();

    await servicio.wireDevices(2, 1, { detection: false, rotateToken: false });

    expect(escritos().every((c) => c.url === VIVA)).toBe(true);
    expect(prisma.integraSite.update).not.toHaveBeenCalled();
  });

  it('(b) la rotación por omisión emite el token con publicBase(): api. por omisión y PUBLIC_API_URL si está puesta', async () => {
    const sinVariable = await montar().servicio.issueToken(1);
    expect(sinVariable.url).toBe(`https://api.nexara.com.mx/api/integra/hik/1/${sinVariable.token}`);
    expect(publicBase()).toBe('https://api.nexara.com.mx');

    process.env.PUBLIC_API_URL = 'https://otro.nexara.com.mx/';
    const conBarra = await montar().servicio.issueToken(1);
    expect(conBarra.url).toBe(`https://otro.nexara.com.mx/api/integra/hik/1/${conBarra.token}`);

    process.env.PUBLIC_API_URL = 'https://otro.nexara.com.mx';
    const sinBarra = await montar().servicio.issueToken(1);
    expect(sinBarra.url).toBe(`https://otro.nexara.com.mx/api/integra/hik/1/${sinBarra.token}`);
  });

  it('(b) wireDevices por omisión rota: guarda el hash, escribe la URL nueva y no lee los equipos', async () => {
    const { servicio, prisma } = montar();
    const r = await servicio.wireDevices(2, 1, { detection: false });

    expect(prisma.integraSite.update).toHaveBeenCalledTimes(1);
    expect(r.token).toMatch(/^[0-9a-f]{24}$/);
    expect(escritos().every((c) => c.url === `https://api.nexara.com.mx/api/integra/hik/1/${r.token}`)).toBe(true);
    expect(leer).not.toHaveBeenCalled();
  });

  it('alOrigenPublico se ignora si se pide rotar: la URL nueva ya sale con publicBase()', async () => {
    const { servicio, prisma } = montar();
    const r = await servicio.wireDevices(2, 1, { alOrigenPublico: true });
    expect(prisma.integraSite.update).toHaveBeenCalledTimes(1);
    expect(r.token).not.toBeNull();
    expect(leer).not.toHaveBeenCalled();
  });

  it('(c) un equipo que falla trae su mensaje, los demás quedan ok y ok/total cuentan bien', async () => {
    conUrlViva();
    escribir.mockImplementation(async (c: Cliente) => {
      if (c.ip === '192.168.9.173') throw new Error('timeout del equipo');
    });
    const { servicio } = montar();

    const r = await servicio.wireDevices(2, 1, { rotateToken: false, alOrigenPublico: true });

    expect(r.devices.find((d) => d.ip === '192.168.9.173')?.push).toBe('timeout del equipo');
    expect(r.devices.filter((d) => d.push === 'ok').map((d) => d.ip).sort()).toEqual(
      ['192.168.9.163', '192.168.9.179', '192.168.9.34'].sort(),
    );
    expect(r.ok).toBe(3);
    expect(r.total).toBe(5);
    // Un fallo que no es de credenciales no detiene a los demás.
    expect(escribir).toHaveBeenCalledTimes(4);
  });

  it('(d) las IPs 192.168.254.x se saltan y no se les escribe', async () => {
    conUrlViva();
    const { servicio } = montar();
    const r = await servicio.wireDevices(2, 1, { rotateToken: false, alOrigenPublico: true });
    expect(r.devices.filter((d) => d.push === 'skip-plugplay').map((d) => d.ip)).toEqual(['192.168.254.2']);
    expect(escritos().some((c) => c.ip.startsWith('192.168.254.'))).toBe(false);
  });

  it('(e) sin URL viva y sin alOrigenPublico emite un token nuevo, como siempre', async () => {
    leer.mockResolvedValue([]);
    const { servicio, prisma } = montar();
    const r = await servicio.wireDevices(2, 1, { rotateToken: false });
    expect(prisma.integraSite.update).toHaveBeenCalledTimes(1);
    expect(r.token).toMatch(/^[0-9a-f]{24}$/);
  });

  it('(e) sin URL viva y con alOrigenPublico NO rota el token: se detiene con error y no escribe nada', async () => {
    leer.mockResolvedValue([]);
    const { servicio, prisma } = montar();

    await expect(
      servicio.wireDevices(2, 1, { rotateToken: false, alOrigenPublico: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.integraSite.update).not.toHaveBeenCalled();
    expect(escribir).not.toHaveBeenCalled();
  });

  it('con PUBLIC_API_URL ilegible y alOrigenPublico no toca ni lee ningún equipo', async () => {
    process.env.PUBLIC_API_URL = 'esto no es una url';
    const { servicio, prisma } = montar();

    await expect(
      servicio.wireDevices(2, 1, { rotateToken: false, alOrigenPublico: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(leer).not.toHaveBeenCalled();
    expect(escribir).not.toHaveBeenCalled();
    expect(prisma.integraSite.update).not.toHaveBeenCalled();
  });

  it('al primer rechazo de credenciales deja de tocar equipos y marca los demás como omitidos', async () => {
    conUrlViva();
    escribir.mockImplementation(async (c: Cliente) => {
      if (c.ip === '192.168.9.163') throw new IsapiAuthRejectedError('http://192.168.9.163', 'admin');
    });
    const { servicio } = montar();

    const r = await servicio.wireDevices(2, 1, { rotateToken: false, alOrigenPublico: true });

    const intentadas = escritos().map((c) => c.ip);
    const iTerminal = intentadas.indexOf('192.168.9.163');
    expect(iTerminal).toBe(intentadas.length - 1); // el último en recibir un intento
    const rechazado = r.devices.find((d) => d.ip === '192.168.9.163')!;
    expect(rechazado.push).toMatch(/Credenciales rechazadas/);
    const omitidos = r.devices.filter((d) => d.push.startsWith('omitido'));
    expect(omitidos.length + intentadas.length).toBe(r.devices.length);
    expect(omitidos.length).toBeGreaterThan(0);
    expect(r.ok).toBe(intentadas.length - 1);
  });

  it('sin alOrigenPublico un rechazo NO detiene el recorrido (comportamiento de siempre)', async () => {
    conUrlViva();
    escribir.mockImplementation(async (c: Cliente) => {
      if (c.ip === '192.168.9.163') throw new IsapiAuthRejectedError('http://192.168.9.163', 'admin');
    });
    const { servicio } = montar();

    const r = await servicio.wireDevices(2, 1, { rotateToken: false });

    expect(escribir).toHaveBeenCalledTimes(4);
    expect(r.devices.some((d) => d.push.startsWith('omitido'))).toBe(false);
  });

  it('soloIps limita la pasada a esos equipos', async () => {
    conUrlViva();
    const { servicio } = montar();
    const r = await servicio.wireDevices(2, 1, {
      rotateToken: false,
      alOrigenPublico: true,
      soloIps: ['192.168.9.163'],
    });
    expect(escritos().map((c) => c.ip)).toEqual(['192.168.9.163']);
    expect(r.total).toBe(1);
    expect(r.ok).toBe(1);
  });

  it('una lista de soloIps VACÍA no escribe en ningún equipo (no es «todos»)', async () => {
    conUrlViva();
    const { servicio } = montar();
    const r = await servicio.wireDevices(2, 1, { rotateToken: false, alOrigenPublico: true, soloIps: [] });
    expect(escritos()).toEqual([]);
    expect(r.total).toBe(0);
  });

  it('la cabecera NVR no pide imágenes y las cámaras sí: el reapuntado conserva eso', async () => {
    conUrlViva();
    const { servicio } = montar();
    await servicio.wireDevices(2, 1, { rotateToken: false, alOrigenPublico: true });
    const por = Object.fromEntries(escritos().map((c) => [c.ip, c.withImages]));
    expect(por['192.168.9.34']).toBe(false);
    expect(por['192.168.9.163']).toBe(false);
    expect(por['192.168.9.173']).toBe(true);
  });

  it('el resultado de wireDevices trae la URL con el token: quien lo imprima tiene que tapar `url`', async () => {
    // Fija el hecho que obliga al script a imprimir solo `devices`.
    conUrlViva();
    const r = await montar().servicio.wireDevices(2, 1, { rotateToken: false, alOrigenPublico: true });
    expect(r.url).toMatch(HEX_24);
    expect(JSON.stringify(r.devices)).not.toMatch(HEX_24);
  });
});

describe('equiposParaAviso y equiposDeAviso', () => {
  beforeEach(() => {
    leer.mockReset();
    escribir.mockReset();
  });

  it('lista los mismos equipos que cablearía, marca el PoE y no escribe ni lee nada', async () => {
    const { servicio, prisma } = montar();
    const lista = await servicio.equiposParaAviso(2, 1);

    expect(lista.map((e) => e.ip)).toEqual(['192.168.9.34', '192.168.9.163', '192.168.9.173', '192.168.9.179', '192.168.254.2']);
    expect(lista.find((e) => e.ip === '192.168.254.2')?.plugAndPlay).toBe(true);
    expect(lista.find((e) => e.ip === '192.168.9.163')?.plugAndPlay).toBe(false);
    expect(escribir).not.toHaveBeenCalled();
    expect(leer).not.toHaveBeenCalled();
    expect(prisma.integraSite.update).not.toHaveBeenCalled();
  });

  it('un sitio que no es ISAPI no se lista', async () => {
    const prisma = { integraDevice: { findMany: jest.fn() } };
    const servicio = new IntegraPushService(
      prisma as never,
      { resolveClient: jest.fn().mockResolvedValue({ isapiForHost: null, host: 'x' }) } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(servicio.equiposParaAviso(2, 1)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.integraDevice.findMany).not.toHaveBeenCalled();
  });

  it('equiposDeAviso: la cabecera entra primero y el ACS manda sobre ENCODE en una IP repetida', () => {
    const m = equiposDeAviso('https://192.168.9.34:443', [
      { ip: '192.168.9.163', name: 'Cámara del terminal', kind: 'ENCODE' },
      { ip: '192.168.9.163', name: 'Acceso General', kind: 'ACS' },
      { ip: '192.168.9.163', name: 'Otra fila ENCODE', kind: 'ENCODE' },
      { ip: '192.168.9.34', name: 'Duplicada de la cabecera', kind: 'ENCODE' },
    ]);
    expect([...m.keys()]).toEqual(['192.168.9.34', '192.168.9.163']);
    expect(m.get('192.168.9.163')).toEqual({ name: 'Acceso General', kind: 'ACS' });
    // Una fila ENCODE de la IP de la cabecera no pisa el nombre «NVR cabecera».
    expect(m.get('192.168.9.34')?.name).toBe('NVR cabecera');
  });

  it('equiposDeAviso sin host de sitio no inventa cabecera', () => {
    expect([...equiposDeAviso('', [{ ip: '192.168.9.163', name: 'A', kind: 'ACS' }]).keys()]).toEqual(['192.168.9.163']);
  });
});
