/**
 * Contrato entre el interceptor de `Idempotency-Key` y las dos apps: ninguna respuesta que el interceptor pueda dar por
 * su cuenta debe ser un código que Android o iOS traten como definitivo, porque entonces sacarían de su cola (y
 * perderían) una mutación que el servidor no procesó. Es el riesgo que anotaron los revisores antes de pasar
 * `piloto.idempotencia` a `activo`: en `activo`, la misma clave con otro cuerpo daba 409, y una app descarta un 409.
 * Con las apps de hoy la checada NO llega con la misma clave y otro cuerpo (la clave nace al encolar, junto con
 * `"offline": true`; ver el último bloque), pero llegaría cuando las apps manden la clave desde el primer envío: por eso
 * la defensa del servidor es preventiva.
 *
 * Esta prueba LEE el código de las dos apps (no las compila): saca la lista de códigos definitivos y el tope de
 * intentos de `OfflineSyncCoordinator` de cada una, y de dónde sale la `Idempotency-Key`. Si una app cambia su lista, su
 * tope o el origen de la clave, esta prueba falla y obliga a revisar el interceptor y la guía. Si el repo se abre sin
 * las apps (por ejemplo, solo `apps/api`), las pruebas que las leen se saltan y se dice.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { CODIGOS_QUE_LAS_APPS_DESCARTAN, CODIGO_EN_CURSO, VIDA_EN_CURSO_SEG, esEstadoDeExito } from './idempotencia-reglas';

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

/** Todos los archivos con esa extensión bajo `dir`. */
function archivos(dir: string, extension: string): string[] {
  const salida: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) salida.push(...archivos(ruta, extension));
    else if (e.name.endsWith(extension)) salida.push(ruta);
  }
  return salida;
}

function leerApp(ruta: string, lista: RegExp, tope: RegExp): { definitivos: number[]; intentos: number } {
  const fuente = readFileSync(ruta, 'utf8');
  const l = lista.exec(fuente);
  const t = tope.exec(fuente);
  if (!l || !t) throw new Error(`No se pudo leer la lista de códigos o el tope de intentos en ${ruta}: ¿cambió su forma?`);
  return { definitivos: numeros(l[1]!), intentos: Number(t[1]) };
}

const android = () => leerApp(ANDROID, /PERMANENT_CLIENT\s*=\s*setOf\(([^)]*)\)/, /MAX_ATTEMPTS\s*=\s*(\d+)/);
const ios = () => leerApp(IOS, /permanentClient\s*:\s*Set<Int>\s*=\s*\[([^\]]*)\]/, /maxAttempts\s*=\s*(\d+)/);

describe('lo que las apps descartan (leído de su código)', () => {
  itConApps('Android e iOS no descartan nada que esta lista no conozca (si crece la lista de una app, hay que revisar el interceptor)', () => {
    for (const app of [android(), ios()]) {
      expect(app.definitivos.length).toBeGreaterThan(0);
      for (const codigo of app.definitivos) expect(CODIGOS_QUE_LAS_APPS_DESCARTAN).toContain(codigo);
    }
  });

  itConApps('el 409 y el resto de los códigos definitivos siguen siendo definitivos en las dos apps (por eso el interceptor ya no los usa)', () => {
    // Si una app dejara de descartar el 409, la lista de arriba lo seguiría tratando como peligroso: más seguro, no menos.
    for (const app of [android(), ios()]) expect(app.definitivos).toContain(409);
  });

  itConApps('el 425 «sigue en curso» no es definitivo en ninguna app: se reintenta', () => {
    expect(android().definitivos).not.toContain(CODIGO_EN_CURSO);
    expect(ios().definitivos).not.toContain(CODIGO_EN_CURSO);
  });

  itConApps('los intentos de las apps alcanzan: el último llega cuando una clave «en curso» ya venció, así que un 425 no agota la cola', () => {
    // Mismo cálculo que las dos apps: tras el intento n esperan min(300, 2^n) s; el intento MAX es el último y, si falla, descarta.
    for (const app of [android(), ios()]) {
      let esperaAcumulada = 0;
      for (let n = 1; n < app.intentos; n += 1) esperaAcumulada += Math.min(300, 2 ** Math.min(n, 8));
      expect(esperaAcumulada).toBeGreaterThan(VIDA_EN_CURSO_SEG);
    }
  });
});

describe('la premisa de la guía: de dónde sale la Idempotency-Key de una checada (leído del código de las apps)', () => {
  const AVISO =
    'Cambió el origen de la Idempotency-Key en las apps. Si ya la mandan desde el primer envío, una checada en línea y su reenvío ' +
    'encolado (con `offline: true`) comparten clave con cuerpos distintos: el interceptor ya no da 409 (corre y cuenta), pero hay que ' +
    'decidir si se activa `idempotencia_checada` o se excluye `offline` de la huella, actualizar docs/PILOTO.md (7.6) y esta prueba.';

  const comprobar = (real: unknown, esperado: unknown): void => {
    if (JSON.stringify(real) !== JSON.stringify(esperado)) {
      throw new Error(`${AVISO}\nSe esperaba ${JSON.stringify(esperado)} y se encontró ${JSON.stringify(real)}.`);
    }
  };

  itConApps('Android: la clave se inventa al encolar, en el mismo paso que `markOffline`; solo las notas la mandan desde el primer envío', () => {
    const cola = leer(ANDROID_COLA);
    expect(cola).toContain('OfflineQueueBody.markOffline(');
    expect(cola).toMatch(/idempotencyKey\s*=\s*claveDeIdempotencia\(request\.header\("Idempotency-Key"\)\)/);
    const fuentes = archivos(ANDROID_MAIN, '.kt').map((ruta) => ({ nombre: basename(ruta), texto: leer(ruta) }));
    // Quién declara la cabecera en una llamada de Retrofit (primer envío) y quién la pone en una petición armada a mano.
    const declaran = fuentes.filter((f) => /@Header\(\s*"Idempotency-Key"\s*\)/.test(f.texto)).map((f) => f.nombre);
    const ponen = fuentes.filter((f) => /\.(?:add)?[Hh]eader\(\s*"Idempotency-Key"\s*,/.test(f.texto)).map((f) => f.nombre);
    comprobar({ declaran, ponen }, { declaran: ['ExpedienteApi.kt'], ponen: ['OfflineSyncCoordinator.kt'] });
  });

  itConApps('iOS: la cola guarda el cuerpo tal cual y la clave solo viene de quien la manda (las notas); ninguna otra pantalla la manda', () => {
    const api = leer(IOS_API);
    expect(api).toMatch(/idempotencyKey:\s*Self\.claveDeIdempotencia\(req\.value\(forHTTPHeaderField:\s*Self\.cabeceraDeIdempotencia\)\)/);
    // `enqueueOffline` no reescribe el cuerpo (no hay equivalente de `markOffline`): guarda el que ya salió.
    expect(api).not.toMatch(/markOffline/);
    const conClave = archivos(IOS_RAIZ, '.swift')
      .filter((ruta) => /\bidempotencyKey\s*:/.test(leer(ruta)))
      .map((ruta) => basename(ruta))
      .sort();
    comprobar(conClave, ['ApiClient.swift', 'ExpedienteRepository.swift', 'OfflineMutationQueue.swift']);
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
