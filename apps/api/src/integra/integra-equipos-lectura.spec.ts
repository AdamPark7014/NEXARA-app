import { readFileSync } from 'node:fs';
import path from 'node:path';
import { IsapiAuthRejectedError } from '../hikvision-isapi/isapi.client';
import { parseXml } from '../hikvision-isapi/xml';
import {
  clasificarHost,
  esIpDeLan,
  hostDeBase,
  leerEquipos,
  ranurasDeAviso,
  salidaSegura,
} from './integra-equipos-lectura';

/**
 * Lo que leen los scripts de operación de los equipos. Lo que se fija aquí:
 * una sola petición por equipo, alto al primer 401, y que NADA de lo impreso
 * lleve el token de empuje.
 */

const TOKEN = '0123456789abcdef01234567';
const HEX_24 = /[0-9a-f]{24}/i;

/** Respuesta de `GET /ISAPI/Event/notification/httpHosts`: una ranura viva y una vacía. */
const XML_HOSTS = `<?xml version="1.0" encoding="UTF-8"?>
<HttpHostNotificationList version="2.0" xmlns="http://www.isapi.org/ver20/XMLSchema">
<HttpHostNotification>
<id>1</id>
<url>/api/integra/hik/1/${TOKEN}</url>
<protocolType>HTTPS</protocolType>
<parameterFormatType>JSON</parameterFormatType>
<addressingFormatType>hostname</addressingFormatType>
<hostName>integra.nexara.com.mx</hostName>
<portNo>443</portNo>
<httpAuthenticationMethod>none</httpAuthenticationMethod>
<httpBroken>true</httpBroken>
</HttpHostNotification>
<HttpHostNotification>
<id>2</id>
<url>/</url>
<protocolType>HTTP</protocolType>
<addressingFormatType>ipaddress</addressingFormatType>
<ipAddress>0.0.0.0</ipAddress>
<portNo>0</portNo>
</HttpHostNotification>
</HttpHostNotificationList>`;

describe('ranurasDeAviso', () => {
  it('lee host, puerto, protocolo y si el equipo dio el host por caído, con la ruta tapada', () => {
    const [viva, vacia] = ranurasDeAviso(parseXml(XML_HOSTS));
    expect(viva).toEqual({
      ranura: 1,
      vacia: false,
      hostName: 'integra.nexara.com.mx',
      direccionamiento: 'hostname',
      protocolo: 'https',
      puerto: 443,
      ruta: '/api/integra/hik/1/***',
      hostCaido: true,
      formato: 'JSON',
    });
    expect(vacia.ranura).toBe(2);
    expect(vacia.vacia).toBe(true);
    expect(vacia.hostCaido).toBeNull();
    expect(JSON.stringify([viva, vacia])).not.toMatch(HEX_24);
  });

  it('una ranura sola, sin envoltura de lista, también se lee', () => {
    const xml = parseXml(`<HttpHostNotification><id>1</id><url>/api/integra/hik/1/${TOKEN}</url>
      <protocolType>HTTP</protocolType><addressingFormatType>ipaddress</addressingFormatType>
      <ipAddress>5.78.215.109</ipAddress><portNo>80</portNo></HttpHostNotification>`);
    const [r] = ranurasDeAviso(xml);
    expect(r.hostName).toBe('5.78.215.109');
    expect(r.protocolo).toBe('http');
    expect(r.puerto).toBe(80);
    expect(r.ruta).toBe('/api/integra/hik/1/***');
  });

  it('una respuesta vacía o rara devuelve lista vacía y no lanza', () => {
    expect(ranurasDeAviso(null)).toEqual([]);
    expect(ranurasDeAviso(undefined)).toEqual([]);
    expect(ranurasDeAviso('texto')).toEqual([]);
    expect(ranurasDeAviso({})).toEqual([]);
    expect(ranurasDeAviso(parseXml('<HttpHostNotificationList/>'))).toEqual([]);
  });
});

describe('clasificarHost y hostDeBase', () => {
  it('distingue el destino, el nombre viejo, una IP y otro nombre', () => {
    const destino = 'api.nexara.com.mx';
    expect(clasificarHost('API.nexara.com.mx', destino)).toBe('destino');
    expect(clasificarHost('integra.nexara.com.mx', destino)).toBe('integra');
    expect(clasificarHost('5.78.215.109', destino)).toBe('ip');
    expect(clasificarHost('otro.ejemplo.com', destino)).toBe('otro');
    expect(clasificarHost(null, destino)).toBe('sin-host');
    expect(clasificarHost('', destino)).toBe('sin-host');
  });

  it('sin destino legible nada cuenta como "ya en destino"', () => {
    expect(clasificarHost('api.nexara.com.mx', null)).toBe('otro');
  });

  it('hostDeBase saca el nombre de una base y devuelve null si no se lee', () => {
    expect(hostDeBase('https://api.nexara.com.mx')).toBe('api.nexara.com.mx');
    expect(hostDeBase('https://api.nexara.com.mx:8443/')).toBe('api.nexara.com.mx');
    expect(hostDeBase('no es url')).toBeNull();
    expect(hostDeBase('')).toBeNull();
  });
});

