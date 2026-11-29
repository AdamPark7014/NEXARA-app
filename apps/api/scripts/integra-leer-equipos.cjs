/**
 * SOLO LECTURA: a dónde avisa cada equipo de Integra (2 o 3 equipos).
 *
 * Para confirmar con los ojos por qué no llegan eventos desde el 15-11: lee de
 * cada equipo `GET /ISAPI/Event/notification/httpHosts` (host guardado, puerto,
 * protocolo, si el equipo dio el host por caído) e imprime SOLO eso. La ruta sale
 * con el token tapado (`/api/integra/hik/1/***`): el token autentica al equipo
 * ante el buzón y no debe quedar en ningún log.
 *
 * No escribe nada, ni en los equipos ni en la base. No lo lanza ningún proceso
 * ni ninguna tarea: se corre a mano, con el OK de Adam (usa las credenciales
 * guardadas de los equipos).
 *
 * Reglas que cumple (ver `src/integra/integra-equipos-lectura.ts`, con pruebas):
 *  - UNA petición por equipo, sin reintento; 2 s entre un equipo y el siguiente.
 *  - Al primer 401 (credenciales rechazadas) se DETIENE todo: a los 5 rechazos
 *    el equipo se bloquea 30 min.
 *  - Máximo 3 equipos y solo IPs de la LAN (las credenciales no salen a otra IP).
 *  - Contexto Nest mínimo, sin tareas programadas (mismo que import-acs-avatars).
 *
 * Por omisión lee la cabecera del sitio (el grabador, host del sitio), el
 * terminal Acceso General 192.168.9.163 y la cámara 192.168.9.173.
 *
 * ── En el servidor, desprendido (el SSH se corta a los 2 min) ──────────────
 * La imagen no copia `apps/api/scripts/`: primero se copia el archivo al
 * contenedor, se corre desprendido con la API como directorio de trabajo y el
 * log se lee después:
 *
 *   docker cp apps/api/scripts/integra-leer-equipos.cjs nexara-api:/tmp/integra-leer-equipos.cjs
 *   docker exec -d -w /app/apps/api nexara-api sh -c 'node /tmp/integra-leer-equipos.cjs > /tmp/leer-equipos.log 2>&1'
 *   docker exec nexara-api cat /tmp/leer-equipos.log
 *
 * Comprobar que no quedó ningún token: `grep -E '[0-9a-f]{24}' /tmp/leer-equipos.log` debe dar 0 líneas.
 * Requiere la API compilada con `integra-equipos-lectura` (es decir, desplegada).
 *
 * Opciones:
 *   --ip=192.168.9.163   un equipo (repetible, máximo 3); sin ella, los tres de arriba
 *   --company=2          empresa del sitio (defecto 2)
 *   --site=1             sitio (defecto 1)
 *   --pausa-ms=2000      pausa entre equipos (defecto 2000, mínimo 1000)
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const MAX_EQUIPOS = 3;
const IPS_POR_OMISION = ['192.168.9.163', '192.168.9.173'];

function usage(code) {
  console.log(
    'Uso: node integra-leer-equipos.cjs [--ip=IP]... [--company=2] [--site=1] [--pausa-ms=2000]',
  );
  process.exit(code);
}

function parseArgs(argv) {
  const opts = { companyId: 2, siteId: 1, ips: [], pausaMs: 2000 };
  for (const arg of argv) {
    if (!arg) continue;
    if (arg.startsWith('--ip=')) opts.ips.push(arg.slice('--ip='.length).trim());
    else if (arg.startsWith('--company=')) opts.companyId = Number(arg.slice('--company='.length));
    else if (arg.startsWith('--site=')) opts.siteId = Number(arg.slice('--site='.length));
    else if (arg.startsWith('--pausa-ms=')) opts.pausaMs = Number(arg.slice('--pausa-ms='.length));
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
  if (!Number.isFinite(opts.pausaMs) || opts.pausaMs < 1000) {
    console.error('--pausa-ms no puede ser menor de 1000: la pausa protege al firmware');
    usage(2);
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
  const { publicBase } = require(path.join(dist, 'integra', 'integra-push.service'));
  const { IsapiAuthRejectedError } = require(path.join(dist, 'hikvision-isapi'));
  const lectura = require(path.join(dist, 'integra', 'integra-equipos-lectura'));
  if (typeof lectura.leerEquipos !== 'function' || typeof lectura.salidaSegura !== 'function') {
    console.error('La API desplegada no trae la lectura segura de equipos: no se corre sin ella.');
    process.exit(1);
  }

  const app = await NestFactory.createApplicationContext(AcsAvatarImportCliModule, {
    logger: ['error', 'warn'],
  });
  let codigo = 0;
  try {
    const resolved = await app.get(IntegraSiteService).resolveClient({
      companyId: opts.companyId,
      siteId: opts.siteId,
    });
    if (!resolved.isapiForHost) throw new Error('El sitio no es ISAPI: no hay equipos que leer');

    const cabecera = resolved.host.replace(/^https?:\/\//, '').split(':')[0];
    const ips = [...new Set(opts.ips.length ? opts.ips : [cabecera, ...IPS_POR_OMISION])];
    if (ips.length > MAX_EQUIPOS) {
      throw new Error(`Se pidieron ${ips.length} equipos: este script lee ${MAX_EQUIPOS} como máximo`);
    }
    const fuera = ips.filter((ip) => !lectura.esIpDeLan(ip));
    if (fuera.length) {
      throw new Error(`No es una IP de la LAN de equipos (no se mandan credenciales allí): ${fuera.join(', ')}`);
    }

    const destino = lectura.hostDeBase(publicBase());
    const r = await lectura.leerEquipos({
      ips,
      // UNA petición por equipo; el cliente nuevo de cada IP no comparte estado,
      // por eso el alto al primer 401 lo pone `leerEquipos`.
      leer: (ip) => resolved.isapiForHost(ip).get('/ISAPI/Event/notification/httpHosts'),
      esRechazoDeCredenciales: (e) => e instanceof IsapiAuthRejectedError,
      destino,
      pausaMs: opts.pausaMs,
    });

    console.log(
      lectura.salidaSegura({
        destinoDeAvisos: destino,
        nota: 'La ruta sale con el token tapado. Una lista vacía = el equipo no respondió o no avisa a nadie.',
        ...r,
      }),
    );
    if (r.detenidoEn) {
      console.error(`ALTO: ${r.detenidoEn} rechazó las credenciales. No se leyó a los demás ni se reintentó.`);
      codigo = 3;
    }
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
