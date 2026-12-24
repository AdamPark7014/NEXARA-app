import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, UploadedFile, UploadedFiles, UseGuards, UseInterceptors } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { diskStorage } from 'multer';
import { FileInterceptor, FilesInterceptor } from '../common/files/interceptores-subida.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { veTodoCostos } from '../costos/costos-acceso.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { accesoVehiculos } from './acceso-vehiculos.js';
import { VehiclesService } from './vehicles.service.js';
import { DanosVehiculoService } from './danos-vehiculo.service.js';
import { VehiculosEstatusService } from './vehiculos-estatus.service.js';

const subidaDeFotos = (prefijo: string, files: number) => ({
  storage: diskStorage({
    destination: getUploadSubdir(__dirname, 'vehicles'),
    filename: (_r: unknown, a: { originalname?: string }, cb: (e: Error | null, n: string) => void) => {
      const ext = extname(a.originalname || '').toLowerCase();
      cb(null, `${prefijo}-${randomUUID()}${/^\.[a-z0-9]{1,5}$/.test(ext) ? ext : '.jpg'}`);
    },
  }),
  limits: { fileSize: 12 * 1024 * 1024, files },
  fileFilter: (_r: unknown, a: { mimetype?: string }, cb: (e: Error | null, ok: boolean) => void) => {
    const ok = String(a.mimetype ?? '').startsWith('image/');
    cb(ok ? null : new BadRequestException('Sube una foto'), ok);
  },
});

const fotoGasolina = () => subidaDeFotos('gasolina', 1);
const fotosDeReporte = () => subidaDeFotos('reporte', 6);

const gestiona = (user: any) => accesoVehiculos(user).gestiona;

/** Rutas fijas de Vehículos (estatus, préstamos por destino y gasolina). Se registra antes que `VehiclesController`. */
@Controller('vehicles')
@UseGuards(RbacGuard)
export class VehiculosEstatusController {
  constructor(
    private readonly estatus: VehiculosEstatusService,
    private readonly vehicles: VehiclesService,
    private readonly prisma: PrismaService,
    private readonly danos: DanosVehiculoService,
  ) {}

  /** Dónde está cada vehículo, con quién y para qué, más las solicitudes por aprobar. */
  @Get('estatus')
  @RBAC({ permissions: [PERMISSIONS.VEHICLES_VIEW] })
  async verEstatus(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    const fila = user?.id ? await this.prisma.user.findUnique({ where: { id: Number(user.id) }, select: { puesto: true } }) : null;
    const veCostos = veTodoCostos({
      id: user?.id ?? null,
      roleKey: user?.roleKey ?? null,
      role: user?.role ?? null,
      email: user?.email ?? null,
      isSuperAdmin: Boolean(user?.isSuperAdmin),
      superadmin: Boolean(user?.superadmin),
      puesto: fila?.puesto ?? null,
    });
    const datos = await this.estatus.estatus(companyId, veCostos, {
      id: Number(user?.id) || 0,
      roleKey: user?.roleKey ?? user?.role?.orgRoleKey ?? null,
      isSuperAdmin: Boolean(user?.isSuperAdmin),
      gestiona: gestiona(user),
    });
    return { ...datos, acceso: accesoVehiculos(user) };
  }

  /** El préstamo vivo de quien pregunta. */
  @Get('prestamos/mio')
  @RBAC({ permissions: [PERMISSIONS.VEHICLES_REQUEST] })
  mio(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.estatus.mio(companyId, Number(user.id));
  }

