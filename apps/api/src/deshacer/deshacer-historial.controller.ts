import { Body, Controller, HttpCode, Param, ParseIntPipe, Post, UseFilters, UseGuards } from '@nestjs/common';
import { RbacGuard } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { requireCompanyId } from '../common/tenant/tenant-scope.js';
import { FiltroEdicionSimultanea } from '../common/edicion-simultanea/filtro-edicion-simultanea.js';
import { DeshacerEntradaDto } from './deshacer-historial.dto.js';
import { DeshacerHistorialService, type RespuestaDeshacerEntrada } from './deshacer-historial.service.js';
import type { ActorDeEdicion } from './deshacer-historial-tipos.js';
import type { UsuarioDeSesion } from '../common/expediente/acceso-registro.js';

/**
 * `POST /api/expediente/:tipo/:id/entradas/:entradaId/deshacer` con `{ motivo? }`.
 *
 * Tras `piloto.historial_deshacer` (sin fila: apagado y la ruta responde 404). No lleva `@RBAC`: quién puede lo decide
 * el servicio registro por registro (ve el registro, hoy podría editarlo, y la regla del «Deshacer»), igual que el
 * Historial. La guarda sigue exigiendo sesión y que la matriz de URL del rol deje pasar la ruta (`url-matrix.ts`).
 *
 * Códigos: 404 apagado, registro o entrada que no existen (o de otra empresa); 403 no puede; 410 ya pasó su plazo;
 * 409 ya cambió después (`code: YA_CAMBIO_DESPUES`), el historial no está guardando, está en observar o el registro no
 * quedó como estaba; 422 la entrada no se puede deshacer (nota, alta, campo fuera de la lista blanca, tipo no permitido).
 * Comparte el filtro de la edición simultánea: si esa regla está activa y alguien tocó el registro a la vez, el 409 trae
 * su cuerpo completo.
 */
@Controller('expediente')
@UseGuards(RbacGuard)
export class DeshacerHistorialController {
  constructor(private readonly servicio: DeshacerHistorialService) {}

  @Post(':tipo/:id/entradas/:entradaId/deshacer')
  @HttpCode(200)
  @UseFilters(FiltroEdicionSimultanea)
  deshacer(
    @Param('tipo') tipo: string,
    @Param('id', ParseIntPipe) registroId: number,
    @Param('entradaId', ParseIntPipe) entradaId: number,
    @Body() cuerpo: DeshacerEntradaDto,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: ActorDeEdicion & UsuarioDeSesion,
  ): Promise<RespuestaDeshacerEntrada> {
    const empresa = requireCompanyId(companyId);
    return this.servicio.deshacer({ tipo, registroId, entradaId, motivo: cuerpo?.motivo ?? null, user, companyId: empresa });
  }
}
