import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Max, Min } from 'class-validator';
import { PrismaService } from '../../prisma/prisma.service.js';
import { leerModoPiloto, type ModoPiloto } from '../../common/piloto/interruptor-piloto.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { ComplejidadService } from './complejidad.service.js';

/** Interruptor (`PUT /api/settings`, categoría `piloto`). Sin fila: `observar` (cuenta, no escribe). */
export const CLAVE_RELLENO_COMPLEJIDAD = 'ia.relleno_complejidad.modo';
/** Con qué nombre aparece en el libro de la puerta de IA. */
export const PROCESO_RELLENO = 'complejidad-relleno';
export const RELLENO_LIMITE_MAX = 40;
export const RELLENO_LIMITE_POR_OMISION = 20;
/** Pausa entre llamadas: la puerta deja 60 por minuto. */
export const RELLENO_PAUSA_MS = 700;
/** El id de `Activity` es un entero de 32 bits en la base: uno más grande hace que Postgres rechace toda la consulta. */
export const ID_MAXIMO_INT4 = 2147483647;

export class RellenoComplejidadDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ID_MAXIMO_INT4)
  desdeId!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ID_MAXIMO_INT4)
  hastaId?: number;

  /**
   * Cursor: solo actividades con id MAYOR que este. Es el `ultimoId` de la respuesta anterior; así las que se
   * saltaron (título corto, la IA no dio un nivel) no se vuelven a elegir al frente en cada corrida.
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(ID_MAXIMO_INT4)
  despuesDeId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(RELLENO_LIMITE_MAX)
  limite?: number;

  @IsOptional()
  @IsBoolean()
  aplicar?: boolean;
}

export type ResultadoRelleno = {
  modo: ModoPiloto;
  /** ¿Se escribió algo? Solo con el modo `activo` y `aplicar: true`. */
  aplicado: boolean;
  candidatas: number;
  revisadas: number;
  sugeridas: number;
  saltadas: number;
  detenida: 'ia_no_disponible' | null;
  /** Cuántas siguen sin sugerencia en ese rango después de esta corrida (incluye las que no se pueden sugerir). */
  quedan: number;
  /** El mayor id que esta corrida revisó (se hayan sugerido o saltado). Es el `despuesDeId` de la siguiente tanda. `null` si no revisó ninguna. */
  ultimoId: number | null;
  /** Cuántas faltan por intentar después de `ultimoId`. Con 0, ya no hay más tandas que correr. */
  porIntentar: number;
  porNivel: Record<string, number>;
  /** Folios de las que recibieron sugerencia (sin títulos). */
  actividades: Array<{ id: number; anNumber: string; nivel: string }>;
};

/**
 * Relleno de la complejidad SUGERIDA de actividades viejas.
 *
 * Del 23 al 28-11-2026 la IA estuvo caída y 128 actividades (ids 713 a 840) quedaron sin lo que la IA habría
 * sugerido. Esto lo completa después, a mano y por tandas.
 *
 * Lo único que escribe es `complejidadSugerida`, y solo donde está vacía. NUNCA toca `complejidad`, el tiempo
 * estándar, el estimado, fechas ni estatus: esas actividades ya se midieron con lo que tenían y cambiarlo movería
 * el desempeño de la gente. Es un dato informativo («La IA sugirió…» en la ficha).
 *
 * No hay disparo automático: lo corre dirección o desarrollo desde `POST /api/ai/complejidad/relleno`.
 *
 * Cómo se usa por tandas, con cursor. Cada corrida toma las primeras `limite` actividades vacías desde `desdeId` (y
 * hasta `hastaId`, si viene). Las que no se pueden sugerir (título de menos de 6 caracteres, la IA no da un nivel,
 * otra vía ya la llenó) siguen vacías: sin cursor volverían a quedar al frente en cada corrida y las que no dan
 * nivel costarían una llamada a la IA cada vez. Por eso la respuesta trae `ultimoId`, el mayor id que se revisó.
 * Para la siguiente tanda se repite el mismo cuerpo y se agrega `despuesDeId: <ultimoId>`. Se terminó cuando
 * `porIntentar` es 0 (o `candidatas` es 0); `quedan` puede seguir arriba si hay actividades que no se pueden sugerir.
 * Si la IA no está (`detenida`), `ultimoId` no cuenta la actividad en la que se paró: la siguiente tanda la reintenta.
 * Sin `aplicar` (o en `observar`) no se revisa nada: `ultimoId` viene `null`.
 */
@Injectable()
export class RellenoComplejidadService {
  private enCurso = false;
  /** Solo para las pruebas. */
  pausaMs = RELLENO_PAUSA_MS;

