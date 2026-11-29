import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NestInterceptor,
  Optional,
} from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { CompanyService } from '../../company/company.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { leerModoPiloto, type ModoPiloto } from '../piloto/interruptor-piloto.js';
import { ALMACEN_CLAVES, AlmacenPrisma, type AlmacenClaves } from './almacen-claves.js';
import { huellaDeClave, validarClaveIdempotencia } from './clave-idempotencia.js';
import {
  CLAVE_PILOTO_IDEMPOTENCIA,
  ESPERA_EN_CURSO_MS,
  LIMPIEZA_CADA_MS,
  METODOS_QUE_CAMBIAN,
  PASO_ESPERA_MS,
  VIDA_EN_CURSO_SEG,
  VIDA_TERMINADA_SEG,
  cuerpoDemasiadoGrande,
  esMultipart,
  huellaDePeticion,
  leerRespuestaGuardada,
  partirUrl,
  rutaCubierta,
  serializarRespuesta,
  type RespuestaGuardada,
} from './idempotencia-reglas.js';

/** De quién es la clave: una persona (o una llave de API) dentro de una empresa. */
type Dueno = { companyId: number; userId: number | null; principal: string };

type Decision =
  | { tipo: 'pasar' }
  | { tipo: 'ejecutar'; id: number; companyId: number }
  | { tipo: 'repetir'; status: number; respuesta: RespuestaGuardada }
  | { tipo: 'cuerpo-distinto' }
  | { tipo: 'en-curso' };

