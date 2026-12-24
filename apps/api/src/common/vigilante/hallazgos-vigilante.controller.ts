import { Body, Controller, ForbiddenException, Get, HttpCode, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../current-user.decorator.js';
import { PERMISSIONS } from '../permissions.js';
import { RBAC, RbacGuard } from '../rbac.guard.js';
import { esDePlataforma } from './es-de-plataforma.js';
import { DescartarHallazgoDto, ListarHallazgosDto } from './hallazgos-vigilante.dto.js';
import { HallazgosVigilanteService } from './hallazgos-vigilante.service.js';

/**
 * Los hallazgos guardados del vigilante. Cruzan empresas (un renglón puede ser de cualquiera), así que además del
 * permiso de consola piden ser de la PLATAFORMA: `console.admin` lo tienen el CEO y la dirección de cada empresa.
 */
@Controller('vigilante')
@UseGuards(RbacGuard)
export class VigilanteHallazgosController {
  constructor(private readonly hallazgos: HallazgosVigilanteService) {}

  @Get('hallazgos')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  listar(@CurrentUser() user: any, @Query() q: ListarHallazgosDto) {
    if (!esDePlataforma(user)) throw new ForbiddenException('Solo la plataforma ve los hallazgos del vigilante: abarcan los datos de todas las empresas.');
    return this.hallazgos.listar({ regla: q?.regla, estado: q?.estado, limite: q?.limite, pagina: q?.pagina });
  }

  @Post('hallazgos/:id/descartar')
  @HttpCode(200)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  descartar(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number, @Body() dto: DescartarHallazgoDto) {
    if (!esDePlataforma(user)) throw new ForbiddenException('Solo la plataforma descarta hallazgos del vigilante.');
    const usuarioId = Number.isInteger(Number(user?.id)) && Number(user.id) > 0 ? Number(user.id) : null;
    return this.hallazgos.descartar(id, usuarioId, dto.nota);
  }

  @Post('hallazgos/:id/recuperar')
  @HttpCode(200)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  recuperar(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number) {
    if (!esDePlataforma(user)) throw new ForbiddenException('Solo la plataforma recupera hallazgos del vigilante.');
    return this.hallazgos.recuperar(id);
  }
}
