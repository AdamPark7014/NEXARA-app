import {
  CallHandler,
  ExecutionContext,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { SSE_METADATA } from '@nestjs/common/constants';
import { CompanyService } from '../../company/company.service.js';
import { getClientIpFromRequestMeta } from '../security/security.utils.js';
import { runWithTenant, runWithTenantAsync, type TenantStore } from './tenant-context.js';

/** Mayor valor que cabe en una columna `Int` de Postgres: una empresa no puede tener un id más grande. */
const MAX_ID_EMPRESA = 2_147_483_647;
/** Lo más seguido que se anota en el log una ruta sin sesión atendida sin empresa (en una caída de la base serían miles). */
const AVISO_CADA_MS = 60_000;

/**
 * Resuelve la empresa activa desde `X-Company-Id` (o primaria) y la adjunta a `req.companyId`.
 * Valida membresía UserCompany excepto super_admin. Sin persona no hay membresía que validar, así que ahí la
 * cabecera no cuenta (ver `empresaSinPersona`).
 * Propaga el contexto vía AsyncLocalStorage para middleware Prisma fail-closed.
 *
 * Si la empresa de alguien CON sesión (persona, portal de cliente o sucursal, llave de API) no se puede resolver, por el
 * error que sea (la base, una empresa que no existe, una cabecera imposible), la petición se rechaza: nunca se atiende
 * «sin empresa», porque varias consultas del sistema usan `companyId != null ? { companyId } : {}` y con nulo abrirían
 * TODAS las empresas. Las rutas sin sesión (health, login, webhooks, sitio público) sí siguen sin empresa si la
 * resolución falla: ahí no hay a quién pertenezca nada y el health no debe caerse con la base.
 *
 * Una ruta `@Sse` devuelve un flujo que no termina: se le pasan los eventos tal cual llegan, dentro del mismo contexto
 * de empresa, y se cancela cuando el cliente se va. Si la empresa no se puede resolver, el cliente recibe HTTP 200 (Nest
 * ya mandó los encabezados del flujo) y un evento `event: error`: con el mensaje del 403 o del 404, o con un
 * «Internal Server Error» genérico; nunca el texto interno del fallo (ver `errorParaElFlujo`). Las respuestas normales
 * siguen entregando el último valor.
 *
 * Cast `as any` + require local rxjs evita conflicto de tipos por rxjs duplicado en monorepo
 * (mismo patrón que IdempotencyInterceptor).
 */
@Injectable()
export class TenantInterceptor implements NestInterceptor {
  private readonly logger = new Logger(TenantInterceptor.name);
  private ultimoAvisoMs = 0;
  private avisosOmitidos = 0;

  constructor(private readonly companyService: CompanyService) {}

  intercept(context: ExecutionContext, next: CallHandler): any {
    const req = context.switchToHttp().getRequest();

    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { from, Observable, lastValueFrom } = require('rxjs');

    if (esFlujoSse(context)) {
      // Frío: empieza al suscribirse y se cancela al desuscribirse, que es lo que hace Nest cuando el cliente se va.
      return new Observable((subscriber: any) => {
        let cancelado = false;
        let interno: { unsubscribe(): void } | undefined;
        this.contextoDeLaPeticion(req).then(
          (store) => {
            if (cancelado) return;
            try {
              // El flujo se suscribe DENTRO del contexto: los temporizadores y promesas que crea lo heredan y lo
              // conservan durante toda su vida.
              interno = runWithTenant(store, () =>
                next.handle().subscribe({
                  next: (valor: unknown) => subscriber.next(valor),
                  error: (e: unknown) => subscriber.error(e),
                  complete: () => subscriber.complete(),
                }),
              );
              if (cancelado) interno?.unsubscribe();
            } catch (e) {
              subscriber.error(this.errorParaElFlujo(e));
            }
          },
          (e) => subscriber.error(this.errorParaElFlujo(e)),
        );
        return () => {
          cancelado = true;
          interno?.unsubscribe();
        };
      });
    }

    return from(
      this.contextoDeLaPeticion(req).then((store) =>
        runWithTenantAsync(store, () => lastValueFrom(next.handle())),
      ),
    );
  }

  /**
   * Nest no pasa por el filtro de excepciones el error de un flujo `@Sse`: copia `err.message` a un `event: error` y lo
   * manda al cliente. En una ruta normal el mismo fallo sale como un 500 genérico. Aquí solo se entregan tal cual los
   * errores HTTP (403, 404: su mensaje ya es para el cliente); cualquier otro, como la base caída, que trae en su texto
   * el host y el puerto internos, llega como un 500 genérico y la causa real se anota en el log, que es lo que haría el
   * filtro de una ruta normal. Los errores que el propio controlador emite dentro del flujo no pasan por aquí.
   */
  private errorParaElFlujo(e: unknown): unknown {
    if (e instanceof HttpException) return e;
    const mensaje = e instanceof Error ? e.message : String(e);
    this.logger.error(`Flujo @Sse: no se pudo abrir (${mensaje})`, e instanceof Error ? e.stack : undefined);
    return new InternalServerErrorException();
  }

  /** Resuelve la empresa de la petición, la deja en `req` y devuelve el contexto con el que debe correr el controlador. */
  private async contextoDeLaPeticion(req: any): Promise<TenantStore> {
    // El autor viaja en el contexto para que el middleware de auditoría de
    // Prisma pueda sellar `AuditLog.userId` sin tocar cada servicio.
    const authorId =
      req.user?.id != null && Number.isFinite(Number(req.user.id)) && Number(req.user.id) > 0
        ? Number(req.user.id)
        : null;

    // Origen de la petición para las columnas homónimas de AuditLog. Se
    // recortan a la longitud de columna (45 / 500) para que un user-agent
    // largo no tumbe el INSERT de auditoría.
    const rawUserAgent = req.headers?.['user-agent'];
    const requestMeta = {
      ipAddress: getClientIpFromRequestMeta(req.headers?.['x-forwarded-for'], req.ip).slice(0, 45),
      userAgent: typeof rawUserAgent === 'string' ? rawUserAgent.slice(0, 500) : null,
    };

    // Si ApiKeyAuthGuard ya resolvió empresa, no sobrescribir — sí propagar ALS.
    if (req.apiKeyId && req.companyId != null) {
      const companyId = Number(req.companyId);
      return { companyId, bypass: false, userId: authorId, ...requestMeta };
    }

    const raw = req.headers?.['x-company-id'] ?? req.headers?.['X-Company-Id'];
    const headerId = raw != null && String(raw).trim() !== '' ? Number(raw) : undefined;
    const cabecera = Number.isFinite(headerId) ? headerId : undefined;
    const userId = req.user?.id != null ? Number(req.user.id) : undefined;
    const isSuperAdmin = Boolean(req.user?.isSuperAdmin || req.user?.roleKey === 'super_admin');
    const esPersona = Boolean(userId && userId > 0);
    const conSesion = this.conSesion(req);

    // Una cabecera que no puede ser el id de ninguna empresa (1.5, -3, 99999999999) no es una empresa a la que la persona
    // tenga acceso. Medido con el cliente Prisma 5.22 y Postgres 17, antes de este rechazo: un decimal NO fallaba, Prisma lo
    // truncaba (1.9 se leía como 1 y, si la persona era de la empresa 1, entraba a ella con una cabecera que no es su id);
    // un negativo o un decimal menor que uno no encontraba nada (403 para una persona normal, 404 tragado para un super
    // administrador); y solo una cifra que no cabe en la columna Int (más de 2,147,483,647) hacía fallar la consulta, error
    // que se tragaba y dejaba la petición sin empresa.
    if (esPersona && cabecera !== undefined && cabecera !== 0 && !esIdDeEmpresaPosible(cabecera)) {
      throw new ForbiddenException('No tienes acceso a esta empresa');
    }

    try {
      const company = esPersona
        ? await this.companyService.resolveForUser({ companyId: cabecera, userId, isSuperAdmin })
        : await this.companyService.resolve(this.empresaSinPersona(req, cabecera));
      req.companyId = company?.id ?? null;
      req.company = company ?? null;
    } catch (err) {
      // Con sesión no hay «sin empresa»: ni la base caída, ni una empresa que no existe, ni nada.
      if (err instanceof ForbiddenException || conSesion) throw err;
      this.avisarSinEmpresa(req, err);
      req.companyId = null;
      req.company = null;
    }

    const companyId =
      req.companyId != null && Number.isFinite(Number(req.companyId))
        ? Number(req.companyId)
        : null;

    // Super-admin without explicit company still must not auto-leak; they pick a tenant.
    return { companyId, bypass: false, userId: authorId, ...requestMeta };
  }

  /**
   * Quién llama está identificado: una persona, un token de portal (cliente o sucursal) o una llave de API. Lo pone el
   * guardia, que corre antes que el interceptor. Una ruta sin guardia (health, login, webhooks, sitio público) no tiene
   * `req.user`.
   */
  private conSesion(req: any): boolean {
    return Boolean(req.user) || Boolean(req.apiKeyId);
  }

  /**
   * Una ruta sin sesión se atiende sin empresa cuando no se pudo resolver. Antes no quedaba rastro; ahora una línea en el
   * log (nombre y código del error, nunca su texto ni la URL con su query), como máximo una por minuto.
   */
  private avisarSinEmpresa(req: any, err: unknown): void {
    const ahora = Date.now();
    if (ahora - this.ultimoAvisoMs < AVISO_CADA_MS) {
      this.avisosOmitidos += 1;
      return;
    }
    const omitidos = this.avisosOmitidos;
    this.ultimoAvisoMs = ahora;
    this.avisosOmitidos = 0;
    const e = err as { name?: unknown; code?: unknown } | null | undefined;
    const nombre = typeof e?.name === 'string' ? e.name : 'Error';
    const codigo = typeof e?.code === 'string' ? ` ${e.code}` : '';
    const plantilla = typeof req?.route?.path === 'string' ? req.route.path : '(ruta sin plantilla)';
    this.logger.warn(
      `Sin sesión y sin empresa: no se pudo resolver (${nombre}${codigo}) en ${String(req?.method ?? '?')} ${plantilla}; ` +
        `la petición sigue sin empresa.` +
        (omitidos > 0 ? ` (${omitidos} más desde el último aviso)` : ''),
    );
  }

  /**
   * La empresa de quien no es una persona: una ruta sin guardia, donde no existe `req.user`, o un token de portal,
   * que trae `id: null`. `undefined` es la principal. La cabecera no cuenta: con ella, un cliente del portal leía los
   * borradores de otra empresa.
   */
  private empresaSinPersona(req: any, cabecera?: number): number | undefined {
    // Portales: la dice su token firmado.
    if (req.user?.isClient || req.user?.isBranchUser) {
      const delToken = Number(req.user.companyId);
      return Number.isFinite(delToken) && delToken > 0 ? delToken : undefined;
    }
    // SCIM con el secreto de la plataforma: elige empresa con la cabecera (`ScimController.companyIdFrom`).
    return req.scimLegacyAuth ? cabecera : undefined;
  }
}

/** ¿Puede ser el id de una empresa? Un entero positivo que cabe en la columna. */
function esIdDeEmpresaPosible(id: number): boolean {
  return Number.isInteger(id) && id >= 1 && id <= MAX_ID_EMPRESA;
}

/** ¿La ruta es un `@Sse`? Nest lo anota en el método. Tolera contextos simulados sin `getHandler`. */
function esFlujoSse(context: ExecutionContext): boolean {
  try {
    const manejador = typeof context.getHandler === 'function' ? context.getHandler() : undefined;
    return typeof manejador === 'function' && Reflect.getMetadata(SSE_METADATA, manejador) === true;
  } catch {
    return false;
  }
}
