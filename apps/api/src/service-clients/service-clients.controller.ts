import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
  Res,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '../common/files/interceptores-subida.js';
import { diskStorage } from 'multer';
import * as path from 'path';
import * as fs from 'fs';
import { Response } from 'express';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { PERMISSIONS } from '../common/permissions.js';
import { CreateServiceClientDto } from './dto/create-service-client.dto.js';
import { UpdateServiceClientDto } from './dto/update-service-client.dto.js';
import { ServiceClientsService } from './service-clients.service.js';
import { Request } from 'express';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { CurrentUser } from '../common/current-user.decorator.js';

// Resuelve la ruta absoluta a /uploads/clients en la raíz del proyecto y asegura su existencia
const ensureUploadsDir = () => {
  const segments = __dirname.split(path.sep);
  const appsIndex = segments.lastIndexOf('apps');
  const projectRoot = appsIndex > 0
    ? (segments.slice(0, appsIndex).join(path.sep) || path.sep)
    : path.resolve(__dirname, '../../..');

  const baseUploads = path.join(projectRoot, 'uploads');
  const dir = path.join(baseUploads, 'clients');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.error(`[uploads] created dir ${dir}`);
  }
  return dir;
};

@Controller('service-clients')
export class ServiceClientsController {
  constructor(private readonly serviceClientsService: ServiceClientsService) {}

  private normalizeBoolean(value: unknown) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return undefined;
  }

  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.MAINTENANCE_MANAGE,
      PERMISSIONS.ASSETS_MANAGE,
    ],
  })
  @Post()
  @UseInterceptors(FileInterceptor('logo', {
    storage: diskStorage({
      destination: (req, file, cb) => {
        cb(null, ensureUploadsDir());
      },
      filename: (req, file, cb) => {
        const uniqueName = `${Date.now()}-${Math.random().toString(36).substring(7)}-${file.originalname}`;
        cb(null, uniqueName);
      },
    }),
  }))
  async create(
    @UploadedFile() file: any,
    @Body() body: CreateServiceClientDto,
    @Req() req: Request,
    @CurrentCompanyId() companyId: number | null,
  ) {
    console.error(`[uploads] create request content-type: ${req.headers['content-type'] || ''}`);
    if (!body?.name) throw new BadRequestException('Nombre requerido');
    const isActive = this.normalizeBoolean(body.isActive);
    if (isActive !== undefined) body.isActive = isActive;
    if (file) {
      console.error(`[uploads] create file saved -> ${file.filename} (${file.path || ''})`);
    } else {
      console.error('[uploads] create without file');
    }
    const logoUrl = file ? `/uploads/clients/${file.filename}` : undefined;
    return this.serviceClientsService.create(body, logoUrl, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.SUPPORT_VIEW,
      PERMISSIONS.MAINTENANCE_VIEW,
      PERMISSIONS.ASSETS_VIEW,
    ],
  })
  @Get()
  findAll(
    @Query() query: PaginationQueryDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.serviceClientsService.findAll(query, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.SUPPORT_VIEW,
      PERMISSIONS.MAINTENANCE_VIEW,
      PERMISSIONS.ASSETS_VIEW,
    ],
  })
  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.serviceClientsService.findOne(id, companyId);
  }

  /** Vista 360° del cliente: agregaciones cross-módulo + timeline. */
  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.SALES_VIEW,
      PERMISSIONS.SALES_MANAGE,
      PERMISSIONS.PANEL_VENTAS,
      PERMISSIONS.SUPPORT_VIEW,
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.INVOICING_VIEW,
      PERMISSIONS.CONTABILIDAD_VIEW,
    ],
  })
  @Get(':id/snapshot')
  snapshot(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.serviceClientsService.clientSnapshot(id, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  @Get(':id/report')
  async report(
    @Param('id', ParseIntPipe) id: number,
    @Res() res: Response,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const { pdf } = await this.serviceClientsService.generateReport(id, undefined, companyId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=reporte-cliente-${id}.pdf`);
    res.send(pdf);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  @Get(':id/branches')
  listBranches(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.serviceClientsService.listBranches(id, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ADMIN] })
  @Post(':id/branches')
  createBranch(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { name: string; branchNumber?: string; address?: string; city?: string; state?: string; country?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (!body?.name) throw new BadRequestException('Nombre de sucursal requerido');
    return this.serviceClientsService.createBranch(id, body, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.SUPPORT_VIEW,
      PERMISSIONS.ACTIVITIES_MANAGE,
    ],
  })
  @Post(':id/ticket-requests')
  createTicketRequest(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { description?: string; branchId?: number; urgency?: string; requestType?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (!body?.description?.trim()) throw new BadRequestException('Descripción requerida');
    return this.serviceClientsService.createTicketRequest(id, {
      description: body.description,
      branchId: body.branchId ? Number(body.branchId) : undefined,
      urgency: body.urgency,
      requestType: body.requestType,
    }, companyId);
  }

  @UseGuards(RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.MAINTENANCE_MANAGE,
      PERMISSIONS.ASSETS_MANAGE,
    ],
  })
  @Put(':id')
  @UseInterceptors(FileInterceptor('logo', {
    storage: diskStorage({
      destination: (req, file, cb) => {
        cb(null, ensureUploadsDir());
      },
      filename: (req, file, cb) => {
        const uniqueName = `${Date.now()}-${Math.random().toString(36).substring(7)}-${file.originalname}`;
        cb(null, uniqueName);
      },
    }),
  }))
  update(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() file: any,
    @Body() body: UpdateServiceClientDto,
    @Req() req: Request,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user?: { id?: number | null },
  ) {
    console.error(`[uploads] update request content-type: ${req.headers['content-type'] || ''}`);
    const isActive = this.normalizeBoolean(body.isActive);
    if (isActive !== undefined) body.isActive = isActive;
    if (file) {
      console.error(`[uploads] update file saved -> ${file.filename} (${file.path || ''})`);
    } else {
      console.error('[uploads] update without file');
    }
    const logoUrl = file ? `/uploads/clients/${file.filename}` : undefined;
    return this.serviceClientsService.update(id, body, logoUrl, companyId, user?.id ?? null);
  }
}
