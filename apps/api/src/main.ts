import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as express from 'express';
import * as fs from 'fs';
import * as path from 'path';
import cluster = require('cluster');
import * as os from 'os';

import {
  createInMemoryIpBanList,
  createInMemoryRateLimiter,
  getClientIpFromRequestMeta,
  hasSuspiciousInputPayload,
  hasPrototypePollutionPayload,
  isAllowedContentType,
  isHoneypotPath,
  isHostAllowed,
  isMethodAllowed,
  isMutatingMethod,
  esRutaDeAutenticacion,
  isOriginAllowed,
  isPathSuspicious,
  isRateLimitExemptPath,
  isSafeFetchSite,
  parseIpList,
  resolveCorsOrigin,
} from './common/security/security.utils';
import { isPrivateUploadPath, isPublicUploadPath, readUploadToken } from './common/security/uploads-access';
import { esTokenDelPortalServicio, portalServicioPuedeVer, type SesionPortalUploads } from './common/security/uploads-portal-servicio';
import { VideosChatService } from './chat/videos-chat.service';
import { esCarpetaDelChat, portalProyectosPuedeVerAdjunto, portalServicioPuedeVerAdjunto } from './common/security/uploads-chat-portal';
import type { Prisma } from '@prisma/client';
import { uploadHeadersFor } from './common/security/upload-content-type.js';
import { PrismaService } from './prisma/prisma.service';
import { VisibilidadService } from './common/visibilidad/visibilidad.service.js';
import { isCeoEquivalentEmail, isSuperAdminEmail } from './common/platform-accounts.js';
import { ValidacionEnEspanolPipe } from './common/validacion-es.js';

const toPositiveInt = (rawValue: string | undefined, fallback: number): number => {
  const parsed = Number(rawValue);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback;
};

const readPositiveIntEnv = (name: string, fallback: number): number => {
  return toPositiveInt(process.env[name], fallback);
};

/** Buzón de los equipos. Se nombra una vez: lo usan el parser y el filtro. */
const DEVICE_PUSH_PATH = '/api/integra/hik';

/** Lo que un Hikvision manda de verdad, medido contra los equipos del sitio. */
function isDevicePushContentType(contentType?: string | string[] | null): boolean {
  const raw = Array.isArray(contentType) ? contentType[0] : contentType;
  const normalized = (raw || '').toLowerCase();
  return (
    normalized.startsWith('application/xml') ||
    normalized.startsWith('text/xml') ||
    normalized.startsWith('text/plain')
  );
}

