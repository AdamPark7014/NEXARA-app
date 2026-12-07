import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Global,
  Headers,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  Module,
  NotFoundException,
  Optional,
  Param,
  ParseIntPipe,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RbacGuard } from '../rbac.guard.js';
import { CurrentUser } from '../current-user.decorator.js';
import { CurrentCompanyId } from '../tenant/current-company.decorator.js';
import { requireCompanyId } from '../tenant/tenant-scope.js';
import { getTenantStore } from '../tenant/tenant-context.js';
import { leerModoPiloto, type ModoPiloto } from '../piloto/interruptor-piloto.js';
import { normalizarTipo, type ClaveTipo } from '../registros/tipos-registro.js';
import { huellaDeClave, validarClaveIdempotencia } from '../idempotency/clave-idempotencia.js';
import { createInMemoryRateLimiter } from '../security/security.utils.js';
import { VisibilidadService } from '../visibilidad/visibilidad.service.js';
import { decidirAcceso, type AccesoRegistro, type UsuarioDeSesion } from './acceso-registro.js';
import {
  CLAVE_ENVIO_EN_CAMPOS,
  diffSeguido,
  idDeTablaDesdeVisible,
  idVisibleDeTabla,
  leerFilaExpediente,
  leerFilaHistorial,
  origenDeUserAgent,
  type ClaseExpediente,
  type EntradaExpediente,
  type FilaExpediente,
  type FilaHistorial,
  type OrigenExpediente,
} from './expediente.js';
import { CLAVE_HISTORIAL_TABLA, datosParaTabla, FallaDeTablaHistorial, type DatosHistorial, type OperacionDeTabla } from './historial-tabla.js';
import { vinculoDeDeshacer, type AnotacionDeDeshacer } from './deshacer-contexto.js';
import { conVinculosDeDeshacer } from './deshacer-vinculos.js';
import { CLASES_CON_NOMBRE, marcaDeId, type ClaseConNombre, type Nombres } from './formato-valores.js';
import { armarEntrada, armarEntradas, idsPorResolver, type EntradaContrato, type HistorialContrato } from './historial-contrato.js';
import { NOTA_MAX, NOTA_MIN, NotaExpedienteDto } from './nota-expediente.dto.js';

/** Interruptor (`PUT /api/settings`, categoría `piloto`). Sin fila: `activo`. `observar` cuenta y no guarda. */
export const CLAVE_EXPEDIENTE = 'piloto.expediente';
/** Cómo se reconocen sus filas dentro de `audit_logs` mientras no tenga tabla propia. */
export const ACCION_EXPEDIENTE = 'EXP';
export const FUENTE_EXPEDIENTE = 'expediente';
/** Cuánto dura la ventana en que la misma nota de la misma persona cuenta como un solo envío. */
export const VENTANA_NOTA_REPETIDA_MS = 30_000;

export type RegistroDeCambio = {
  tipo: string;
  registroId: number;
  companyId: number | null | undefined;
  autorId?: number | null;
  /** Si no se da, se deduce del `userAgent`. */
  origen?: OrigenExpediente;
  /**
   * User-Agent de la petición que hizo el cambio. Si tampoco se da, se lee del contexto de la petición en curso
   * (el mismo que usa la bitácora); sin contexto (tareas programadas) el origen queda `web`: esas tareas deben decir
   * su `origen` (`regla`, `ia`, `sistema`).
   */
  userAgent?: string | null;
  clase?: ClaseExpediente;
  /** El registro como estaba y como quedó. Solo se guardan los campos seguidos que cambiaron. */
  antes?: Record<string, unknown> | null;
  despues?: Record<string, unknown> | null;
  nota?: string | null;
  motor?: string | null;
  /**
   * El id VISIBLE (el que se ve en el Historial) de la entrada que este cambio deshace. Solo lo pone «Deshacer desde el
   * historial» (`deshacer-contexto.ts`); quien llama a `registrar` nunca lo manda. Cada lado guarda el que le toca:
   * `audit_logs` lo lleva en `changes.revierteId` y la tabla en su columna `revierteId` (sin el desplazamiento).
   */
  revierteId?: number | null;
};

/**
 * Lo que se guarda en `changes` de una nota que llegó con `Idempotency-Key`: la fila de siempre más la huella de la
 * clave (`claveEnvio`). La clave nunca se guarda tal cual, y `leerFilaExpediente` solo copia los campos conocidos:
 * `claveEnvio` no sale en ningún historial.
 */
type FilaConClaveDeEnvio = FilaExpediente & { claveEnvio?: string };

/** Cuántos caracteres de la huella SHA-256 se guardan en la fila (128 bits: no choca por casualidad). */
const LARGO_HUELLA_ENVIO = 32;

/** La fila de `audit_logs` que acaba de guardarse, con quien la escribió. */
type FilaGuardada = {
  id: number;
  createdAt: Date;
  entityType: string;
  entityId: number;
  changes: unknown;
  user?: { id: number; nombre: string } | null;
};

/** Lo que acaba de guardarse o de encontrarse, según el lado donde vive: la bitácora (`audit_logs`) o la tabla propia. */
type Guardada = { lado: 'bitacora'; fila: FilaGuardada } | { lado: 'tabla'; fila: FilaHistorial };

/**
 * De qué lado se lee: solo en `activo` el historial se lee de `historial_registros`. En `apagado` y en `observar`
 * se sigue leyendo de `audit_logs` (en observar la tabla es solo el espejo para comparar).
 */