describe('esIpDeLan', () => {
  it('acepta las IPs privadas de la LAN de los equipos', () => {
    expect(esIpDeLan('192.168.9.34')).toBe(true);
    expect(esIpDeLan('192.168.9.163')).toBe(true);
    expect(esIpDeLan('10.0.5.7')).toBe(true);
    expect(esIpDeLan('172.16.0.1')).toBe(true);
    expect(esIpDeLan('172.31.255.1')).toBe(true);
  });

  it('rechaza lo que no es de la LAN: ahí no se mandan las credenciales del sitio', () => {
    expect(esIpDeLan('5.78.215.109')).toBe(false);
    expect(esIpDeLan('187.191.42.145')).toBe(false);
    expect(esIpDeLan('172.32.0.1')).toBe(false);
    expect(esIpDeLan('integra.nexara.com.mx')).toBe(false);
    expect(esIpDeLan('192.168.9.300')).toBe(false);
    expect(esIpDeLan('192.168.9')).toBe(false);
    expect(esIpDeLan('')).toBe(false);
  });

  it('el PoE interno del grabador (192.168.254.x) no existe en la LAN', () => {
    expect(esIpDeLan('192.168.254.2')).toBe(false);
  });
});

describe('leerEquipos', () => {
  const sinPausa = jest.fn().mockResolvedValue(undefined);
  const base = {
    destino: 'api.nexara.com.mx',
    esRechazoDeCredenciales: (e: unknown) => e instanceof IsapiAuthRejectedError,
    dormir: sinPausa,
  };

  beforeEach(() => sinPausa.mockClear());

  it('hace UNA petición por equipo, sin repetir IPs, y marca qué cambiaría', async () => {
    const leer = jest.fn().mockResolvedValue(parseXml(XML_HOSTS));
    const r = await leerEquipos({ ...base, ips: ['192.168.9.34', '192.168.9.163', '192.168.9.34'], leer });

    expect(leer).toHaveBeenCalledTimes(2);
    expect(leer.mock.calls.map((c) => c[0])).toEqual(['192.168.9.34', '192.168.9.163']);
    expect(r.detenidoEn).toBeNull();
    expect(r.sinLeer).toEqual([]);
    const [viva, vacia] = r.equipos[0].ranuras;
    expect(viva.apuntaA).toBe('integra');
    expect(viva.cambiaria).toBe(true);
    expect(vacia.cambiaria).toBe(false);
  });

  it('una ranura que ya apunta al destino no cambiaría', async () => {
    const xml = parseXml(XML_HOSTS.replace('integra.nexara.com.mx', 'api.nexara.com.mx'));
    const r = await leerEquipos({ ...base, ips: ['192.168.9.163'], leer: jest.fn().mockResolvedValue(xml) });
    expect(r.equipos[0].ranuras[0].apuntaA).toBe('destino');
    expect(r.equipos[0].ranuras[0].cambiaria).toBe(false);
  });

  it('espera entre un equipo y el siguiente, pero no antes del primero', async () => {
    const leer = jest.fn().mockResolvedValue(parseXml(XML_HOSTS));
    await leerEquipos({ ...base, ips: ['192.168.9.34', '192.168.9.163', '192.168.9.173'], leer });
    expect(sinPausa).toHaveBeenCalledTimes(2);
    expect(sinPausa).toHaveBeenCalledWith(2_000);
  });

  it('al primer 401 se DETIENE: no lee a los demás y no reintenta', async () => {
    const leer = jest
      .fn()
      .mockResolvedValueOnce(parseXml(XML_HOSTS))
      .mockRejectedValueOnce(new IsapiAuthRejectedError('http://192.168.9.163', 'admin'))
      .mockResolvedValue(parseXml(XML_HOSTS));
    const r = await leerEquipos({ ...base, ips: ['192.168.9.34', '192.168.9.163', '192.168.9.173'], leer });

    expect(leer).toHaveBeenCalledTimes(2);
    expect(r.detenidoEn).toBe('192.168.9.163');
    expect(r.sinLeer).toEqual(['192.168.9.173']);
    expect(r.equipos[1].credencialesRechazadas).toBe(true);
    expect(r.equipos[1].error).toMatch(/Credenciales rechazadas/);
  });

  it('un fallo de red de un equipo se anota y se sigue con el siguiente, sin reintentar', async () => {
    const leer = jest
      .fn()
      .mockRejectedValueOnce(new Error('timeout'))
      .mockResolvedValueOnce(parseXml(XML_HOSTS));
    const r = await leerEquipos({ ...base, ips: ['192.168.9.161', '192.168.9.163'], leer });

    expect(leer).toHaveBeenCalledTimes(2);
    expect(r.equipos[0].error).toBe('timeout');
    expect(r.equipos[0].credencialesRechazadas).toBe(false);
    expect(r.equipos[1].error).toBeNull();
    expect(r.detenidoEn).toBeNull();
  });

  it('ni el resultado ni un mensaje de error llevan el token', async () => {
    const leer = jest
      .fn()
      .mockResolvedValueOnce(parseXml(XML_HOSTS))
      .mockRejectedValueOnce(new Error(`fallo en https://x/api/integra/hik/1/${TOKEN} y ${TOKEN}`));
    const r = await leerEquipos({ ...base, ips: ['192.168.9.34', '192.168.9.163'], leer });

    expect(JSON.stringify(r)).not.toMatch(HEX_24);
    expect(r.equipos[1].error).toBe('fallo en https://x/api/integra/hik/1/*** y ***');
  });
});

