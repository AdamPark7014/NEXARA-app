import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { extname } from 'path';
import { diskStorage } from 'multer';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { veTodoCostos } from '../costos/costos-acceso.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { VehiclesService } from './vehicles.service.js';
import { VehiculosEstatusService } from './vehiculos-estatus.service.js';

const fotoGasolina = () => ({
  storage: diskStorage({
    destination: getUploadSubdir(__dirname, 'vehicles'),
    filename: (_r: unknown, a: { originalname?: string }, cb: (e: Error | null, n: string) => void) => {
      const ext = extname(a.originalname || '').toLowerCase();
      cb(null, `gasolina-${randomUUID()}${/^\.[a-z0-9]{1,5}$/.test(ext) ? ext : '.jpg'}`);
    },
  }),
  limits: { fileSize: 12 * 1024 * 1024, files: 1 },
  fileFilter: (_r: unknown, a: { mimetype?: string }, cb: (e: Error | null, ok: boolean) => void) => {
    const ok = String(a.mimetype ?? '').startsWith('image/');
    cb(ok ? null : new BadRequestException('Sube una foto'), ok);
  },
});

function gestiona(user: any) {
  return Boolean(
    user?.isSuperAdmin ||
      user?.permissions?.includes(PERMISSIONS.VEHICLES_REVIEW) ||
      user?.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN),
  );
}

/** Rutas fijas de Vehículos (estatus, préstamos por destino y gasolina). Se registra antes que `VehiclesController`. */
@Controller('vehicles')
@UseGuards(RbacGuard)
export class VehiculosEstatusController {
  constructor(
    private readonly estatus: VehiculosEstatusService,
    private readonly vehicles: VehiclesService,
    private readonly prisma: PrismaService,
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
    return this.estatus.estatus(companyId, veCostos);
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
    const ocupado = await this.prisma.vehicleControl.findFirst({
      where: { vehicleId, estatusAprobacion: 'Aprobado', entregaEstatus: { in: ['Pendiente', 'En uso'] } },
      select: { id: true },
    });
    if (ocupado) throw new BadRequestException('Ese vehículo ya está prestado');
    const asset = await this.prisma.vehicleAsset.findFirst({
      where: { id: vehicleId, ...(companyId ? { companyId } : {}) },
      select: { nombre: true, placas: true, activo: true },
    });
    if (!asset || !asset.activo) throw new BadRequestException('Vehículo no encontrado o desactivado');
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
