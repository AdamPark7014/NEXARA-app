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
import { leerModoPiloto } from '../piloto/interruptor-piloto.js';
import { normalizarTipo, type ClaveTipo } from '../registros/tipos-registro.js';
import { huellaDeClave, validarClaveIdempotencia } from '../idempotency/clave-idempotencia.js';
import { createInMemoryRateLimiter } from '../security/security.utils.js';
import { VisibilidadService } from '../visibilidad/visibilidad.service.js';
import { decidirAcceso, type AccesoRegistro, type UsuarioDeSesion } from './acceso-registro.js';
import {
  diffSeguido,
  leerFilaExpediente,
  origenDeUserAgent,
  type ClaseExpediente,
  type EntradaExpediente,
  type FilaExpediente,
  type OrigenExpediente,
} from './expediente.js';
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
 * ALMACÉN PROVISIONAL: guarda en `audit_logs` (`action = 'EXP'`, `source = 'expediente'`, con el tipo canónico en
 * `entityType`), que ya tiene índice por tipo e id. Así no pide migración. Límite conocido: la purga de la bitácora
 * (90 días) también se lleva estas filas; la tabla propia, con su retención, llega con la tanda de migraciones.
 *
 * `registrar` nunca lanza y nunca hace fallar el guardado que lo llama: el expediente es un testigo, no un requisito.
 */
@Injectable()
export class ExpedienteService {
  private readonly logger = new Logger('Expediente');

  constructor(
    private readonly prisma: PrismaService,
    /** «Quién ve qué» (global). Sin él, una cotización no se puede comprobar y su historial se queda cerrado. */
    @Optional() private readonly visibilidad?: VisibilidadService,
  ) {}

  /** Devuelve cuántos campos quedaron registrados (0 si no cambió nada seguido, o si está apagado). */
  async registrar(cambio: RegistroDeCambio): Promise<number> {
    try {
      return (await this.guardar(cambio)).n;
    } catch (e) {
      this.logger.warn(`no se pudo guardar el expediente: ${(e as Error)?.name ?? 'error'}`);
      return 0;
    }
  }

  /**
   * Lo que hace `registrar`, pero devolviendo la fila guardada (la nota que se acaba de escribir se contesta con
   * ella). `fila` es `null` si no se guardó nada: apagado, en modo observar, sin cambio seguido o sin texto.
   * Aquí los errores de la base sí se lanzan; `registrar` es quien los calla.
   */
  private async guardar(
    cambio: RegistroDeCambio,
    /** `db`: el cliente de una transacción abierta. `claveEnvio`: la huella de la `Idempotency-Key` de una nota. */
    opciones: { db?: any; claveEnvio?: string } = {},
  ): Promise<{ n: number; fila: FilaGuardada | null }> {
    const nada = { n: 0, fila: null };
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
    const fila: FilaConClaveDeEnvio = {
      v: 1,
      clase,
      origen,
      ...(campos ? { campos } : {}),
      ...(nota ? { nota } : {}),
      ...(cambio.motor ? { motor: String(cambio.motor).slice(0, 80) } : {}),
      ...(opciones.claveEnvio ? { claveEnvio: opciones.claveEnvio } : {}),
    };
    const db = opciones.db ?? this.prisma;
    const creada = await db.auditLog.create({
      data: {
        entityType: tipo,
        entityId: cambio.registroId,
        action: ACCION_EXPEDIENTE,
        source: FUENTE_EXPEDIENTE,
        companyId: cambio.companyId ?? null,
        userId: cambio.autorId ?? null,
        changes: fila as any,
      },
      include: { user: { select: { id: true, nombre: true } } },
    });
    return { n: Math.max(n, 1), fila: (creada ?? {}) as FilaGuardada };
  }