describe('scripts de operación de equipos', () => {
  const leerScript = (nombre: string) =>
    readFileSync(path.resolve(__dirname, '../../scripts', nombre), 'utf8');
  const leerEquiposCjs = leerScript('integra-leer-equipos.cjs');
  const recablearCjs = leerScript('integra-recablear-equipos.cjs');
  /** El código sin los comentarios: lo que dice una nota no es lo que hace el script. */
  const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('el de lectura no escribe en ningún equipo ni en la base', () => {
    const codigo = sinComentarios(leerEquiposCjs);
    for (const prohibido of [/\.put\(/, /\.post\(/, /setHttpNotificationHost/, /clearHttpNotificationHost/, /wireDevices/, /unwireDevices/, /issueToken/, /\.update\(/, /\.create\(/, /\.delete/]) {
      expect(codigo).not.toMatch(prohibido);
    }
    expect(codigo).toMatch(/\.get\('\/ISAPI\/Event\/notification\/httpHosts'\)/);
  });

  it('ninguno imprime el resultado entero ni la URL: `wireDevices` devuelve el token en `url`', () => {
    for (const s of [leerEquiposCjs, recablearCjs]) {
      const codigo = sinComentarios(s);
      expect(codigo).not.toMatch(/JSON\.stringify\(result/);
      expect(codigo).not.toMatch(/\bresult\.(url|token)\b/);
      expect(codigo).not.toMatch(/console\.log\(\s*result\b/);
      expect(codigo).toMatch(/salidaSegura\(/);
    }
  });

  it('el de reapuntado escribe solo si se piden las dos banderas, sin rotar y hacia el origen público', () => {
    const codigo = sinComentarios(recablearCjs);
    expect(codigo).toMatch(/opts\.escribir && !opts\.okDeAdam/);
    expect(codigo).toMatch(/rotateToken: false/);
    expect(codigo).toMatch(/alOrigenPublico: true/);
    expect(codigo).not.toMatch(/rotateToken: true/);
    // `wireDevices` se llama una sola vez y después de comprobar `opts.escribir`.
    expect(codigo.match(/wireDevices\(/g)).toHaveLength(1);
    expect(codigo.indexOf('if (!opts.escribir)')).toBeLessThan(codigo.indexOf('wireDevices('));
  });

  it('el destino de los avisos no viene de ningún argumento del script', () => {
    const codigo = sinComentarios(recablearCjs);
    expect(codigo).not.toMatch(/--(base|destino|host|url)=/);
    expect(codigo).toMatch(/publicBase\(\)/);
  });
});

describe('salidaSegura', () => {
  it('tapa un token aunque se haya colado en un campo cualquiera', () => {
    const out = salidaSegura({ ok: 1, url: `https://a/api/integra/hik/1/${TOKEN}`, suelto: TOKEN });
    expect(out).not.toMatch(HEX_24);
    expect(out).toContain('/api/integra/hik/1/***');
  });

  it('no lanza con valores que JSON no puede escribir', () => {
    expect(salidaSegura(undefined)).toBe('');
    expect(salidaSegura(null)).toBe('null');
  });
});
