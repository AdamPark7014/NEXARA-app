type RateLimitEntry = {
  hits: number;
  resetAt: number;
};

type BanEntry = {
  /** Puntos recientes; solo cuentan los de la ventana `strikeWindowMs`. */
  hits: Array<{ at: number; weight: number }>;
  bannedUntil: number;
};

export type IpBanEvent = {
  tipo: 'punto' | 'bloqueo';
  ip: string;
  motivo: string;
  /** Ruta sin querystring (puede traer tokens). */
  ruta: string;
  puntos: number;
  hastaIso?: string;
};

type ConnectionEntry = {
  active: number;
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const DEFAULT_ALLOWED_SUBDOMAINS = [
  // Canonical production subdomains
  'core',
  'sales',
  'ops',
  'finance',
  'studio',
  'portal',
  'support',
  'noc',
  'people',
  'lab',
  'integra',
  // Legacy aliases kept for backward compatibility
  'consola',
  'console',
  'app',
  'ventas',
  'crm',
  'operacion',
  'contabilidad',
  'admin',
  'web',
  'media',
  'tickets',
  'help',
  'monitor',
  'rh',
  'hr',
  'dev',
  // Local mobile alias
  'mobile',
];
const DEFAULT_ALLOWED_IP_HOSTS = ['138.197.42.104', '10.17.0.5'];
const DEFAULT_ALLOWED_HOST_PATTERNS: RegExp[] = [
  /^localhost(?::\d+)?$/i,
  /^127\.0\.0\.1(?::\d+)?$/i,
  /^api(?::\d+)?$/i,
  /^nexara-api(?::\d+)?$/i,
  /^nexara\.com\.mx(?::\d+)?$/i,
  /^www\.nexara\.com\.mx(?::\d+)?$/i,
  ...DEFAULT_ALLOWED_IP_HOSTS.map((host) => new RegExp(`^${escapeRegex(host)}(?::\\d+)?$`, 'i')),
  /^[a-z0-9-]+\.localhost(?::\d+)?$/i,
  /^[a-z0-9-]+\.nexara\.local(?::\d+)?$/i,
  /^[a-z0-9-]+\.nexara\.com\.mx(?::\d+)?$/i,
];
const DEFAULT_ALLOWED_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'];
const SUSPICIOUS_PATH_PATTERN = /\.\.|%2e%2e|%00|<|>|\\/i;
const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
// Sin `..` ni `%2e%2e`: en el cuerpo son puntos suspensivos («Listo...»), no recorrido de rutas;
// el recorrido se revisa en la URL con SUSPICIOUS_PATH_PATTERN (17-11-2026: bloqueó a la oficina).
const SUSPICIOUS_INPUT_PATTERN = /<script|javascript:|onerror\s*=|onload\s*=|union\s+select|or\s+1\s*=\s*1|drop\s+table|information_schema|\$\{jndi:|\/etc\/passwd|\\x00|%00/i;
const HONEYPOT_PATH_PATTERN = /\/(wp-admin|wp-login|phpmyadmin|\.git|\.env|\.aws|server-status|\.well-known\/acme-challenge(?!\/))/i;

const PARSED_ALLOWED_SUBDOMAINS = (() => {
  const envValue = process.env['ALLOWED_SUBDOMAINS'];
  if (!envValue) {
    return DEFAULT_ALLOWED_SUBDOMAINS;
  }

  const configured = envValue
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return configured.length > 0 ? configured : DEFAULT_ALLOWED_SUBDOMAINS;
})();

const PARSED_CORS_ORIGINS = (() => {
  const corsEnv = process.env['CORS_ORIGIN'];
  if (!corsEnv) {
    return [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://138.197.42.104:3002',
      'http://10.17.0.5:3002',
    ];
  }

  return corsEnv
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
})();

const PARSED_ALLOWED_HOST_PATTERNS = (() => {
  const envHosts = process.env['ALLOWED_HOSTS'];
  if (!envHosts) {
    return DEFAULT_ALLOWED_HOST_PATTERNS;
  }

  const exactHosts = envHosts
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean)
    .map((host) => host.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .map((host) => new RegExp(`^${host}(?::\\d+)?$`, 'i'));

  return [...DEFAULT_ALLOWED_HOST_PATTERNS, ...exactHosts];
})();

export const getAllowedSubdomains = (): string[] => {
  return PARSED_ALLOWED_SUBDOMAINS;
};

export const getConfiguredCorsOrigins = (): string[] => {
  return PARSED_CORS_ORIGINS;
};

export const isOriginAllowed = (origin?: string | null): boolean => {
  // No origin header = same-origin request (server-to-server, curl, etc.)
  if (!origin) {
    return true;
  }

  const localhostPattern = /^https?:\/\/(localhost|127\.0\.0\.1)(?::\d+)?$/i;
  const localhostSubdomainPattern = /^https?:\/\/[a-z0-9-]+\.localhost(?::\d+)?$/i;

  if (process.env.NODE_ENV !== 'production') {
    if (localhostPattern.test(origin) || localhostSubdomainPattern.test(origin)) {
      return true;
    }
  }

  const corsOrigins = getConfiguredCorsOrigins();
  if (corsOrigins.includes(origin)) {
    return true;
  }

  const directIpOriginAllowed = DEFAULT_ALLOWED_IP_HOSTS.some((ipHost) => {
    const pattern = new RegExp(`^https?:\\/\\/${escapeRegex(ipHost)}(?::\\d+)?$`, 'i');
    return pattern.test(origin);
  });

  if (directIpOriginAllowed) {
    return true;
  }

  const allowedSubdomains = getAllowedSubdomains().map(escapeRegex).join('|');
  const localSubdomainPattern = new RegExp(`^http:\\/\\/(${allowedSubdomains})\\.localhost:\\d+$`, 'i');
  const prodSubdomainPattern = new RegExp(`^https:\\/\\/(${allowedSubdomains})\\.nexara\\.com\\.mx$`, 'i');
  const anyLocalSubdomainPattern = /^https?:\/\/[a-z0-9-]+\.localhost:\d+$/i;

  if (localSubdomainPattern.test(origin)) {
    return true;
  }

  if (prodSubdomainPattern.test(origin)) {
    return true;
  }

  if (origin === 'https://nexara.com.mx' || origin === 'https://www.nexara.com.mx') {
    return true;
  }

  // Allow any *.localhost subdomain only outside production
  if (process.env.NODE_ENV !== 'production') {
    return anyLocalSubdomainPattern.test(origin);
  }

  return false;
};

export const resolveCorsOrigin = (origin: string | undefined, callback: (error: Error | null, allow?: boolean) => void) => {
  if (isOriginAllowed(origin)) {
    return callback(null, true);
  }

  return callback(new Error('Not allowed by CORS'));
};

export const isMethodAllowed = (method: string): boolean => {
  return DEFAULT_ALLOWED_METHODS.includes((method || '').toUpperCase());
};

export const isPathSuspicious = (pathValue?: string | null): boolean => {
  if (!pathValue) {
    return false;
  }

  return SUSPICIOUS_PATH_PATTERN.test(pathValue);
};

export const isHoneypotPath = (pathValue?: string | null): boolean => {
  if (!pathValue) {
    return false;
  }

  return HONEYPOT_PATH_PATTERN.test(pathValue);
};

/**
 * Rutas de alto volumen legítimo (socket.io polling, health) — fuera del bucket global por IP.
 * `api/integra/media/authz` lo llama Traefik por cada segmento de video del muro.
 */
const RATE_LIMIT_EXEMPT_PATH = /^\/(socket\.io|health|api\/health|uploads|api\/integra\/media\/authz$)\b/i;

export const isRateLimitExemptPath = (pathValue?: string | null): boolean => {
  if (!pathValue) {
    return false;
  }

  const path = pathValue.split('?')[0] || '';
  return RATE_LIMIT_EXEMPT_PATH.test(path);
};

/**
 * Rutas que entran al limitador estricto de autenticación (25 intentos por IP y ruta cada 15 min, y no el global):
 * el inicio de sesión de cada tipo de cuenta y `me/contrasena`, que pide la contraseña actual y por eso es otra
 * puerta para adivinarla con una sesión robada. Sin distinguir mayúsculas ni la barra final (Express tampoco).
 */
const RUTAS_DE_AUTENTICACION = /^\/api\/(?:(?:auth|client-auth|branch-auth|portal)\b|(?:me\/contrasena|servicios\/portal\/entrar)\/*$)/i;

export const esRutaDeAutenticacion = (pathValue?: string | null): boolean => {
  if (!pathValue) {
    return false;
  }

  return RUTAS_DE_AUTENTICACION.test(pathValue.split('?')[0] || '');
};

export const getAllowedHostPatterns = (): RegExp[] => {
  return PARSED_ALLOWED_HOST_PATTERNS;
};

export const isHostAllowed = (host?: string | null): boolean => {
  if (!host) {
    return false;
  }

  return getAllowedHostPatterns().some((pattern) => pattern.test(host));
};

const hasDangerousKeysDeep = (value: unknown, depth = 0): boolean => {
  if (depth > 8 || value == null) {
    return false;
  }

  if (Array.isArray(value)) {
    return value.some((item) => hasDangerousKeysDeep(item, depth + 1));
  }

  if (typeof value !== 'object') {
    return false;
  }

  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (DANGEROUS_KEYS.has(key)) {
      return true;
    }
    if (hasDangerousKeysDeep(record[key], depth + 1)) {
      return true;
    }
  }

  return false;
};

export const hasPrototypePollutionPayload = (...values: unknown[]): boolean => {
  return values.some((value) => hasDangerousKeysDeep(value));
};

const hasSuspiciousInputDeep = (value: unknown, depth = 0): boolean => {
  if (depth > 8 || value == null) {
    return false;
  }

  if (typeof value === 'string') {
    return SUSPICIOUS_INPUT_PATTERN.test(value);
  }

  if (typeof value === 'number' || typeof value === 'boolean') {
    return false;
  }

  if (Array.isArray(value)) {
    return value.some((item) => hasSuspiciousInputDeep(item, depth + 1));
  }

  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    for (const [key, nested] of Object.entries(record)) {
      if (SUSPICIOUS_INPUT_PATTERN.test(key)) {
        return true;
      }
      if (hasSuspiciousInputDeep(nested, depth + 1)) {
        return true;
      }
    }
  }

  return false;
};

export const hasSuspiciousInputPayload = (...values: unknown[]): boolean => {
  return values.some((value) => hasSuspiciousInputDeep(value));
};

export const normalizeClientIp = (ip?: string | null): string => {
  const normalized = (ip || '').trim();
  if (!normalized) {
    return 'unknown';
  }

  if (normalized.startsWith('::ffff:')) {
    return normalized.slice(7);
  }

  return normalized;
};

export const getClientIpFromRequestMeta = (forwardedFor: string | string[] | undefined, fallback?: string | null): string => {
  const candidateIp = Array.isArray(forwardedFor)
    ? forwardedFor[0]
    : typeof forwardedFor === 'string'
      ? forwardedFor.split(',')[0]
      : fallback;

  return normalizeClientIp(candidateIp || fallback || 'unknown');
};

export const isMutatingMethod = (method?: string | null): boolean => {
  const normalized = (method || '').toUpperCase();
  return normalized === 'POST' || normalized === 'PUT' || normalized === 'PATCH' || normalized === 'DELETE';
};

export const isAllowedContentType = (contentType?: string | null): boolean => {
  if (!contentType) {
    return false;
  }

  const normalized = contentType.toLowerCase();
  return (
    normalized.startsWith('application/json') ||
    normalized.startsWith('application/x-www-form-urlencoded') ||
    normalized.startsWith('multipart/form-data')
  );
};

export const isSafeFetchSite = (fetchSite?: string | null): boolean => {
  if (!fetchSite) {
    return true;
  }

  const normalized = fetchSite.toLowerCase().trim();
  return normalized === 'same-origin' || normalized === 'same-site' || normalized === 'none';
};

/** Lista de IP separada por comas (p. ej. `IP_BAN_EXEMPT`). */
export const parseIpList = (value?: string | null): Set<string> =>
  new Set(
    String(value || '')
      .split(',')
      .map((ip) => ip.trim().replace(/^::ffff:/, ''))
      .filter(Boolean),
  );

/**
 * Castigo por IP en memoria. Los puntos caducan: solo cuentan los de los últimos `strikeWindowMs`
 * (antes se acumulaban para siempre y tropiezos sueltos terminaban bloqueando una hora).
 */
export const createInMemoryIpBanList = (options: {
  maxStrikes: number;
  banWindowMs: number;
  strikeWindowMs?: number;
  exempt?: Set<string>;
  onEvent?: (event: IpBanEvent) => void;
}) => {
  const store = new Map<string, BanEntry>();
  const strikeWindowMs = options.strikeWindowMs ?? 10 * 60_000;
  const exempt = options.exempt ?? new Set<string>();

  const now = () => Date.now();
  const isExempt = (ip: string) => exempt.has((ip || '').replace(/^::ffff:/, ''));
  const recent = (entry: BanEntry, currentTime: number) =>
    entry.hits.filter((hit) => currentTime - hit.at < strikeWindowMs);

  const cleanup = (ip: string, currentTime = now()) => {
    const current = store.get(ip);
    if (!current) {
      return;
    }
    current.hits = recent(current, currentTime);
    if (current.bannedUntil <= currentTime && current.hits.length === 0) {
      store.delete(ip);
    }
  };

  // Barrido periódico para que el mapa no crezca sin límite.
  setInterval(() => {
    const currentTime = Date.now();
    for (const ip of [...store.keys()]) {
      cleanup(ip, currentTime);
    }
  }, 5 * 60_000).unref();

  const addStrike = (ip: string, weight = 1, motivo = 'sin motivo', ruta = '') => {
    const currentTime = now();
    const current = store.get(ip) || { hits: [], bannedUntil: 0 };
    if (isExempt(ip)) {
      return current;
    }
    const rutaLimpia = String(ruta || '').split('?')[0].slice(0, 200);
    current.hits = recent(current, currentTime);
    current.hits.push({ at: currentTime, weight: Math.max(1, weight) });
    const puntos = current.hits.reduce((sum, hit) => sum + hit.weight, 0);
    options.onEvent?.({ tipo: 'punto', ip, motivo, ruta: rutaLimpia, puntos });

    if (current.bannedUntil <= currentTime && puntos >= options.maxStrikes) {
      current.bannedUntil = currentTime + options.banWindowMs;
      current.hits = [];
      options.onEvent?.({
        tipo: 'bloqueo',
        ip,
        motivo,
        ruta: rutaLimpia,
        puntos,
        hastaIso: new Date(current.bannedUntil).toISOString(),
      });
    }

    store.set(ip, current);
    return current;
  };

  const isBanned = (ip: string) => {
    if (isExempt(ip)) {
      return false;
    }
    const current = store.get(ip);
    if (!current) {
      return false;
    }

    if (current.bannedUntil <= now()) {
      current.bannedUntil = 0;
      cleanup(ip);
      return false;
    }

    return true;
  };

  const retryAfterMs = (ip: string) => {
    const current = store.get(ip);
    if (!current || current.bannedUntil <= now()) {
      return 0;
    }

    return Math.max(0, current.bannedUntil - now());
  };

  return {
    addStrike,
    isBanned,
    retryAfterMs,
  };
};

export const createInMemoryRateLimiter = (options: {
  maxHits: number;
  windowMs: number;
  keyGenerator?: (ip: string, path: string) => string;
}) => {
  const store = new Map<string, RateLimitEntry>();

  // Periodic sweep to prevent unbounded Map growth
  setInterval(() => {
    const currentTime = Date.now();
    for (const [key, entry] of store) {
      if (entry.resetAt <= currentTime) {
        store.delete(key);
      }
    }
  }, 5 * 60_000).unref();

  return (ip: string, path: string) => {
    const now = Date.now();
    const key = options.keyGenerator ? options.keyGenerator(ip, path) : `${ip}:${path}`;
    const current = store.get(key);

    if (!current || current.resetAt <= now) {
      const nextState: RateLimitEntry = {
        hits: 1,
        resetAt: now + options.windowMs,
      };
      store.set(key, nextState);
      return {
        allowed: true,
        remaining: options.maxHits - 1,
        retryAfterMs: options.windowMs,
      };
    }

    current.hits += 1;

    const isAllowed = current.hits <= options.maxHits;
    return {
      allowed: isAllowed,
      remaining: Math.max(0, options.maxHits - current.hits),
      retryAfterMs: Math.max(0, current.resetAt - now),
    };
  };
};

export const createInMemoryWsConnectionGuard = (maxConnectionsPerIp: number) => {
  const activeConnections = new Map<string, ConnectionEntry>();

  const open = (ip: string) => {
    const current = activeConnections.get(ip) || { active: 0 };
    if (current.active >= maxConnectionsPerIp) {
      return {
        allowed: false,
        active: current.active,
      };
    }

    current.active += 1;
    activeConnections.set(ip, current);
    return {
      allowed: true,
      active: current.active,
    };
  };

  const close = (ip: string) => {
    const current = activeConnections.get(ip);
    if (!current) {
      return;
    }

    current.active = Math.max(0, current.active - 1);
    if (current.active === 0) {
      activeConnections.delete(ip);
      return;
    }

    activeConnections.set(ip, current);
  };

  return {
    open,
    close,
  };
};
