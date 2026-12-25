/**
 * Contrato entre el interceptor de `Idempotency-Key` y las dos apps, leído de su código (no se compilan):
 *   - ninguna respuesta propia del interceptor puede ser un código que una app trate como definitivo: dejaría de reenviar
 *     algo que el servidor no procesó (lo enseña como «no se pudo enviar»);
 *   - la clave sale desde el primer envío con el prefijo que el servidor reconoce (25-12-2026), así que un envío repetido
 *     tras un corte recibe lo ya guardado.
 * Si una app cambia su lista o de dónde sale la clave, esta prueba falla y obliga a revisar el interceptor y docs/PILOTO.md
 * (7.6). Sin las apps en el repo, se saltan las que las leen.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PREFIJO_PRIMER_ENVIO } from './clave-idempotencia';
import { CODIGOS_QUE_LAS_APPS_DESCARTAN, CODIGO_EN_CURSO, esEstadoDeExito } from './idempotencia-reglas';

const RAIZ = resolve(__dirname, '../../../../..');
const ANDROID_MAIN = resolve(RAIZ, 'apps/mobile-native/android/app/src/main/java');
const ANDROID_OFFLINE = resolve(ANDROID_MAIN, 'mx/nexara/mobile/nativeapp/data/offline');
const ANDROID = resolve(ANDROID_OFFLINE, 'OfflineSyncCoordinator.kt');
const ANDROID_COLA = resolve(ANDROID_OFFLINE, 'OfflineHttpInterceptor.kt');
const IOS_RAIZ = resolve(RAIZ, 'apps/mobile-native/ios/NexaraApp');
const IOS = resolve(IOS_RAIZ, 'Offline/OfflineSyncCoordinator.swift');
const IOS_API = resolve(IOS_RAIZ, 'Data/ApiClient.swift');

const hayApps = existsSync(ANDROID) && existsSync(IOS);
if (!hayApps) console.warn('respuestas-seguras-para-apps: no están los archivos de las apps; se saltan las pruebas que los leen.');
const itConApps = hayApps ? it : it.skip;

const numeros = (texto: string): number[] => (texto.match(/\d+/g) ?? []).map(Number);

function leer(ruta: string): string {
  if (!existsSync(ruta)) throw new Error(`No se encontró ${ruta}: ¿se movió o cambió de nombre? Hay que actualizar esta prueba.`);
  return readFileSync(ruta, 'utf8');
}

function definitivos(ruta: string, lista: RegExp): number[] {
  const l = lista.exec(readFileSync(ruta, 'utf8'));
  if (!l) throw new Error(`No se pudo leer la lista de códigos en ${ruta}: ¿cambió su forma?`);
  return numeros(l[1]!);
}

const android = () => definitivos(ANDROID, /PERMANENT_CLIENT\s*=\s*setOf\(([^)]*)\)/);
const ios = () => definitivos(IOS, /permanentClient\s*:\s*Set<Int>\s*=\s*\[([^\]]*)\]/);

describe('lo que las apps dejan de reintentar (leído de su código)', () => {
  itConApps('Android e iOS no descartan nada que esta lista no conozca (si crece la lista de una app, hay que revisar el interceptor)', () => {
    for (const app of [android(), ios()]) {
      expect(app.length).toBeGreaterThan(0);
      for (const codigo of app) expect(CODIGOS_QUE_LAS_APPS_DESCARTAN).toContain(codigo);
    }
  });

  itConApps('el 409 y el resto de los códigos definitivos siguen siendo definitivos en las dos apps (por eso el interceptor ya no los usa)', () => {
    // Si una app dejara de descartar el 409, la lista de arriba lo seguiría tratando como peligroso: más seguro, no menos.
    for (const app of [android(), ios()]) expect(app).toContain(409);
  });

  itConApps('el 425 «sigue en curso» no es definitivo en ninguna app: se reintenta', () => {
    expect(android()).not.toContain(CODIGO_EN_CURSO);
    expect(ios()).not.toContain(CODIGO_EN_CURSO);
  });

  itConApps('lo que falla por algo pasajero nunca se da por perdido: ninguna app tiene un tope de intentos', () => {
    for (const ruta of [ANDROID, IOS]) expect(leer(ruta)).not.toMatch(/max_?attempts/i);
  });
});

describe('de dónde sale la Idempotency-Key (leído del código de las apps)', () => {
  itConApps('las dos apps la mandan desde el primer envío, con el prefijo que el servidor reconoce', () => {
    const claves = [resolve(ANDROID_OFFLINE, 'ClavesDeEnvio.kt'), resolve(IOS_RAIZ, 'Offline/ClavesDeEnvio.swift')].map(leer);
    for (const fuente of claves) expect(/prefijo\s*=\s*"([^"]+)"/i.exec(fuente)?.[1]).toBe(PREFIJO_PRIMER_ENVIO);
  });

  itConApps('Android: la clave se pone antes de la cola, y lo encolado conserva la del primer intento', () => {
    const cliente = leer(resolve(ANDROID_MAIN, 'mx/nexara/mobile/nativeapp/data/api/ApiClient.kt'));
    expect(cliente.indexOf('addInterceptor(envioUnico)')).toBeGreaterThan(0);
    expect(cliente.indexOf('addInterceptor(envioUnico)')).toBeLessThan(cliente.indexOf('NexaraOffline.httpInterceptor()'));
    // La cola agrega `offline: true` al cuerpo: `huellaDePeticion` no lo cuenta.
    expect(leer(ANDROID_COLA)).toMatch(/idempotencyKey\s*=\s*claveDeIdempotencia\(request\.header\("Idempotency-Key"\)\)/);
  });

  itConApps('iOS: la cola guarda la clave con la que salió el primer intento', () => {
    expect(leer(IOS_API)).toMatch(/idempotencyKey:\s*Self\.claveDeIdempotencia\(req\.value\(forHTTPHeaderField:\s*Self\.cabeceraDeIdempotencia\)\)/);
  });
});

describe('lo que contesta el propio interceptor (no depende de las apps)', () => {
  it('el código de «sigue en curso» no está en la lista de los que las apps descartan', () => {
    expect(CODIGOS_QUE_LAS_APPS_DESCARTAN).not.toContain(CODIGO_EN_CURSO);
    expect(CODIGO_EN_CURSO).toBe(425);
  });

  it('solo un 2xx se contesta desde lo guardado', () => {
    for (const ok of [200, 201, 202, 204, 299]) expect(esEstadoDeExito(ok)).toBe(true);
    for (const mal of [0, 100, 199, 300, 304, 400, 409, 425, 500, NaN, '201', null, undefined, 201.5]) expect(esEstadoDeExito(mal)).toBe(false);
  });
});
