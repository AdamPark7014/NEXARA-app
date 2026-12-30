/**
 * `/proyectos`: el proyecto completo (plan, alcance, requerimientos, equipo y documentos).
 *
 * Convive con `/operational-projects`, que sigue llevando el espejo comercial, los
 * ingenieros y las actividades por sitio. El cambio de estado reutiliza la regla de allá
 * (transiciones, pausa y cancelación con permiso) para que no haya dos versiones.
 */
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
  Put,
  Query,
  UploadedFiles,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FiltroEdicionSimultanea } from '../common/edicion-simultanea/filtro-edicion-simultanea.js';
import { FilesInterceptor } from '../common/files/interceptores-subida.js';
import { diskStorage } from 'multer';
import * as path from 'path';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { PERMISSIONS } from '../common/permissions.js';
import { getUploadSubdir } from '../common/upload-paths.js';
import { ProyectosProfesionalService } from './proyectos-profesional.service.js';
import { OperationalProjectsService } from './operational-projects.service.js';
import { ProyectoProgramacionService } from './proyecto-programacion.service.js';
import { ProyectoExpedienteService } from './proyecto-expediente.service.js';
import { ProyectoPlaneacionService } from './proyecto-planeacion.service.js';
import { GuardarPlaneacionDto, GuardarRepartoDto } from './dto/proyecto-planeacion.dto.js';
import { ProgramarActividadesDto } from './dto/programar-actividades.dto.js';
import {
  ActualizarProyectoProfesionalDto,
  LigarActividadesProyectoDto,
  CambiarEstadoProyectoDto,
  CrearProyectoProfesionalDto,
  ProjectDocumentMetaDto,
  ProjectMemberInputDto,
  ProjectMilestoneInputDto,
  ProjectRequirementInputDto,
  ProjectScopeItemInputDto,
  UpdateProjectMemberDto,
  UpdateProjectMilestoneDto,
  UpdateProjectRequirementDto,
  UpdateProjectScopeItemDto,
} from './dto/proyecto-profesional.dto.js';
import { MontosPorProyecto, OcultarMontosInterceptor } from '../common/visibilidad/ocultar-montos.interceptor.js';
import { ProyectoVisibleGuard } from '../common/visibilidad/proyecto-visible.guard.js';
import { EditaElProyecto, EditaElProyectoGuard } from './edita-el-proyecto.guard.js';
import { whereProyectosVisibles } from '../common/visibilidad/visibilidad.js';

const DOCS_SUBDIR = 'project-docs';
const MAX_DOC_BYTES = 25 * 1024 * 1024;