const ladoDeLectura = (modo: ModoPiloto): 'bitacora' | 'tabla' => (modo === 'activo' ? 'tabla' : 'bitacora');

/** El id con que la gente ve lo que acaba de guardarse (el de la bitácora, o el de la tabla desplazado); `null` si no hay. */
function idVisibleDe(guardada: Guardada | null): number | null {
  const id = (guardada?.fila as { id?: unknown } | undefined)?.id;
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null;
  return guardada?.lado === 'tabla' ? idVisibleDeTabla(id) : id;
}

/**
 * Lo guardado o encontrado → una entrada para mostrar. La fila de la tabla solo trae el id del autor: `comentar` lo
 * completa (quien escribe la nota es quien la guardó), igual que cuando `audit_logs` no trae a la persona.
 */
function entradaDeGuardada(guardada: Guardada | null): EntradaExpediente | null {
  if (!guardada) return null;
  return guardada.lado === 'tabla' ? leerFilaHistorial(guardada.fila, null) : leerFilaExpediente({ ...guardada.fila, user: guardada.fila.user ?? null });
}

/** Cuántas notas puede escribir una persona por minuto. Es un freno al abuso, no un límite de uso normal. */
const LIMITE_NOTAS_POR_MINUTO = 20;
const limitarNotas = createInMemoryRateLimiter({
  maxHits: LIMITE_NOTAS_POR_MINUTO,
  windowMs: 60_000,
  keyGenerator: (persona) => `expediente-notas:${persona}`,
});

/**
 * Expediente general (ver `expediente.ts`).
 *
 * DÓNDE VIVE (interruptor `piloto.historial_tabla`, ver `historial-tabla.ts`):
 *   - `apagado` (fábrica): `audit_logs` (`action = 'EXP'`, `source = 'expediente'`, con el tipo canónico en `entityType`).
 *     Límite conocido: la purga de la bitácora (90 días) también se lleva estas filas.
 *   - `observar`: se escribe en `audit_logs` y en `historial_registros` con la misma hora; se lee de `audit_logs`.
 *   - `activo`: se escribe y se lee SOLO de `historial_registros` (sin purga). Si la tabla falla, se avisa una vez y
 *     se sigue por `audit_logs`: una falla de la tabla nueva jamás tumba lo que la persona estaba haciendo.
 *
 * `registrar` nunca lanza y nunca hace fallar el guardado que lo llama: el expediente es un testigo, no un requisito.
 */
@Injectable()
export class ExpedienteService {
  private readonly logger = new Logger('Expediente');
  /** Qué operaciones de la tabla ya avisaron su falla (una vez por operación hasta que vuelvan a funcionar). */
  private readonly fallasAvisadas = new Set<OperacionDeTabla | 'sin-empresa'>();

  constructor(
    private readonly prisma: PrismaService,
    /** «Quién ve qué» (global). Sin él, una cotización no se puede comprobar y su historial se queda cerrado. */
    @Optional() private readonly visibilidad?: VisibilidadService,
  ) {}

  /** Posición de `piloto.historial_tabla` (sin fila: `apagado`). El lector nunca lanza y guarda 30 s lo leído. */
  private modoTabla(): Promise<ModoPiloto> {
    return leerModoPiloto(this.prisma as any, CLAVE_HISTORIAL_TABLA, 'apagado');
  }

  /**
   * Corre algo contra `historial_registros`. Si falla (la tabla no existe todavía: `P2021` / `42P01`; la base la
   * rechaza; se cae la conexión) avisa UNA vez en el log y lanza `FallaDeTablaHistorial`, que quien llama atrapa para
   * seguir por `audit_logs`. Cuando la tabla vuelve a responder, el aviso se rearma.
   */
  private async enTabla<T>(operacion: OperacionDeTabla, trabajo: () => Promise<T>): Promise<T> {
    try {
      const resultado = await trabajo();
      this.fallasAvisadas.delete(operacion);
      return resultado;
    } catch (e) {
      const falla = new FallaDeTablaHistorial(operacion, e);
      if (!this.fallasAvisadas.has(operacion)) {
        this.fallasAvisadas.add(operacion);
        this.logger.warn(`${falla.message}; el historial sigue por audit_logs`);
      }
      throw falla;
    }
  }

  /** El espejo de `observar`: una fila más en la tabla, con la hora de la de `audit_logs`. Nunca lanza. */
  private async espejar(datos: DatosHistorial): Promise<void> {
    try {
      await this.enTabla('espejo', () => (this.prisma as any).historialRegistro.create({ data: datos }));
    } catch {
      // Ya se avisó en el log. La fila de `audit_logs` quedó, y eso es lo que la gente ve.
    }
  }

  /**
   * Corre `trabajo` con el modo dado y, en `activo`, si la tabla falla lo repite por `audit_logs`. Si hay una
   * transacción abierta se deshace antes (el error sale de ella), así que no queda nada a medias en ningún lado.
   */
  private async conRespaldoDeBitacora<T>(modo: ModoPiloto, trabajo: (modo: ModoPiloto) => Promise<T>): Promise<T> {
    try {
      return await trabajo(modo);
    } catch (e) {
      if (modo === 'activo' && e instanceof FallaDeTablaHistorial) return trabajo('apagado');
      throw e;
    }
  }

