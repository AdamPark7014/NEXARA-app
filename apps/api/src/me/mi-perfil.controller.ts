import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { memoryStorage } from 'multer';
import { CurrentUser } from '../common/current-user.decorator.js';
import { FileFieldsInterceptor } from '../common/files/interceptores-subida.js';
import { getClientIpFromRequestMeta } from '../common/security/security.utils.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { AvisosPerfilService } from './avisos-perfil.service.js';
import { ContrasenaPropiaService } from './contrasena-propia.service.js';
import { DispositivosService } from './dispositivos.service.js';
import { FOTO_MAX_BYTES, FotoPerfilService } from './foto-perfil.service.js';
import { ResumenMesService } from './resumen-mes.service.js';

const TIPOS_FOTO = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];

/**
 * Perfil de las apps (20-12-2026): «mis números del mes», avisos y No molestar, equipos con sesión, foto y contraseña.
 *
 * Todo trabaja SOLO con la persona de la sesión: nada recibe un id de usuario. El portal del cliente y las cuentas de
 * sucursal no pasan (tienen su propia sesión). Las rutas de escritura están abiertas a todo el personal en
 * `url-matrix.ts` (`SHARED_SESSION_URL_RULES`).
 */
@Controller('me')
@UseGuards(AuthGuard('jwt'))
export class MiPerfilController {
  constructor(
    private readonly resumen: ResumenMesService,
    private readonly avisos: AvisosPerfilService,
    private readonly dispositivos: DispositivosService,
    private readonly foto: FotoPerfilService,
    private readonly contrasena: ContrasenaPropiaService,
  ) {}

  private viewer(user: any) {
    if (!user?.id || user?.isClient || user?.isBranchUser) throw new UnauthorizedException('Token de usuario inválido');
    return {
      id: Number(user.id),
      jti: typeof user.jti === 'string' ? user.jti : null,
      roleKey: user.roleKey ?? null,
      email: user.email ?? null,
      isSuperAdmin: Boolean(user.isSuperAdmin),
    };
  }

  private contexto(req: any) {
    return {
      ip: getClientIpFromRequestMeta(req?.headers?.['x-forwarded-for'], req?.ip),
      userAgent: (req?.headers?.['user-agent'] as string | undefined) ?? null,
    };
  }

  /** Horas trabajadas, puntualidad y actividades del mes. `mes=AAAA-MM` (por omisión, el actual). */
  @Get('resumen-mes')
  resumenMes(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Query('mes') mes?: string) {
    return this.resumen.resumen(this.viewer(user), companyId, mes);
  }

  @Get('avisos')
  verAvisos(@CurrentUser() user: any) {
    return this.avisos.leer(this.viewer(user).id);
  }

  /** `{ categorias?: { clave: boolean }, noMolestar?: { activo?, desde?, hasta? } }`: solo cambia lo que viene. */
  @Patch('avisos')
  cambiarAvisos(@CurrentUser() user: any, @Body() body: unknown) {
    return this.avisos.guardar(this.viewer(user).id, body);
  }

  @Get('dispositivos')
  verDispositivos(@CurrentUser() user: any) {
    const v = this.viewer(user);
    return this.dispositivos.listar(v.id, v.jti);
  }

  /** Cierra la sesión de ese equipo. Solo las propias; la sesión que se está usando se cierra con «Cerrar sesión». */
  @Delete('dispositivos/:id')
  cerrarDispositivo(@CurrentUser() user: any, @Param('id', ParseIntPipe) id: number, @Req() req: any) {
    const v = this.viewer(user);
    return this.dispositivos.cerrar(v.id, v.jti, id, this.contexto(req));
  }

  /** Multipart, campo `foto` (también se acepta `avatar`): JPG, PNG o WebP de hasta 8 MB. */
  @Post('foto')
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'foto', maxCount: 1 },
        { name: 'avatar', maxCount: 1 },
      ],
      {
        storage: memoryStorage(),
        limits: { fileSize: FOTO_MAX_BYTES, files: 1 },
        fileFilter: (_req: any, file: any, cb: any) => {
          if (!TIPOS_FOTO.includes(String(file.mimetype || '').toLowerCase())) {
            cb(new BadRequestException('La foto debe ser una imagen JPG, PNG o WebP.'), false);
            return;
          }
          cb(null, true);
        },
      },
    ),
  )
  cambiarFoto(
    @CurrentUser() user: any,
    @UploadedFiles() files: { foto?: Array<{ buffer?: Buffer; size?: number }>; avatar?: Array<{ buffer?: Buffer; size?: number }> },
    @Req() req: any,
  ) {
    const v = this.viewer(user);
    return this.foto.cambiar(v.id, files?.foto?.[0] ?? files?.avatar?.[0], this.contexto(req));
  }

  /** `{ actual, nueva }`. Cierra las demás sesiones. */
  @Post('contrasena')
  cambiarContrasena(@CurrentUser() user: any, @Body() body: { actual?: unknown; nueva?: unknown }, @Req() req: any) {
    const v = this.viewer(user);
    return this.contrasena.cambiar(v.id, v.jti, body, this.contexto(req));
  }
}
