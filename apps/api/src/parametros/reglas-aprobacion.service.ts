import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  ETIQUETA_FLUJO,
  FLUJOS_CON_REGLA,
  cadenaDeFabrica,
  cadenaDesdeReglas,
  esFlujoConRegla,
  sinMontosAnteriores,
  validarPasos,
  type CadenaResuelta,
  type FilaRegla,
  type FlujoConRegla,
} from './reglas-aprobacion.js';

const CACHE_MS = 60_000;

/**
 * Lee y guarda `reglas_aprobacion`. Caché de 60 s por empresa que se borra al guardar. Si la
 * tabla no se puede leer (p. ej. la migración todavía no corre), rige la cadena de fábrica: un
 * fallo aquí nunca debe dejar un viático sin quién lo firme.
 */
@Injectable()
export class ReglasAprobacionService {
  private cache = new Map<number, { hasta: number; filas: FilaRegla[] }>();

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  private async filas(companyId: number | null | undefined): Promise<FilaRegla[]> {
    const cid = companyId != null && companyId > 0 ? companyId : 0;
    if (!cid) return [];
    const vivo = this.cache.get(cid);
    if (vivo && vivo.hasta > Date.now()) return vivo.filas;
    const delegado = (this.prisma as any).reglaAprobacion;
    let filas: FilaRegla[] = [];
    try {
      filas = delegado
        ? await delegado.findMany({
            where: { companyId: cid, flujo: { in: [...FLUJOS_CON_REGLA] } },
            select: { id: true, flujo: true, paso: true, etiqueta: true, tipoAprobador: true, rolKey: true, montoDesde: true, vigenteDesde: true, vigenteHasta: true },
          })
        : [];
    } catch {
      filas = [];
    }
    this.cache.set(cid, { hasta: Date.now() + CACHE_MS, filas });
    return filas;
  }

  /**
   * La cadena con la que se firma un documento. `fecha` es la de su solicitud: un documento
   * levantado antes de un cambio de regla conserva la cadena con la que nació.
   */
  async cadena(flujo: FlujoConRegla, montoMxn: number, companyId: number | null | undefined, fecha?: Date | null): Promise<CadenaResuelta> {
    const cuando = fecha instanceof Date && !Number.isNaN(fecha.getTime()) ? fecha : new Date();
    return cadenaDesdeReglas(await this.filas(companyId), flujo, montoMxn, cuando);
  }

  /** Para la pantalla: cada flujo con sus pasos vigentes hoy, o los de fábrica. */
  async vigentes(companyId: number | null) {
    const filas = await this.filas(companyId);
    const ahora = Date.now();
    return FLUJOS_CON_REGLA.map((flujo) => {
      const propias = sinMontosAnteriores(
        filas.filter((f) => f.flujo === flujo && f.vigenteDesde.getTime() <= ahora && (f.vigenteHasta == null || ahora < f.vigenteHasta.getTime())),
        flujo,
      )
        .sort((a, b) => a.paso - b.paso || a.id - b.id);
      const esPorOmision = propias.length === 0;
      const pasos = esPorOmision
        ? cadenaDeFabrica(flujo).map((s, i) => ({ paso: i + 1, rolKey: s.role, etiqueta: s.label, montoDesde: s.thresholdMxn ?? null }))
        : propias.map((f, i) => ({ paso: i + 1, rolKey: f.rolKey, etiqueta: f.etiqueta, montoDesde: f.montoDesde == null ? null : Number(String(f.montoDesde)) }));
      return {
        flujo,
        etiqueta: ETIQUETA_FLUJO[flujo],
        esPorOmision,
        pasos,
        fabrica: cadenaDeFabrica(flujo).map((s, i) => ({ paso: i + 1, rolKey: s.role, etiqueta: s.label, montoDesde: s.thresholdMxn ?? null })),
        desde: esPorOmision ? null : propias[0].vigenteDesde.toISOString(),
      };
    });
  }

  /**
   * Reemplaza la cadena de un flujo desde ahora. Lo que ya estaba en camino sigue con la anterior.
   * `pasos` vacío o `null` = volver a la de fábrica.
   */
  async guardar(companyId: number, flujo: unknown, pasos: unknown, actorId: number) {
    if (!esFlujoConRegla(flujo)) throw new BadRequestException('Ese flujo todavía no se puede configurar.');
    const volverAFabrica = pasos == null || (Array.isArray(pasos) && pasos.length === 0);
    let validos: Extract<ReturnType<typeof validarPasos>, { ok: true }>['pasos'] = [];
    if (!volverAFabrica) {
      const r = validarPasos(pasos, flujo);
      if (!r.ok) throw new BadRequestException(r.error);
      validos = r.pasos;
    }
    const antes = (await this.vigentes(companyId)).find((v) => v.flujo === flujo);
    const ahora = new Date();
    await this.prisma.$transaction(async (tx) => {
      const t = tx as any;
      await t.reglaAprobacion.updateMany({
        where: { companyId, flujo, OR: [{ vigenteHasta: null }, { vigenteHasta: { gt: ahora } }] },
        data: { vigenteHasta: ahora },
      });
      if (validos.length) {
        await t.reglaAprobacion.createMany({
          data: validos.map((p) => ({
            companyId,
            flujo,
            paso: p.paso,
            etiqueta: p.etiqueta,
            tipoAprobador: 'ROL',
            rolKey: p.rolKey,
            montoDesde: p.montoDesde,
            vigenteDesde: ahora,
            actualizadoPorId: actorId,
          })),
        });
      }
    });
    this.cache.delete(companyId);
    await this.audit
      ?.log(
        {
          entityType: 'ReglaAprobacion',
          entityId: 0,
          action: 'UPDATE',
          changes: { flujo, companyId, antes: antes?.esPorOmision ? 'fabrica' : antes?.pasos, despues: volverAFabrica ? 'fabrica' : validos },
        },
        actorId,
      )
      .catch(() => undefined);
    return (await this.vigentes(companyId)).find((v) => v.flujo === flujo);
  }
}