  /** Devuelve cuántos campos quedaron registrados (0 si no cambió nada seguido, o si está apagado). */
  async registrar(cambio: RegistroDeCambio): Promise<number> {
    // «Deshacer desde el historial» (ver `deshacer-contexto.ts`): si esta anotación es el cambio que está haciendo quien
    // deshace una entrada del MISMO registro, lleva el vínculo (y el motivo, como nota) y se le avisa a quien deshace
    // cuál fue la entrada nueva. Se lee antes del primer `await`, igual que el origen. Sin contexto (todo lo demás)
    // este método se porta como siempre.
    const vinculo = vinculoDeDeshacer(cambio);
    const hecho = this.anotar(
      vinculo ? { ...cambio, revierteId: vinculo.revierteId, nota: cambio.nota ?? vinculo.motivo } : cambio,
    );
    vinculo?.anotar(hecho);
    return (await hecho).n;
  }

  /** Lo que hace `registrar`, diciendo además cuál fue la entrada nueva. Nunca lanza. */
  private async anotar(cambio: RegistroDeCambio): Promise<AnotacionDeDeshacer> {
    try {
      // El origen se fija antes del primer `await`: el contexto de la petición sigue vivo y, si hay que repetir por
      // `audit_logs`, la segunda vuelta guarda el mismo.
      const origen: OrigenExpediente = cambio.origen ?? origenDeUserAgent(cambio.userAgent !== undefined ? cambio.userAgent : getTenantStore()?.userAgent);
      const fijo: RegistroDeCambio = { ...cambio, origen };
      const resumen = (r: { n: number; guardada: Guardada | null }): AnotacionDeDeshacer => ({ n: r.n, entradaId: idVisibleDe(r.guardada) });
      try {
        return resumen(await this.guardar(fijo));
      } catch (e) {
        if (!(e instanceof FallaDeTablaHistorial)) throw e;
        return resumen(await this.guardar(fijo, { modoTabla: 'apagado' }));
      }
    } catch (e) {
      this.logger.warn(`no se pudo guardar el expediente: ${(e as Error)?.name ?? 'error'}`);
      return { n: 0, entradaId: null };
    }
  }

  /**
   * Lo que hace `registrar`, pero devolviendo la fila guardada (la nota que se acaba de escribir se contesta con
   * ella). `guardada` es `null` si no se guardó nada: apagado, en modo observar, sin cambio seguido o sin texto.
   * Aquí los errores de la base sí se lanzan; `registrar` es quien los calla. En `activo`, una falla de la tabla sale
   * como `FallaDeTablaHistorial` (no se repite aquí: quien llama decide, porque puede haber una transacción abierta).
   */
  private async guardar(
    cambio: RegistroDeCambio,
    opciones: {
      /** El cliente de una transacción abierta. */
      db?: any;
      /** `db` es una transacción de verdad: lo que falle en la tabla la estropea, así que el espejo va después de ella. */
      enTransaccion?: boolean;
      /** La huella de la `Idempotency-Key` de una nota. */
      claveEnvio?: string;
      /** La posición de `piloto.historial_tabla` ya leída por quien llama; sin ella se lee aquí. */
      modoTabla?: ModoPiloto;
      /** La hora de la fila (`observar` y `activo`). Sin ella, ahora. En `apagado` no se pone: la pone la base, como siempre. */
      hora?: Date;
    } = {},
  ): Promise<{ n: number; guardada: Guardada | null; espejo: DatosHistorial | null }> {
    const nada = { n: 0, guardada: null, espejo: null };
    if (process.env.EXPEDIENTE === '0') return nada;
    const tipo = normalizarTipo(cambio.tipo);
    if (!tipo || !Number.isInteger(cambio.registroId) || cambio.registroId <= 0) return nada;
    const clase: ClaseExpediente = cambio.clase ?? 'cambio';
    const campos = clase === 'cambio' ? diffSeguido(tipo, cambio.antes, cambio.despues) : null;
    const nota = (cambio.nota ?? '').trim().slice(0, 500);
    if (clase === 'cambio' && !campos) return nada;
    if (clase !== 'cambio' && clase !== 'alta' && !nota) return nada;
    // Antes del primer await: el contexto de la petición sigue vivo y el User-Agent se lee de él.
    const origen: OrigenExpediente = cambio.origen ?? origenDeUserAgent(cambio.userAgent !== undefined ? cambio.userAgent : getTenantStore()?.userAgent);

    const modo = await leerModoPiloto(this.prisma as any, CLAVE_EXPEDIENTE, 'activo');
    if (modo === 'apagado') return nada;
    const n = campos ? Object.keys(campos).length : 0;
    if (modo === 'observar') {
      this.logger.log(`observar: ${tipo} ${cambio.registroId} ${clase} (${n} campo(s)); no se guardó`);
      return nada;
    }
    // Solo «Deshacer desde el historial» manda `revierteId` (el id visible). La bitácora guarda el suyo y la tabla el
    // suyo: un id de un lado no sirve en el otro, así que si no es de ese lado la llave simplemente no se escribe.
    const revierteVisible = Number.isSafeInteger(cambio.revierteId) && (cambio.revierteId as number) > 0 ? (cambio.revierteId as number) : null;
    const revierteDeTabla = revierteVisible === null ? null : idDeTablaDesdeVisible(revierteVisible);
    const revierteDeBitacora = revierteVisible !== null && revierteDeTabla === null ? revierteVisible : null;
    const fila: FilaConClaveDeEnvio = {
      v: 1,
      clase,
      origen,
      ...(campos ? { campos } : {}),
      ...(nota ? { nota } : {}),
      ...(cambio.motor ? { motor: String(cambio.motor).slice(0, 80) } : {}),
      ...(opciones.claveEnvio ? { claveEnvio: opciones.claveEnvio } : {}),
      ...(revierteDeBitacora !== null ? { revierteId: revierteDeBitacora } : {}),
    };
    const db = opciones.db ?? this.prisma;
    const datosBitacora = {
      entityType: tipo,
      entityId: cambio.registroId,
      action: ACCION_EXPEDIENTE,
      source: FUENTE_EXPEDIENTE,
      companyId: cambio.companyId ?? null,
      userId: cambio.autorId ?? null,
      changes: fila as any,
    };
    const conAutor = { user: { select: { id: true, nombre: true, avatarUrl: true } } };

    const modoTabla = opciones.modoTabla ?? (await this.modoTabla());
    if (modoTabla === 'apagado') {
      // El camino de siempre. La tabla nueva ni se nombra.
      const creada = await db.auditLog.create({ data: datosBitacora, include: conAutor });
      return { n: Math.max(n, 1), guardada: { lado: 'bitacora', fila: (creada ?? {}) as FilaGuardada }, espejo: null };
    }

    // `observar` y `activo`: UNA hora para los dos lados (la copia de ida y la de vuelta comparan `createdAt` exacta).
    const hora = opciones.hora ?? new Date();
    const datosTabla = datosParaTabla({
      companyId: cambio.companyId,
      tipo,
      registroId: cambio.registroId,
      clase,
      origen,
      autorId: cambio.autorId,
      campos,
      nota,
      motor: cambio.motor,
      claveEnvio: opciones.claveEnvio,
      createdAt: hora,
    });

    if (modoTabla === 'observar') {
      const creada = await db.auditLog.create({ data: { ...datosBitacora, createdAt: hora }, include: conAutor });
      let espejo: DatosHistorial | null = null;
      if (datosTabla) {
        // Dentro de una transacción un fallo de la tabla la deshace entera (y con ella la fila de `audit_logs`, que es
        // lo único que importa): el espejo espera a que la transacción confirme.
        if (opciones.enTransaccion) espejo = datosTabla;
        else await this.espejar(datosTabla);
      }
      return { n: Math.max(n, 1), guardada: { lado: 'bitacora', fila: (creada ?? {}) as FilaGuardada }, espejo };
    }

    // `activo`: solo la tabla. Sin empresa no hay fila (la columna es NOT NULL y nadie la vería).
    if (!datosTabla) {
      if (!this.fallasAvisadas.has('sin-empresa')) {
        this.fallasAvisadas.add('sin-empresa');
        this.logger.warn(`historial: ${tipo} ${cambio.registroId} sin empresa; no se guardó`);
      }
      return nada;
    }
    const datosConVinculo = revierteDeTabla !== null ? { ...datosTabla, revierteId: revierteDeTabla } : datosTabla;
    const creada = await this.enTabla('escribir', () => db.historialRegistro.create({ data: datosConVinculo }));
    return { n: Math.max(n, 1), guardada: { lado: 'tabla', fila: (creada ?? {}) as FilaHistorial }, espejo: null };
  }

