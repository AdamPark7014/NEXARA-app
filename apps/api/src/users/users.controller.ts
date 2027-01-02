import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards, ForbiddenException, UploadedFile, UploadedFiles, UseInterceptors, BadRequestException, NotFoundException, Res, Query, ParseIntPipe } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { RBAC, RbacGuard } from '../common/rbac.guard.js';
import { CurrentUser } from '../common/current-user.decorator.js';
import { UsersService } from './users.service.js';
import { UsersDelegationService } from './users-delegation.service.js';
import { MfaService } from './mfa.service.js';
import { isCeoEquivalentEmail, isSuperAdminEmail } from '../common/platform-accounts.js';
import { StaffOnlyGuard } from '../common/security/staff-only.guard.js';
import { CreateDelegatedUserDto, UpdateDelegatedUserDto } from './dto/create-delegated-user.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { FileInterceptor, FilesInterceptor } from '../common/files/interceptores-subida.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { PERMISSIONS } from '../common/permissions.js';
import { getUsersUploadDir, getUserDocsUploadDir } from '../common/upload-paths.js';
import { createReadStream, existsSync, unlinkSync } from 'node:fs';
import { basename, join } from 'node:path';
import { Response } from 'express';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import { CurrentCompanyId } from '../common/tenant/current-company.decorator.js';
import { diskStorage } from 'multer';
import * as fs from 'node:fs';
import { assertBorradoDefinitivo, puedeBorrarDefinitivo } from '../common/borrado-definitivo.js';