async function bootstrap() {
  // Sin el parser de Nest: el suyo se registra antes que cualquier `app.use` y
  // contesta 415 a lo que no reconoce. Un equipo Hikvision que recibe un error
  // **deshabilita su host de notificación** y se queda mudo sin avisar a nadie,
  // así que la ruta de eventos tiene que tragar lo que le manden. Los parsers
  // van abajo, en el orden que hace falta.
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  const httpServer = app.getHttpAdapter().getInstance();
  // Sin `app.enableShutdownHooks()`: ese oyente corría los ganchos de apagado de Nest (`onModuleDestroy`: el volcado final
  // de la caja negra, la base) por su cuenta y nadie los esperaba, y `gracefulShutdown` (abajo) salía con `process.exit`
  // en cuanto el servidor cerraba, a veces antes de que terminaran. Ahora `gracefulShutdown` llama a `app.close()` una
  // sola vez y la espera con un tope. Dos cierres a la vez correrían cada gancho dos veces.

  httpServer.disable('x-powered-by');
  httpServer.set('trust proxy', 1);

  // Tope global del cuerpo declarado: casi ninguna subida fija `limits` en multer y un solo POST con
  // sesión podía llenar el disco. 256 MB cubre el video del hero (80 MB) y lotes de 30 fotos.
  const maxCuerpoBytes = readPositiveIntEnv('MAX_REQUEST_BODY_BYTES', 256 * 1024 * 1024);
  app.use((request: express.Request, response: express.Response, next: express.NextFunction) => {
    const declarado = Number(request.headers['content-length'] ?? 0);
    if (Number.isFinite(declarado) && declarado > maxCuerpoBytes) {
      response.setHeader('Connection', 'close');
      response.status(413).json({ statusCode: 413, message: 'El archivo es demasiado grande.' });
      return;
    }
    next();
  });

  // Los equipos Hikvision empujan XML, JSON o multipart con el JPEG dentro. Va
  // primero para que nada lo interprete antes: en esta ruta se decide por la
  // forma del cuerpo, no por la cabecera.
  app.use(DEVICE_PUSH_PATH, express.raw({ type: () => true, limit: '20mb' }));

  // Límite de payload para fotos base64. El `verify` guarda el cuerpo sin tocar
  // porque el webhook de Stripe firma sobre los bytes exactos: parseado y
  // vuelto a serializar, la firma ya no cuadra.
  // `inflate: false`: ningún cliente manda el cuerpo comprimido, y la descompresión de body-parser
  // tenía un fallo (GHSA-27r3-jxmh-p828) con el que un POST sin sesión tumbaba la API.
  app.use(
    express.json({
      limit: '10mb',
      inflate: false,
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    }),
  );
  app.use(express.urlencoded({ limit: '10mb', extended: true, inflate: false }));
  app.use((request: express.Request, response: express.Response, next: express.NextFunction) => {
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.setHeader('X-DNS-Prefetch-Control', 'off');
    response.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    response.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    response.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    response.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    response.setHeader('Origin-Agent-Cluster', '?1');
    response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
    next();
  });

  // Handle common internet probe paths early to reduce noisy exception logs.
  httpServer.all('/', (_request: express.Request, response: express.Response) => {
    response.status(404).json({ statusCode: 404, message: 'Not Found' });
  });

  httpServer.get('/robots.txt', (_request: express.Request, response: express.Response) => {
    response.type('text/plain').status(200).send('User-agent: *\nDisallow: /\n');
  });

  httpServer.get('/favicon.ico', (_request: express.Request, response: express.Response) => {
    response.status(204).end();
  });

  httpServer.get('/appsettings.Production.json', (_request: express.Request, response: express.Response) => {
    response.status(404).json({ statusCode: 404, message: 'Not Found' });
  });

  const maxConcurrentRequests = readPositiveIntEnv('MAX_CONCURRENT_REQUESTS', 5000);
  let activeRequests = 0;

  app.use((request: express.Request, response: express.Response, next: express.NextFunction) => {
    if (activeRequests >= maxConcurrentRequests) {
      response.setHeader('Retry-After', '2');
      response.status(503).json({
        statusCode: 503,
        message: 'Server is busy, please retry',
      });
      return;
    }

    activeRequests += 1;
    let released = false;

    const release = () => {
      if (released) {
        return;
      }
      released = true;
      activeRequests = Math.max(0, activeRequests - 1);
    };

    response.on('finish', release);
    response.on('close', release);
    next();
  });

  const appRequestTimeoutMs = readPositiveIntEnv('APP_REQUEST_TIMEOUT_MS', 120_000);
  app.use((request: express.Request, response: express.Response, next: express.NextFunction) => {
    const requestIdHeader = request.headers['x-request-id'];
    const requestId = Array.isArray(requestIdHeader)
      ? requestIdHeader[0]
      : typeof requestIdHeader === 'string'
        ? requestIdHeader
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    response.setHeader('X-Request-Id', requestId);

    const timeoutRef = setTimeout(() => {
      if (response.headersSent) {
        response.end();
        return;
      }

      response.status(408).json({
        statusCode: 408,
        message: 'Request timeout',
        requestId,
      });
    }, appRequestTimeoutMs);

    response.on('finish', () => clearTimeout(timeoutRef));
    response.on('close', () => clearTimeout(timeoutRef));
    next();
  });

  // 17-11-2026 la oficina entera (una IP pública) quedó fuera una hora por puntos suspensivos en una
  // cotización. Ahora solo suman puntos los rastreos claros, caducan a los 10 min, el bloqueo dura 15 min,
  // `IP_BAN_EXEMPT` exenta IP (coma separada) y cada punto/bloqueo queda en el log.
  const ipPenaltyBox = createInMemoryIpBanList({
    maxStrikes: readPositiveIntEnv('IP_BAN_MAX_STRIKES', 6),
    banWindowMs: readPositiveIntEnv('IP_BAN_WINDOW_MS', 15 * 60_000),
    strikeWindowMs: readPositiveIntEnv('IP_BAN_STRIKE_WINDOW_MS', 10 * 60_000),
    exempt: parseIpList(process.env['IP_BAN_EXEMPT']),
    onEvent: (e) =>
      console.warn(
        `[ip-ban] ${e.tipo} ip=${e.ip} motivo="${e.motivo}" ruta=${e.ruta} puntos=${e.puntos}` +
          (e.hastaIso ? ` hasta=${e.hastaIso}` : ''),
      ),
  });

  // En desarrollo, la web, el emulador de Android y curl salen todos por loopback:
  // dos o tres contraseñas mal escritas dejaban la máquina entera fuera una hora.
  // En producción no aplica: ahí el castigo por IP es la defensa contra fuerza bruta.
  const isLocalIp = (ip: string) => {
    const clean = (ip || '').replace(/^::ffff:/, '');
    return (
      clean === '127.0.0.1' ||
      clean === '::1' ||
      clean.startsWith('10.') ||
      clean.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(clean)
    );
  };
  const banExempt = (ip: string) => process.env['NODE_ENV'] !== 'production' && isLocalIp(ip);

  app.use((request: express.Request, response: express.Response, next: express.NextFunction) => {
    // Prefer Express req.ip (trust proxy = 1). Raw X-Forwarded-For[0] is spoofable.
    const ip = getClientIpFromRequestMeta(undefined, request.ip);

    if (!banExempt(ip) && ipPenaltyBox.isBanned(ip)) {
      const retrySeconds = Math.max(1, Math.ceil(ipPenaltyBox.retryAfterMs(ip) / 1000));
      response.setHeader('Retry-After', `${retrySeconds}`);
      response.status(403).json({
        statusCode: 403,
        message: 'IP temporarily blocked',
      });
      return;
    }

    if (!isMethodAllowed(request.method)) {
      ipPenaltyBox.addStrike(ip, 2, 'método no permitido', request.originalUrl || request.url);
      response.status(405).json({
        statusCode: 405,
        message: 'Method not allowed',
      });
      return;
    }

    const host = request.headers.host;
    if (!isHostAllowed(host)) {
      ipPenaltyBox.addStrike(ip, 2, 'host inválido', request.originalUrl || request.url);
      response.status(400).json({
        statusCode: 400,
        message: 'Invalid host header',
      });
      return;
    }

    const fullPath = `${request.originalUrl || request.url || ''}`;
    if (isHoneypotPath(fullPath)) {
      ipPenaltyBox.addStrike(ip, 5, 'honeypot', fullPath);
      response.status(404).json({
        statusCode: 404,
        message: 'Not found',
      });
      return;
    }

    if (isPathSuspicious(fullPath)) {
      ipPenaltyBox.addStrike(ip, 3, 'ruta sospechosa', fullPath);
      response.status(400).json({
        statusCode: 400,
        message: 'Suspicious request path',
      });
      return;
    }

    const hasRequestBody = (() => {
      const contentLengthHeader = request.headers['content-length'];
      const transferEncodingHeader = request.headers['transfer-encoding'];

      const contentLength = Array.isArray(contentLengthHeader)
        ? Number(contentLengthHeader[0])
        : Number(contentLengthHeader || 0);

      const transferEncoding = Array.isArray(transferEncodingHeader)
        ? transferEncodingHeader[0]
        : transferEncodingHeader;

      return Number.isFinite(contentLength) && contentLength > 0
        ? true
        : Boolean((transferEncoding || '').toLowerCase().includes('chunked'));
    })();

    // El buzón de los equipos no puede exigir cabecera: el firmware manda XML
    // sin negociar nada, y a un Hikvision que recibe un error se le deshabilita
    // el host de notificación. Se le permite XML además de lo de siempre; lo que
    // protege esa ruta es el token, no el `Content-Type`.
    const isDevicePush = fullPath.startsWith(DEVICE_PUSH_PATH);
    if (
      isMutatingMethod(request.method) &&
      hasRequestBody &&
      !isAllowedContentType(request.headers['content-type']) &&
      !(isDevicePush && isDevicePushContentType(request.headers['content-type']))
    ) {
      // Se rechaza sin sumar puntos: es contenido u origen, no un rastreo (17-11-2026).
      response.status(415).json({
        statusCode: 415,
        message: 'Unsupported content type',
      });
      return;
    }

    if (isMutatingMethod(request.method)) {
      const fetchSite = typeof request.headers['sec-fetch-site'] === 'string' ? request.headers['sec-fetch-site'] : undefined;
      const origin = typeof request.headers.origin === 'string' ? request.headers.origin : undefined;
      const originAllowed = !origin || isOriginAllowed(origin);

      if (!isSafeFetchSite(fetchSite) && !originAllowed) {
        // Se rechaza sin sumar puntos: es contenido u origen, no un rastreo (17-11-2026).
        response.status(403).json({
          statusCode: 403,
          message: 'Cross-site request blocked',
        });
        return;
      }

      if (origin && !isOriginAllowed(origin)) {
        // Se rechaza sin sumar puntos: es contenido u origen, no un rastreo (17-11-2026).
        response.status(403).json({
          statusCode: 403,
          message: 'Invalid origin',
        });
        return;
      }
    }

    if (hasPrototypePollutionPayload(request.body, request.query, request.params)) {
      // Se rechaza sin sumar puntos: es contenido u origen, no un rastreo (17-11-2026).
      response.status(400).json({
        statusCode: 400,
        message: 'Malformed payload',
      });
      return;
    }

    if (hasSuspiciousInputPayload(request.body, request.query, request.params, request.headers['user-agent'])) {
      // Se rechaza sin sumar puntos: es contenido u origen, no un rastreo (17-11-2026).
      response.status(400).json({
        statusCode: 400,
        message: 'Suspicious input detected',
      });
      return;
    }

    next();
  });

  app.useGlobalPipes(
    new ValidacionEnEspanolPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
      stopAtFirstError: true,
    }),
  );

  const globalRateLimitMax = readPositiveIntEnv('GLOBAL_RATE_LIMIT_MAX', 1200);
  const globalRateLimitWindowMs = readPositiveIntEnv('GLOBAL_RATE_LIMIT_WINDOW_MS', 60_000);

  const globalLimiter = createInMemoryRateLimiter({
    maxHits: globalRateLimitMax,
    windowMs: globalRateLimitWindowMs,
    keyGenerator: (ip) => `global:${ip}`,
  });

  const authLimiter = createInMemoryRateLimiter({
    maxHits: readPositiveIntEnv('AUTH_RATE_LIMIT_MAX', 25),
    windowMs: readPositiveIntEnv('AUTH_RATE_LIMIT_WINDOW_MS', 15 * 60_000),
    keyGenerator: (ip, path) => `auth:${ip}:${path}`,
  });

  const contactLimiter = createInMemoryRateLimiter({
    maxHits: readPositiveIntEnv('CONTACT_RATE_LIMIT_MAX', 5),
    windowMs: readPositiveIntEnv('CONTACT_RATE_LIMIT_WINDOW_MS', 10 * 60_000),
    keyGenerator: (ip) => `contacto:${ip}`,
  });

  app.use((request: express.Request, response: express.Response, next: express.NextFunction) => {
    // Prefer Express req.ip (trust proxy = 1). Raw X-Forwarded-For[0] is spoofable.
    const ip = getClientIpFromRequestMeta(undefined, request.ip);

    const pathname = request.path || request.url || '/';
    if (isRateLimitExemptPath(pathname)) {
      next();
      return;
    }

    // Express no distingue mayúsculas ni la barra final: con la ruta cruda, `/api/AUTH/login/` contaba
    // aparte de `/api/auth/login` y cada variante daba 25 intentos más.
    const rutaNormal = pathname.toLowerCase().replace(/\/+$/, '') || '/';

    // Formulario público de contacto: cada envío crea mensaje, prospecto y correo al equipo.
    if (request.method === 'POST' && rutaNormal === '/api/contact-messages') {
      const contacto = contactLimiter(ip, rutaNormal);
      if (!contacto.allowed) {
        response.setHeader('Retry-After', `${Math.max(1, Math.ceil(contacto.retryAfterMs / 1000))}`);
        response.status(429).json({ statusCode: 429, message: 'Demasiados mensajes; intenta más tarde.' });
        return;
      }
    }

    // `me/contrasena` cuenta aquí: pide la contraseña actual, así que adivinarla tiene el mismo tope que el login.
    const isAuthPath = esRutaDeAutenticacion(pathname);
    const limiterResult = isAuthPath ? authLimiter(ip, rutaNormal) : globalLimiter(ip, rutaNormal);

    response.setHeader('X-RateLimit-Limit', `${isAuthPath ? readPositiveIntEnv('AUTH_RATE_LIMIT_MAX', 25) : globalRateLimitMax}`);
    response.setHeader('X-RateLimit-Remaining', `${limiterResult.remaining}`);
    response.setHeader('X-RateLimit-Reset', `${Math.ceil(Date.now() / 1000) + Math.ceil(limiterResult.retryAfterMs / 1000)}`);

    if (!limiterResult.allowed) {
      // Auth rate-limit should return 429 only; escalating to IP ban causes
      // long lockouts for legitimate users after repeated login attempts.
      const retrySeconds = Math.max(1, Math.ceil(limiterResult.retryAfterMs / 1000));
      response.setHeader('Retry-After', `${retrySeconds}`);
      response.status(429).json({
        statusCode: 429,
        message: 'Too many requests',
      });
      return;
    }

    next();
  });

  // Configurar CORS
  app.enableCors({
    origin: (origin, callback) => {
      resolveCorsOrigin(origin, callback);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Authorization',
      'Content-Type',
      'Accept',
      'Origin',
      'X-Requested-With',
      'X-Company-Id',
      'Idempotency-Key',
      'X-Device-Id',
      'X-Device-Name',
      'X-Device-Model',
      'X-Device-Serial',
      'X-Device-Browser',
      'Sec-CH-UA-Model',
      'Sec-CH-UA-Platform',
    ],
    // La vista previa en vivo de cotizaciones dice en qué página empieza cada sección.
    exposedHeaders: ['Content-Disposition', 'X-Propuesta-Secciones'],
  });

  // Servir archivos estáticos desde uploads (en raíz del proyecto)
  
  // Helper para resolver la raíz del proyecto tomando como referencia el folder "apps"
  const resolveProjectRoot = () => {
    const segments = __dirname.split(path.sep);
    const appsIndex = segments.lastIndexOf('apps');
    if (appsIndex > 0) {
      const root = segments.slice(0, appsIndex).join(path.sep) || path.sep;
      return root;
    }
    return path.resolve(__dirname, '../../..');
  };

  const projectRoot = resolveProjectRoot();

  // La misma carpeta en la que guarda `getUploadSubdir`.
  const uploadsPath = process.env.UPLOADS_ROOT?.trim() || path.join(projectRoot, 'uploads');
  const legacyUploadsPath = path.join(projectRoot, 'apps', 'api', 'uploads');
  const clientsPath = path.join(uploadsPath, 'clients');
  const cvsPath = path.join(uploadsPath, 'cvs');
  
  try {
    // Asegurar que el directorio uploads existe
    if (!fs.existsSync(uploadsPath)) {
      fs.mkdirSync(uploadsPath, { recursive: true });
    }
    
    // Asegurar que el subdirectorio clients existe
    if (!fs.existsSync(clientsPath)) {
      fs.mkdirSync(clientsPath, { recursive: true });
    }

    // Asegurar que el subdirectorio cvs existe
    if (!fs.existsSync(cvsPath)) {
      fs.mkdirSync(cvsPath, { recursive: true });
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    console.error(`Error setting up uploads directory: ${errorMsg}`);
  }
  
  const prismaUploads = app.get(PrismaService);
  const sesionDeUploadsVigente = async (userId: number, jti?: string) => {
    if (!Number.isFinite(userId) || userId <= 0) return false;
    const user = await prismaUploads.user.findUnique({ where: { id: userId }, select: { isActive: true } });
    if (!user || user.isActive === false) return false;
    if (!jti) return true;
    const sesion = await prismaUploads.userSession.findUnique({
      where: { jti },
      select: { userId: true, revokedAt: true, expiresAt: true },
    });
    return Boolean(sesion && sesion.userId === userId && !sesion.revokedAt && sesion.expiresAt.getTime() > Date.now());
  };

  const visibilidadUploads = app.get(VisibilidadService);
  /** Mismo «superadmin» que la sesión (jwt.strategy): bandera del token, correo de plataforma o CEO equivalente. */
  const archivoVisibleParaUploads = async (ruta: string, payload: { sub?: number | string; isSuperAdmin?: boolean }) => {
    const userId = Number(payload.sub);
    const user = await prismaUploads.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, roleKey: true, accesos: true },
    });
    if (!user) return false;
    const actor = {
      id: user.id,
      roleKey: user.roleKey,
      accesos: user.accesos ?? [],
      isSuperAdmin: Boolean(payload.isSuperAdmin) || isSuperAdminEmail(user.email) || isCeoEquivalentEmail(user.email),
    };
    // La cadena de jefes no cruza empresas: basta con la de toda la base.
    return visibilidadUploads.puedeAbrirArchivo(ruta, actor, null);
  };

  const buscarAdjuntoDeChat = (where: Prisma.ChatMessageWhereInput) =>
    prismaUploads.chatMessage.findFirst({ where, select: { channel: { select: { slug: true } } } });

  // Proteger /uploads con autenticación JWT (lecturas incluidas)
  app.use('/uploads', async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.method.toUpperCase() === 'OPTIONS') {
      next();
      return;
    }

    if (isPrivateUploadPath(req.path || req.url || '')) {
      res.status(404).json({ statusCode: 404, message: 'Not found' });
      return;
    }

    const isRead = ['GET', 'HEAD'].includes(req.method.toUpperCase());
    if (isRead && isPublicUploadPath(req.path || req.url || '')) {
      next();
      return;
    }

    const token = readUploadToken(req.headers);
    if (!token) {
      res.status(401).json({ statusCode: 401, message: 'Authentication required' });
      return;
    }
    const secret = process.env['JWT_SECRET'];
    if (!secret) {
      res.status(500).json({ statusCode: 500, message: 'Server configuration error' });
      return;
    }
    let payload: { sub?: number | string; jti?: string; isClient?: boolean; isBranchUser?: boolean; clientId?: unknown };
    try {
      payload = require('jsonwebtoken').verify(token, secret);
    } catch {
      res.status(401).json({ statusCode: 401, message: 'Invalid or expired token' });
      return;
    }
    // Portal de servicio (cliente o sucursal): solo las fotos de sus tickets y los archivos de sus mensajes, y solo para leer.
    if (esTokenDelPortalServicio(payload as SesionPortalUploads)) {
      const permitido =
        isRead &&
        ((await portalServicioPuedeVer(req.path || req.url || '', payload as SesionPortalUploads, (where) =>
          prismaUploads.servicioEvidencia.findFirst({ where, select: { id: true } }),
        ).catch(() => false)) ||
          (await portalServicioPuedeVerAdjunto(req.path || req.url || '', payload as SesionPortalUploads, buscarAdjuntoDeChat).catch(() => false)));
      if (!permitido) {
        res.status(404).json({ statusCode: 404, message: 'Not found' });
        return;
      }
      next();
      return;
    }
    const ruta = (req.path || req.url || '').toLowerCase();
    // Los portales nunca ven expedientes del personal: documentos, nómina ni CVs.
    if ((payload.isClient || payload.isBranchUser) && /^\/(user-docs|employee-payments|cvs)\//.test(ruta)) {
      res.status(403).json({ statusCode: 403, message: 'Forbidden' });
      return;
    }
    // Archivos del chat: el cliente de un proyecto abre los de su carril; nadie más de fuera.
    if ((payload.isClient || payload.isBranchUser) && esCarpetaDelChat(req.path || req.url || '')) {
      const permitido =
        isRead &&
        payload.isClient === true &&
        (await portalProyectosPuedeVerAdjunto(req.path || req.url || '', payload.clientId, buscarAdjuntoDeChat, async (id, clientId) =>
          Boolean(await prismaUploads.operationalProject.findFirst({ where: { id, clientId, deletedAt: null, client: { isActive: true } }, select: { id: true } })),
        ).catch(() => false));
      if (!permitido) {
        res.status(404).json({ statusCode: 404, message: 'Not found' });
        return;
      }
    }
    // Personal: además de la firma, cuenta activa y sesión sin cerrar (baja, «cerrar sesiones»).
    if (!payload.isClient && !payload.isBranchUser) {
      const vigente = await sesionDeUploadsVigente(Number(payload.sub), payload.jti).catch(() => false);
      if (!vigente) {
        res.status(401).json({ statusCode: 401, message: 'Invalid or expired token' });
        return;
      }
      // Quién ve qué (Entrega 2): el archivo sigue la regla de su registro (fotos de evidencia,
      // contratos de proyecto). Se pregunta también con el interruptor apagado: lo que un perfil no ve de los demás
      // (evidencias, checadas) no depende de él; a los otros perfiles les contesta que sí sin buscar el archivo.
      const permitido = await archivoVisibleParaUploads(req.path || req.url || '', payload).catch(() => false);
      if (!permitido) {
        res.status(404).json({ statusCode: 404, message: 'Not found' });
        return;
      }
    }
    next();
  });

  // Contenido subido por usuarios: nunca debe interpretarse como HTML/script.
  //
  // El tipo lo decide una lista blanca, no la extensión con la que llegó el
  // archivo. Varios de los veinte puntos de subida sólo validan `file.mimetype`
  // —la cabecera que pone el cliente— y toman la extensión del nombre original,
  // así que un `.svg` o un `.html` pueden acabar en disco habiendo pasado por
  // un filtro de "sólo imágenes". Servidos con su tipo real ejecutarían
  // JavaScript en el origen de la API; `nosniff` no lo evita porque el tipo no
  // se está adivinando, se está declarando. Ver `upload-content-type.ts`.
  const setUploadHeaders = (res: express.Response, filePath: string) => {
    const { contentType, contentDisposition } = uploadHeadersFor(filePath);
    res.setHeader('Content-Type', contentType);
    if (contentDisposition) res.setHeader('Content-Disposition', contentDisposition);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  };

  const uploadStaticOptions: Parameters<typeof express.static>[1] = {
    index: false,
    dotfiles: 'deny',
    fallthrough: true,
    etag: true,
    maxAge: '1d',
    setHeaders: setUploadHeaders,
  };

  // Mensajes de video del chat: están en el disco o ya en Backblaze; los dos salen por aquí, con la sesión ya revisada.
  const videosDelChat = app.get(VideosChatService);
  app.use('/uploads/chat/videos', (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    void videosDelChat.entregar(req.path.replace(/^\/+/, ''), req, res).catch(next);
  });

  app.use('/uploads', express.static(uploadsPath, uploadStaticOptions));

  app.use('/uploads', express.static(legacyUploadsPath, uploadStaticOptions));

  // ── Swagger / OpenAPI (solo fuera de producción, o con ENABLE_SWAGGER=true) ──
  const enableSwagger =
    process.env['ENABLE_SWAGGER'] === 'true' ||
    process.env['NODE_ENV'] !== 'production';

  if (enableSwagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('NEXARA ERP Servicios IT/CCTV')
      .setDescription('API del sistema ERP NEXARA orientado a venta y servicios de cómputo, tech y CCTV — operaciones, RRHH, finanzas, inventario, mantenimiento, helpdesk y más.')
      .setVersion('1.0.0')
      .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'JWT')
      .addTag('auth', 'Autenticación y tokens')
      .addTag('users', 'Gestión de usuarios y roles')
      .addTag('operations', 'Actividades, evidencias, viáticos, vehículos, GPS')
      .addTag('hr', 'Asistencia, breaks, multas, nómina, CVs')
      .addTag('commercial', 'Clientes, cotizaciones, ventas')
      .addTag('inventory', 'Almacenes, stock, compras')
      .addTag('service', 'Helpdesk, órdenes de servicio, mantenimiento, contratos')
      .addTag('finance', 'Contabilidad, facturación, banca')
      .addTag('compliance', 'Documentos, auditoría, BI')
      .addTag('system', 'Configuración, health, notificaciones')
      .build();

    const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, swaggerDocument, {
      swaggerOptions: {
        persistAuthorization: true,
        docExpansion: 'none',
        filter: true,
        tagsSorter: 'alpha',
      },
    });
  }

  // Prefijo global '/api' para todas las rutas, pero excluir la ruta de uploads
  app.setGlobalPrefix('api', {
    exclude: ['/uploads', '/uploads/(.*)']
  });

  app.useWebSocketAdapter(new IoAdapter(app));
  const port = process.env['PORT'] || 3001;
  const server = await app.listen(port);

  // Keep-alive must outlive Traefik's idle pool (~90s). A short server.setTimeout
  // used to kill idle sockets at 30s while Traefik still reused them → intermittent 502.
  // Request timeout aligns with APP_REQUEST_TIMEOUT_MS so slow handlers get a real 408.
  const requestTimeoutMs = readPositiveIntEnv('HTTP_REQUEST_TIMEOUT_MS', 120_000);
  const keepAliveTimeoutMs = readPositiveIntEnv('HTTP_KEEPALIVE_TIMEOUT_MS', 95_000);
  const headersTimeoutMs = readPositiveIntEnv(
    'HTTP_HEADERS_TIMEOUT_MS',
    Math.max(keepAliveTimeoutMs + 1_000, 96_000),
  );

  if (server && typeof (server as any).setTimeout === 'function') {
    (server as any).setTimeout(requestTimeoutMs);
  }
  if (server && typeof (server as any).keepAliveTimeout === 'number') {
    (server as any).keepAliveTimeout = keepAliveTimeoutMs;
  }
  if (server && typeof (server as any).headersTimeout === 'number') {
    (server as any).headersTimeout = Math.max(headersTimeoutMs, keepAliveTimeoutMs + 1_000);
  }

  let isShuttingDown = false;
  const shutdownGraceMs = readPositiveIntEnv('SHUTDOWN_GRACE_MS', 15_000);
  // Lo que se espera a los ganchos de apagado de Nest una vez que el servidor ya dejó de atender. Corto a propósito:
  // un despliegue sin corte no puede colgarse por un gancho lento; si se pasa, el proceso sale igual (y lo dice en el log).
  const shutdownHooksMs = readPositiveIntEnv('SHUTDOWN_HOOKS_MS', 5_000);
  const gracefulShutdown = (signal: string) => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;
    console.error(`[shutdown] signal received: ${signal}`);

    const forceExitRef = setTimeout(() => {
      console.error('[shutdown] force exit after timeout');
      process.exit(1);
    }, shutdownGraceMs);

    // Los ganchos de Nest (volcado final de la caja negra, cierre de la base) arrancan YA, junto con el cierre del
    // servidor, y el proceso no sale hasta que terminan o se acaba el tope. `app.close()` tampoco puede tumbar el cierre:
    // si falla se registra y se sale con 1.
    let hooksFailed = false;
    const hooksDone: Promise<void> = Promise.resolve()
      .then(() => app.close())
      .catch((error: unknown) => {
        hooksFailed = true;
        console.error('[shutdown] app.close() failed:', error);
      });

    server.close(async (error?: Error) => {
      if (error) {
        clearTimeout(forceExitRef);
        console.error('[shutdown] close error:', error);
        process.exit(1);
        return;
      }
      console.error('[shutdown] server closed gracefully');
      // El servidor ya no atiende nada: solo faltan los ganchos. Se les da hasta `shutdownHooksMs`.
      let hooksTimerRef: ReturnType<typeof setTimeout> | undefined;
      const hooksOnTime = await Promise.race([
        hooksDone.then(() => true),
        new Promise<boolean>((resolve) => {
          hooksTimerRef = setTimeout(() => resolve(false), shutdownHooksMs);
        }),
      ]);
      clearTimeout(hooksTimerRef);
      clearTimeout(forceExitRef);
      if (!hooksOnTime) {
        console.error(`[shutdown] app.close() did not finish within ${shutdownHooksMs} ms; exiting anyway`);
      }
      process.exit(hooksFailed ? 1 : 0);
    });
  };

  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    console.error('[process] unhandledRejection:', reason);
  });
  process.on('uncaughtException', (error) => {
    console.error('[process] uncaughtException:', error);
    gracefulShutdown('uncaughtException');
  });

  console.log(`🚀 API running on http://localhost:${port}/api`);
}

