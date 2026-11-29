/**
 * Reapunta los equipos de Integra al origen público de la API (`api.nexara.com.mx`)
 * CONSERVANDO el token de cada URL. Quita la dependencia de `integra.nexara.com.mx`,
 * que ya no resuelve en el DNS desde el 14-11.
 *
 * ESCRIBE EN LOS EQUIPOS FÍSICOS (hasta 16) cuando se le pide. NO SE CORRE sin:
 *   1) el OK expreso de Adam, y
 *   2) alguien presente en la oficina por si un equipo se queda raro.
 * No lo lanza ninguna tarea ni ningún despliegue.
 *
 * POR OMISIÓN NO ESCRIBE: es una simulación de solo lectura que lee, de cada
 * equipo, a dónde avisa hoy y dice cuáles cambiarían. Para escribir hacen falta
 * las dos banderas juntas: `--escribir --ok-de-adam`. (`--solo-leer` es el modo
 * por omisión dicho en voz alta; con `--escribir` a la vez el script se niega.)
 *
 * Cómo protege lo que toca (reglas en `integra-push.service.ts` / `wireDevices`
 * y en `integra-equipos-lectura.ts`, ambas con pruebas):
 *  - NO rota el token (`rotateToken: false`): un equipo que no se mueva queda
 *    como hoy, callado, sin empeorar nada. Si ningún equipo tiene una URL viva
 *    se detiene en vez de emitir un token nuevo.
 *  - El destino sale solo de `PUBLIC_API_URL` (o `https://api.nexara.com.mx`) y
 *    debe ser un `*.nexara.com.mx`: nunca de un argumento de este script.
 *  - Al primer rechazo de credenciales (401) deja de tocar equipos, porque a los
 *    5 se bloquea 30 min.
 *  - Es idempotente: se puede repetir para los que fallen (192.168.9.161 tiene
 *    red inestable por el túnel). Se salta 192.168.254.x (PoE interno).
 *  - IMPRIME SOLO ip, nombre, tipo y resultado por equipo. NUNCA la URL ni el
 *    token (a diferencia de `wire-parking-nvr.cjs`, que vuelca todo el resultado).
 *
 * Orden de operación (plan integra-eventos 4): cambio 3 de Traefik copiado al
 * servidor -> `integra-leer-equipos.cjs` -> comprobar `PUBLIC_API_URL` -> este
 * script en simulación -> UN equipo (`--ip=`) -> ver filas nuevas -> los demás.
 * Dejar `integra.` en Traefik hasta confirmar que todos avisan.
 *
 * ── En el servidor, desprendido (el SSH se corta a los 2 min) ──────────────
 * La imagen no copia `apps/api/scripts/`: primero se copia el archivo al
 * contenedor y se corre desprendido con la API como directorio de trabajo.
 *
 *   docker cp apps/api/scripts/integra-recablear-equipos.cjs nexara-api:/tmp/integra-recablear-equipos.cjs
 *   # simulación (no escribe):
 *   docker exec -d -w /app/apps/api nexara-api sh -c 'node /tmp/integra-recablear-equipos.cjs > /tmp/recablear.log 2>&1'
 *   # un solo equipo, escribiendo (con OK de Adam y alguien presente):
 *   docker exec -d -w /app/apps/api nexara-api sh -c 'node /tmp/integra-recablear-equipos.cjs --ip=192.168.9.163 --escribir --ok-de-adam > /tmp/recablear.log 2>&1'
 *   docker exec nexara-api cat /tmp/recablear.log
 *
 * Comprobar que no quedó ningún token: `grep -E '[0-9a-f]{24}' /tmp/recablear.log` debe dar 0 líneas.
 *
 * Opciones:
 *   --ip=192.168.9.163   solo ese equipo (repetible); sin ella, todos los del sitio
 *   --company=2          empresa del sitio (defecto 2)
 *   --site=1             sitio (defecto 1)
 *   --escribir           escribe de verdad (exige --ok-de-adam)
 *   --ok-de-adam         confirma que Adam dio el OK y hay alguien en sitio
 *   --solo-leer          simulación, que ya es lo que pasa sin --escribir
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

function usage(code) {
  console.log(
    'Uso: node integra-recablear-equipos.cjs [--ip=IP]... [--company=2] [--site=1] [--solo-leer | --escribir --ok-de-adam]',
  );
  process.exit(code);
}

function parseArgs(argv) {
  const opts = { companyId: 2, siteId: 1, ips: [], escribir: false, okDeAdam: false, soloLeer: false };
  for (const arg of argv) {
    if (!arg) continue;
    if (arg.startsWith('--ip=')) opts.ips.push(arg.slice('--ip='.length).trim());
    else if (arg.startsWith('--company=')) opts.companyId = Number(arg.slice('--company='.length));
    else if (arg.startsWith('--site=')) opts.siteId = Number(arg.slice('--site='.length));
    else if (arg === '--escribir') opts.escribir = true;
    else if (arg === '--ok-de-adam') opts.okDeAdam = true;
    else if (arg === '--solo-leer') opts.soloLeer = true;
    else if (arg === '--help' || arg === '-h') usage(0);
    else {
      console.error(`Opción desconocida: ${arg}`);
      usage(2);
    }
  }
  if (!Number.isInteger(opts.companyId) || opts.companyId <= 0) {
    console.error('--company debe ser un entero positivo');
    usage(2);
  }
  if (!Number.isInteger(opts.siteId) || opts.siteId <= 0) {
    console.error('--site debe ser un entero positivo');
    usage(2);
  }
  if (opts.escribir && opts.soloLeer) {
    console.error('--escribir y --solo-leer se contradicen: elige uno');
    usage(2);
  }
  if (opts.escribir && !opts.okDeAdam) {
    console.error(
      'Escribir en los equipos exige --ok-de-adam: el OK expreso de Adam y alguien presente en la oficina. No se escribió nada.',
    );
    process.exit(2);
  }
  return opts;
}

function findDist() {
  const marker = path.join('integra', 'integra-equipos-lectura.js');
  const here = __dirname && __dirname !== '.' ? __dirname : process.cwd();
  const candidates = [
    path.resolve(here, '..', 'dist'),
    path.resolve(process.cwd(), 'dist'),
    path.resolve(process.cwd(), 'apps', 'api', 'dist'),
    '/app/apps/api/dist',
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, marker))) return dir;
  }
  console.error(
    `No encuentro ${marker} en: ${candidates.join(', ')}.\n` +
      'Compila/despliega la API con integra-equipos-lectura antes de correr el script.',
  );
  process.exit(1);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const dist = findDist();
  // Sin precalentado de streams ni nada que arranque solo en este proceso.
  process.env.INTEGRA_WARMUP_ENABLED = '0';

  // Los paquetes se buscan desde la API compilada, no desde donde esté el script
  // (copiado a /tmp no vería los node_modules de la imagen).
  const desdeDist = createRequire(path.join(dist, 'app.module.js'));
  const { NestFactory } = desdeDist('@nestjs/core');
  const { AcsAvatarImportCliModule } = require(path.join(dist, 'integra', 'acs-avatar-import.cli-module'));
  const { IntegraSiteService } = require(path.join(dist, 'integra', 'integra-site.service'));
  const { IntegraPushService, publicBase } = require(path.join(dist, 'integra', 'integra-push.service'));
  const { IsapiAuthRejectedError } = require(path.join(dist, 'hikvision-isapi'));
  const lectura = require(path.join(dist, 'integra', 'integra-equipos-lectura'));
  if (
    typeof lectura.leerEquipos !== 'function' ||
    typeof lectura.salidaSegura !== 'function' ||
    typeof IntegraPushService.prototype.equiposParaAviso !== 'function'
  ) {
    console.error('La API desplegada no trae la lectura segura ni el reapuntado: no se corre sin ellos.');
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AcsAvatarImportCliModule, {
    logger: ['error', 'warn'],
  });
  const correr = async () => {
    let codigo = 0;
    const push = app.get(IntegraPushService);
    const resolved = await app.get(IntegraSiteService).resolveClient({
      companyId: opts.companyId,
      siteId: opts.siteId,
    });
    if (!resolved.isapiForHost) throw new Error('El sitio no es ISAPI: no hay equipos que reapuntar');

    const base = publicBase();
    const destino = lectura.hostDeBase(base);
    // El destino nunca viene de un argumento: solo de PUBLIC_API_URL o del valor por omisión.
    if (!destino || !/^[a-z0-9-]+\.nexara\.com\.mx$/i.test(destino)) {
      throw new Error(`El destino de avisos (${destino || 'ilegible'}) no es un *.nexara.com.mx: no se reapunta nada`);
    }

    const sitio = await push.equiposParaAviso(opts.companyId, opts.siteId);
    const pedidas = opts.ips.length ? new Set(opts.ips) : null;
    const desconocidas = [...(pedidas || [])].filter((ip) => !sitio.some((e) => e.ip === ip));
    if (desconocidas.length) {
      throw new Error(`Esas IPs no son equipos del sitio: ${desconocidas.join(', ')}`);
    }
    const elegidos = sitio.filter((e) => (!pedidas || pedidas.has(e.ip)) && !e.plugAndPlay);
    const omitidos = sitio.filter((e) => (!pedidas || pedidas.has(e.ip)) && e.plugAndPlay).map((e) => e.ip);
    const ips = elegidos.map((e) => e.ip);
    if (ips.length === 0) {
      // Sin equipos elegidos NO se sigue: una lista vacía jamás debe convertirse en «todos».
      console.error('Ningún equipo coincide con lo pedido (revisa --ip; los equipos del PoE interno se excluyen). No se hizo nada.');
      process.exitCode = 2;
      return;
    }
    const fuera = ips.filter((ip) => !lectura.esIpDeLan(ip));
    if (fuera.length) {
      throw new Error(`No es una IP de la LAN de equipos (no se mandan credenciales allí): ${fuera.join(', ')}`);
    }

    const leer = (lista) =>
      lectura.leerEquipos({
        ips: lista,
        leer: (ip) => resolved.isapiForHost(ip).get('/ISAPI/Event/notification/httpHosts'),
        esRechazoDeCredenciales: (e) => e instanceof IsapiAuthRejectedError,
        destino,
        pausaMs: 2000,
      });

    // 1) Antes: a dónde avisa hoy cada equipo. Una petición por equipo.
    const antes = await leer(ips);
    const cambiarian = antes.equipos.filter((e) => e.ranuras.some((r) => r.cambiaria)).map((e) => e.ip);
    console.log(
      lectura.salidaSegura({
        modo: opts.escribir ? 'ESCRIBIR' : 'SIMULACIÓN (no se escribe nada)',
        destinoDeAvisos: destino,
        omitidosPlugAndPlay: omitidos,
        equiposRevisados: ips.length,
        cambiarian,
        antes,
      }),
    );
    if (antes.detenidoEn) {
      console.error(`ALTO: ${antes.detenidoEn} rechazó las credenciales. No se leyó a los demás ni se escribió nada.`);
      return 3;
    }
    if (!opts.escribir) {
      console.log('Simulación terminada: no se escribió nada. Para escribir: --escribir --ok-de-adam.');
      return 0;
    }

    // 2) Escribir: sin rotar el token, hacia el origen público, solo estos equipos.
    const result = await push.wireDevices(opts.companyId, opts.siteId, {
      detection: false,
      rotateToken: false,
      alOrigenPublico: true,
      soloIps: ips,
    });
    // NO se imprime `result.url` ni `result.token`: la URL lleva el token.
    console.log(
      lectura.salidaSegura({
        escritura: { ok: result.ok, total: result.total, equipos: result.devices },
      }),
    );
    if (result.ok !== result.total) codigo = 4;
    // Un equipo rechazó las credenciales: ni siquiera se vuelve a leer a los demás.
    if (result.devices.some((d) => /^omitido|Credenciales rechazadas/i.test(String(d.push)))) {
      console.error('ALTO: un equipo rechazó las credenciales. No se tocó a los demás ni se volvió a leer.');
      return 3;
    }

    // 3) Después: lo mismo que antes, para ver que cada equipo ya dice el destino.
    const despues = await leer(ips);
    console.log(lectura.salidaSegura({ despues }));
    if (despues.detenidoEn) codigo = 3;
    return codigo;
  };

  let codigo = 0;
  try {
    codigo = await correr();
  } catch (e) {
    // Mismo filtro que la salida normal: un mensaje de error tampoco lleva el token.
    const msg = e instanceof Error ? e.message : String(e);
    console.error(lectura.salidaSegura({ error: msg.slice(0, 300) }));
    codigo = 1;
  } finally {
    await app.close();
  }
  process.exit(codigo);
}

main().catch((e) => {
  // Aquí aún no hay `lectura` garantizada: solo el mensaje, cortado.
  console.error(String(e && e.message ? e.message : e).slice(0, 300).replace(/[0-9a-fA-F]{24,}/g, '***'));
  process.exit(1);
});
