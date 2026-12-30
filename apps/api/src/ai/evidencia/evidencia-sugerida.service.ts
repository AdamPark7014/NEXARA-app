import { Injectable, Logger } from '@nestjs/common';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { esPorEquipo } from '../../activities/equipos/mantenimiento-por-equipo.js';
import { tipoPorClave } from '../../activities/tipos-actividad.js';
import { ClaudeService } from '../claude/claude.service.js';
import { IaNoDisponibleException } from '../claude/compuerta-ia.js';
import {
  descripcionCorta,
  evidenciaPorRegla,
  limpiarEvidencia,
  peticionEvidencia,
  type EvidenciaSugerida,
} from './evidencia-sugerida.js';

export type RespuestaEvidencia = EvidenciaSugerida & {
  /** `ia` si la propuso Claude; `regla` si salió de la tabla (sin IA o descripción corta). */
  origen: 'ia' | 'regla';
};

/** Evidencia a la medida al crear una actividad (Adam, 21-12-2026). No guarda nada: el formulario la manda al crear. */
@Injectable()
export class EvidenciaSugeridaService {
  private readonly logger = new Logger(EvidenciaSugeridaService.name);
  private readonly memoria = new Map<string, { hasta: number; r: RespuestaEvidencia }>();

  constructor(private readonly claude: ClaudeService) {}

  /**
   * Mantenimiento e inventario (21-12-2026): las fotos salen de la lista de equipos (una por unidad), así que de la
   * IA solo se usa la revisión de la descripción.
   */
  async sugerir(
    companyId: number | null,
    body: { tipoClave?: string | null; titulo?: string | null; descripcion?: string | null },
  ): Promise<RespuestaEvidencia> {
    const r = await this.sugerirCampos(companyId, body);
    return esPorEquipo(body.tipoClave) ? { ...r, campos: [], archivo: null } : r;
  }

  private async sugerirCampos(
    companyId: number | null,
    body: { tipoClave?: string | null; titulo?: string | null; descripcion?: string | null },
  ): Promise<RespuestaEvidencia> {
    const tenantId = requireCompanyId(companyId);
    const titulo = String(body.titulo ?? '').trim();
    const descripcion = String(body.descripcion ?? '').trim();
    const corta = descripcionCorta(descripcion);
    // Sin descripción que leer no se paga a la IA: la regla ya dice qué falta.
    if (corta || titulo.length < 4) return { ...evidenciaPorRegla(body.tipoClave, titulo, true), origen: 'regla' };
    const clave = `${tenantId}|${body.tipoClave ?? ''}|${titulo}|${descripcion}`.toLowerCase();
    const recordada = this.memoria.get(clave);
    if (recordada && recordada.hasta > Date.now()) return recordada.r;
    if (!this.claude.disponible()) return { ...evidenciaPorRegla(body.tipoClave, titulo, false), origen: 'regla' };
    try {
      const { datos } = await this.claude.json<EvidenciaSugerida>({
        ...peticionEvidencia({ tipo: tipoPorClave(body.tipoClave), titulo, descripcion }),
        proceso: 'evidencia-sugerida',
        companyId: tenantId,
        registro: { dicho: `${titulo}\n${descripcion}`, entrada: { tipoClave: body.tipoClave ?? null } },
      });
      const limpia = limpiarEvidencia(datos);
      if (!limpia || !limpia.campos.length) return { ...evidenciaPorRegla(body.tipoClave, titulo, false), origen: 'regla' };
      const r: RespuestaEvidencia = { ...limpia, origen: 'ia' };
      if (this.memoria.size > 1000) this.memoria.delete(this.memoria.keys().next().value as string);
      this.memoria.set(clave, { hasta: Date.now() + 6 * 3600_000, r });
      return r;
    } catch (error) {
      if (!(error instanceof IaNoDisponibleException)) this.logger.warn(`sin evidencia sugerida: ${(error as Error).message}`);
      return { ...evidenciaPorRegla(body.tipoClave, titulo, false), origen: 'regla' };
    }
  }
}
