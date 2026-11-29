import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Global,
  Injectable,
  Logger,
  Module,
  Optional,
  Param,
  ParseIntPipe,
  Query,
  UseGuards,
} from '@nestjs/common';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { PERMISSIONS } from '../permissions.js';
import { CurrentUser } from '../current-user.decorator.js';
import { CurrentCompanyId } from '../tenant/current-company.decorator.js';
import { requireCompanyId } from '../tenant/tenant-scope.js';
import { getTenantStore } from '../tenant/tenant-context.js';
import { leerModoPiloto } from '../piloto/interruptor-piloto.js';
import { normalizarTipo, type ClaveTipo } from '../registros/tipos-registro.js';
import { VisibilidadService } from '../visibilidad/visibilidad.service.js';
import type { Actor } from '../visibilidad/visibilidad.js';
import {
  accesoAlExpediente,
  diffSeguido,
  esAdministradorConsola,
  leerFilaExpediente,
  origenDeUserAgent,
  type ClaseExpediente,
  type EntradaExpediente,
  type FilaExpediente,
  type OrigenExpediente,
  type QuienConsulta,
} from './expediente.js';

/** Interruptor (`PUT /api/settings`, categoría `piloto`). Sin fila: `activo`. `observar` cuenta y no guarda. */
export const CLAVE_EXPEDIENTE = 'piloto.expediente';
/** Cómo se reconocen sus filas dentro de `audit_logs` mientras no tenga tabla propia. */
export const ACCION_EXPEDIENTE = 'EXP';
export const FUENTE_EXPEDIENTE = 'expediente';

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

  constructor(private readonly prisma: PrismaService) {}

  /** Devuelve cuántos campos quedaron registrados (0 si no cambió nada seguido, o si está apagado). */
  async registrar(cambio: RegistroDeCambio): Promise<number> {
    try {
      if (process.env.EXPEDIENTE === '0') return 0;
      const tipo = normalizarTipo(cambio.tipo);
      if (!tipo || !Number.isInteger(cambio.registroId) || cambio.registroId <= 0) return 0;
      const clase: ClaseExpediente = cambio.clase ?? 'cambio';
      const campos = clase === 'cambio' ? diffSeguido(tipo, cambio.antes, cambio.despues) : null;
      const nota = (cambio.nota ?? '').trim().slice(0, 500);
      if (clase === 'cambio' && !campos) return 0;
      if (clase !== 'cambio' && clase !== 'alta' && !nota) return 0;
      // Antes del primer await: el contexto de la petición sigue vivo y el User-Agent se lee de él.
      const origen: OrigenExpediente = cambio.origen ?? origenDeUserAgent(cambio.userAgent !== undefined ? cambio.userAgent : getTenantStore()?.userAgent);

      const modo = await leerModoPiloto(this.prisma as any, CLAVE_EXPEDIENTE, 'activo');
      if (modo === 'apagado') return 0;
      const n = campos ? Object.keys(campos).length : 0;
      if (modo === 'observar') {
        this.logger.log(`observar: ${tipo} ${cambio.registroId} ${clase} (${n} campo(s)); no se guardó`);
        return 0;
      }
      const fila: FilaExpediente = {
        v: 1,
        clase,
        origen,
        ...(campos ? { campos } : {}),
        ...(nota ? { nota } : {}),
        ...(cambio.motor ? { motor: String(cambio.motor).slice(0, 80) } : {}),
      };
      await this.prisma.auditLog.create({
        data: {
          entityType: tipo,
          entityId: cambio.registroId,
          action: ACCION_EXPEDIENTE,
          source: FUENTE_EXPEDIENTE,
          companyId: cambio.companyId ?? null,
          userId: cambio.autorId ?? null,
          changes: fila as any,
        },
      });
      return Math.max(n, 1);
    } catch (e) {
      this.logger.warn(`no se pudo guardar el expediente: ${(e as Error)?.name ?? 'error'}`);
      return 0;
    }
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
}

@Controller('expediente')
@UseGuards(RbacGuard)
export class ExpedienteController {
  constructor(
    private readonly expediente: ExpedienteService,
    @Optional() private readonly visibilidad?: VisibilidadService,
  ) {}

  /**
   * Por ahora solo quien ve la bitácora. Abrirlo a quien ve el registro llega con el componente de Historial.
   * Dinero, nómina y personas piden además ser administrador; cotizaciones y proyectos, ver precios; y una
   * cotización, poder verla (como `/cotizaciones/:id`).
   */
  @Get(':tipo/:id')
  @RBAC({ anyPermissions: [PERMISSIONS.AUDIT_VIEW, PERMISSIONS.CONSOLE_ADMIN] })
  async historial(
    @Param('tipo') tipo: string,
    @Param('id', ParseIntPipe) id: number,
    @Query('limite') limite: string | undefined,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: QuienConsulta,
  ) {
    const empresa = requireCompanyId(companyId);
    const clave = normalizarTipo(tipo);
    // Un tipo desconocido lo rechaza `historial` con su propio mensaje.
    if (clave) await this.revisarAcceso(clave, id, user, empresa);
    return this.expediente.historial(tipo, id, empresa, limite ? Number(limite) : 100);
  }

  private async revisarAcceso(clave: ClaveTipo, id: number, user: QuienConsulta, companyId: number): Promise<void> {
    const acceso = accesoAlExpediente(clave, user);
    if (acceso === 'solo-administradores') {
      throw new ForbiddenException('El historial de dinero, nómina y personas es solo para administradores.');
    }
    if (acceso === 'sin-precios') {
      throw new ForbiddenException('Este historial lleva montos y tu perfil no tiene «Ver precios».');
    }
    // Una cotización, además, solo si quien consulta puede verla (con «quién ve qué» apagado no consulta nada).
    if (clave === 'Cotizacion' && !esAdministradorConsola(user)) {
      await this.visibilidad?.assertCotizacionVisible(id, user as Actor, companyId);
    }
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