  /**
   * Liz adjudica un vehículo a alguien por un tiempo (Adam, 13-12-2026: «le puedes adjudicar a alguien como un vehículo
   * y el tiempo de uso»). Sale aprobado; la persona registra la salida con la foto del tablero.
   */
  @Post('prestamos/asignar')
  @RBAC({ permissions: [PERMISSIONS.VEHICLES_REVIEW] })
  async asignar(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null, @Body() body: any) {
    const usuarioId = Number(body?.usuarioId);
    const vehicleId = Number(body?.vehicleId);
    if (!(usuarioId > 0)) throw new BadRequestException('Elige a quién se le presta');
    if (!(vehicleId > 0)) throw new BadRequestException('Elige el vehículo');
    const hasta = body?.hasta ? new Date(body.hasta) : null;
    if (!hasta || Number.isNaN(hasta.getTime()) || hasta.getTime() < Date.now() - 60_000) {
      throw new BadRequestException('Di hasta cuándo lo trae');
    }
    const asset = await this.estatus.exigirLibre(companyId, vehicleId, hasta);
    const ahora = new Date();
    return this.vehicles.create(
      {
        destino: body?.destino,
        proyectoId: body?.proyectoId,
        servicioClienteId: body?.servicioClienteId,
        servicioTicketId: body?.servicioTicketId,
        solicitanteId: usuarioId,
        vehicleId,
        nombreVehiculo: asset.nombre,
        placasVehiculo: asset.placas,
        motivoUso: body?.motivo ? String(body.motivo).slice(0, 500) : null,
        estatusAprobacion: 'Aprobado',
        fechaSolicitud: ahora,
        fechaInicioAprobada: ahora,
        fechaFinAprobada: hasta,
        approvalTrail: [{ step: 0, action: 'ASIGNADO', by: Number(user.id), at: ahora.toISOString() }],
      },
      companyId,
    );
  }

  /** Quien trae el vehículo pide regresarlo más tarde. */
  @Post('prestamos/:id/pedir-extension')
  @RBAC({ permissions: [PERMISSIONS.VEHICLES_REQUEST] })
  pedirExtension(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { hasta?: string; motivo?: string },
  ) {
    return this.estatus.pedirExtension(companyId, id, { id: Number(user.id), nombre: user.nombre ?? null }, body ?? {});
  }

  /** Quien gestiona extiende el préstamo, se lo hayan pedido o no, o dice que no a lo pedido. */
  @Post('prestamos/:id/extension')
  @RBAC({ permissions: [PERMISSIONS.VEHICLES_REVIEW] })
  extension(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { accion?: string; hasta?: string; nota?: string; aunqueChoque?: boolean },
  ) {
    return this.estatus.resolverExtension(companyId, id, { id: Number(user.id), nombre: user.nombre ?? null }, body ?? {});
  }

  /** Cancelar un préstamo aprobado que nadie recogió: quien gestiona o quien lo pidió. */
  @Post('prestamos/:id/liberar')
  @RBAC({ anyPermissions: [PERMISSIONS.VEHICLES_REQUEST, PERMISSIONS.VEHICLES_REVIEW] })
  liberar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { nota?: string },
  ) {
    return this.estatus.liberar(companyId, id, { id: Number(user.id), nombre: user.nombre ?? null, gestiona: gestiona(user) }, body ?? {});
  }

  /** Reportar un daño o una falla con fotos: quien trae la unidad (o la acaba de devolver) y quien gestiona. */
  @Post('unidades/:id/reportar')
  @RBAC({ anyPermissions: [PERMISSIONS.VEHICLES_REQUEST, PERMISSIONS.VEHICLES_REVIEW] })
  @UseInterceptors(FilesInterceptor('fotos', 6, fotosDeReporte()))
  reportar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: { tipo?: string; descripcion?: string },
    @UploadedFiles() fotos?: any[],
  ) {
    if (!companyId) throw new BadRequestException('Elige la empresa');
    return this.danos.reportar(
      { id: Number(user.id), nombre: user.nombre ?? null, gestiona: gestiona(user) },
      id,
      { ...body, fotos: (fotos ?? []).map((f) => `/uploads/vehicles/${f.filename}`) },
      companyId,
    );
  }

  /** Gasolina del préstamo con la foto del ticket o de la bomba. */
  @Post('prestamos/:id/gasolina')
  @RBAC({ permissions: [PERMISSIONS.VEHICLES_REQUEST] })
  @UseInterceptors(FileInterceptor('foto', fotoGasolina()))
  gasolina(
    @Param('id', ParseIntPipe) id: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Body() body: any,
    @UploadedFile() foto?: any,
  ) {
    return this.estatus.gasolina(companyId, id, { id: Number(user.id), puedeGestionar: gestiona(user) }, {
      ...body,
      fotoUrl: foto?.filename ? `/uploads/vehicles/${foto.filename}` : null,
    });
  }
}
