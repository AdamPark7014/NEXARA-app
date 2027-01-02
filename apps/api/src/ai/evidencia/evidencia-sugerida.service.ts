import { Injectable, Logger } from '@nestjs/common';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { esPorEquipo } from '../../activities/equipos/mantenimiento-por-equipo.js';
import { tipoPorClave } from '../../activities/tipos-actividad.js';
import { ClaudeService } from '../claude/claude.service.js';
import { IaNoDisponibleException } from '../claude/compuerta-ia.js';
import {
  claveDeEvidencia,
  descripcionCorta,
  evidenciaRecordada,
  recordarEvidencia,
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
    // El mismo texto (o el mismo con una letra o un espacio de diferencia) no se vuelve a preguntar: misma respuesta.
    const clave = claveDeEvidencia(tenantId, body.tipoClave, titulo, descripcion);
    const recordada = evidenciaRecordada(clave);
    if (recordada) return { ...recordada, origen: 'ia' };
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
      recordarEvidencia(clave, limpia);
      return { ...limpia, origen: 'ia' };
    } catch (error) {
      if (!(error instanceof IaNoDisponibleException)) this.logger.warn(`sin evidencia sugerida: ${(error as Error).message}`);
      return { ...evidenciaPorRegla(body.tipoClave, titulo, false), origen: 'regla' };
    }
  }
}
