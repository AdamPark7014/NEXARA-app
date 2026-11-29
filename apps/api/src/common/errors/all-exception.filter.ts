import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { resumenInterno, rutaPatron } from './normalizar.js';
import {
  esLlaveSecreta,
  formaDe,
  mensajeSeguroParaLog,
  paramsParaLog,
  pathParaLog,
  usuarioParaLog,
} from './mascara-log.js';

/**
 * Nombres exactos cuyo valor nunca se escribe en el log. Se comparan en minúsculas contra `key.toLowerCase()`:
 * antes la lista traía `passwordHash` en camelCase y por eso nunca coincidía. Además de esta lista, una llave
 * se tacha si su nombre dice que es un secreto o un dato personal (`esLlaveSecreta`: `portalPassword`,
 * `counterpartyClabe`, `receptorRfc`...). Aquí no entra `code`: en un error HTTP es el código propio del error.
 */
export const LLAVES_SENSIBLES_LOG = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'newpassword',
  'currentpassword',
  'confirmpassword',
  'contrasena',
  'contraseña',
  'token',
  'access_token',
  'refresh_token',
  'refreshtoken',
  'authorization',
  'mfacode',
  'otp',
  'pin',
  'apikey',
  'api_key',
  'secret',
  'cookie',
]);

/** Hasta dónde baja `sanitizeValue`: un objeto con ciclos no debe reventar el filtro de errores. */
const PROFUNDIDAD_SANITIZAR = 8;
/** Largo máximo del JSON de `details` de un error HTTP en el log. */
const MAX_DETALLE_LOG = 500;
/** Cuántas líneas de la pila se escriben en el log. */
const MAX_LINEAS_PILA_LOG = 12;
const MAX_LARGO_LINEA_PILA = 300;

/** Cuántos mensajes de un arreglo de validación se escriben en el log. */
const MAX_MENSAJES_LOG = 20;

/**
 * El `message` del log con la misma forma que el de la respuesta (un arreglo de validación sigue siendo un
 * arreglo) pero sin data URLs, correos ni JWT, y con tope de largo.
 */
function mensajeParaLog(mensaje: unknown): string | string[] {
  if (Array.isArray(mensaje)) {
    return mensaje.slice(0, MAX_MENSAJES_LOG).map((m) => mensajeSeguroParaLog(m));
  }
  return mensajeSeguroParaLog(mensaje);
}

/**
 * Un marco real de la pila de Node: termina en `archivo:línea:columna` (con o sin paréntesis), en `(<anonymous>)` o en
 * `(index N)`. Un mensaje de varias líneas que imite «    at …» no pasa si no tiene esa forma.
 */
const RE_MARCO_PILA = /^\s+at\s.*(?::\d+:\d+\)?|\(<anonymous>\)|\(index \d+\))\s*$/;
/** Un marco de pila real mide muy por debajo de esto; una línea más larga no es un marco. */
const MAX_LARGO_MARCO_PILA = 1000;

/**
 * Las líneas «at …» de la pila, sin el mensaje del error: el mensaje de Prisma va antes de las líneas
 * `at` y trae el cuerpo de la consulta con los valores que mandó la persona.
 */
function pilaParaLog(stack: unknown): string {
  if (typeof stack !== 'string') return '';
  const marcos: string[] = [];
  for (const linea of stack.split('\n', 400)) {
    if (linea.length > MAX_LARGO_MARCO_PILA || !RE_MARCO_PILA.test(linea)) continue;
    marcos.push(linea.trim().slice(0, MAX_LARGO_LINEA_PILA));
    if (marcos.length >= MAX_LINEAS_PILA_LOG) break;
  }
  return marcos.join('\n');
}

/**
 * Lo que el log guarda en `details`: de una `HttpException`, su respuesta sin llaves sensibles y recortada a
 * 500 caracteres de JSON; de cualquier otro error, el resumen interno (modelo, acción, código de Prisma) y
 * las primeras 12 líneas «at» de la pila (no la primera línea, que es el mensaje). Nunca el mensaje original,
 * que en Prisma trae los valores enviados.
 */