/** JSON con las llaves ordenadas: el mismo `moduleAccess` en otro orden no cuenta como cambio. */
function jsonEstable(valor: unknown): string {
  return JSON.stringify(valor, (_k, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

const buildAvatarUploadOptions = (dirname: string) => {
  const destination = getUsersUploadDir(dirname);
  if (!fs.existsSync(destination)) {
    fs.mkdirSync(destination, { recursive: true });
  }

  return {
    limits: { fileSize: 8 * 1024 * 1024 },
    storage: diskStorage({
      destination: (_req, _file, cb) => cb(null, destination),
      filename: (_req, file, cb) => {
        const safeOriginal = String(file.originalname || '').replace(/\s+/g, '-').toLowerCase();
        const ext = safeOriginal.includes('.')
          ? safeOriginal.slice(safeOriginal.lastIndexOf('.'))
          : (file.mimetype === 'image/png'
              ? '.png'
              : file.mimetype === 'image/webp'
                ? '.webp'
                : '.jpg');
        const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${ext}`;
        cb(null, uniqueName);
      },
    }),
    fileFilter: (_req: any, file: any, cb: any) => {
      const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
      if (!allowed.includes(String(file.mimetype || '').toLowerCase())) {
        cb(new BadRequestException('Solo se permiten imágenes JPG, PNG o WEBP'), false);
        return;
      }
      cb(null, true);
    },
  };
};

/** Dirección: súper admin o CEO. Lo que cambia quién aprueba qué solo lo decide ella. */
function esDireccionActor(
  actor: { isSuperAdmin?: boolean; roleKey?: string | null; email?: string | null } | undefined | null,
): boolean {
  return Boolean(actor?.isSuperAdmin) || String(actor?.roleKey ?? '') === 'ceo' || isCeoEquivalentEmail(actor?.email);
}

@Controller('users')
export class UsersController {
  private readonly usersUploadDir = getUsersUploadDir(__dirname);
  private readonly userDocsUploadDir = getUserDocsUploadDir(__dirname);

  constructor(
    private readonly usersService: UsersService,
    private readonly delegation: UsersDelegationService,
    private readonly mfa: MfaService,
  ) {}

  /**
   * Quien administra usuarios (sin ser súper admin) no puede: tocar las cuentas de dirección y de la
   * plataforma (correo, contraseña, rol), cambiarse su propio rol, correo o permisos, ni dar roles con
   * permisos administrativos. Es la misma regla que ya tenía el alta.
   *
   * El formulario de edición siempre manda correo, rol y permisos: solo cuenta lo que cambia.
   */
  private async assertEdicionPermitida(
    actor: { id?: number | string; isSuperAdmin?: boolean } | undefined,
    userId: number,
    dto: UpdateUserDto,
    existente: { email?: string | null; roleId?: number | null; moduleAccess?: unknown; managerId?: number | null } | null | undefined,
  ) {
    if (actor?.isSuperAdmin) return;
    // El jefe decide quién aprueba evidencias, vacaciones, horas extra y cancelaciones: lo cambia dirección o la
    // solicitud CAMBIO_JEFE del expediente, no quien administra usuarios (auditoría 19-12).
    const cambiaJefe =
      (dto as { managerId?: unknown }).managerId !== undefined &&
      Number((dto as { managerId?: unknown }).managerId || 0) !== Number(existente?.managerId || 0);
    if (cambiaJefe && !esDireccionActor(actor)) {
      throw new ForbiddenException('El cambio de jefe lo aprueba dirección: pídelo desde el expediente de la persona.');
    }
    const propia = Number(actor?.id) === userId;
    const protegida = (email?: string | null) => isSuperAdminEmail(email) || isCeoEquivalentEmail(email);
    const correo = (email?: string | null) => String(email ?? '').trim().toLowerCase();
    const cambiaCorreo = dto.email !== undefined && correo(dto.email) !== correo(existente?.email);
    const cambiaRol = dto.roleId !== undefined && dto.roleId !== null && Number(dto.roleId) !== Number(existente?.roleId);
    const cambiaPermisos =
      dto.moduleAccess !== undefined && jsonEstable(dto.moduleAccess) !== jsonEstable(existente?.moduleAccess ?? null);
    if ((protegida(existente?.email) && !propia) || (cambiaCorreo && protegida(dto.email))) {
      throw new ForbiddenException('Las cuentas de dirección solo las edita un súper administrador.');
    }
    if (propia && (cambiaCorreo || cambiaRol || cambiaPermisos)) {
      throw new ForbiddenException('No puedes cambiar tu propio rol, correo o permisos.');
    }
    if (cambiaRol && dto.roleId !== undefined && dto.roleId !== null) {
      const rol = await this.usersService.getRoleById(dto.roleId);
      if (!rol) throw new ForbiddenException('Rol destino no encontrado');
      const administrativo = Boolean(
        rol.accesoConsoleAdmin ||
          rol.accesoGestionUsuarios ||
          rol.accesoGestionTienda ||
          rol.accesoGestionWeb ||
          rol.accesoContabilidad ||
          ['super_admin', 'ceo'].includes(String(rol.orgRoleKey ?? '')),
      );
      if (administrativo) {
        throw new ForbiddenException('Solo superadmin puede asignar roles con permisos administrativos');
      }
    }
  }

  /** Borra el archivo anterior cuando la foto fija cambia. Un fallo aquí no deshace el alta. */
  private olvidarAvatar(previous: string | null | undefined, next: string | null | undefined) {
    const previo = String(previous || '').trim();
    const siguiente = String(next || '').trim();
    if (!previo || previo === siguiente || !previo.startsWith('/uploads/users/')) return;
    const oldFilePath = join(this.usersUploadDir, basename(previo));
    if (!existsSync(oldFilePath)) return;
    try {
      unlinkSync(oldFilePath);
    } catch {
      // La foto nueva ya quedó guardada.
    }
  }

  // CEO (100) puede crear cualquier usuario, Supervisor (50) solo staff (10) de su departamento
  @Post()
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  @UseInterceptors(FileInterceptor('avatar', buildAvatarUploadOptions(__dirname)))
  async create(
    @CurrentUser() user: any,
    @Body() createUserDto: CreateUserDto,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFile() file?: any
  ) {
    const u: any = user;
    const targetRole = await this.usersService.getRoleById(createUserDto.roleId);
    if (!targetRole) throw new ForbiddenException('Rol destino no encontrado');

    const cvManagerWithAdminFlags = Boolean(
      targetRole.accesoGestionCvs &&
      (
        targetRole.accesoConsoleAdmin ||
        targetRole.accesoGestionUsuarios ||
        targetRole.accesoGestionTienda ||
        targetRole.accesoGestionWeb ||
        targetRole.accesoContabilidad
      ),
    );
    if (cvManagerWithAdminFlags) {
      throw new ForbiddenException('Rol inválido: Gestión CVs no puede combinarse con permisos administrativos');
    }

    if (!u.isSuperAdmin) {
      const hasAdminFlags = Boolean(
        targetRole.accesoConsoleAdmin ||
        targetRole.accesoGestionUsuarios ||
        targetRole.accesoGestionTienda ||
        targetRole.accesoGestionWeb ||
        targetRole.accesoContabilidad,
      );
      if (hasAdminFlags) {
        throw new ForbiddenException('Solo superadmin puede crear usuarios con permisos administrativos');
      }
    }
    if (file) {
      createUserDto.avatarUrl = `/uploads/users/${file.filename}`;
    }
    return this.usersService.create(createUserDto, companyId);
  }

  /**
   * Tipos de usuario que quien consulta puede dar de alta. Vacío = no tiene el permiso (la pantalla
   * no ofrece el botón). No pide `users.manage`: el permiso es por persona y lo decide dirección.
   */
  @Get('delegated/roles')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  async delegatedRoles(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (companyId == null) return [];
    return this.delegation.tiposCreables(user, companyId);
  }

  /**
   * Formulario de alta: básico o completo, y el equipo cuya foto se puede cambiar.
   * Sin subordinados directos, `puede` es false y no hay tipos.
   */
  @Get('delegated/contexto')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  async delegatedContexto(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    if (companyId == null) {
      return {
        formulario: 'basico',
        tipos: [],
        rolAutomatico: false,
        jefeAutomatico: true,
        telefonoObligatorio: true,
        puede: false,
        departamentos: [],
        jefes: [],
        equipo: [],
        partes: [],
      };
    }
    return this.delegation.contexto(user, companyId);
  }

  /** Alta de un usuario por quien tiene el permiso delegado (Antonio, David, Luis) o por dirección. */
  @Post('delegated')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @UseInterceptors(FileInterceptor('avatar', buildAvatarUploadOptions(__dirname)))
  async createDelegated(
    @CurrentUser() user: any,
    @Body() dto: CreateDelegatedUserDto,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFile() file?: any,
  ) {
    if (companyId == null) throw new BadRequestException('No se pudo determinar la empresa activa.');
    return this.delegation.crear(
      user,
      { ...dto, avatarUrl: file ? `/uploads/users/${file.filename}` : undefined },
      companyId,
    );
  }

  /**
   * Edita a alguien del equipo: foto, teléfono, nombre y (solo dirección) rol/departamento/jefe/
   * número de empleado. No usa la selfie de checada ni la de entrada/salida.
   */
  @Patch('delegated/:id')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @UseInterceptors(FileInterceptor('avatar', buildAvatarUploadOptions(__dirname)))
  async updateDelegatedPhoto(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateDelegatedUserDto,
    @CurrentCompanyId() companyId: number | null,
    @UploadedFile() file?: any,
  ) {
    if (companyId == null) throw new BadRequestException('No se pudo determinar la empresa activa.');
    const resultado = await this.delegation.actualizarFoto(
      user,
      id,
      {
        avatarUrl: file ? `/uploads/users/${file.filename}` : undefined,
        telefono: body.telefono,
        nombre: body.nombre,
        roleKey: body.roleKey,
        departmentId: body.departmentId,
        managerId: body.managerId,
        employeeNumber: body.employeeNumber,
        ocultas: body.ocultas,
      },
      companyId,
    );
    this.olvidarAvatar(resultado.previousAvatar, resultado.avatarUrl);
    return {
      id: resultado.id,
      nombre: resultado.nombre,
      avatarUrl: resultado.avatarUrl,
      telefono: resultado.telefono,
      roleKey: resultado.roleKey ?? null,
      departmentId: resultado.departmentId,
      managerId: resultado.managerId,
      employeeNumber: resultado.employeeNumber,
      ocultas: resultado.ocultas,
    };
  }

  /**
   * Activa o desactiva un perfil desde «Perfiles» — solo dirección. `{ activo: false }` corta el acceso
   * (login y sesiones abiertas) y la asignación de trabajo sin borrar el historial; `{ activo: true }`
   * lo regresa todo igual.
   */
  @Patch('delegated/:id/activo')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  async setDelegatedActivo(
    @CurrentUser() user: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { activo?: unknown },
    @CurrentCompanyId() companyId: number | null,
  ) {
    if (companyId == null) throw new BadRequestException('No se pudo determinar la empresa activa.');
    if (typeof body?.activo !== 'boolean') throw new BadRequestException('Indica si el perfil queda activo o no.');
    return this.delegation.cambiarActivo(user, id, body.activo, companyId);
  }

  @Get()
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_VIEW] })
  async findAll(
    @CurrentUser() user: any,
    @Query() query: PaginationQueryDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.findAllVisible(user, query, companyId);
  }

  @Get('iam/insights')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_VIEW] })
  async iamInsights(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    return this.usersService.getIamInsights(user, companyId);
  }

  @Post('bulk/active')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  async bulkActive(
    @Body() body: { ids: number[]; isActive: boolean },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.bulkSetActive(body?.ids ?? [], Boolean(body?.isActive), companyId);
  }

  @Get(':id/sessions')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  async listSessions(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.listUserSessions(id, companyId);
  }

  @Get(':id/auth-activity')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  async authActivity(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @Query('limit') limit?: string,
  ) {
    return this.usersService.getUserAuthActivity(id, companyId, limit ? Number(limit) : 40);
  }

  @Post(':id/sessions/revoke-all')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  async revokeAllSessions(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.revokeAllUserSessions(id, companyId);
  }

  @Post('sessions/:sessionId/revoke')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  async revokeSession(
    @Param('sessionId', ParseIntPipe) sessionId: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.revokeSession(sessionId, companyId);
  }

  @Post(':id/unlock')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  async unlock(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.unlockUser(id, companyId);
  }

  @Get('mfa/status')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  // Solo toca al usuario de la sesión: lo puede usar cualquier persona (11-11).
  @RBAC({})
  mfaStatus(@CurrentUser() user: any) {
    return this.usersService.getMfaStatus(user.id);
  }

  @Post('mfa/setup')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  // Solo toca al usuario de la sesión: lo puede usar cualquier persona (11-11).
  @RBAC({})
  mfaSetup(@CurrentUser() user: any) {
    return this.mfa.iniciarConfiguracion(user.id);
  }

  /** Quitar el 2FA a quien perdió el teléfono (administradores de usuarios). Cierra sus sesiones. */
  @Post(':id/mfa/quitar')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  mfaQuitar(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() user: any,
  ) {
    return this.mfa.quitarPorAdministrador(id, companyId, {
      id: Number(user.id),
      email: user.email,
      isSuperAdmin: user.isSuperAdmin === true,
    });
  }

  @Post('mfa/confirm')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  // Solo toca al usuario de la sesión: lo puede usar cualquier persona (11-11).
  @RBAC({})
  mfaConfirm(@CurrentUser() user: any, @Body('token') token: string) {
    return this.usersService.confirmMfaSetup(user.id, token);
  }

  @Post('mfa/disable')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  // Solo toca al usuario de la sesión: lo puede usar cualquier persona (11-11).
  @RBAC({})
  mfaDisable(@CurrentUser() user: any, @Body('token') token?: string) {
    return this.usersService.disableMfa(user.id, token);
  }

  @Get('roles')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.USERS_MANAGE,
      PERMISSIONS.ROLES_MANAGE,
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.HR_VIEW,
      PERMISSIONS.HR_MANAGE,
    ],
  })
  async listRoles() {
    return this.usersService.listRolesForPicker();
  }

  @Get('departments')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({
    anyPermissions: [
      PERMISSIONS.USERS_MANAGE,
      PERMISSIONS.CONSOLE_ADMIN,
      PERMISSIONS.HR_VIEW,
      PERMISSIONS.HR_MANAGE,
    ],
  })
  async listDepartments(@CurrentCompanyId() companyId: number | null) {
    return this.usersService.listDepartments(companyId);
  }

  @Get('assignable')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  // Responde solo con el alcance de quien pregunta; el arquitecto lo necesita para asignar obra (11-11).
  @RBAC({})
  async findAssignable(@CurrentUser() user: any, @CurrentCompanyId() companyId: number | null) {
    // Cargar rol completo del usuario actual
    const userWithRole = await this.usersService.findOne(user.id, companyId);
    const userFull = {
      ...user,
      role: userWithRole?.role,
    };
    return this.usersService.findAssignableUsers(userFull, companyId);
  }

  @Get('orgchart')
  // Solo personal: con el token del portal un cliente veía nombres, puestos y fotos del equipo.
  @UseGuards(AuthGuard('jwt'), StaffOnlyGuard)
  async getOrgchart(@CurrentCompanyId() companyId: number | null) {
    return this.usersService.getOrgchart(companyId);
  }

  @Patch(':id/manager')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  async setManager(
    @Param('id', ParseIntPipe) id: number,
    @Body('managerId') managerId: number | null,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() actor: any,
  ) {
    // Mover a alguien de jefe en el organigrama es decisión de dirección (auditoría 19-12): de ese campo cuelga
    // quién aprueba todo lo de esa persona.
    if (!esDireccionActor(actor)) {
      throw new ForbiddenException('El cambio de jefe lo aprueba dirección: pídelo desde el expediente de la persona.');
    }
    return this.usersService.setManager(id, managerId, companyId);
  }

  /**
   * Colocar a alguien **al lado** de otra persona del organigrama, o quitarle esa
   * colocación con `lateralDeId: null`. Mismo permiso que reasignar jefe, porque se
   * edita en la misma pantalla; pero esto no cambia a quién reporta ni a quién manda.
   */
  @Patch(':id/lateral')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.CONSOLE_ADMIN] })
  async setLateral(
    @Param('id', ParseIntPipe) id: number,
    @Body('lateralDeId') lateralDeId: number | null,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.setLateral(id, lateralDeId, companyId);
  }

  /** Plantilla RRHH — devuelve todos los usuarios con campos de RRHH */
  @Get('hr-staff')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  // RH (Tere) lee la plantilla con HR_VIEW; no administra cuentas (18-11-2026).
  @RBAC({ anyPermissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_VIEW, PERMISSIONS.HR_MANAGE] })
  async findHrStaff(
    @CurrentUser() user: any,
    @Query() query: PaginationQueryDto,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.findHrStaff(user, query, companyId);
  }

  /** PATCH usuarios/:id/hr — actualiza campos RRHH de un empleado */
  @Patch(':id/hr')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  // Solo campos de RRHH (contrato, estado, alta, fecha de ingreso); jefe, sueldo y puesto van por solicitud.
  @RBAC({ anyPermissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.HR_MANAGE] })
  async updateHrFields(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { puesto?: string; tipoContrato?: string; estadoRRHH?: string; isActive?: boolean; fechaIngreso?: string },
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.updateHrFields(id, body, companyId);
  }

  @Get('next-employee-number')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  async nextEmployeeNumber(@CurrentCompanyId() companyId: number | null) {
    return { employeeNumber: await this.usersService.getNextEmployeeNumber(companyId) };
  }

  @Get('profile/me')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.PEOPLE_VIEW] })
  getMyProfile(@CurrentUser() user: any) {
    return this.usersService.getProfile(user.id);
  }

  @Patch('profile/me')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.PEOPLE_VIEW] })
  async updateMyProfile(@CurrentUser() user: any, @Body() body: any) {
    const datos: Record<string, unknown> = {
      telefono: body?.telefono || null,
      fechaNacimiento: body?.fechaNacimiento ? new Date(body.fechaNacimiento) : null,
      direccion: body?.direccion || null,
      colonia: body?.colonia || null,
      ciudad: body?.ciudad || null,
      estado: body?.estado || null,
      codigoPostal: body?.codigoPostal || null,
      pais: body?.pais || null,
      curp: body?.curp || null,
      rfc: body?.rfc || null,
      ineNumero: body?.ineNumero || null,
      nss: body?.nss || null,
      contactoEmergenciaNombre: body?.contactoEmergenciaNombre || null,
      contactoEmergenciaTelefono: body?.contactoEmergenciaTelefono || null,
    };
    // Una app que manda el formulario sin haberlo leído llega con los catorce campos vacíos (Android hasta la 1.5.9,
    // cuando «Mi perfil» no cargaba). Sobre un perfil con datos eso no es una edición: se rechaza para no borrarlos.
    if (Object.values(datos).every((valor) => valor === null)) {
      const guardado = (await this.usersService.getProfile(user.id))?.perfil as Record<string, unknown> | null | undefined;
      if (guardado && Object.keys(datos).some((campo) => guardado[campo] != null && guardado[campo] !== '')) {
        throw new BadRequestException(
          'No se guardó: tu perfil llegó vacío y se habrían borrado tus datos. Cierra Mi perfil, vuelve a abrirlo y revisa que aparezcan antes de guardar.',
        );
      }
    }
    return this.usersService.upsertProfile(user.id, datos);
  }

  @Post('profile/me/documents')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.PEOPLE_VIEW] })
  @UseInterceptors(FilesInterceptor('files', 10, { dest: getUserDocsUploadDir(__dirname) }))
  async uploadMyDocuments(
    @CurrentUser() user: any,
    @UploadedFiles() files: any[],
    @Body() body: any,
  ) {
    if (!files || files.length === 0) {
      throw new BadRequestException('Archivos requeridos');
    }
    const invalid = files.find((file) => {
      const name = (file.originalname || '').toLowerCase();
      const isPdf = (file.mimetype || '').includes('pdf') || name.endsWith('.pdf');
      return !isPdf;
    });
    if (invalid) {
      throw new BadRequestException('Solo se permiten archivos PDF');
    }
    const tipo = body.tipo || 'Documento';
    const docs = files.map((file) => ({
      tipo,
      archivoUrl: `/uploads/user-docs/${file.filename}`,
    }));
    return this.usersService.addDocuments(user.id, docs);
  }

  @Get(':id/profile')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_REVIEW] })
  getProfile(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.usersService.getProfile(+id, companyId);
  }

  @Patch(':id/profile/review')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_REVIEW] })
  reviewProfile(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() body: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.updateProfileReview(+id, {
      estatus: body.estatus || 'Pendiente',
      observaciones: body.observaciones || null,
      aprobadoPorId: user.id,
      revisadoEn: new Date(),
    }, companyId);
  }

  @Patch('documents/:id/review')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_REVIEW] })
  reviewDocument(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Body() body: any,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.updateDocumentReview(
      +id,
      {
        estatus: body.estatus || 'Pendiente',
        observaciones: body.observaciones || null,
        aprobadoPorId: user.id,
        revisadoEn: new Date(),
      },
      companyId,
    );
  }

  @Get('documents/:id/download')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.CONSOLE_ACCESS, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.USERS_REVIEW, PERMISSIONS.USERS_MANAGE] })
  async downloadDocument(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @Res() res: Response,
    @CurrentCompanyId() companyId: number | null,
  ) {
    const document = await this.usersService.getAuthorizedDocument(+id, user, companyId);
    const fileName = basename(document.archivoUrl || 'documento.pdf');
    const absolutePath = join(this.userDocsUploadDir, fileName);

    if (!existsSync(absolutePath)) {
      throw new NotFoundException('Archivo no encontrado');
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${fileName}"`);
    const stream = createReadStream(absolutePath);
    stream.pipe(res);
  }

  /** Vista previa «Horario de acceso Integra» (plantilla por rol → ACS). */
  @Get(':id/integra-access-schedule')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ anyPermissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.CONSOLE_ADMIN, PERMISSIONS.USERS_REVIEW] })
  getIntegraAccessSchedule(
    @Param('id', ParseIntPipe) id: number,
    @CurrentCompanyId() companyId: number | null,
  ) {
    return this.usersService.getIntegraAccessSchedule(id, companyId);
  }

  @Get(':id')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  // Ficha de RRHH (`/erp/hr/[id]`): RH la lee con HR_VIEW. Editar la cuenta (PATCH :id) sigue en USERS_MANAGE.
  @RBAC({ anyPermissions: [PERMISSIONS.USERS_MANAGE, PERMISSIONS.HR_VIEW] })
  findOne(@Param('id') id: string, @CurrentCompanyId() companyId: number | null) {
    return this.usersService.findOne(+id, companyId);
  }

  @Patch(':id')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  @UseInterceptors(FileInterceptor('avatar', buildAvatarUploadOptions(__dirname)))
  update(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
    @CurrentCompanyId() companyId: number | null,
    @CurrentUser() actor: any,
    @UploadedFile() file?: any,
  ) {
    const userId = +id;
    return this.usersService.findOne(userId, companyId).then(async (existingUser) => {
      await this.assertEdicionPermitida(actor, userId, updateUserDto, existingUser);
      const previousAvatar = String(existingUser?.avatarUrl || '').trim();

      if (file) {
        updateUserDto.avatarUrl = `/uploads/users/${file.filename}`;
      }

      const updated = await this.usersService.update(userId, updateUserDto, companyId);
      const nextAvatar = String(updated?.avatarUrl || '').trim();

      if (previousAvatar && previousAvatar !== nextAvatar && previousAvatar.startsWith('/uploads/users/')) {
        const oldFileName = basename(previousAvatar);
        const oldFilePath = join(this.usersUploadDir, oldFileName);
        if (existsSync(oldFilePath)) {
          try {
            unlinkSync(oldFilePath);
          } catch {
            // Ignore cleanup failures; avatar update already succeeded.
          }
        }
      }

      return updated;
    });
  }

  @Delete(':id')
  @UseGuards(AuthGuard('jwt'), RbacGuard)
  @RBAC({ permissions: [PERMISSIONS.USERS_MANAGE] })
  async remove(
    @CurrentUser() user: any,
    @Param('id') id: string,
    @CurrentCompanyId() companyId: number | null,
  ) {
    assertBorradoDefinitivo(user, 'cuentas de usuario');
    const target = await this.usersService.findOne(+id, companyId);
    if (!target) throw new ForbiddenException('Usuario no encontrado');
    // Christian, Adam (developer), Getsemaní y Claudia: nunca se borran (antes solo los dos primeros).
    if (isSuperAdminEmail(target.email) || isCeoEquivalentEmail(target.email)) {
      throw new ForbiddenException('Este usuario no puede eliminarse');
    }
    if (!user.isSuperAdmin && !puedeBorrarDefinitivo(user) && target.departmentId !== user.departmentId) {
      throw new ForbiddenException('Solo puedes eliminar usuarios de tu departamento');
    }
    return this.usersService.remove(+id, companyId);
  }
}