  /** El historial de un registro, de lo más reciente a lo más viejo. Siempre acotado a la empresa. */
  async historial(tipoTexto: string, registroId: number, companyId: number, limite = 100): Promise<{ tipo: ClaveTipo; registroId: number; entradas: EntradaExpediente[] }> {
    const tipo = normalizarTipo(tipoTexto);
    if (!tipo) throw new BadRequestException('Ese tipo de registro no tiene expediente.');
    const take = Math.min(500, Math.max(1, Math.trunc(limite) || 100));
    if (ladoDeLectura(await this.modoTabla()) === 'tabla') {
      try {
        return { tipo, registroId, entradas: await this.historialDeTabla(tipo, registroId, companyId, take) };
      } catch (e) {
        // La tabla no responde: se lee de `audit_logs`, como en `apagado` (ya se avisó en el log).
        if (!(e instanceof FallaDeTablaHistorial)) throw e;
      }
    }
    const filas = await this.prisma.auditLog.findMany({
      where: { entityType: tipo, entityId: registroId, action: ACCION_EXPEDIENTE, companyId },
      include: { user: { select: { id: true, nombre: true, avatarUrl: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take,
    });
    const entradas = filas.map((f) => leerFilaExpediente(f as any)).filter((e): e is EntradaExpediente => e !== null);
    return { tipo, registroId, entradas };
  }

  /** El historial leído de `historial_registros`, con el nombre de cada autor (la tabla solo guarda su id). */
  private async historialDeTabla(tipo: ClaveTipo, registroId: number, companyId: number, take: number): Promise<EntradaExpediente[]> {
    const filas: FilaHistorial[] = await this.enTabla('leer', () =>
      (this.prisma as any).historialRegistro.findMany({
        where: { companyId, tipo, registroId },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take,
      }),
    );
    const autores = await this.resolverAutores(filas.map((f) => f.autorId), companyId);
    return filas
      .map((f) => leerFilaHistorial(f, f.autorId != null ? { id: f.autorId, nombre: autores.get(f.autorId) ?? marcaDeId(f.autorId) } : null))
      .filter((e): e is EntradaExpediente => e !== null);
  }

  /**
   * Los nombres de quienes escribieron las filas (la tabla nueva no tiene relación con `User`). Los ids salen de filas
   * de ESTA empresa. Primero se buscan entre quienes pertenecen a la empresa; el resto (alguien que ya no está en
   * ella, una cuenta de plataforma que escribió desde fuera) se busca solo por esos mismos ids, que es lo que hacía el
   * `include` de `audit_logs` y así el nombre no cambia al pasar a la tabla. Una consulta que falla deja el nombre como
   * «#id»: el historial no se cae por eso.
   */
  private async resolverAutores(ids: ReadonlyArray<number | null>, companyId: number): Promise<Map<number, string>> {
    const nombres = new Map<number, string>();
    const unicos = [...new Set(ids.filter((id): id is number => typeof id === 'number' && Number.isInteger(id) && id > 0))];
    if (unicos.length === 0) return nombres;
    try {
      const usuarios = (this.prisma as any).user;
      const anotar = (filas: Array<{ id: number; nombre: string | null }>) => {
        for (const f of filas) if (f.nombre) nombres.set(f.id, f.nombre);
      };
      anotar(await usuarios.findMany({ where: { id: { in: unicos }, companyMemberships: { some: { companyId } } }, select: { id: true, nombre: true } }));
      const faltan = unicos.filter((id) => !nombres.has(id));
      if (faltan.length > 0) anotar(await usuarios.findMany({ where: { id: { in: faltan } }, select: { id: true, nombre: true } }));
    } catch (e) {
      this.logger.warn(`no se pudieron leer los nombres de los autores: ${(e as Error)?.name ?? 'error'}`);
    }
    return nombres;
  }

  /**
   * ¿Esta persona puede ver el historial de este registro? Lo ve quien puede abrir el registro (ver
   * `acceso-registro.ts`); la lista roja, solo los administradores. Un tipo sin expediente o un registro que no
   * existe en la empresa: no.
   */
  async puedeVer(tipoTexto: string, registroId: number, user: UsuarioDeSesion | null | undefined, companyId: number): Promise<boolean> {
    const tipo = normalizarTipo(tipoTexto);
    if (!tipo) return false;
    return (await this.acceso(tipo, registroId, user, companyId)).ver;
  }

  /** La decisión completa: si lo ve, si ve los montos y si puede comentar. */
  acceso(tipo: ClaveTipo, registroId: number, user: UsuarioDeSesion | null | undefined, companyId: number): Promise<AccesoRegistro> {
    return decidirAcceso({ prisma: this.prisma, visibilidad: this.visibilidad }, tipo, registroId, user, companyId);
  }

  /** Lo mismo que `acceso`, pero con la respuesta HTTP que toca si no se ve: 403 en lista roja, 404 en lo demás. */
  private async exigirAcceso(
    tipo: ClaveTipo,
    registroId: number,
    user: UsuarioDeSesion | null | undefined,
    companyId: number,
  ): Promise<Extract<AccesoRegistro, { ver: true }>> {
    const acceso = await this.acceso(tipo, registroId, user, companyId);
    if (acceso.ver) return acceso;
    if (acceso.motivo === 'lista-roja') {
      throw new ForbiddenException('El historial de dinero, nómina y personas es solo para administradores.');
    }
    if (acceso.motivo === 'sin-precios') {
      throw new ForbiddenException('Este historial lleva montos y tu perfil no tiene «Ver precios».');
    }
    throw new NotFoundException('No encontramos ese registro.');
  }

  private tipoOFalla(tipoTexto: string): ClaveTipo {
    const tipo = normalizarTipo(tipoTexto);
    if (!tipo) throw new BadRequestException('Ese tipo de registro no tiene expediente.');
    return tipo;
  }

  /**
   * `GET /api/expediente/:tipo/:id`: el historial con el contrato que leen la web y las apps (ver
   * `historial-contrato.ts`): título armado, campos con etiqueta y textos listos. Quien no ve montos no recibe los
   * campos de dinero.
   */
  async consultar(
    tipoTexto: string,
    registroId: number,
    companyId: number,
    user: UsuarioDeSesion | null | undefined,
    limite = 100,
    ahora: Date = new Date(),
  ): Promise<HistorialContrato> {
    const tipo = this.tipoOFalla(tipoTexto);
    const acceso = await this.exigirAcceso(tipo, registroId, user, companyId);
    const { entradas } = await this.historial(tipo, registroId, companyId, limite);
    const nombres = await this.resolverNombres(idsPorResolver(tipo, entradas, acceso.ocultarCampos), companyId);
    return {
      tipo,
      registroId,
      puedeComentar: acceso.puedeComentar,
      // Si alguna entrada deshace otra, las dos llevan su vínculo (`deshaceId`, `deshechaPorId`); sin ninguna, es lo de siempre.
      entradas: conVinculosDeDeshacer(
        armarEntradas(entradas, { tipo, nombres, verMontos: acceso.verMontos, ocultar: acceso.ocultarCampos, ahora }),
        entradas,
      ),
    };
  }

  /**
   * `POST /api/expediente/:tipo/:id/notas`: guarda un comentario de quien puede ver el registro y devuelve la
   * entrada creada, con la misma forma que las del historial.
   *
   * CONTRATO DE LA NOTA REPETIDA (lo comparten la API y las dos apps)
   * `claveEnvio` es la cabecera `Idempotency-Key`. Si la misma persona manda la misma clave para el mismo registro,
   * NO se guarda otra nota: se contesta la ya guardada, con el mismo cuerpo y el mismo código de éxito que la primera
   * vez, sin límite de tiempo mientras la fila exista. Sin clave (o con una clave inválida, que se ignora) todo sigue
   * como siempre: la misma nota de la misma persona en 30 segundos cuenta una sola vez.
   *
   * Qué queda cubierto: el reenvío de una nota (cola sin conexión, doble toque, corte a media petición) y también dos
   * peticiones SIMULTÁNEAS con la misma clave, incluso en procesos distintos: se serializan con un candado de la base
   * (`pg_advisory_xact_lock`) y la segunda encuentra la fila de la primera. Qué NO queda cubierto: dos notas iguales
   * con claves DISTINTAS en el mismo instante (solo las frena la regla de 30 s, que no tiene candado), y cualquier envío
   * sin clave. No hay índice único sobre la clave porque eso pide una migración.
   */
  async comentar(
    tipoTexto: string,
    registroId: number,
    nota: string,
    companyId: number,
    user: UsuarioDeSesion | null | undefined,
    ahora: Date = new Date(),
    claveEnvio?: string | null,
  ): Promise<EntradaContrato> {
    const tipo = this.tipoOFalla(tipoTexto);
    const acceso = await this.exigirAcceso(tipo, registroId, user, companyId);
    const autorId = Number(user?.id);
    if (!acceso.puedeComentar || !Number.isInteger(autorId) || autorId <= 0) {
      throw new ForbiddenException('No puedes escribir notas en este registro.');
    }
    const texto = String(nota ?? '').trim();
    if (texto.length < NOTA_MIN || texto.length > NOTA_MAX) {
      throw new BadRequestException(`La nota debe tener de ${NOTA_MIN} a ${NOTA_MAX} caracteres.`);
    }

    const clave = validarClaveIdempotencia(claveEnvio);
    const huellaEnvio = clave ? huellaDeClave(clave).slice(0, LARGO_HUELLA_ENVIO) : undefined;
    // La posición de `piloto.historial_tabla` se lee UNA vez: todo lo de esta nota (buscar repetidas, guardar) va del
    // mismo lado. En `activo`, si la tabla falla, se repite todo por `audit_logs`.
    const modoTabla = await this.modoTabla();
    const guardada = await this.conRespaldoDeBitacora(modoTabla, async (modo): Promise<Guardada | null> => {
      if (huellaEnvio) return this.notaConClave(tipo, registroId, companyId, autorId, texto, huellaEnvio, ahora, modo);
      const repetida = await this.notaRecienGuardada(this.prisma, ladoDeLectura(modo), tipo, registroId, companyId, autorId, texto, ahora);
      return repetida ?? (await this.guardar({ tipo, registroId, companyId, autorId, clase: 'comentario', nota: texto }, { modoTabla: modo, hora: ahora })).guardada;
    });
    const entrada = entradaDeGuardada(guardada);
    if (!entrada) throw new ServiceUnavailableException('No se pudo guardar la nota. Intenta de nuevo en un momento.');

    if (!entrada.autor) {
      // La fila de la tabla solo trae el id del autor. Se resuelve igual que en `historial` (primero entre los miembros de
      // la empresa y, si no sale —cuenta de plataforma, quien ya no es de la empresa—, por su id), que es lo que hacía el
      // `include` de `audit_logs`: la respuesta de la nota no cambia de nombre al pasar a la tabla ni difiere del GET.
      // En `apagado`/`observar` la fila de `audit_logs` ya trae al autor y, si no lo trajera, queda el respaldo de siempre.
      const nombre =
        guardada?.lado === 'tabla'
          ? (await this.resolverAutores([autorId], companyId)).get(autorId)
          : (await this.resolverNombres({ persona: [autorId], proyecto: [], cliente: [], clienteVentas: [], departamento: [] }, companyId)).persona?.get(autorId);
      entrada.autor = { id: autorId, nombre: nombre ?? marcaDeId(autorId) };
    }
    const armada = armarEntrada(entrada, { tipo, nombres: {}, verMontos: acceso.verMontos, ahora });
    if (!armada) throw new ServiceUnavailableException('No se pudo guardar la nota. Intenta de nuevo en un momento.');
    return armada;
  }

  /**
   * La misma nota, de la misma persona, en el mismo registro y hace menos de 30 segundos: es un doble toque o el
   * reenvío de la cola sin conexión. Se devuelve la ya guardada en vez de escribir otra. Si la búsqueda falla, se
   * guarda normal (más vale una nota repetida que una perdida). En la tabla, una falla NO se calla: sale como
   * `FallaDeTablaHistorial` y toda la nota se repite por `audit_logs` (ver `conRespaldoDeBitacora`).
   */
  private async notaRecienGuardada(
    db: any,
    lado: 'bitacora' | 'tabla',
    tipo: ClaveTipo,
    registroId: number,
    companyId: number,
    autorId: number,
    texto: string,
    ahora: Date,
  ): Promise<Guardada | null> {
    const desde = new Date(ahora.getTime() - VENTANA_NOTA_REPETIDA_MS);
    if (lado === 'tabla') {
      const recientes: FilaHistorial[] = await this.enTabla('leer', () =>
        db.historialRegistro.findMany({
          where: { companyId, tipo, registroId, autorId, clase: 'comentario', nota: texto, createdAt: { gte: desde } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
        }),
      );
      return recientes[0] ? { lado: 'tabla', fila: recientes[0] } : null;
    }
    try {
      const recientes = await db.auditLog.findMany({
        where: {
          entityType: tipo,
          entityId: registroId,
          action: ACCION_EXPEDIENTE,
          companyId,
          userId: autorId,
          createdAt: { gte: desde },
        },
        include: { user: { select: { id: true, nombre: true, avatarUrl: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 5,
      });
      const repetida = recientes.find((f: { changes: unknown }) => {
        const c = f.changes as { clase?: unknown; nota?: unknown } | null;
        return c?.clase === 'comentario' && c?.nota === texto;
      });
      return repetida ? { lado: 'bitacora', fila: repetida as FilaGuardada } : null;
    } catch {
      return null;
    }
  }

  /**
   * La nota que esa persona ya mandó con esa clave para ese registro (la primera, si por una carrera hubiera dos), sin
   * límite de tiempo. Busca por tipo, registro, empresa, autor y la huella: en `audit_logs`, `changes.claveEnvio`; en
   * la tabla, `campos._claveEnvio` (la tabla no tiene columna para ella).
   */
  private async notaPorClave(
    db: any,
    lado: 'bitacora' | 'tabla',
    tipo: ClaveTipo,
    registroId: number,
    companyId: number,
    autorId: number,
    huellaEnvio: string,
  ): Promise<Guardada | null> {
    if (lado === 'tabla') {
      const fila: FilaHistorial | null = await this.enTabla('leer', () =>
        db.historialRegistro.findFirst({
          where: { companyId, tipo, registroId, autorId, clase: 'comentario', campos: { path: [CLAVE_ENVIO_EN_CAMPOS], equals: huellaEnvio } },
          orderBy: [{ id: 'asc' }],
        }),
      );
      const huella = (fila?.campos as Record<string, unknown> | null | undefined)?.[CLAVE_ENVIO_EN_CAMPOS];
      return fila && fila.clase === 'comentario' && huella === huellaEnvio ? { lado: 'tabla', fila } : null;
    }
    const fila = await db.auditLog.findFirst({
      where: {
        entityType: tipo,
        entityId: registroId,
        action: ACCION_EXPEDIENTE,
        companyId,
        userId: autorId,
        changes: { path: ['claveEnvio'], equals: huellaEnvio },
      },
      include: { user: { select: { id: true, nombre: true, avatarUrl: true } } },
      orderBy: [{ id: 'asc' }],
    });
    if (!fila) return null;
    const c = fila.changes as { clase?: unknown; claveEnvio?: unknown } | null;
    return c?.clase === 'comentario' && c?.claveEnvio === huellaEnvio ? { lado: 'bitacora', fila: fila as FilaGuardada } : null;
  }

  /**
   * Una nota que llegó con `Idempotency-Key`: primero se busca sin candado (lo normal: un reenvío tardío); si no está,
   * se abre una transacción con un candado de la base por (empresa, registro, persona, clave), se busca otra vez y, solo
   * si sigue sin estar, se guarda. Dos envíos simultáneos con la misma clave se turnan en el candado: el segundo ya
   * encuentra la fila del primero. Aquí la regla de los 30 s sigue valiendo para la misma nota con otra clave.
   * Sin `$transaction` (una base de mentira) se hace lo mismo sin candado.
   *
   * `modo` es la posición de `piloto.historial_tabla`: en `activo` todo (buscar y guardar) pasa por la tabla; en
   * `observar` se busca y se guarda en `audit_logs` y la fila espejo de la tabla se escribe DESPUÉS de confirmar la
   * transacción (si la tabla falla dentro de ella, Postgres la deshace entera y se perdería la nota).
   */
  private async notaConClave(
    tipo: ClaveTipo,
    registroId: number,
    companyId: number,
    autorId: number,
    texto: string,
    huellaEnvio: string,
    ahora: Date,
    modo: ModoPiloto,
  ): Promise<Guardada | null> {
    const lado = ladoDeLectura(modo);
    try {
      const previa = await this.notaPorClave(this.prisma, lado, tipo, registroId, companyId, autorId, huellaEnvio);
      if (previa) return previa;
    } catch (e) {
      // La tabla caída no se calla: la nota se repite entera por `audit_logs`.
      if (e instanceof FallaDeTablaHistorial) throw e;
      // Una búsqueda que falla no pierde la nota: se sigue al camino con candado, que vuelve a buscar.
      this.logger.warn(`no se pudo buscar la clave de la nota: ${(e as Error)?.name ?? 'error'}`);
    }

    const cambio: RegistroDeCambio = { tipo, registroId, companyId, autorId, clase: 'comentario', nota: texto };
    const trabajo = async (db: any, enTransaccion: boolean): Promise<{ guardada: Guardada | null; espejo: DatosHistorial | null }> => {
      const ya = await this.notaPorClave(db, lado, tipo, registroId, companyId, autorId, huellaEnvio);
      if (ya) return { guardada: ya, espejo: null };
      const repetida = await this.notaRecienGuardada(db, lado, tipo, registroId, companyId, autorId, texto, ahora);
      if (repetida) return { guardada: repetida, espejo: null };
      const { guardada, espejo } = await this.guardar(cambio, { db, enTransaccion, claveEnvio: huellaEnvio, modoTabla: modo, hora: ahora });
      return { guardada, espejo };
    };

    const cliente = this.prisma as any;
    let resultado: { guardada: Guardada | null; espejo: DatosHistorial | null };
    if (typeof cliente.$transaction !== 'function') {
      resultado = await trabajo(cliente, false);
    } else {
      const candado = `exp-nota:${companyId}:${tipo}:${registroId}:${autorId}:${huellaEnvio}`;
      resultado = await cliente.$transaction(
        async (tx: any) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${candado}))`;
          return trabajo(tx, true);
        },
        { maxWait: 5_000, timeout: 15_000 },
      );
    }
    if (resultado.espejo) await this.espejar(resultado.espejo);
    return resultado.guardada;
  }

  /**
   * Cambia los ids del historial por nombres con UNA consulta por clase, acotada a la empresa. Lo que no se
   * encuentre (o una consulta que falle) queda sin nombre y sale como «#id»: el historial no se cae por eso.
   */
  private async resolverNombres(ids: Record<ClaseConNombre, number[]>, companyId: number): Promise<Nombres> {
    const p = this.prisma as unknown as Record<string, any>;
    const consultas: Record<ClaseConNombre, (lista: number[]) => Promise<Array<{ id: number; texto: string | null }>>> = {
      persona: async (lista) =>
        (await p['user'].findMany({ where: { id: { in: lista }, companyMemberships: { some: { companyId } } }, select: { id: true, nombre: true } }))
          .map((f: { id: number; nombre: string | null }) => ({ id: f.id, texto: f.nombre })),
      proyecto: async (lista) =>
        (await p['operationalProject'].findMany({ where: { id: { in: lista }, companyId }, select: { id: true, title: true } }))
          .map((f: { id: number; title: string | null }) => ({ id: f.id, texto: f.title })),
      cliente: async (lista) =>
        (await p['serviceClient'].findMany({ where: { id: { in: lista }, companyId }, select: { id: true, name: true } }))
          .map((f: { id: number; name: string | null }) => ({ id: f.id, texto: f.name })),
      clienteVentas: async (lista) =>
        (await p['salesClient'].findMany({ where: { id: { in: lista }, companyId }, select: { id: true, name: true } }))
          .map((f: { id: number; name: string | null }) => ({ id: f.id, texto: f.name })),
      departamento: async (lista) =>
        (await p['department'].findMany({ where: { id: { in: lista }, companyId }, select: { id: true, nombre: true } }))
          .map((f: { id: number; nombre: string | null }) => ({ id: f.id, texto: f.nombre })),
    };
    const nombres: Nombres = {};
    await Promise.all(
      CLASES_CON_NOMBRE.filter((clase) => ids[clase]?.length).map(async (clase) => {
        try {
          const filas = await consultas[clase](ids[clase]);
          nombres[clase] = new Map(filas.filter((f) => f.texto).map((f) => [f.id, String(f.texto)] as const));
        } catch (e) {
          this.logger.warn(`no se pudieron leer los nombres de ${clase}: ${(e as Error)?.name ?? 'error'}`);
        }
      }),
    );
    return nombres;
  }
}

@Controller('expediente')
@UseGuards(RbacGuard)
export class ExpedienteController {
  constructor(private readonly expediente: ExpedienteService) {}

  /**
   * El historial de un registro. No lleva `@RBAC`: lo ve quien puede abrir el registro, y eso lo decide el servicio
   * registro por registro (dinero, nómina y personas, solo administradores). La guarda sigue exigiendo sesión y que
   * la matriz de URL del rol deje pasar `/api/expediente/**`.
   */
  @Get(':tipo/:id')
  async historial(
    @Param('tipo') tipo: string,
    @Param('id', ParseIntPipe) id: number,
    @Query('limite') limite: string | undefined,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: UsuarioDeSesion,
  ): Promise<HistorialContrato> {
    const empresa = requireCompanyId(companyId);
    return this.expediente.consultar(tipo, id, empresa, user, limite ? Number(limite) : 100);
  }

  /**
   * Una nota en el historial: de 1 a 500 caracteres, de quien puede ver el registro. Con la cabecera `Idempotency-Key`,
   * el mismo envío repetido contesta la nota ya guardada (ver `ExpedienteService.comentar`).
   */
  @Post(':tipo/:id/notas')
  async comentar(
    @Param('tipo') tipo: string,
    @Param('id', ParseIntPipe) id: number,
    @Body() cuerpo: NotaExpedienteDto,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: UsuarioDeSesion,
    @Headers('idempotency-key') claveEnvio?: string,
  ): Promise<EntradaContrato> {
    const empresa = requireCompanyId(companyId);
    const cupo = limitarNotas(String(user?.id ?? 'sin-sesion'), '/expediente/notas');
    if (!cupo.allowed) {
      throw new HttpException(
        { statusCode: HttpStatus.TOO_MANY_REQUESTS, message: 'Estás escribiendo muchas notas. Espera un momento y vuelve a intentar.' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return this.expediente.comentar(tipo, id, cuerpo?.nota, empresa, user, undefined, claveEnvio);
  }
}

/** Global: cualquier servicio pide `ExpedienteService` con `@Optional()` y registra sus cambios. */
@Global()
@Module({
  imports: [PrismaModule],
  controllers: [ExpedienteController],
  providers: [ExpedienteService],
  exports: [ExpedienteService],
})
export class ExpedienteModule {}