function detallesParaLog(
  exception: unknown,
  clasificado: { details: unknown; interno?: string },
  sanitizar: (valor: unknown) => unknown,
): unknown {
  if (exception instanceof HttpException) {
    let json = '';
    try {
      json = JSON.stringify(sanitizar(clasificado.details)) ?? '';
    } catch {
      json = '';
    }
    return mensajeSeguroParaLog(json, MAX_DETALLE_LOG);
  }
  const stack = (exception as { stack?: unknown } | null | undefined)?.stack;
  return {
    interno: clasificado.interno ?? resumenInterno(exception),
    stack: pilaParaLog(stack),
  };
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  /**
   * `cajaNegra` es opcional: solo necesita `registrar`. Sin ella (las pruebas, un arranque parcial) el filtro
   * se comporta exactamente igual que antes.
   */
  constructor(
    private readonly logger: any,
    private readonly cajaNegra?: { registrar(ev: {
      metodo: string;
      ruta: string;
      estado: number;
      codigo?: string | null;
      mensaje?: unknown;
      usuarioId?: number | null;
      sinRuta?: boolean;
    }): void } | null,
  ) {}

  private isExpectedNoise404(pathname: string, method: string): boolean {
    if (method === 'POST' && pathname === '/') {
      return true;
    }

    return (
      pathname === '/' ||
      pathname === '/robots.txt' ||
      pathname === '/favicon.ico' ||
      pathname === '/appsettings.Production.json'
    );
  }

  private sanitizeValue(value: unknown, prof = 0): unknown {
    if (prof >= PROFUNDIDAD_SANITIZAR) {
      return '[...]';
    }

    if (Array.isArray(value)) {
      return value.map((item) => this.sanitizeValue(item, prof + 1));
    }

    if (value && typeof value === 'object') {
      const source = value as Record<string, unknown>;
      const sanitized: Record<string, unknown> = {};
      for (const [key, current] of Object.entries(source)) {
        if (LLAVES_SENSIBLES_LOG.has(key.toLowerCase()) || esLlaveSecreta(key)) {
          sanitized[key] = '[REDACTED]';
        } else {
          sanitized[key] = this.sanitizeValue(current, prof + 1);
        }
      }
      return sanitized;
    }

    return value;
  }

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const clasificado = clasificarError(exception);
    const { status, errorCode, code, details } = clasificado;
    // Lo que ve el cliente: igual que siempre (un arreglo de validación sigue siendo un arreglo).
    // Se asigna como `string` porque así se tipaba antes; el consejo de abajo lo usa tal cual.
    const message = clasificado.mensajeRespuesta as string;

    // Keep expected public internet probes out of error-level noise.
    // Desde el 07-11 solo un 5xx es `error`: un 4xx (sección SEO sin publicar, escáneres que piden
    // /phpinfo.php, sesión vencida) es culpa de quien llama y antes eran ~800 «errores» al día que
    // tapaban los de verdad.
    const esRuido404 = status === 404 && this.isExpectedNoise404(request.url, request.method);
    const evento = esRuido404 ? 'API Not Found (noise)' : status < 500 ? 'API Client Error' : 'API Exception';

    // Lo que se escribe en el log NO es lo que se responde: aquí el usuario es solo {id, roleKey, isClient},
    // el cuerpo y el query van reducidos a su forma (qué campos llegaron, no sus valores), la ruta y los
    // parámetros sin tokens y los detalles sin el mensaje interno de Prisma. Ver `mascara-log.ts`.
    const payload = {
      timestamp: new Date().toISOString(),
      // `message` pisa la etiqueta del primer argumento en el JSON de winston: `evento` la conserva.
      evento,
      ruta: rutaPatron(request),
      path: pathParaLog(request.originalUrl ?? request.url),
      method: request.method,
      status,
      message: mensajeParaLog(message),
      errorCode,
      details: detallesParaLog(exception, clasificado, (valor) => this.sanitizeValue(valor)),
      user: usuarioParaLog((request as any).user),
      body: formaDe(request.body),
      query: formaDe(request.query),
      params: paramsParaLog(request.params),
    };

    if (status < 500) {
      this.logger.warn(evento, payload);
    } else {
      this.logger.error(evento, payload);
    }

    // Caja negra: la cuenta por hora de cada error. El ruido de escáneres (404 esperados) no entra.
    if (this.cajaNegra && !esRuido404) {
      try {
        const quien = Number((request as any).user?.id);
        this.cajaNegra.registrar({
          metodo: request.method,
          ruta: payload.ruta,
          estado: status,
          codigo: code ?? errorCode,
          mensaje: clasificado.message,
          usuarioId: Number.isInteger(quien) && quien > 0 ? quien : null,
          // Un 404 de una URL que ningún controlador atiende (un escáner): todos van al mismo renglón.
          sinRuta: status === 404 && typeof (request as any).route?.path !== 'string',
        });
      } catch {
        // la caja negra jamás cambia una respuesta
      }
    }

    // Suggest possible solutions for common errors
    // Un error que ya dice su causa con un código no lleva el consejo genérico de su estado.
    const suggestions = code ? [] : suggestErrorSolutions(status, errorCode, message, details);

    response.status(status).json({
      statusCode: status,
      errorCode,
      ...(code ? { code } : {}),
      message,
      suggestions,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}

/** Un error ya clasificado: lo que se responde al cliente y lo que se guarda para entenderlo después. */
export type ErrorClasificado = {
  status: number;
  /**
   * El mensaje en una sola línea, para la bitácora y los logs. Si el error trae varios mensajes
   * (validación), van unidos con « | ». Para responder al cliente se usa `mensajeRespuesta`.
   */
  message: string;
  /** Lo que recibe el cliente en `message`: idéntico a como siempre (un arreglo sigue siendo arreglo). */
  mensajeRespuesta: string | string[];
  errorCode: string;
  /** Código propio del error (`JORNADA_NO_ABIERTA`…): web y apps lo buscan para saber qué hacer. */
  code?: string;
  details: any;
  /** Qué falló y dónde, sin valores entre comillas ni números. Solo para errores que no son HttpException. */
  interno?: string;
};

function mensajeEnUnaLinea(mensaje: unknown): string {
  if (typeof mensaje === 'string') return mensaje;
  if (Array.isArray(mensaje)) return mensaje.map((m) => (typeof m === 'string' ? m : String(m))).join(' | ');
  try {
    return JSON.stringify(mensaje) ?? '';
  } catch {
    return '';
  }
}

/**
 * Qué estado, `errorCode`, código propio y mensaje le corresponden a una excepción. Es lo que
 * el filtro responde al cliente, y lo comparten la bitácora de rechazos y la caja negra para
 * guardar lo mismo que vio quien llamó (más un resumen interno sin valores entre comillas ni números).
 */
export function clasificarError(exception: unknown): ErrorClasificado {
  let status: number = HttpStatus.INTERNAL_SERVER_ERROR;
  let message: string | string[] = 'Internal server error';
  let errorCode = 'INTERNAL_ERROR';
  let code: string | undefined;
  let details: any = {};
  let interno: string | undefined;

  if (exception instanceof HttpException) {
    status = exception.getStatus();
    const res = exception.getResponse();
    if (typeof res === 'string') {
      message = res;
    } else if (typeof res === 'object' && res !== null) {
      message = (res as any).message || message;
      code = codigoPropio((res as any).code);
      errorCode = (res as any).error || code || errorCode;
      details = res;
    }
  } else {
    if (exception instanceof Error) {
      const mapped = mapPrismaError(exception) ?? mapMulterError(exception);
      if (mapped) {
        status = mapped.status;
        message = mapped.message;
        errorCode = mapped.errorCode;
      } else {
        // Nunca se devuelve al cliente el mensaje interno de un error no
        // controlado: los de Prisma incluyen la forma de la consulta y los
        // nombres de las columnas. Se registra completo y se responde genérico.
        message = 'Error interno del servidor';
      }
      details = { originalMessage: exception.message, stack: exception.stack };
    }
    interno = resumenInterno(exception);
  }

  return {
    status,
    message: mensajeEnUnaLinea(message),
    mensajeRespuesta: message,
    errorCode,
    ...(code ? { code } : {}),
    details,
    ...(interno ? { interno } : {}),
  };
}

/**
 * El `code` que un servicio pone en su excepción (`{ code: 'JORNADA_NO_ABIERTA', message }`).
 * Solo pasa si tiene forma de código (mayúsculas, dígitos y guion bajo): nunca un texto libre.
 */
export function codigoPropio(valor: unknown): string | undefined {
  return typeof valor === 'string' && /^[A-Z][A-Z0-9_]{2,63}$/.test(valor) ? valor : undefined;
}

/**
 * Traduce errores de Prisma a respuestas HTTP correctas.
 *
 * Sin esto, un parámetro de ruta no numérico (`/api/warehouse/abc`) llegaba al
 * motor como `NaN`, Prisma lanzaba un error de validación y el cliente recibía
 * un 500 con la forma completa de la consulta: tabla, columnas y tipos. Son 87
 * los puntos del código que convierten parámetros sin validar, así que se
 * resuelve aquí una sola vez en lugar de parchear cada uno.
 */
export function mapPrismaError(
  error: Error,
): { status: number; message: string; errorCode: string } | null {
  const name = error.constructor?.name ?? error.name;

  if (name === 'PrismaClientValidationError') {
    return {
      status: HttpStatus.BAD_REQUEST,
      message: 'Parámetros de la petición inválidos',
      errorCode: 'INVALID_REQUEST',
    };
  }

  if (name === 'PrismaClientKnownRequestError') {
    const code = (error as unknown as { code?: string }).code;
    switch (code) {
      case 'P2025':
        return {
          status: HttpStatus.NOT_FOUND,
          message: 'Recurso no encontrado',
          errorCode: 'NOT_FOUND',
        };
      case 'P2002':
        return {
          status: HttpStatus.CONFLICT,
          message: 'Ya existe un registro con esos datos',
          errorCode: 'DUPLICATE',
        };
      case 'P2003':
        return {
          status: HttpStatus.BAD_REQUEST,
          message: 'Referencia inválida a otro registro',
          errorCode: 'INVALID_REFERENCE',
        };
      // Texto más largo que la columna (p. ej. un título de más de 200 caracteres).
      case 'P2000':
        return {
          status: HttpStatus.BAD_REQUEST,
          message: 'Uno de los textos es demasiado largo: acórtalo e intenta de nuevo.',
          errorCode: 'VALUE_TOO_LONG',
        };
      case 'P2034':
        return {
          status: HttpStatus.CONFLICT,
          message: 'Otro cambio se guardó al mismo tiempo: vuelve a intentarlo.',
          errorCode: 'WRITE_CONFLICT',
        };
      default:
        return null;
    }
  }

  return null;
}

/**
 * Traduce a HTTP los errores de subida que Nest deja pasar.
 *
 * Nest 10 distingue los errores de multer por el texto del mensaje, no por el
 * código, y multer 2 ya cambió ese texto («Unexpected field» pasó a «Unexpected
 * file field») y agregó códigos que Nest no conoce. Sin esto, mandar más archivos
 * de los permitidos o en un campo equivocado respondía 500 en lugar de 400.
 */
export function mapMulterError(
  error: Error,
): { status: number; message: string; errorCode: string } | null {
  if ((error.constructor?.name ?? error.name) !== 'MulterError') {
    return null;
  }

  switch ((error as unknown as { code?: string }).code) {
    case 'LIMIT_FILE_SIZE':
      return {
        status: HttpStatus.PAYLOAD_TOO_LARGE,
        message: 'El archivo es demasiado grande.',
        errorCode: 'FILE_TOO_LARGE',
      };
    case 'LIMIT_UNEXPECTED_FILE':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'Se enviaron más archivos de los permitidos o en un campo no esperado.',
        errorCode: 'UNEXPECTED_FILE',
      };
    // El flujo del archivo se rompió de nuestro lado: no es culpa de quien sube.
    case 'STREAM_DESTROYED':
      return null;
    default:
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'La subida no es válida: revisa los archivos e intenta de nuevo.',
        errorCode: 'INVALID_UPLOAD',
      };
  }
}

function suggestErrorSolutions(status: number, _errorCode: string, message: string, details: any): string[] {
  // Add more rules as needed for your project
  const suggestions: string[] = [];
  if (status === 400) {
    suggestions.push('Verifica los datos enviados.');
    if (message.includes('required')) suggestions.push('Faltan campos obligatorios.');
  }
  if (status === 401 || status === 403) {
    suggestions.push('Revisa tus credenciales o permisos.');
  }
  if (status === 404) {
    suggestions.push('Revisa si el recurso existe o la URL es correcta.');
  }
  if (status === 409) {
    suggestions.push('Conflicto de datos. Verifica duplicados o integridad.');
  }
  if (status === 500) {
    suggestions.push('Contacta al soporte técnico con el código de error.');
    if (details && details.stack && details.stack.includes('Prisma')) {
      suggestions.push('Error de base de datos. Revisa la conexión y migraciones.');
    }
  }
  return suggestions;
}
