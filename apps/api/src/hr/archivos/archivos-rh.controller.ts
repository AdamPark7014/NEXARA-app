import { Body, Controller, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../../common/current-user.decorator.js';
import { FileInterceptor } from '../../common/files/interceptores-subida.js';
import { RBAC, RbacGuard } from '../../common/rbac.guard.js';
import { UrlAccessGuard } from '../../common/rbac/url-access.guard.js';
import { CurrentCompanyId } from '../../common/tenant/current-company.decorator.js';
import { ArchivosRhService, MAX_ARCHIVO_RH } from './archivos-rh.service.js';

@Controller('hr/archivos')
@UseGuards(AuthGuard('jwt'), UrlAccessGuard, RbacGuard)
export class ArchivosRhController {
  constructor(private readonly service: ArchivosRhService) {}

  /** `firmado=1` lo guarda en PDF aunque llegue una foto. Solo RH y dirección (lo decide el servicio). */
  @RBAC({})
  @Post()
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: MAX_ARCHIVO_RH, files: 1 } }))
  subir(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @Body('firmado') firmado?: string,
  ) {
    return this.service.subir(user, companyId, archivo, ['1', 'true'].includes(String(firmado ?? '')));
  }
}