  /** El historial de un registro, de lo más reciente a lo más viejo. Siempre acotado a la empresa. */
  async historial(tipoTexto: string, registroId: number, companyId: number, limite = 100): Promise<{ tipo: ClaveTipo; registroId: number; entradas: EntradaExpediente[] }> {
    const tipo = normalizarTipo(tipoTexto);
    if (!tipo) throw new BadRequestException('Ese tipo de registro no tiene expediente.');
    const filas = await this.prisma.auditLog.findMany({
      where: { entityType: tipo, entityId: registroId, action: ACCION_EXPEDIENTE, companyId },
      include: { user: { select: { id: true, nombre: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: Math.min(500, Math.max(1, Math.trunc(limite) || 100)),
    });
    const entradas = filas.map((f) => leerFilaExpediente(f as any)).filter((e): e is EntradaExpediente => e !== null);
    return { tipo, registroId, entradas };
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
      entradas: armarEntradas(entradas, { tipo, nombres, verMontos: acceso.verMontos, ocultar: acceso.ocultarCampos, ahora }),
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
    let fila: FilaGuardada | null;
    if (huellaEnvio) {
      fila = await this.notaConClave(tipo, registroId, companyId, autorId, texto, huellaEnvio, ahora);
    } else {
      const repetida = await this.notaRecienGuardada(this.prisma, tipo, registroId, companyId, autorId, texto, ahora);
      fila = repetida ?? (await this.guardar({ tipo, registroId, companyId, autorId, clase: 'comentario', nota: texto })).fila;
    }
    const entrada = fila ? leerFilaExpediente({ ...fila, user: fila.user ?? null }) : null;
    if (!entrada) throw new ServiceUnavailableException('No se pudo guardar la nota. Intenta de nuevo en un momento.');

    if (!entrada.autor) {
      const nombres = await this.resolverNombres({ persona: [autorId], proyecto: [], cliente: [], clienteVentas: [], departamento: [] }, companyId);
      entrada.autor = { id: autorId, nombre: nombres.persona?.get(autorId) ?? marcaDeId(autorId) };
    }
    const armada = armarEntrada(entrada, { tipo, nombres: {}, verMontos: acceso.verMontos, ahora });
    if (!armada) throw new ServiceUnavailableException('No se pudo guardar la nota. Intenta de nuevo en un momento.');
    return armada;
  }

  /**
   * La misma nota, de la misma persona, en el mismo registro y hace menos de 30 segundos: es un doble toque o el
   * reenvío de la cola sin conexión. Se devuelve la ya guardada en vez de escribir otra. Si la búsqueda falla, se
   * guarda normal (más vale una nota repetida que una perdida).
   */
  private async notaRecienGuardada(db: any, tipo: ClaveTipo, registroId: number, companyId: number, autorId: number, texto: string, ahora: Date) {
    try {
      const recientes = await db.auditLog.findMany({
        where: {
          entityType: tipo,
          entityId: registroId,
          action: ACCION_EXPEDIENTE,
          companyId,
          userId: autorId,
          createdAt: { gte: new Date(ahora.getTime() - VENTANA_NOTA_REPETIDA_MS) },
        },
        include: { user: { select: { id: true, nombre: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 5,
      });
      return (
        recientes.find((f: { changes: unknown }) => {
          const c = f.changes as { clase?: unknown; nota?: unknown } | null;
          return c?.clase === 'comentario' && c?.nota === texto;
        }) ?? null
      );
    } catch {
      return null;
    }
  }

  /**
   * La nota que esa persona ya mandó con esa clave para ese registro (la primera, si por una carrera hubiera dos), sin
   * límite de tiempo. Busca por tipo, registro, empresa, autor y la huella guardada en `changes.claveEnvio`.
   */
  private async notaPorClave(db: any, tipo: ClaveTipo, registroId: number, companyId: number, autorId: number, huellaEnvio: string): Promise<FilaGuardada | null> {
    const fila = await db.auditLog.findFirst({
      where: {
        entityType: tipo,
        entityId: registroId,
        action: ACCION_EXPEDIENTE,
        companyId,
        userId: autorId,
        changes: { path: ['claveEnvio'], equals: huellaEnvio },
      },
      include: { user: { select: { id: true, nombre: true } } },
      orderBy: [{ id: 'asc' }],
    });
    if (!fila) return null;
    const c = fila.changes as { clase?: unknown; claveEnvio?: unknown } | null;
    return c?.clase === 'comentario' && c?.claveEnvio === huellaEnvio ? (fila as FilaGuardada) : null;
  }

  /**
   * Una nota que llegó con `Idempotency-Key`: primero se busca sin candado (lo normal: un reenvío tardío); si no está,
   * se abre una transacción con un candado de la base por (empresa, registro, persona, clave), se busca otra vez y, solo
   * si sigue sin estar, se guarda. Dos envíos simultáneos con la misma clave se turnan en el candado: el segundo ya
   * encuentra la fila del primero. Aquí la regla de los 30 s sigue valiendo para la misma nota con otra clave.
   * Sin `$transaction` (una base de mentira) se hace lo mismo sin candado.
   */
  private async notaConClave(
    tipo: ClaveTipo,
    registroId: number,
    companyId: number,
    autorId: number,
    texto: string,
    huellaEnvio: string,
    ahora: Date,
  ): Promise<FilaGuardada | null> {
    try {
      const previa = await this.notaPorClave(this.prisma, tipo, registroId, companyId, autorId, huellaEnvio);
      if (previa) return previa;
    } catch (e) {
      // Una búsqueda que falla no pierde la nota: se sigue al camino con candado, que vuelve a buscar.
      this.logger.warn(`no se pudo buscar la clave de la nota: ${(e as Error)?.name ?? 'error'}`);
    }

    const cambio: RegistroDeCambio = { tipo, registroId, companyId, autorId, clase: 'comentario', nota: texto };
    const trabajo = async (db: any): Promise<FilaGuardada | null> => {
      const ya = await this.notaPorClave(db, tipo, registroId, companyId, autorId, huellaEnvio);
      if (ya) return ya;
      const repetida = await this.notaRecienGuardada(db, tipo, registroId, companyId, autorId, texto, ahora);
      if (repetida) return repetida;
      return (await this.guardar(cambio, { db, claveEnvio: huellaEnvio })).fila;
    };

    const cliente = this.prisma as any;
    if (typeof cliente.$transaction !== 'function') return trabajo(cliente);
    const candado = `exp-nota:${companyId}:${tipo}:${registroId}:${autorId}:${huellaEnvio}`;
    return cliente.$transaction(
      async (tx: any) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${candado}))`;
        return trabajo(tx);
      },
      { maxWait: 5_000, timeout: 15_000 },
    );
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