  constructor(
    private readonly prisma: PrismaService,
    private readonly complejidad: ComplejidadService,
  ) {}

  async correr(companyId: number | null, dto: RellenoComplejidadDto): Promise<ResultadoRelleno> {
    const tenantId = requireCompanyId(companyId);
    const modo = await leerModoPiloto(this.prisma as any, CLAVE_RELLENO_COMPLEJIDAD, 'observar');
    if (modo === 'apagado') throw new ForbiddenException('El relleno está apagado.');
    if (this.enCurso) throw new ConflictException('Ya hay un relleno corriendo. Espera a que termine.');
    this.enCurso = true;
    try {
      const aplicar = modo === 'activo' && dto.aplicar === true;
      const limite = Math.min(RELLENO_LIMITE_MAX, Math.max(1, Math.trunc(dto.limite ?? RELLENO_LIMITE_POR_OMISION)));
      // Se entra por id y no por fecha: la fecha de asignación la manda el cliente.
      // `despuesDe` es el cursor: solo ids mayores a ese (sin sumarle 1, para que un id en el tope del INT4 no se salga de rango).
      const enRango = (despuesDe: number | null) => ({
        companyId: tenantId,
        deletedAt: null,
        id: {
          gte: dto.desdeId,
          ...(despuesDe != null ? { gt: despuesDe } : {}),
          ...(dto.hastaId ? { lte: dto.hastaId } : {}),
        },
        complejidadSugerida: null,
      });
      const rango = enRango(null);
      const candidatas = await this.prisma.activity.findMany({
        where: enRango(dto.despuesDeId ?? null),
        orderBy: { id: 'asc' },
        take: limite,
        select: { id: true, anNumber: true, titulo: true, indicaciones: true, coreKind: true, ticketType: true, ticketTypeCustom: true },
      });

      const resultado: ResultadoRelleno = {
        modo, aplicado: aplicar, candidatas: candidatas.length, revisadas: 0, sugeridas: 0, saltadas: 0,
        detenida: null, quedan: 0, ultimoId: null, porIntentar: 0, porNivel: {}, actividades: [],
      };

      // En observar (o sin `aplicar`) no se llama a la IA: solo se dice cuántas hay.
      if (aplicar) {
        for (let i = 0; i < candidatas.length; i += 1) {
          const a = candidatas[i]!;
          if (i > 0 && this.pausaMs > 0) await new Promise((r) => setTimeout(r, this.pausaMs));
          resultado.revisadas += 1;
          resultado.ultimoId = a.id;
          if ((a.titulo ?? '').trim().length < 6) {
            resultado.saltadas += 1;
            continue;
          }
          const tipo = (a.coreKind || '').toLowerCase() === 'servicio' ? a.ticketType : a.ticketTypeCustom;
          const r = await this.complejidad.sugerir(
            tenantId,
            { coreKind: a.coreKind, tipo: tipo == null ? null : String(tipo), titulo: a.titulo, indicaciones: a.indicaciones },
            { proceso: PROCESO_RELLENO },
          );
          if (!r.disponible) {
            // La IA no está: no se sigue golpeando. Esta no cuenta como revisada ni entra al cursor: la siguiente tanda la reintenta.
            resultado.revisadas -= 1;
            resultado.ultimoId = i > 0 ? candidatas[i - 1]!.id : null;
            resultado.detenida = 'ia_no_disponible';
            break;
          }
          const nivel = r.sugerencia?.complejidad;
          if (!nivel) {
            resultado.saltadas += 1;
            continue;
          }
          // Solo si sigue vacía (alguien pudo llenarla entre tanto) y de esta empresa. Una sola columna.
          const escrito = await this.prisma.activity.updateMany({
            where: { id: a.id, companyId: tenantId, complejidadSugerida: null },
            data: { complejidadSugerida: nivel },
          });
          if (escrito.count === 0) {
            resultado.saltadas += 1;
            continue;
          }
          resultado.sugeridas += 1;
          resultado.porNivel[nivel] = (resultado.porNivel[nivel] ?? 0) + 1;
          resultado.actividades.push({ id: a.id, anNumber: a.anNumber, nivel });
        }
      }

      resultado.quedan = await this.prisma.activity.count({ where: rango });
      // Lo que falta por intentar es lo que queda después del cursor con el que terminó esta corrida.
      const cursor = resultado.ultimoId ?? dto.despuesDeId ?? null;
      resultado.porIntentar = cursor == null ? resultado.quedan : await this.prisma.activity.count({ where: enRango(cursor) });
      return resultado;
    } finally {
      this.enCurso = false;
    }
  }
}