const bootstrapWithCluster = async () => {
  const clusterEnabled = process.env['ENABLE_CLUSTER_MODE'] === 'true';
  if (!clusterEnabled) {
    await bootstrap();
    return;
  }

  const clusterApi = cluster as any;

  if (clusterApi.isPrimary) {
    const availableCpus = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
    const defaultWorkers = Math.max(1, availableCpus - 1);
    const workerCount = readPositiveIntEnv('CLUSTER_WORKERS', defaultWorkers);
    const maxRestartsPerMinute = readPositiveIntEnv('CLUSTER_MAX_RESTARTS_PER_MIN', workerCount * 4);
    const recentRestarts: number[] = [];

    for (let index = 0; index < workerCount; index += 1) {
      clusterApi.fork();
    }

    clusterApi.on('exit', () => {
      const now = Date.now();
      while (recentRestarts.length > 0 && now - recentRestarts[0] > 60_000) {
        recentRestarts.shift();
      }

      if (recentRestarts.length >= maxRestartsPerMinute) {
        console.error('[cluster] restart limit reached; skipping worker respawn to avoid crash loop');
        return;
      }

      recentRestarts.push(now);
      clusterApi.fork();
    });

    console.log(`🚀 Cluster mode enabled with ${workerCount} workers`);
    return;
  }

  await bootstrap();
};

bootstrapWithCluster().catch((err) => {
  console.error('Error starting the server:', err);
  process.exit(1);
});