/** Nombre en disco: único y sin nada que permita salirse de la carpeta. */
function nombreEnDisco(original: string): string {
  const ext = path.extname(original || '').toLowerCase().replace(/[^.a-z0-9]/g, '').slice(0, 10);
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${ext}`;
}

// Quién ve qué (Adam, 16-12-2026): el proyecto lo abren quien lo lleva, su equipo y dirección general; el dinero
// lo ve quien lo lleva (responsable, quien cotizó, quien vendió) o quien tiene «Ver precios».
@Controller('proyectos')
@UseGuards(RbacGuard, ProyectoVisibleGuard, EditaElProyectoGuard)
@UseInterceptors(OcultarMontosInterceptor)
@MontosPorProyecto()
export class ProyectosProfesionalController {
  constructor(
    private readonly proyectos: ProyectosProfesionalService,
    private readonly operativos: OperationalProjectsService,
    private readonly programador: ProyectoProgramacionService,
    private readonly expedienteProyecto: ProyectoExpedienteService,
    private readonly planeacion: ProyectoPlaneacionService,
  ) {}

  private numero(valor?: string): number | undefined {
    if (valor === undefined || valor === null || valor === '') return undefined;
    const n = Number(valor);
    if (!Number.isInteger(n)) throw new BadRequestException(`Número inválido: ${valor}`);
    return n;
  }

  private actor(user: any) {
    return {
      id: Number(user?.id),
      isSuperAdmin: Boolean(user?.isSuperAdmin),
      // Lo que mira el padrón (`client-access.ts`) para decidir si al cliente se le suma «Proyecto».
      email: user?.email ?? null,
      roleKey: user?.roleKey ?? null,
      orgRoleKey: user?.orgRoleKey ?? null,
      role: user?.role ?? null,
      permissions: Array.isArray(user?.permissions) ? user.permissions : [],
    };
  }

  // ---------------------------------------------------------------------------
  // Lectura
  // ---------------------------------------------------------------------------

  @Get()
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ACCESS] })
  listar(
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
    @Query('clientId') clientId?: string,
    @Query('vendorId') vendorId?: string,
    @Query('responsableId') responsableId?: string,
    @Query('status') status?: string,
    @Query('salud') salud?: string,
    @Query('q') q?: string,
    @Query('incluirCancelados') incluirCancelados?: string,
    @Query('incompletos') incompletos?: string,
    @Query('archivo') archivo?: string,
  ) {
    return this.proyectos.listar(
      {
        clientId: this.numero(clientId),
        vendorId: this.numero(vendorId),
        responsableId: this.numero(responsableId),
        status,
        salud,
        q,
        incluirCancelados: incluirCancelados === '1' || incluirCancelados === 'true',
        incompletos: incompletos === '1' || incompletos === 'true',
        archivo: archivo === '1' || archivo === 'true',
      },
      companyId,
      whereProyectosVisibles(user),
      { ...this.actor(user), puesto: user?.puesto ?? null },
    );
  }

  /** Quién es cliente actual y quién anterior, para la pestaña «Clientes» de Proyectos. Va antes de `:id`. */
  @Get('clientes/situacion')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ACCESS] })
  situacionDeClientes(@CurrentCompanyId() companyId: number | null) {
    return this.proyectos.situacionDeClientes(companyId);
  }

  @Get('vocabulario')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ACCESS] })
  vocabulario() {
    return this.proyectos.vocabulario();
  }

  @Get(':id')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ACCESS] })
  async detalle(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null, @CurrentUser() user: any) {
    const miPapel = await this.proyectos.miPapel(id, companyId, { ...this.actor(user), puesto: user?.puesto ?? null });
    const detalle = await this.proyectos.detalle(id, companyId, miPapel.gestiona);
    // Qué le toca a quien abre la ficha (Adam, 18-12-2026: «que un proyecto solo vea lo que tiene que ver»).
    return { ...detalle, miPapel };
  }

  // ---------------------------------------------------------------------------
  // Alta, cabecera y estado
  // ---------------------------------------------------------------------------

  /** Todo lo que vive dentro del proyecto: cotizaciones, diseños, viáticos, vehículos y gente. Solo lectura. */
  @Get(':id/expediente')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ACCESS] })
  expedienteDelProyecto(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: any,
  ) {
    return this.expedienteProyecto.expediente(id, companyId, user);
  }

  /** Plan por cantidades, personas y jornada; con las horas reales dice si va eficiente, en tiempo o deficiente. */
  @Get(':id/planeacion')
  @RBAC({ permissions: [PERMISSIONS.CONSOLE_ACCESS] })
  leerPlaneacion(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.planeacion.leer(id, companyId);
  }

  /** En qué otros proyectos está una persona antes de sumarla a este, y el atraso que causaría sacarla de allá. */
  @Get(':id/ocupacion/:userId')
  @EditaElProyecto()
  ocupacionDePersona(
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.planeacion.ocupacion(id, userId, companyId, this.actor(user));
  }

  @Put(':id/planeacion')
  @EditaElProyecto()
  guardarPlaneacion(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: GuardarPlaneacionDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.planeacion.guardar(id, dto, companyId);
  }

  /** Reparto del plan por persona: quien lleva el proyecto ajusta lo que el sistema repartió parejo (punto 3.5). */
  @Put(':id/planeacion/reparto')
  @EditaElProyecto()
  guardarReparto(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: GuardarRepartoDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.planeacion.guardarReparto(id, dto, companyId);
  }

  @Get(':id/actividades-sin-proyecto')
  @EditaElProyecto()
  actividadesSinProyecto(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.proyectos.actividadesSinProyecto(id, companyId);
  }

  @Post(':id/ligar-actividades')
  @EditaElProyecto()
  ligarActividades(@Param('id', ParseIntPipe) id: number, @Body() dto: LigarActividadesProyectoDto, @CurrentCompanyId() companyId: number | null) {
    return this.proyectos.ligarActividades(id, dto.activityIds, companyId);
  }

  /** Quien ve al cliente le abre su proyecto (Adam, 17-12-2026), aunque no administre actividades. */
  @Post()
  @RBAC({ anyPermissions: [PERMISSIONS.ACTIVITIES_MANAGE, PERMISSIONS.CLIENTS_VIEW, PERMISSIONS.SALES_VIEW] })
  async crear(
    @Body() dto: CrearProyectoProfesionalDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    await this.proyectos.assertPuedeAbrirleProyecto(dto.clientId, this.actor(user));
    return this.proyectos.crear(dto, this.actor(user), companyId);
  }

  /** Acepta `versionEsperada` (edición simultánea): el 409 lo contesta `FiltroEdicionSimultanea` con su cuerpo completo. */
  @Patch(':id')
  @UseFilters(FiltroEdicionSimultanea)
  @EditaElProyecto()
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ActualizarProyectoProfesionalDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.actualizar(id, dto, this.actor(user), companyId);
  }

  /** Misma regla que `/operational-projects/:id/status`; devuelve el proyecto completo. */
  @Patch(':id/estado')
  @EditaElProyecto()
  async cambiarEstado(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CambiarEstadoProyectoDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    await this.operativos.changeStatus(id, dto as any, companyId, user);
    return this.proyectos.detalle(id, companyId);
  }

  // ---------------------------------------------------------------------------
  // Cronograma
  // ---------------------------------------------------------------------------

  @Post(':id/hitos')
  @EditaElProyecto()
  agregarHito(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ProjectMilestoneInputDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.agregarHito(id, dto, this.actor(user), companyId);
  }

  @Patch(':id/hitos/:hitoId')
  @EditaElProyecto()
  actualizarHito(
    @Param('id', ParseIntPipe) id: number,
    @Param('hitoId', ParseIntPipe) hitoId: number,
    @Body() dto: UpdateProjectMilestoneDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.actualizarHito(id, hitoId, dto, this.actor(user), companyId);
  }

  @Delete(':id/hitos/:hitoId')
  @EditaElProyecto()
  borrarHito(
    @Param('id', ParseIntPipe) id: number,
    @Param('hitoId', ParseIntPipe) hitoId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.borrarHito(id, hitoId, companyId);
  }

  // ---------------------------------------------------------------------------
  // Programar actividades del proyecto (periodos por etapa)
  // ---------------------------------------------------------------------------

  /** Propuesta: una actividad por etapa con su periodo encadenado; nada se crea aquí. */
  @Get(':id/programacion')
  @RBAC({
    anyPermissions: [
      PERMISSIONS.CONSOLE_ACCESS,
      PERMISSIONS.ACTIVITIES_VIEW,
      PERMISSIONS.ACTIVITIES_MANAGE,
      PERMISSIONS.PEOPLE_VIEW,
    ],
  })
  programacion(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.programador.propuesta(id, companyId);
  }

  /** Crea de una vez las actividades de las etapas elegidas, cada una con su periodo. */
  @Post(':id/programar-actividades')
  @EditaElProyecto()
  programarActividades(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ProgramarActividadesDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.programador.programar(id, dto, this.actor(user), companyId);
  }

  // ---------------------------------------------------------------------------
  // Alcance
  // ---------------------------------------------------------------------------

  @Post(':id/alcance')
  @EditaElProyecto()
  agregarAlcance(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ProjectScopeItemInputDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.agregarAlcance(id, dto, companyId);
  }

  @Post(':id/alcance/importar-cotizacion')
  @EditaElProyecto()
  importarAlcance(@Param('id', ParseIntPipe) id: number, @CurrentCompanyId() companyId: number | null) {
    return this.proyectos.importarAlcanceDeCotizacion(id, companyId);
  }

  @Patch(':id/alcance/:itemId')
  @EditaElProyecto()
  actualizarAlcance(
    @Param('id', ParseIntPipe) id: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: UpdateProjectScopeItemDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.actualizarAlcance(id, itemId, dto, companyId);
  }

  @Delete(':id/alcance/:itemId')
  @EditaElProyecto()
  borrarAlcance(
    @Param('id', ParseIntPipe) id: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.borrarAlcance(id, itemId, companyId);
  }

  // ---------------------------------------------------------------------------
  // Requerimientos
  // ---------------------------------------------------------------------------

  @Post(':id/requerimientos')
  @EditaElProyecto()
  agregarRequerimiento(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ProjectRequirementInputDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.agregarRequerimiento(id, dto, this.actor(user), companyId);
  }

  @Patch(':id/requerimientos/:reqId')
  @EditaElProyecto()
  actualizarRequerimiento(
    @Param('id', ParseIntPipe) id: number,
    @Param('reqId', ParseIntPipe) reqId: number,
    @Body() dto: UpdateProjectRequirementDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.actualizarRequerimiento(id, reqId, dto, this.actor(user), companyId);
  }

  @Delete(':id/requerimientos/:reqId')
  @EditaElProyecto()
  borrarRequerimiento(
    @Param('id', ParseIntPipe) id: number,
    @Param('reqId', ParseIntPipe) reqId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.borrarRequerimiento(id, reqId, companyId);
  }

  // ---------------------------------------------------------------------------
  // Equipo
  // ---------------------------------------------------------------------------

  @Post(':id/equipo')
  @EditaElProyecto()
  agregarMiembro(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ProjectMemberInputDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.agregarMiembro(id, dto, this.actor(user), companyId);
  }

  @Patch(':id/equipo/:userId')
  @EditaElProyecto()
  actualizarMiembro(
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
    @Body() dto: UpdateProjectMemberDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.actualizarMiembro(id, userId, dto, companyId);
  }

  @Delete(':id/equipo/:userId')
  @EditaElProyecto()
  quitarMiembro(
    @Param('id', ParseIntPipe) id: number,
    @Param('userId', ParseIntPipe) userId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.quitarMiembro(id, userId, companyId);
  }

  // ---------------------------------------------------------------------------
  // Documentos
  // ---------------------------------------------------------------------------

  @Post(':id/documentos')
  @EditaElProyecto()
  @UseInterceptors(
    FilesInterceptor('files', 10, {
      storage: diskStorage({
        destination: (_req, _file, cb) => cb(null, getUploadSubdir(__dirname, DOCS_SUBDIR)),
        filename: (_req, file, cb) => cb(null, nombreEnDisco(file.originalname)),
      }),
      limits: { fileSize: MAX_DOC_BYTES },
    }),
  )
  agregarDocumentos(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFiles() files: any[],
    @Body() meta: ProjectDocumentMetaDto,
    @CurrentUser() user: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (!files?.length) throw new BadRequestException('Adjunta al menos un archivo');
    const archivos = files.map((f) => ({
      url: `/uploads/${DOCS_SUBDIR}/${f.filename}`,
      // Con un solo archivo, el nombre que escribió la persona gana al del disco.
      nombre: (files.length === 1 && meta.nombre?.trim()) || f.originalname || f.filename,
      mimeType: f.mimetype ?? null,
      size: typeof f.size === 'number' ? f.size : null,
    }));
    return this.proyectos.agregarDocumentos(id, archivos, meta.kind, user?.id ?? null, companyId);
  }

  @Delete(':id/documentos/:docId')
  @EditaElProyecto()
  borrarDocumento(
    @Param('id', ParseIntPipe) id: number,
    @Param('docId', ParseIntPipe) docId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.proyectos.borrarDocumento(id, docId, companyId);
  }
}
