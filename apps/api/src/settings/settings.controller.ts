import { Controller, Get, Put, Delete, Param, Body, UseGuards, HttpCode, ForbiddenException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { SettingsService } from './settings.service.js';
import { UpsertSettingDto } from './dto/upsert-setting.dto.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { esSuperAdmin } from '../common/tenant/module-policy.js';

/**
 * Interruptores de la PLATAFORMA: los leen los crons y los motores sin mirar la empresa (cualquier fila con esa clave
 * manda, ver `common/piloto/interruptor-piloto.ts` y `common/reglas-nuevas`). Si el administrador de una empresa pudiera
 * escribirlos, cambiaría lo que rige para todas. Por eso solo los toca un super administrador de la plataforma.
 *
 * Tres claves más se leen mirando CUALQUIER fila, sin empresa, y a propósito (`LECTORES_DE_AJUSTE_SIN_EMPRESA` en
 * `common/tenant/modelos-fuera-de-alcance.ts`): `audit.retencion_dias` (la purga de la bitácora de todas las empresas),
 * `visibilidad.compartimentada` y `vehiculos.captura_guiada`. Los lectores no se tocan: lo que protege a las demás
 * empresas es que solo un super administrador pueda escribirlas.
 */
const CLAVE_DE_PLATAFORMA =
  /^((piloto|reglas|salud|ia|pulso)\.|audit\.retencion_dias$|visibilidad\.compartimentada$|vehiculos\.captura_guiada$)/i;
const CATEGORIAS_DE_PLATAFORMA = new Set(['piloto', 'reglas']);

export function esAjusteDePlataforma(key: unknown, category?: unknown): boolean {
  const k = typeof key === 'string' ? key.trim() : '';
  const c = typeof category === 'string' ? category.trim().toLowerCase() : '';
  return CLAVE_DE_PLATAFORMA.test(k) || CATEGORIAS_DE_PLATAFORMA.has(c);
}

function exigirPlataforma(user: unknown, ajustes: Array<{ key?: unknown; category?: unknown }>): void {
  if (esSuperAdmin(user as never)) return;
  if (ajustes.some((a) => esAjusteDePlataforma(a?.key, a?.category))) {
    throw new ForbiddenException('Ese ajuste es de la plataforma y rige para todas las empresas: solo lo cambia un administrador de la plataforma.');
  }
}

@ApiTags('system')
@ApiBearerAuth('JWT')
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  @ApiOperation({ summary: 'Obtener todas las configuraciones del sistema' })
  findAll(@CurrentCompanyId() companyId: number | null) {
    return this.settingsService.findAll(companyId);
  }

  @Get(':category')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  @ApiOperation({ summary: 'Obtener configuraciones por categoría' })
  findByCategory(
    @Param('category') category: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.settingsService.findByCategory(category, companyId);
  }

  @Put()
  @HttpCode(200)
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  @ApiOperation({ summary: 'Crear o actualizar una configuración' })
  upsert(@Body() dto: UpsertSettingDto, @CurrentCompanyId() companyId: number | null, @CurrentUser() user?: unknown) {
    exigirPlataforma(user, [dto]);
    return this.settingsService.upsert(dto.key, dto.value, dto.category, dto.label, companyId);
  }

  @Put('batch')
  @HttpCode(200)
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  @ApiOperation({ summary: 'Crear o actualizar múltiples configuraciones' })
  upsertMany(@Body() dtos: UpsertSettingDto[], @CurrentCompanyId() companyId: number | null, @CurrentUser() user?: unknown) {
    exigirPlataforma(user, Array.isArray(dtos) ? dtos : []);
    return this.settingsService.upsertMany(dtos, companyId);
  }

  @Delete(':key')
  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  @ApiOperation({ summary: 'Eliminar una configuración' })
  remove(@Param('key') key: string, @CurrentCompanyId() companyId: number | null, @CurrentUser() user?: unknown) {
    exigirPlataforma(user, [{ key }]);
    return this.settingsService.remove(key, companyId);
  }
}
