import { Body, Controller, ForbiddenException, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { getClientIpFromRequestMeta } from '../../common/security/security.utils.js';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { requireCompanyId } from '../../common/tenant/tenant-scope.js';
import { StaffOnlyGuard } from '../../common/security/staff-only.guard.js';
import { RbacGuard } from '../../common/rbac.guard.js';
import { AsistenteConocimientoService } from '../asistente-chat/asistente-conocimiento.service.js';
import { AsistentePublicoService } from './asistente-publico.service.js';

/**
 * Asistente NEXARA de la página pública. Sin sesión: no hay permisos que revisar porque no lee nada de la
 * plataforma. Lo que lo cuida son sus topes (por visitante, por día y por ráfaga) y que nace apagado.
 */
@Controller('asistente-publico')
export class AsistentePublicoController {
  constructor(private readonly asistente: AsistentePublicoService) {}

  /** `vista=1`: la vista previa de `/?asistente=1`, para revisarlo antes de encenderlo. */
  @Get('estado')
  estado(@Query('vista') vista?: string) {
    return this.asistente.estado(vista === '1');
  }

  @Post()
  responder(@Req() req: Request, @Body() body: Record<string, unknown>) {
    // La IP que ve Express (trust proxy = 1); el X-Forwarded-For crudo se puede inventar.
    return this.asistente.responder(getClientIpFromRequestMeta(undefined, req.ip), body ?? {});
  }

  @Post('contacto')
  contacto(@Req() req: Request, @Body() body: Record<string, unknown>) {
    return this.asistente.contacto(getClientIpFromRequestMeta(undefined, req.ip), body ?? {});
  }
}

/** Para dirección: qué han preguntado los visitantes. Vive bajo `/api/chat/**`, como lo demás del asistente. */
@Controller('chat/asistente/publico')
@UseGuards(AuthGuard('jwt'), StaffOnlyGuard, RbacGuard)
export class AsistentePublicoDireccionController {
  constructor(
    private readonly asistente: AsistentePublicoService,
    private readonly conocimiento: AsistenteConocimientoService,
  ) {}

  @Get('conversaciones')
  conversaciones(
    @CurrentUser() user: { id: number; roleKey?: string | null; isSuperAdmin?: boolean; email?: string | null },
    @CurrentCompanyId() companyId: number | null,
    @Query('antesDe') antesDe?: string,
    @Query('limite') limite?: string,
  ) {
    if (!this.conocimiento.ambitosDe(user).includes('CLIENTES')) {
      throw new ForbiddenException('Lo que preguntan los clientes en el sitio lo ve dirección.');
    }
    return this.asistente.conversaciones(requireCompanyId(companyId), { antesDe: Number(antesDe) || null, limite: Number(limite) || null });
  }
}