/**
 * `Idempotency-Key` para cualquier ruta que cambia datos (POST, PUT, PATCH y DELETE): si una app reenvía lo mismo
 * porque no supo si el primer envío llegó, el servidor contesta lo que ya había contestado en vez de hacerlo dos veces.
 *
 * INTERRUPTOR `piloto.idempotencia` (sin fila = `observar`):
 *   - `apagado` : no toca nada.
 *   - `observar`: guarda la clave y su respuesta y CUENTA cuántas peticiones habría contestado desde lo guardado
 *                 (`responseBody.repeticiones` en la fila, el log y `contadores`), pero deja correr la petición como
 *                 hoy: nunca contesta, nunca rechaza.
 *   - `activo`  : contesta lo guardado (mismo código y mismo cuerpo, con la cabecera `Idempotent-Replayed: true`).
 *
 * POR QUÉ NO HACÍA NADA ANTES (léelo antes de moverlo)
 * ----------------------------------------------------
 * Los interceptores globales corren en el orden en que se registran sus módulos, y éste (en `AuditModule`) quedaba ANTES
 * de `TenantInterceptor` (en `CompanyModule`): `req.companyId` aún no existía, y sin empresa salía sin guardar ni
 * comparar nada. La tabla `idempotency_keys` tenía 0 filas aunque las apps mandaban la cabecera. Ahora la empresa se
 * resuelve aquí mismo, con la misma llamada que usa `TenantInterceptor` (`CompanyService.resolveForUser`), así que
 * no depende de quién corra primero. Si no se puede resolver con certeza (portales, rutas sin sesión, una empresa
 * que la persona no tiene), no hace nada y la petición sigue su camino: quien pone el 403 sigue siendo `TenantInterceptor`.
 *
 * DISEÑO
 *   - Aislamiento: la clave se guarda como `<dueño>:<huella SHA-256 de la clave>` dentro de la empresa (índice único
 *     `companyId, key, method, path`), así que una clave de una persona jamás encuentra la fila de otra persona ni
 *     de otra empresa, ni siquiera con la misma clave y la misma ruta. Además se vuelve a comprobar el dueño al leer.
 *   - Reclamar la clave es atómico (`INSERT … ON CONFLICT DO NOTHING`): de dos peticiones simultáneas con la misma
 *     clave solo una ejecuta. La otra, en `activo`, espera hasta 4 s a que termine la primera y contesta lo mismo; si
 *     sigue sin terminar, 425 con `Retry-After` (las apps reintentan un 425; un 409 lo descartan como definitivo).
 *   - Solo se guarda una respuesta 2xx. Un error (excepción o 4xx/5xx) suelta la clave para que el reintento corra.
 *   - Una petición «en curso» vive 120 s: si el proceso muere a medias, otra petición puede tomarla.
 *   - Una respuesta terminada vive 24 h; las vencidas se borran solas (a lo más cada 10 min por proceso).
 *   - NO cubre: las notas del historial (`POST /api/expediente/:tipo/:id/notas`, que guardan su propia clave sin límite de
 *     tiempo: ver `ExpedienteService.comentar`); rutas de sesión, contraseñas y portales; archivos (`multipart/*`); cuerpos de más de 1 MB; respuestas de
 *     más de 100,000 caracteres, que no son JSON, o que traen llaves de secreto (`token`, `password`…). Esas peticiones
 *     se dejan correr como si no hubiera cabecera.
 *   - Una clave inválida (muy corta, muy larga o con caracteres raros) se ignora; ya no responde 409.
 *   - Cualquier falla del almacén deja pasar la petición (la protección es un extra, no un requisito).
 *
 * Cast `as any` + require local de rxjs: evita el conflicto de tipos por rxjs duplicado en el monorepo.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger('Idempotencia');
  private readonly almacen: AlmacenClaves;
  private servicioEmpresa: CompanyService | null | undefined;
  private ultimaLimpieza = 0;

  /** Solo las pruebas los cambian. */
  esperaEnCursoMs = ESPERA_EN_CURSO_MS;
  pasoEsperaMs = PASO_ESPERA_MS;

  /** Lo que ha pasado en este proceso desde que arrancó. Lo que importa para dimensionar vive también en la tabla. */
  readonly contadores = {
    reclamadas: 0,
    terminadas: 0,
    repeticiones: 0,
    repetidasContestadas: 0,
    enCurso: 0,
    cuerposDistintos: 0,
    noGuardadas: 0,
    sinEmpresa: 0,
    fallosDelAlmacen: 0,
  };

  constructor(
    private readonly prisma: PrismaService,
    /** Para buscar `CompanyService` sin que `AuditModule` tenga que importar `CompanyModule`. */
    @Optional() private readonly moduleRef?: ModuleRef,
    @Optional() @Inject(ALMACEN_CLAVES) almacen?: AlmacenClaves,
  ) {
    this.almacen = almacen ?? new AlmacenPrisma(prisma as any);
  }

  async intercept(context: ExecutionContext, next: CallHandler): Promise<any> {
    if (context.getType() !== 'http') return next.handle();
    const http = context.switchToHttp();
    const req = http.getRequest<any>();
    const res = http.getResponse<any>();

    const metodo = String(req?.method || '').toUpperCase();
    if (!METODOS_QUE_CAMBIAN.has(metodo)) return next.handle();
    const key = validarClaveIdempotencia(req?.headers?.['idempotency-key']);
    if (!key) return next.handle();

    const { ruta, consulta } = partirUrl(req?.originalUrl || req?.url);
    if (!rutaCubierta(ruta)) return next.handle();
    if (esMultipart(req?.headers?.['content-type']) || cuerpoDemasiadoGrande(req?.headers?.['content-length'])) {
      return next.handle();
    }

    const modo = await leerModoPiloto(this.prisma as any, CLAVE_PILOTO_IDEMPOTENCIA, 'observar');
    if (modo === 'apagado') return next.handle();

    let decision: Decision;
    try {
      const dueno = await this.resolverDueno(req);
      if (!dueno) {
        this.contadores.sinEmpresa += 1;
        return next.handle();
      }
      this.limpiarSiToca();
      decision = await this.decidir({
        modo,
        dueno,
        key: `${dueno.principal}:${huellaDeClave(key)}`,
        metodo,
        ruta,
        huella: huellaDePeticion(consulta, req?.body),
      });
    } catch (e) {
      this.contadores.fallosDelAlmacen += 1;
      this.logger.warn(`no se pudo usar la clave de idempotencia; la petición sigue sin ella: ${(e as Error)?.name ?? 'error'}`);
      return next.handle();
    }

    switch (decision.tipo) {
      case 'pasar':
        return next.handle();
      case 'repetir': {
        this.contadores.repetidasContestadas += 1;
        res?.status?.(decision.status);
        res?.setHeader?.('Idempotent-Replayed', 'true');
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { of } = require('rxjs');
        return of(decision.respuesta.vacio ? undefined : decision.respuesta.cuerpo);
      }
      case 'cuerpo-distinto':
        throw new HttpException('Esa clave ya se usó con otros datos. Usa una clave nueva para este envío.', 409);
      case 'en-curso':
        res?.setHeader?.('Retry-After', '2');
        throw new HttpException('Esta petición ya se está procesando. Espera unos segundos y vuelve a intentar.', 425);
      case 'ejecutar':
        return this.ejecutar(next, res, decision.companyId, decision.id);
    }
  }

  /** Corre la petición reclamada y, al terminar bien, guarda su respuesta; si falla, suelta la clave. */
  private ejecutar(next: CallHandler, res: any, companyId: number, id: number): any {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { from, throwError } = require('rxjs');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { mergeMap, catchError, finalize } = require('rxjs/operators');
    const estado = { resuelta: false };

    return (next.handle() as any).pipe(
      mergeMap(async (dato: unknown) => {
        if (estado.resuelta) return dato;
        estado.resuelta = true;
        await this.guardarRespuesta(id, companyId, res, dato);
        return dato;
      }),
      catchError((error: unknown) => {
        const suelta = estado.resuelta ? Promise.resolve() : this.liberar(id, companyId);
        estado.resuelta = true;
        return from(suelta).pipe(mergeMap(() => throwError(() => error)));
      }),
      // Sin valor y sin error (se cortó o no emitió nada): la clave no se queda «en curso» hasta vencer.
      finalize(() => {
        if (estado.resuelta) return;
        estado.resuelta = true;
        void this.liberar(id, companyId);
      }),
    );
  }

  private async guardarRespuesta(id: number, companyId: number, res: any, dato: unknown): Promise<void> {
    try {
      const status = Number(res?.statusCode) || 200;
      // Solo se repite un éxito: un error se reintenta de verdad.
      if (status < 200 || status >= 300) return void (await this.liberar(id, companyId));
      const serializada = serializarRespuesta(dato);
      if (!serializada.ok) {
        this.contadores.noGuardadas += 1;
        this.logger.log(`la respuesta no se guardó (${serializada.motivo}); esa petición queda sin protección`);
        return void (await this.liberar(id, companyId));
      }
      const guardada = await this.almacen.completar(id, companyId, status, serializada.json, VIDA_TERMINADA_SEG);
      if (guardada) this.contadores.terminadas += 1;
    } catch (e) {
      this.contadores.fallosDelAlmacen += 1;
      this.logger.warn(`no se pudo guardar la respuesta de la clave: ${(e as Error)?.name ?? 'error'}`);
      await this.liberar(id, companyId);
    }
  }

  private async liberar(id: number, companyId: number): Promise<void> {
    try {
      await this.almacen.liberar(id, companyId);
    } catch {
      // Si no se pudo soltar, la clave vence sola a los 120 s.
    }
  }

  private async decidir(p: { modo: ModoPiloto; dueno: Dueno; key: string; metodo: string; ruta: string; huella: string }): Promise<Decision> {
    const { dueno } = p;
    const limite = Date.now() + this.esperaEnCursoMs;
    let contadaEnCurso = false;
    for (;;) {
      const r = await this.almacen.reclamar({
        companyId: dueno.companyId,
        key: p.key,
        method: p.metodo,
        path: p.ruta,
        requestHash: p.huella,
        userId: dueno.userId,
        vidaEnCursoSeg: VIDA_EN_CURSO_SEG,
      });
      if (r.estado === 'nuevo') {
        this.contadores.reclamadas += 1;
        return { tipo: 'ejecutar', id: r.id, companyId: dueno.companyId };
      }

      const fila = r.fila;
      // La clave ya lleva al dueño; esto es el cinturón: jamás se contesta con la fila de otra persona.
      if (fila.id !== 0 && fila.userId !== dueno.userId) {
        this.logger.warn('la clave guardada es de otra persona; la petición sigue sin ella');
        return { tipo: 'pasar' };
      }

      if (fila.terminada) {
        if (fila.requestHash && fila.requestHash !== p.huella) {
          this.contadores.cuerposDistintos += 1;
          if (p.modo !== 'activo') {
            await this.contar(fila.id, dueno.companyId, 'cuerposDistintos');
            this.logger.log(`observar: ${p.metodo} ${p.ruta}: la misma clave llegó con otros datos; no se rechazó`);
            return { tipo: 'pasar' };
          }
          return { tipo: 'cuerpo-distinto' };
        }
        this.contadores.repeticiones += 1;
        if (p.modo !== 'activo') {
          await this.contar(fila.id, dueno.companyId, 'repeticiones');
          this.logger.log(`observar: ${p.metodo} ${p.ruta}: la clave ya estaba guardada; se habría contestado desde lo guardado`);
          return { tipo: 'pasar' };
        }
        const respuesta = leerRespuestaGuardada(fila.responseBody);
        // Una forma que no se conoce no se repite a ciegas: la petición corre como siempre.
        if (!respuesta) return { tipo: 'pasar' };
        return { tipo: 'repetir', status: fila.statusCode, respuesta };
      }

      // Otra petición con la misma clave sigue trabajando.
      if (!contadaEnCurso) {
        contadaEnCurso = true;
        this.contadores.enCurso += 1;
      }
      if (p.modo !== 'activo') {
        this.logger.log(`observar: ${p.metodo} ${p.ruta}: la misma clave llegó mientras la primera seguía en curso; no se detuvo`);
        return { tipo: 'pasar' };
      }
      if (Date.now() >= limite) return { tipo: 'en-curso' };
      await this.esperar(this.pasoEsperaMs);
    }
  }

  private async contar(id: number, companyId: number, campo: 'repeticiones' | 'cuerposDistintos'): Promise<void> {
    try {
      await this.almacen.contar(id, companyId, campo);
    } catch {
      // Contar es un extra: el contador del log y de memoria ya quedó.
    }
  }

  /** Aparte para que las pruebas no esperen de verdad. */
  protected esperar(ms: number): Promise<void> {
    return new Promise((listo) => setTimeout(listo, ms));
  }

  /** Borra las claves vencidas sin detener a nadie: a lo más una vez cada 10 minutos por proceso. */
  private limpiarSiToca(): void {
    const ahora = Date.now();
    if (ahora - this.ultimaLimpieza < LIMPIEZA_CADA_MS) return;
    this.ultimaLimpieza = ahora;
    void this.almacen.purgar().catch(() => undefined);
  }

  /**
   * La empresa y la persona de la petición, con las mismas reglas de `TenantInterceptor`: una llave de API trae su
   * empresa de la guardia; una persona la resuelve `CompanyService.resolveForUser` con `X-Company-Id` (y exige
   * membresía, salvo el administrador de plataforma). Portales y rutas sin sesión: `null`, no se hace nada.
   */
  private async resolverDueno(req: any): Promise<Dueno | null> {
    if (req?.apiKeyId != null && req?.companyId != null) {
      const empresa = Number(req.companyId);
      if (!Number.isInteger(empresa) || empresa <= 0) return null;
      return { companyId: empresa, userId: null, principal: `k${String(req.apiKeyId).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)}` };
    }

    const userId = req?.user?.id != null ? Number(req.user.id) : NaN;
    if (!Number.isInteger(userId) || userId <= 0) return null;
    if (req.user?.isClient || req.user?.isBranchUser) return null;
    const servicio = this.empresas();
    if (!servicio) return null;

    const crudo = req.headers?.['x-company-id'] ?? req.headers?.['X-Company-Id'];
    const cabeceraId = crudo != null && String(crudo).trim() !== '' ? Number(crudo) : undefined;
    const cabecera = Number.isFinite(cabeceraId) ? cabeceraId : undefined;
    const isSuperAdmin = Boolean(req.user?.isSuperAdmin || req.user?.roleKey === 'super_admin');

    let empresa: number;
    try {
      const resuelta = await servicio.resolveForUser({ companyId: cabecera, userId, isSuperAdmin });
      empresa = Number(resuelta?.id);
    } catch {
      // Sin membresía o empresa que no existe: lo dice `TenantInterceptor` con su 403. Aquí no hay nada que cuidar.
      return null;
    }
    if (!Number.isInteger(empresa) || empresa <= 0) return null;
    // Otra guardia ya puso una empresa distinta: no hay certeza de cuál manda.
    if (req.companyId != null && Number(req.companyId) !== empresa) return null;
    return { companyId: empresa, userId, principal: `u${userId}` };
  }

  private empresas(): CompanyService | null {
    if (this.servicioEmpresa !== undefined) return this.servicioEmpresa;
    try {
      this.servicioEmpresa = this.moduleRef?.get(CompanyService, { strict: false }) ?? null;
    } catch {
      this.servicioEmpresa = null;
    }
    return this.servicioEmpresa;
  }
}
