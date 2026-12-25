import { contarEs } from '../common/contar-es.js';
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, Optional, forwardRef } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaginationQueryDto, buildPaginatedResponse } from '../common/dto/pagination.dto.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import { parseModuleAccess } from '../me/module-access-merge.js';
import * as bcrypt from 'bcryptjs';
import { PERMISSIONS } from '../common/permissions.js';
import { ChatService } from '../chat/chat.service.js';
import { companyWhere, requireCompanyId } from '../common/tenant/tenant-scope.js';
import { ultimosDiasLaborales, workClock, workDateKey } from '../common/time/workday.js';
import { IntegraAcsFanoutService } from '../integra/integra-acs-fanout.service.js';
import { CredentialVaultService } from '../credential-vault/credential-vault.service.js';
import { NON_EMPLOYEE_EMAILS, isCeoEquivalentEmail, PLATFORM_DEVELOPER_EMAIL, STORE_REVIEWER_EMAIL, TESTER_CEO_EMAIL, sinActividades, PLATFORM_SUPER_ADMIN_EMAILS, PLATFORM_OWNER_EMAIL } from '../common/platform-accounts.js';
import { asignablesDe, esJefe } from '../me/equipo-alcance.js';
import { horarioDePersona } from '../me/kpis-equipo.js';
import { resolveAccessScheduleKey } from '../integra/access-schedule-defaults.js';
import { motivoLateralInvalida } from './organigrama-lateral.js';
import {
  buildAccessScheduleAssignment,
  deviceMatchesDoorScope,
  listAccessScheduleTemplates,
  type AccessScheduleAssignment,
} from '../integra/access-schedule-defaults.js';

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);
  private readonly superAdminEmails: string[] = [...PLATFORM_SUPER_ADMIN_EMAILS];
  private readonly employeeNumberPrefix = 'NXR25SYS';

  private normalizeEmployeeNumber(value?: string | null) {
    const normalized = String(value || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!normalized) return null;

    // Prefijo ERP NXR25SYS###: normaliza sufijo a 3 dígitos.
    // Códigos ACS (p.ej. "42", "ACS-1042") se conservan literales — son la
    // clave canónica User.employeeNumber ↔ IntegraPerson.personId.
    if (normalized.startsWith(this.employeeNumberPrefix)) {
      const suffix = normalized.slice(this.employeeNumberPrefix.length).replace(/\D+/g, '');
      if (suffix) {
        return `${this.employeeNumberPrefix}${suffix.padStart(3, '0')}`;
      }
    }

    return normalized;
  }

  private formatEmployeeNumberFromId(id: number) {
    const safeId = Number.isFinite(id) && id > 0 ? id : 0;
    return `${this.employeeNumberPrefix}${String(safeId).padStart(3, '0')}`;
  }

  private withEmployeeNumber<T extends { id: number; email?: string | null; employeeNumber?: string | null }>(item: T) {
    if (this.isProtectedSuperAdminEmail(item.email)) {
      return {
        ...item,
        employeeNumber: null,
      };
    }

    return {
      ...item,
      employeeNumber: this.normalizeEmployeeNumber(item.employeeNumber) || this.formatEmployeeNumberFromId(item.id),
    };
  }

  private withEmployeeNumberList<T extends { id: number; email?: string | null; employeeNumber?: string | null }>(items: T[]) {
    return items.map((item) => this.withEmployeeNumber(item));
  }

  private async clearEmployeeNumberForProtectedUsers() {
    await this.prisma['user'].updateMany({
      where: {
        email: { in: this.superAdminEmails },
        employeeNumber: { not: null },
      },
      data: { employeeNumber: null },
    });
  }

  /** Users belonging to the active tenant via UserCompany. */
  private companyMembershipFilter(companyId: number): Prisma.UserWhereInput {
    return { companyMemberships: { some: { companyId } } };
  }

  /**
   * Fail-closed IDOR guard: user must belong to the active company.
   * Super-admin exemption only when `isSuperAdmin` is explicitly true
   * (prefer still requiring membership for normal admin ops).
   */
  async assertUserInCompany(
    userId: number,
    companyId: number | null | undefined,
    opts?: { isSuperAdmin?: boolean },
  ): Promise<{ id: number }> {
    if (opts?.isSuperAdmin === true) {
      const user = await this.prisma.user.findFirst({
        where: { id: userId },
        select: { id: true },
      });
      if (!user) throw new NotFoundException('Usuario no encontrado');
      return user;
    }
    const tenantId = requireCompanyId(companyId);
    const user = await this.prisma.user.findFirst({
      where: {
        id: userId,
        companyMemberships: { some: { companyId: tenantId } },
      },
      select: { id: true },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    return user;
  }

  private async resolveEmployeeNumber(
    employeeNumber: string | undefined,
    fallbackId: number,
    excludeUserId?: number,
    companyId?: number | null,
    opts?: { tx?: Prisma.TransactionClient; skipClear?: boolean },
  ) {
    const normalized = this.normalizeEmployeeNumber(employeeNumber) || this.formatEmployeeNumberFromId(fallbackId);

    if (!opts?.skipClear) {
      await this.clearEmployeeNumberForProtectedUsers();
    }

    const db = opts?.tx ?? this.prisma;
    const tenantId =
      companyId != null && Number.isFinite(Number(companyId)) && Number(companyId) > 0
        ? Number(companyId)
        : null;

    // Prefer tenant-local uniqueness via UserCompany.(companyId, employeeNumber).
    if (tenantId != null) {
      const peerMembership = await db.userCompany.findFirst({
        where: {
          companyId: tenantId,
          employeeNumber: normalized,
          ...(excludeUserId ? { userId: { not: excludeUserId } } : {}),
        },
        select: {
          user: { select: { id: true, email: true, nombre: true, avatarUrl: true } },
        },
      });

      if (peerMembership?.user) {
        const existing = peerMembership.user;
        if (this.isProtectedSuperAdminEmail(existing.email)) {
          throw new ConflictException('El número de empleado ya existe (reservado por un usuario protegido no visible en la lista)');
        }
        throw new ConflictException(`El número de empleado ya existe (usuario: ${existing.nombre || existing.email})`);
      }

      return normalized;
    }

    // No company scope: fall back to global User.employeeNumber (compat).
    const existing = await db.user.findFirst({
      where: {
        employeeNumber: normalized,
        email: { notIn: this.superAdminEmails },
        ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
      },
      select: { id: true, email: true, nombre: true },
    });

    if (existing) {
      if (this.isProtectedSuperAdminEmail(existing.email)) {
        throw new ConflictException('El número de empleado ya existe (reservado por un usuario protegido no visible en la lista)');
      }

      throw new ConflictException(`El número de empleado ya existe (usuario: ${existing.nombre || existing.email})`);
    }

    return normalized;
  }

  /** Extract a sortable sequence from an employee number (prefix suffix or digits). */
  private employeeNumberSequence(value?: string | null): number {
    const normalized = this.normalizeEmployeeNumber(value);
    if (!normalized) return 0;
    if (normalized.startsWith(this.employeeNumberPrefix)) {
      return Number.parseInt(normalized.slice(this.employeeNumberPrefix.length).replace(/\D+/g, ''), 10) || 0;
    }
    const digits = normalized.replace(/\D+/g, '');
    return digits ? Number.parseInt(digits, 10) || 0 : 0;
  }

  private mapUserUniqueConstraintError(e: Prisma.PrismaClientKnownRequestError): BadRequestException | null {
    if (e.code !== 'P2002') return null;
    const raw = e.meta?.target as string | string[] | undefined;
    const parts = Array.isArray(raw) ? raw : raw != null ? [String(raw)] : [];
    const joined = parts.join(' ').toLowerCase();
    if (joined.includes('email')) {
      return new BadRequestException('Este correo electrónico ya está registrado.');
    }
    if (joined.includes('employeenumber') || joined.includes('employee_number')) {
      // Race on UserCompany @@unique([companyId, employeeNumber]).
      return new BadRequestException('Número de empleado ya en uso en esta empresa');
    }
    return new BadRequestException('Ya existe un registro duplicado; revisa el correo o el número de empleado.');
  }

  async getNextEmployeeNumber(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const memberships = await this.prisma.userCompany.findMany({
      where: { companyId: tenantId, employeeNumber: { not: null } },
      select: { employeeNumber: true },
    });

    let maxSeq = 0;
    for (const row of memberships) {
      const seq = this.employeeNumberSequence(row.employeeNumber);
      if (seq > maxSeq) maxSeq = seq;
    }

    if (maxSeq > 0) {
      return this.formatEmployeeNumberFromId(maxSeq + 1);
    }

    // Fallback when no tenant-local numbers yet: derive from membership user ids.
    const lastUser = await this.prisma['user'].findFirst({
      where: this.companyMembershipFilter(tenantId),
      orderBy: { id: 'desc' },
      select: { id: true },
    });
    const nextId = (lastUser?.id || 0) + 1;
    return this.formatEmployeeNumberFromId(nextId);
  }

  // Obtener un rol por ID
  async getRoleById(roleId: unknown) {
    const resolvedRoleId = await this.resolveRoleId(roleId);
    return this.prisma['role'].findUnique({ where: { id: resolvedRoleId } });
  }
  private canManageUsers(currentUser: { permissions?: string[]; isSuperAdmin?: boolean }) {
    if (currentUser.isSuperAdmin) return true;
    return Boolean(
      currentUser.permissions?.includes(PERMISSIONS.USERS_MANAGE) ||
      currentUser.permissions?.includes(PERMISSIONS.CONSOLE_ADMIN),
    );
  }

  /** Lista de usuarios visible (lectura) — incluye RRHH/coordinación sin permiso de edición. */
  private canViewUsersDirectory(currentUser: { permissions?: string[]; isSuperAdmin?: boolean }) {
    if (this.canManageUsers(currentUser)) return true;
    return Boolean(
      currentUser.permissions?.includes(PERMISSIONS.HR_VIEW) ||
      currentUser.permissions?.includes(PERMISSIONS.HR_MANAGE),
    );
  }

  private isProtectedSuperAdminEmail(email?: string | null) {
    const normalized = String(email || '').toLowerCase();
    return this.superAdminEmails.includes(normalized);
  }

  async findAllVisible(
    currentUser: { id: number; departmentId: number; permissions?: string[]; isSuperAdmin?: boolean },
    query?: PaginationQueryDto,
    companyId?: number | null,
  ) {
    // Implementation moved below with IAM enrichment (risk, sessions).
    return this.findAllVisibleIam(currentUser, query, companyId);
  }

  /** Plantilla RRHH — lista todos los usuarios activos con campos HR */
  async findHrStaff(
    currentUser: { id: number; isSuperAdmin?: boolean; permissions?: string[] },
    query?: PaginationQueryDto,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const where: Prisma.UserWhereInput = {
      AND: [
        this.companyMembershipFilter(tenantId),
        { NOT: { email: { in: this.superAdminEmails } } },
      ],
    };
    const select = {
      id: true, nombre: true, email: true, employeeNumber: true,
      avatarUrl: true, fechaCreacion: true,
      puesto: true, tipoContrato: true, estadoRRHH: true, isActive: true, fechaIngreso: true,
      managerId: true,
      department: { select: { id: true, nombre: true } },
      role: { select: { id: true, nombre: true, nivelAutoridad: true } },
      manager: { select: { id: true, nombre: true, avatarUrl: true } },
    };

    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma['user'].findMany({ where, select, skip: query.skip, take: query.take, orderBy: { id: 'asc' } }),
        this.prisma['user'].count({ where }),
      ]);
      return buildPaginatedResponse(data, total, query);
    }
    return this.prisma['user'].findMany({ where, select, orderBy: { id: 'asc' } });
  }

  /** Actualiza campos RRHH de un usuario */
  async updateHrFields(
    id: number,
    body: { puesto?: string; tipoContrato?: string; estadoRRHH?: string; isActive?: boolean; fechaIngreso?: string },
    companyId?: number | null,
  ) {
    await this.assertUserInCompany(id, companyId);
    const input = body as Record<string, unknown>;
    if (['managerId', 'sueldoSemanal', 'salary', 'sueldo'].some((campo) => input[campo] !== undefined)) {
      throw new BadRequestException('Los cambios de jefe y sueldo requieren una solicitud y aprobación de dirección desde el expediente.');
    }
    if (body.puesto !== undefined) {
      if (typeof body.puesto !== 'string') throw new BadRequestException('El puesto debe ser un texto.');
      const actual = await this.prisma.user.findFirst({
        where: { id, companyMemberships: { some: { companyId: requireCompanyId(companyId) } } },
        select: { puesto: true },
      });
      if (!actual) throw new NotFoundException('Usuario no encontrado');
      if ((body.puesto.trim() || null) !== actual.puesto) {
        throw new BadRequestException('El cambio de puesto requiere una solicitud y aprobación de dirección desde el expediente.');
      }
    }
    const data: any = {};
    if (body.tipoContrato !== undefined) data.tipoContrato = body.tipoContrato || null;
    if (body.estadoRRHH !== undefined) data.estadoRRHH = body.estadoRRHH;
    if (body.isActive !== undefined) data.isActive = body.isActive;
    if (body.fechaIngreso !== undefined) data.fechaIngreso = body.fechaIngreso ? new Date(body.fechaIngreso) : null;
    const updated = await this.prisma['user'].update({ where: { id }, data });
    if (body.isActive === false) {
      await this.chat.removeUserMemberships(id);
    } else if (body.isActive === true) {
      await this.chat.addUserToOrgChannels(id);
    }
    if (body.isActive !== undefined || body.puesto !== undefined || body.tipoContrato !== undefined) {
      const acsPush = await this.pushAcsFromErp({
        companyId,
        userId: id,
        employeeNumber: updated.employeeNumber,
        name: updated.nombre,
        enable: updated.isActive !== false,
      });
      return acsPush ? { ...updated, acsPush } : updated;
    }
    return updated;
  }

  constructor(
    private readonly prisma: PrismaService,
    @Inject(forwardRef(() => ChatService))
    private readonly chat: ChatService,
    private readonly acsFanout: IntegraAcsFanoutService,
    /** Bóveda del dueño: guarda cifrada la contraseña que se pone aquí. Opcional (pruebas). */
    @Optional() private readonly vault?: CredentialVaultService,
  ) {}

  /**
   * Push en vivo a ACS si hay sitio ISAPI.
   * Clave: employeeNumber ↔ employeeNo. Plantilla según rol / contrato / activo.
   */
  private async pushAcsFromErp(opts: {
    companyId: number | null | undefined;
    userId?: number;
    employeeNumber?: string | null;
    name: string;
    enable: boolean;
  }) {
    if (opts.companyId == null || !opts.employeeNumber) return undefined;
    try {
      const schedule = await this.resolveScheduleForPush(opts);
      if (!schedule.pushToAcs && schedule.key === 'none') {
        return { skipped: true, reason: 'Plantilla sin acceso ACS', sites: [], schedule };
      }

      const targetIps = await this.resolveScheduleTargetIps(
        opts.companyId,
        schedule.doorScope,
      );
      const scoped =
        schedule.doorScope === 'meeting_room' ||
        schedule.doorScope === 'contractor_subset';

      const acsPush = await this.acsFanout.pushErpUser({
        companyId: opts.companyId,
        employeeNo: opts.employeeNumber,
        name: opts.name,
        enable: opts.enable && schedule.validEnable,
        createIfMissing: opts.enable && schedule.validEnable,
        userType: schedule.userType,
        doorRight: schedule.doorRight || undefined,
        RightPlan: schedule.RightPlan,
        beginTime: schedule.beginTime,
        endTime: schedule.endTime,
        targetIps: scoped ? targetIps : null,
        disableOthers: scoped,
        scheduleKey: schedule.key,
      });
      if (!acsPush.skipped) {
        const bad = acsPush.sites.flatMap((s) => s.results.filter((r) => !r.ok));
        if (bad.length) {
          this.logger.warn(
            `ERP→ACS ${opts.employeeNumber} [${schedule.key}]: ${bad
              .map((b) => `${b.deviceIp}=${b.error}`)
              .join('; ')}`,
          );
        }
      }
      return { ...acsPush, schedule };
    } catch (e) {
      this.logger.warn(`ERP→ACS push falló: ${e instanceof Error ? e.message : String(e)}`);
      return {
        skipped: true,
        reason: e instanceof Error ? e.message : String(e),
        sites: [],
      };
    }
  }

  private async resolveScheduleForPush(opts: {
    companyId: number | null | undefined;
    userId?: number;
    employeeNumber?: string | null;
    enable: boolean;
  }): Promise<AccessScheduleAssignment> {
    let roleKey: string | null = null;
    let orgRoleKey: string | null = null;
    let tipoContrato: string | null = null;
    let fechaIngreso: Date | null = null;
    let isActive = opts.enable;

    if (opts.userId) {
      const u = await this.prisma.user.findUnique({
        where: { id: opts.userId },
        select: {
          roleKey: true,
          tipoContrato: true,
          fechaIngreso: true,
          isActive: true,
          employeeNumber: true,
          role: { select: { orgRoleKey: true } },
        },
      });
      if (u) {
        roleKey = u.roleKey;
        orgRoleKey = u.role?.orgRoleKey ?? null;
        tipoContrato = u.tipoContrato;
        fechaIngreso = u.fechaIngreso;
        isActive = u.isActive;
      }
    }

    return buildAccessScheduleAssignment({
      employeeNumber: opts.employeeNumber,
      isActive,
      roleKey,
      orgRoleKey,
      tipoContrato,
      fechaIngreso,
    });
  }

  private async resolveScheduleTargetIps(
    companyId: number,
    doorScope: AccessScheduleAssignment['doorScope'],
  ): Promise<string[]> {
    if (doorScope === 'all' || doorScope === 'none') return [];
    const devices = await this.prisma.integraDevice.findMany({
      where: { companyId, kind: 'ACS', ip: { not: null }, site: { isActive: true } },
      select: { ip: true, name: true },
    });
    return devices
      .filter((d) => deviceMatchesDoorScope(doorScope, d))
      .map((d) => d.ip as string);
  }

  /** Vista previa «Horario de acceso Integra» para ficha ERP. */
  async getIntegraAccessSchedule(userId: number, companyId?: number | null) {
    await this.assertUserInCompany(userId, companyId);
    const u = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        nombre: true,
        employeeNumber: true,
        isActive: true,
        roleKey: true,
        tipoContrato: true,
        fechaIngreso: true,
        role: { select: { id: true, nombre: true, orgRoleKey: true } },
      },
    });
    if (!u) throw new NotFoundException('Usuario no encontrado');
    const emp = this.withEmployeeNumber(u).employeeNumber;
    const schedule = buildAccessScheduleAssignment({
      employeeNumber: emp,
      isActive: u.isActive,
      roleKey: u.roleKey,
      orgRoleKey: u.role?.orgRoleKey,
      tipoContrato: u.tipoContrato,
      fechaIngreso: u.fechaIngreso,
    });
    const targetIps =
      companyId != null
        ? await this.resolveScheduleTargetIps(companyId, schedule.doorScope)
        : [];
    return {
      userId: u.id,
      nombre: u.nombre,
      employeeNumber: emp,
      role: u.role,
      schedule,
      targetIps,
      templates: listAccessScheduleTemplates(),
      note:
        'El Nº empleado es el employeeNo ACS. El editor semanal vive en Integra Personas; aquí solo la plantilla por rol.',
    };
  }

  private async resolveRoleId(value: unknown) {
    if (value === undefined || value === null) {
      throw new BadRequestException('Rol requerido');
    }
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
    throw new BadRequestException('Rol inválido');
  }

  /** Prefer Role.orgRoleKey as User.roleKey so JWT/url-matrix resolve without the missing PATCH. */
  private async resolveRoleKeyFromRoleId(roleId: number | null | undefined, tx: any = this.prisma): Promise<string | null> {
    if (!roleId || !Number.isFinite(roleId)) return null;
    const role = await tx.role.findUnique({
      where: { id: roleId },
      select: { orgRoleKey: true },
    });
    const key = typeof role?.orgRoleKey === 'string' ? role.orgRoleKey.trim() : '';
    return key || null;
  }

  private async resolveDepartmentId(value: unknown, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    if (value === undefined || value === null) return undefined;
    if (typeof value === 'number' && Number.isFinite(value)) {
      const dept = await this.prisma.department.findFirst({
        where: { id: value, ...companyWhere(tenantId) },
        select: { id: true },
      });
      if (!dept) throw new BadRequestException('Departamento inválido para esta empresa');
      return dept.id;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (!trimmed) return undefined;
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        const dept = await this.prisma.department.findFirst({
          where: { id: parsed, ...companyWhere(tenantId) },
          select: { id: true },
        });
        if (!dept) throw new BadRequestException('Departamento inválido para esta empresa');
        return dept.id;
      }
      const department = await this.prisma.department.upsert({
        where: { companyId_nombre: { companyId: tenantId, nombre: trimmed } },
        update: {},
        create: { nombre: trimmed, companyId: tenantId },
        select: { id: true },
      });
      if (department?.id) return department.id;
    }
    throw new BadRequestException('Departamento inválido');
  }

  private async resolveManagerId(
    value: unknown,
    tx: Prisma.TransactionClient | PrismaService = this.prisma,
    companyId?: number | null,
  ): Promise<number | null> {
    if (value === null) return null;
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
      if (companyId != null && Number.isFinite(Number(companyId)) && Number(companyId) > 0) {
        const member = await tx.user.findFirst({
          where: {
            id: value,
            companyMemberships: { some: { companyId: Number(companyId) } },
          },
          select: { id: true },
        });
        if (!member) throw new BadRequestException('Manager no pertenece a la empresa activa');
      }
      return value;
    }
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) {
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed) && parsed > 0) {
          return this.resolveManagerId(parsed, tx, companyId);
        }
      }
    } else if (value !== undefined) {
      return null;
    }

    const ceoWhere: any = {
      email: { equals: PLATFORM_OWNER_EMAIL, mode: 'insensitive' },
    };
    if (companyId != null && Number.isFinite(Number(companyId)) && Number(companyId) > 0) {
      ceoWhere.companyMemberships = { some: { companyId: Number(companyId) } };
    }
    const ceo = await tx.user.findFirst({
      where: ceoWhere,
      select: { id: true },
    });
    return ceo?.id ?? null;
  }

  /** `perfil`: puesto y partes quitadas, que solo llegan del alta delegada (dirección y RH), nunca del cuerpo de `POST /users`. */
  async create(
    createUserDto: CreateUserDto,
    companyId?: number | null,
    perfil: { puesto?: string | null; partesOcultas?: string[] } = {},
  ) {
    await this.clearEmployeeNumberForProtectedUsers();
    const tenantId = requireCompanyId(companyId);

    // Seat limit del tenant activo (billing SaaS)
    const company = await this.prisma.companyProfile.findFirst({
      where: { id: tenantId, isActive: true },
      select: { id: true, seatLimit: true, billingStatus: true },
    });
    if (company) {
      if (company.billingStatus === 'suspended') {
        throw new BadRequestException('Empresa suspendida por billing — no se pueden crear usuarios');
      }
      const seatsUsed = await this.prisma.userCompany.count({
        where: { companyId: company.id, user: { isActive: true } },
      });
      if (seatsUsed >= company.seatLimit) {
        throw new BadRequestException(
          `Límite de asientos alcanzado (${seatsUsed}/${company.seatLimit}): amplía el plan en Billing.`,
        );
      }
    }

    const hash = await bcrypt.hash(createUserDto.password, 10);
    const roleId = await this.resolveRoleId(createUserDto.roleId);
    const departmentId = await this.resolveDepartmentId(createUserDto.departmentId, tenantId);
    if (!departmentId) throw new BadRequestException('Departamento requerido');
    const emailNorm = createUserDto.email.trim().toLowerCase();

    const emailDup = await this.prisma.user.findFirst({
      where: { email: { equals: emailNorm, mode: 'insensitive' } },
      select: { id: true, nombre: true, email: true },
    });
    if (emailDup) {
      throw new BadRequestException(`El correo ya está registrado (${emailDup.nombre || emailDup.email}).`);
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const dupInTx = await tx.user.findFirst({
          where: { email: { equals: emailNorm, mode: 'insensitive' } },
          select: { id: true },
        });
        if (dupInTx) {
          throw new BadRequestException('El correo ya está registrado.');
        }

        const createdUser = await tx.user.create({
          data: {
            nombre: createUserDto.nombre,
            email: emailNorm,
            roleId,
            roleKey: await this.resolveRoleKeyFromRoleId(roleId, tx),
            departmentId,
            avatarUrl: createUserDto.avatarUrl,
            passwordHash: hash,
            passwordChangedAt: new Date(),
            puesto: perfil.puesto || undefined,
            partesOcultas: perfil.partesOcultas,
            managerId: await this.resolveManagerId(createUserDto.managerId, tx, tenantId),
            moduleAccess:
              createUserDto.moduleAccess === undefined
                ? undefined
                : createUserDto.moduleAccess === null
                  ? Prisma.DbNull
                  : (parseModuleAccess(createUserDto.moduleAccess) as object | null) ?? Prisma.DbNull,
          },
        });

        const isProtected = this.isProtectedSuperAdminEmail(createdUser.email);
        const employeeNumber = isProtected
          ? null
          : await this.resolveEmployeeNumber(
              createUserDto.employeeNumber,
              createdUser.id,
              createdUser.id,
              tenantId,
              { tx, skipClear: true },
            );

        const existingMemberships = await tx.userCompany.count({
          where: { userId: createdUser.id },
        });
        await tx.userCompany.upsert({
          where: { userId_companyId: { userId: createdUser.id, companyId: tenantId } },
          update: { employeeNumber },
          create: {
            userId: createdUser.id,
            companyId: tenantId,
            isDefault: existingMemberships === 0,
            employeeNumber,
          },
        });

        if (isProtected) {
          return this.withEmployeeNumber(createdUser);
        }

        const updatedUser = await tx.user.update({
          where: { id: createdUser.id },
          data: { employeeNumber },
        });
        return this.withEmployeeNumber(updatedUser);
      });
      await this.chat.addUserToOrgChannels(created.id);
      // Contraseña inicial a la bóveda del dueño (cifrada). Si no se puede guardar, el alta sigue igual.
      await this.vault?.guardar({ userId: created.id, email: created.email, password: createUserDto.password, companyId: tenantId });
      const acsPush = await this.pushAcsFromErp({
        companyId: tenantId,
        userId: created.id,
        employeeNumber: created.employeeNumber,
        name: created.nombre,
        enable: true,
      });
      return acsPush ? { ...created, acsPush } : created;
    } catch (e) {
      if (e instanceof BadRequestException || e instanceof ConflictException) throw e;
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        const mapped = this.mapUserUniqueConstraintError(e);
        if (mapped) throw mapped;
      }
      throw e;
    }
  }


  async findAll(query?: PaginationQueryDto, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const membership = this.companyMembershipFilter(tenantId);
    const include = { role: true, department: true };
    if (query?.limit) {
      const searchWhere = query.search
        ? {
            OR: [
              { nombre: { contains: query.search, mode: 'insensitive' as const } },
              { email: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : undefined;
      const where: Prisma.UserWhereInput = searchWhere
        ? { AND: [membership, searchWhere] }
        : membership;
      const [data, total] = await Promise.all([
        this.prisma['user'].findMany({ where, include, skip: query.skip, take: query.take, orderBy: { fechaCreacion: 'desc' } }),
        this.prisma['user'].count({ where }),
      ]);
      const paginated = buildPaginatedResponse(data, total, query);
      return {
        ...paginated,
        data: this.withEmployeeNumberList(paginated.data || []),
      };
    }
    const users = await this.prisma['user'].findMany({
      where: membership,
      include,
    });
    return this.withEmployeeNumberList(users);
  }

  /**
   * A quién puede asignarle trabajo quien pregunta: **su organigrama hacia abajo**, más el flujo de
   * despacho (Luis pasa servicios a José Antonio, que reparte a su equipo). Dirección puede con todos.
   *
   * Antes salía por rol: cualquiera con consola o gestión de actividades veía a todo el personal de
   * campo, así que David podía asignarle a José Antonio y a soporte, que no son suyos.
   * Los jefes salen primero: Christian normalmente reparte a encargados y ellos delegan.
   */
  /** Personas activas de la empresa, para decidir si una asignación cruza de departamento. */
  async listAssignmentRoster(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.user.findMany({
      where: { AND: [this.companyMembershipFilter(tenantId), { isActive: true }] },
      select: {
        id: true,
        email: true,
        managerId: true,
        departmentId: true,
        roleKey: true,
      },
    });
  }

  async findAssignableUsers(
    currentUser: { id: number; departmentId: number; permissions?: string[]; isSuperAdmin?: boolean; role?: any; email?: string | null; roleKey?: string | null },
    companyId?: number | null,
  ) {
    try {
      const tenantId = requireCompanyId(companyId);
      const membership = this.companyMembershipFilter(tenantId);
      const userInDb = await this.prisma['user'].findUnique({
        where: { id: currentUser.id },
        select: { id: true, email: true, roleKey: true },
      });
      if (!userInDb) return [];

      const activos = await this.prisma['user'].findMany({
        where: { AND: [membership, { isActive: true }] },
        select: {
          id: true,
          nombre: true,
          email: true,
          managerId: true,
          puesto: true,
          avatarUrl: true,
          role: true,
          roleKey: true,
          tipoContrato: true,
          horario: { select: { horaEntrada: true, horaSalida: true, dias: true, graciaMin: true, jornadaOrdinariaMin: true } },
        },
        orderBy: { nombre: 'asc' },
      });
      // Dirección/plataforma y RH (Tere) no reciben actividades.
      const candidatos = activos.filter((u: any) => !sinActividades({ email: u.email, roleKey: u.roleKey }));
      const orden = asignablesDe(
        {
          id: currentUser.id,
          email: userInDb.email,
          roleKey: userInDb.roleKey ?? currentUser.roleKey ?? null,
          isSuperAdmin: Boolean(currentUser.isSuperAdmin),
        },
        activos as any,
      );
      const porId = new Map(candidatos.map((u: any) => [u.id, u]));
      return orden
        .filter((p) => porId.has(p.id))
        .map((p) => {
          const u: any = porId.get(p.id);
          const horario = horarioDePersona(
            resolveAccessScheduleKey({ isActive: true, roleKey: u.roleKey, orgRoleKey: u.role?.orgRoleKey ?? null, tipoContrato: u.tipoContrato }),
            u.horario ?? null,
          );
          return {
            id: u.id,
            nombre: u.nombre,
            email: u.email,
            roleKey: u.roleKey ?? null,
            role: u.role,
            avatarUrl: u.avatarUrl,
            puesto: u.puesto ?? null,
            /** Tiene gente a su cargo: al asignarle, él reparte. */
            esJefe: p.esJefe || esJefe(u.id, activos as any),
            /**
             * `HH:MM` de entrada de su horario (el de retardos): la hora de inicio por omisión al
             * asignarle. 10:00 salvo que tenga otra; null = sin horario (10:00).
             */
            horaEntrada: horario.entrada,
            /** `HH:MM` de salida: el «final del día» de esa persona (17:00 la cuadrilla). */
            horaSalida: horario.salida,
          };
        });
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      console.error('Error finding assignable users:', error);
      return [];
    }
  }

  findByDepartment(departmentId: number) {
    return this.prisma['user'].findMany({
      where: { departmentId },
      include: { role: true, department: true },
    });
  }

  listRolesForPicker() {
    return this.prisma['role'].findMany({
      select: { id: true, nombre: true, orgRoleKey: true, nivelAutoridad: true },
      orderBy: [{ nivelAutoridad: 'desc' }, { nombre: 'asc' }],
    });
  }

  listDepartments(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    return this.prisma.department.findMany({
      where: companyWhere(tenantId),
      select: { id: true, nombre: true },
      orderBy: { nombre: 'asc' },
    });
  }

  /** Actividades visibles para CONSOLE_ADMIN: todo el personal excepto cuentas de plataforma. */
  findUsersForConsoleActivityScope() {
    return this.prisma['user'].findMany({
      where: {
        email: { notIn: this.superAdminEmails },
      },
      select: { id: true },
    });
  }

  async findOne(id: number, companyId?: number | null, opts?: { isSuperAdmin?: boolean }) {
    await this.assertUserInCompany(id, companyId, opts);
    return this.prisma['user'].findUnique({
      where: { id },
      include: { role: true, department: true },
    }).then((user) => (user ? this.withEmployeeNumber(user) : user));
  }

  async getProfile(userId: number, companyId?: number | null) {
    if (companyId !== undefined) {
      await this.assertUserInCompany(userId, companyId);
    }
    return this.prisma['user'].findUnique({
      where: { id: userId },
      include: {
        perfil: true,
        documentos: { orderBy: { createdAt: 'desc' } },
        role: true,
        department: true,
      },
    });
  }

  async getAuthorizedDocument(
    documentId: number,
    currentUser: { id: number; permissions?: string[]; isSuperAdmin?: boolean },
    companyId?: number | null,
  ) {
    const document = await this.prisma['userDocument'].findUnique({
      where: { id: documentId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            role: { select: { accesoConsoleAdmin: true } },
          },
        },
      },
    });

    if (!document) {
      throw new NotFoundException('Documento no encontrado');
    }

    if (currentUser.id === document.userId) {
      return document;
    }

    if (currentUser.isSuperAdmin) {
      return document;
    }

    // `UserDocument` no entra al filtro por empresa de Prisma: sin esto, un administrador de otra
    // empresa descargaba INE, CURP y comprobantes de NEXARA probando ids.
    await this.assertUserInCompany(document.userId, companyId);

    const requester = await this.prisma['user'].findUnique({
      where: { id: currentUser.id },
      select: {
        email: true,
        role: { select: { accesoConsoleAdmin: true } },
      },
    });

    if (!requester) {
      throw new ForbiddenException('No autorizado para descargar este documento');
    }

    if (this.isProtectedSuperAdminEmail(requester.email)) {
      return document;
    }

    const requesterIsAdmin =
      this.canManageUsers(currentUser) ||
      Boolean(requester.role?.accesoConsoleAdmin);

    if (!requesterIsAdmin) {
      throw new ForbiddenException('No autorizado para descargar este documento');
    }

    const ownerIsSuperAdmin = this.isProtectedSuperAdminEmail(document.user?.email);
    const ownerIsAdmin = Boolean(document.user?.role?.accesoConsoleAdmin);

    if (ownerIsSuperAdmin || ownerIsAdmin) {
      throw new ForbiddenException('No autorizado para descargar este documento');
    }

    return document;
  }

  async upsertProfile(userId: number, data: any) {
    return this.prisma['userProfile'].upsert({
      where: { userId },
      update: {
        ...data,
        estatus: 'Pendiente',
        observaciones: null,
        aprobadoPorId: null,
        revisadoEn: null,
      },
      create: { ...data, userId, estatus: 'Pendiente' },
    });
  }

  async addDocuments(userId: number, documents: { tipo: string; archivoUrl: string }[]) {
    const created: any[] = [];
    for (const doc of documents) {
      created.push(
        await this.prisma['userDocument'].create({
          data: { userId, tipo: doc.tipo, archivoUrl: doc.archivoUrl },
        }),
      );
    }
    return created;
  }

  async updateProfileReview(userId: number, data: any, companyId?: number | null) {
    await this.assertUserInCompany(userId, companyId);
    return this.prisma['userProfile'].update({
      where: { userId },
      data,
    });
  }

  async updateDocumentReview(id: number, data: any, companyId?: number | null) {
    const documento = await this.prisma['userDocument'].findUnique({ where: { id }, select: { userId: true } });
    if (!documento) throw new NotFoundException('Documento no encontrado');
    await this.assertUserInCompany(documento.userId, companyId);
    return this.prisma['userDocument'].update({
      where: { id },
      data,
    });
  }

  async update(id: number, updateUserDto: UpdateUserDto, companyId?: number | null) {
    await this.assertUserInCompany(id, companyId);
    await this.clearEmployeeNumberForProtectedUsers();

    const data: any = { ...updateUserDto };
    // No aceptar roleKey del body (escalada). Se sincroniza desde roleId abajo.
    delete data.roleKey;
    // El correo decide quién es súper admin (comparado en minúsculas): «GERENCIA@…» en otra cuenta la
    // volvía dueña de la plataforma. Siempre en minúsculas y sin repetir con otras mayúsculas.
    if (data.email !== undefined) {
      const email = String(data.email ?? '').trim().toLowerCase();
      if (!email) throw new BadRequestException('El correo no puede quedar vacío.');
      const repetido = await this.prisma.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' }, NOT: { id } },
        select: { id: true },
      });
      if (repetido) throw new ConflictException('Ese correo ya está registrado en otra cuenta.');
      data.email = email;
    }
    const currentUser = await this.prisma['user'].findUnique({
      where: { id },
      select: { email: true },
    });

    const nextEmail = data.email !== undefined ? String(data.email || '') : String(currentUser?.email || '');
    const isProtectedUser = this.isProtectedSuperAdminEmail(nextEmail);

    let nuevaContrasena: string | null = null;
    if (data.password) {
      nuevaContrasena = String(data.password);
      data.passwordHash = await bcrypt.hash(data.password, 10);
      data.passwordChangedAt = new Date();
      delete data.password;
    }
    if (data.roleId !== undefined) {
      data.roleId = await this.resolveRoleId(data.roleId);
      data.roleKey = await this.resolveRoleKeyFromRoleId(data.roleId);
    }
    if (data.departmentId !== undefined) {
      data.departmentId = await this.resolveDepartmentId(data.departmentId, companyId);
    }
    if (data.managerId !== undefined) {
      data.managerId = await this.resolveManagerId(data.managerId, this.prisma, companyId);
    }
    const syncMembershipEmployeeNumber =
      isProtectedUser || updateUserDto.employeeNumber !== undefined;

    if (isProtectedUser) {
      data.employeeNumber = null;
    } else if (data.employeeNumber !== undefined) {
      data.employeeNumber = await this.resolveEmployeeNumber(data.employeeNumber, id, id, companyId);
    }
    if (data.avatarUrl !== undefined) {
      const normalizedAvatar = String(data.avatarUrl ?? '').trim();
      data.avatarUrl = normalizedAvatar ? normalizedAvatar : null;
    }
    if (data.moduleAccess !== undefined) {
      data.moduleAccess =
        data.moduleAccess === null
          ? Prisma.DbNull
          : (parseModuleAccess(data.moduleAccess) as object | null) ?? Prisma.DbNull;
    }

    try {
      const before = await this.prisma['user'].findUnique({
        where: { id },
        select: { nombre: true, employeeNumber: true, isActive: true, roleId: true },
      });
      const user = await this.prisma['user'].update({
        where: { id },
        data,
      });

      // La contraseña cambió: la bóveda del dueño guarda la nueva (cifrada) y, si no puede, olvida la vieja
      // para no mostrar una contraseña que ya no sirve.
      if (nuevaContrasena && this.vault) {
        const guardada = await this.vault.guardar({ userId: id, email: user.email, password: nuevaContrasena, companyId });
        if (!guardada) await this.vault.olvidar(id);
      }
      // Contraseña nueva o cuenta desactivada: se cierran sus sesiones (un token robado deja de servir).
      if (nuevaContrasena || (data.isActive === false && before?.isActive !== false)) {
        try {
          await this.prisma.userSession.updateMany({
            where: { userId: id, revokedAt: null },
            data: { revokedAt: new Date(), revokeReason: nuevaContrasena ? 'cambio_contrasena' : 'cuenta_desactivada' },
          });
        } catch (error) {
          this.logger.warn(`No se cerraron las sesiones del usuario ${id}: ${(error as Error)?.message ?? error}`);
        }
      }

      if (syncMembershipEmployeeNumber && companyId != null) {
        const tenantId = requireCompanyId(companyId);
        await this.prisma.userCompany.updateMany({
          where: { userId: id, companyId: tenantId },
          data: { employeeNumber: data.employeeNumber ?? null },
        });
      }

      const enriched = this.withEmployeeNumber(user);
      const shouldPushAcs =
        updateUserDto.nombre !== undefined ||
        updateUserDto.employeeNumber !== undefined ||
        updateUserDto.isActive !== undefined ||
        updateUserDto.roleId !== undefined ||
        (before &&
          (before.nombre !== user.nombre ||
            before.employeeNumber !== user.employeeNumber ||
            before.isActive !== user.isActive ||
            before.roleId !== user.roleId));

      if (shouldPushAcs) {
        const acsPush = await this.pushAcsFromErp({
          companyId,
          userId: id,
          employeeNumber: enriched.employeeNumber,
          name: enriched.nombre,
          enable: enriched.isActive !== false,
        });
        return acsPush ? { ...enriched, acsPush } : enriched;
      }

      return enriched;
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError) {
        const mapped = this.mapUserUniqueConstraintError(e);
        if (mapped) throw mapped;
      }
      throw e;
    }
  }

  async remove(id: number, companyId?: number | null) {
    await this.assertUserInCompany(id, companyId);
    return this.prisma['user'].delete({ where: { id } });
  }

 
  async setManager(userId: number, managerId: number | null, companyId?: number | null) {
    await this.assertUserInCompany(userId, companyId);
    if (managerId != null) {
      await this.assertUserInCompany(managerId, companyId);
      if (Number(managerId) === Number(userId)) throw new BadRequestException('Nadie puede ser su propio jefe.');
      // Sin ciclos: el nuevo jefe no puede reportar (directo o más arriba) a esta persona.
      const visto = new Set<number>();
      let actual: number | null = Number(managerId);
      while (actual != null && !visto.has(actual)) {
        if (actual === Number(userId)) {
          throw new BadRequestException('Ese jefe le reporta a esta persona: el organigrama quedaría en círculo.');
        }
        visto.add(actual);
        const fila: { managerId: number | null } | null = await this.prisma['user'].findUnique({
          where: { id: actual },
          select: { managerId: true },
        });
        actual = fila?.managerId ?? null;
      }
    }
    return this.prisma['user'].update({
      where: { id: userId },
      data: { managerId: managerId ?? null },
      select: { id: true, nombre: true, managerId: true },
    });
  }

  /**
   * Colocar a alguien **al lado** de otra persona en el organigrama (o quitarle esa
   * colocación con `null`).
   *
   * No toca `managerId`: quien está al lado de José Antonio le pasa trabajo, no le manda.
   * Ni el alcance de equipo, ni los superiores de una actividad, ni quién aprueba una
   * comida, ni «tiene personal a su cargo» leen este campo. Es dibujo.
   */
  async setLateral(userId: number, lateralDeId: number | null, companyId?: number | null) {
    await this.assertUserInCompany(userId, companyId);
    if (lateralDeId != null) {
      await this.assertUserInCompany(lateralDeId, companyId);
    }
    const tenantId = requireCompanyId(companyId);
    const personas = await this.prisma['user'].findMany({
      where: { isActive: true, ...this.companyMembershipFilter(tenantId) },
      select: { id: true, managerId: true, lateralDeId: true },
    });
    const motivo = motivoLateralInvalida(userId, lateralDeId ?? null, personas);
    if (motivo) throw new BadRequestException(motivo);

    return this.prisma['user'].update({
      where: { id: userId },
      data: { lateralDeId: lateralDeId ?? null },
      select: { id: true, nombre: true, managerId: true, lateralDeId: true },
    });
  }

  async getOrgchart(companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    // Christian (dueño) sí va en el organigrama como raíz. Claudia (tester), Adam
    // (dev) y la cuenta demo no: no son la jerarquía operativa.
    const orgchartExcluded = [
      TESTER_CEO_EMAIL,
      PLATFORM_DEVELOPER_EMAIL,
      STORE_REVIEWER_EMAIL,
    ];
    const users = await this.prisma['user'].findMany({
      where: {
        isActive: true,
        email: { notIn: orgchartExcluded },
        ...this.companyMembershipFilter(tenantId),
      },
      select: {
        id: true,
        nombre: true,
        managerId: true,
        // Colocación al costado. Va como un escalar más: el árbol que se devuelve sigue
        // siendo el de `managerId` y nadie más que el dibujo lo mira.
        lateralDeId: true,
        puesto: true,
        avatarUrl: true,
        role: { select: { id: true, nombre: true } },
        department: { select: { id: true, nombre: true } },
      },
      orderBy: { nombre: 'asc' },
    });

    type OrgNode = (typeof users)[number] & { children: OrgNode[] };
    const map = new Map<number, OrgNode>();
    for (const u of users) map.set(u.id, { ...u, children: [] });

    const roots: OrgNode[] = [];
    for (const node of map.values()) {
      if (node.managerId && map.has(node.managerId)) {
        map.get(node.managerId)!.children.push(node);
      } else {
        roots.push(node);
      }
    }
    return roots;
  }

  /** Score de riesgo 0–100 para un usuario (IAM). */
  computeRiskScore(u: {
    isActive?: boolean | null;
    lastLoginAt?: Date | null;
    failedLoginCount?: number | null;
    lockedUntil?: Date | null;
    managerId?: number | null;
    mfaEnabled?: boolean | null;
    passwordChangedAt?: Date | null;
    fechaCreacion?: Date | null;
  }): { score: number; factors: string[] } {
    const factors: string[] = [];
    let score = 0;
    const now = Date.now();
    const day = 86_400_000;

    if (u.isActive === false) {
      return { score: 100, factors: ['Cuenta desactivada'] };
    }
    if (u.lockedUntil && u.lockedUntil.getTime() > now) {
      score += 40;
      factors.push('Cuenta bloqueada por intentos fallidos');
    }
    if (!u.lastLoginAt) {
      score += 30;
      factors.push('Nunca ha iniciado sesión');
    } else {
      const idleDays = (now - u.lastLoginAt.getTime()) / day;
      if (idleDays >= 60) {
        score += 35;
        factors.push(`Inactivo ${Math.floor(idleDays)} días`);
      } else if (idleDays >= 30) {
        score += 25;
        factors.push(`Sin acceso ${Math.floor(idleDays)} días`);
      } else if (idleDays >= 14) {
        score += 12;
        factors.push(`Último acceso hace ${Math.floor(idleDays)} días`);
      }
    }
    const fails = u.failedLoginCount ?? 0;
    if (fails > 0) {
      const add = Math.min(30, fails * 8);
      score += add;
      factors.push(contarEs(fails, 'intento fallido reciente', 'intentos fallidos recientes'));
    }
    if (!u.mfaEnabled) {
      score += 8;
      factors.push('MFA desactivado');
    }
    if (!u.managerId) {
      score += 5;
      factors.push('Sin manager asignado');
    }
    if (u.passwordChangedAt) {
      const pwdAge = (now - u.passwordChangedAt.getTime()) / day;
      if (pwdAge >= 180) {
        score += 15;
        factors.push('Contraseña con más de 6 meses');
      }
    } else if (u.fechaCreacion) {
      const age = (now - u.fechaCreacion.getTime()) / day;
      if (age >= 90) {
        score += 10;
        factors.push('Sin cambio de contraseña registrado');
      }
    }

    return { score: Math.min(100, score), factors };
  }

  private enrichIamUser<T extends {
    id: number;
    isActive?: boolean | null;
    lastLoginAt?: Date | null;
    failedLoginCount?: number | null;
    lockedUntil?: Date | null;
    managerId?: number | null;
    mfaEnabled?: boolean | null;
    passwordChangedAt?: Date | null;
    fechaCreacion?: Date | null;
  }>(user: T) {
    const risk = this.computeRiskScore(user);
    return {
      ...this.withEmployeeNumber(user as T & { email?: string | null; employeeNumber?: string | null }),
      riskScore: risk.score,
      riskLevel: risk.score >= 70 ? 'high' : risk.score >= 40 ? 'medium' : 'low',
      riskFactors: risk.factors,
    };
  }

  private async findAllVisibleIam(
    currentUser: { id: number; departmentId: number; permissions?: string[]; isSuperAdmin?: boolean },
    query?: PaginationQueryDto,
    companyId?: number | null,
  ) {
    const tenantId = requireCompanyId(companyId);
    const membership = this.companyMembershipFilter(tenantId);
    const excludeSuperAdmins: Prisma.UserWhereInput = {
      NOT: { email: { in: this.superAdminEmails } },
    };
    const include = {
      role: true,
      department: true,
      manager: { select: { id: true, nombre: true, avatarUrl: true } },
      // Solo para exponer `telefono` (el del perfil); el perfil como tal no sale en la respuesta.
      perfil: { select: { telefono: true } },
      _count: { select: { sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } } } },
    };

    let where: Prisma.UserWhereInput;
    if (currentUser.isSuperAdmin) {
      where = { AND: [membership, excludeSuperAdmins] };
    } else if (this.canViewUsersDirectory(currentUser)) {
      where = { AND: [membership, { role: { accesoConsoleAdmin: false } }, excludeSuperAdmins] };
    } else {
      where = { AND: [membership, { id: currentUser.id }, excludeSuperAdmins] };
    }

    if (query?.limit) {
      const [data, total] = await Promise.all([
        this.prisma['user'].findMany({ where, include, skip: query.skip, take: query.take }),
        this.prisma['user'].count({ where }),
      ]);
      const paginated = buildPaginatedResponse(data, total, query);
      return {
        ...paginated,
        data: (paginated.data || []).map((u: any) => this.filaIam(u)),
      };
    }
    const users = await this.prisma['user'].findMany({ where, include });
    return users.map((u: any) => this.filaIam(u));
  }

  /**
   * Una fila del listado de usuarios: el usuario enriquecido con riesgo y sesiones, más su `telefono` (el de su
   * perfil, `UserProfile.telefono`; `null` si no lo capturó). El listado ya recorta quién ve a quién, así que el
   * teléfono llega solo a quien ya puede ver a esa persona: sin permiso de directorio, la lista es solo la propia.
   */
  private filaIam(u: any) {
    const { perfil, ...resto } = u;
    return {
      ...this.enrichIamUser(resto),
      telefono: typeof perfil?.telefono === 'string' ? perfil.telefono.trim() || null : null,
      activeSessions: u._count?.sessions ?? 0,
    };
  }

  /** Dashboard IAM: KPIs, tendencias, rankings de riesgo. */
  async getIamInsights(
    currentUser: { isSuperAdmin?: boolean; permissions?: string[] },
    companyId?: number | null,
  ) {
    if (!this.canViewUsersDirectory(currentUser)) {
      throw new ForbiddenException('Sin permiso para ver insights IAM');
    }

    const tenantId = requireCompanyId(companyId);
    const exclude: Prisma.UserWhereInput = {
      AND: [
        this.companyMembershipFilter(tenantId),
        { email: { notIn: this.superAdminEmails } },
      ],
    };
    const now = new Date();
    const d7 = new Date(now.getTime() - 7 * 86_400_000);
    const d30 = new Date(now.getTime() - 30 * 86_400_000);
    const d90 = new Date(now.getTime() - 90 * 86_400_000);

    const users = await this.prisma.user.findMany({
      where: exclude,
      select: {
        id: true,
        nombre: true,
        email: true,
        isActive: true,
        lastLoginAt: true,
        lastLoginDevice: true,
        failedLoginCount: true,
        lockedUntil: true,
        mfaEnabled: true,
        managerId: true,
        passwordChangedAt: true,
        fechaCreacion: true,
        role: { select: { id: true, nombre: true } },
        department: { select: { id: true, nombre: true } },
      },
    });

    const enriched = users.map((u) => this.enrichIamUser(u));
    const active = enriched.filter((u) => u.isActive);
    const inactive = enriched.filter((u) => !u.isActive);
    const neverLogin = enriched.filter((u) => u.isActive && !u.lastLoginAt);
    const active7 = enriched.filter((u) => u.lastLoginAt && u.lastLoginAt >= d7);
    const active30 = enriched.filter((u) => u.lastLoginAt && u.lastLoginAt >= d30);
    const stale30 = enriched.filter(
      (u) => u.isActive && u.lastLoginAt && u.lastLoginAt < d30,
    );
    const locked = enriched.filter((u) => u.lockedUntil && u.lockedUntil > now);
    const highRisk = enriched.filter((u) => u.riskLevel === 'high');
    const created7 = enriched.filter((u) => u.fechaCreacion && u.fechaCreacion >= d7);
    const created30 = enriched.filter((u) => u.fechaCreacion && u.fechaCreacion >= d30);
    const mfaOn = enriched.filter((u) => u.mfaEnabled);

    const byDept: Record<string, number> = {};
    const byRole: Record<string, number> = {};
    const byDevice: Record<string, number> = {};
    for (const u of enriched) {
      const dept = (u as any).department?.nombre ?? 'Sin depto.';
      const role = (u as any).role?.nombre ?? 'Sin rol';
      byDept[dept] = (byDept[dept] ?? 0) + 1;
      byRole[role] = (byRole[role] ?? 0) + 1;
      if (u.lastLoginDevice) {
        byDevice[u.lastLoginDevice] = (byDevice[u.lastLoginDevice] ?? 0) + 1;
      }
    }

    const auditSince = d90;
    const loginEvents = await this.prisma.auditLog.findMany({
      where: {
        entityType: 'Auth',
        action: { in: ['LOGIN_SUCCESS', 'LOGIN_FAILED'] },
        createdAt: { gte: auditSince },
      },
      select: { action: true, createdAt: true, userId: true },
      orderBy: { createdAt: 'asc' },
    });

    // Día y hora de la empresa: con los del servidor, «hora pico» salía seis horas corrida y el
    // inicio de sesión de la tarde contaba en mañana.
    const dayKey = (d: Date) => workDateKey(d);
    const successByDay: Record<string, number> = {};
    const failedByDay: Record<string, number> = {};
    const hourBuckets = Array.from({ length: 24 }, () => 0);
    for (const k of ultimosDiasLaborales(now, 14)) {
      successByDay[k] = 0;
      failedByDay[k] = 0;
    }
    for (const ev of loginEvents) {
      const k = dayKey(ev.createdAt);
      if (ev.action === 'LOGIN_SUCCESS') {
        if (k in successByDay) successByDay[k] += 1;
        hourBuckets[workClock(ev.createdAt).hour] += 1;
      } else if (k in failedByDay) {
        failedByDay[k] += 1;
      }
    }

    const activeSessions = await this.prisma.userSession.count({
      where: { revokedAt: null, expiresAt: { gt: now } },
    });

    const riskTop = [...enriched]
      .filter((u) => u.isActive)
      .sort((a, b) => b.riskScore - a.riskScore)
      .slice(0, 10)
      .map((u) => ({
        id: u.id,
        nombre: u.nombre,
        email: u.email,
        riskScore: u.riskScore,
        riskLevel: u.riskLevel,
        riskFactors: u.riskFactors,
        lastLoginAt: u.lastLoginAt,
        failedLoginCount: u.failedLoginCount,
      }));

    return {
      generatedAt: now.toISOString(),
      kpis: {
        total: enriched.length,
        active: active.length,
        inactive: inactive.length,
        neverLoggedIn: neverLogin.length,
        activeLast7d: active7.length,
        activeLast30d: active30.length,
        stale30d: stale30.length,
        locked: locked.length,
        highRisk: highRisk.length,
        createdLast7d: created7.length,
        createdLast30d: created30.length,
        mfaEnabled: mfaOn.length,
        mfaCoveragePct: enriched.length
          ? Math.round((mfaOn.length / enriched.length) * 1000) / 10
          : 0,
        activeSessions,
        retentionProxy30d: active.length
          ? Math.round((active30.length / active.length) * 1000) / 10
          : 0,
      },
      distributions: {
        byDepartment: Object.entries(byDept)
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count),
        byRole: Object.entries(byRole)
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 12),
        byDevice: Object.entries(byDevice)
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count),
      },
      trends: {
        loginsSuccess14d: Object.entries(successByDay).map(([date, count]) => ({ date, count })),
        loginsFailed14d: Object.entries(failedByDay).map(([date, count]) => ({ date, count })),
        peakHours: hourBuckets.map((count, hour) => ({ hour, count })),
      },
      riskTop,
      alerts: [
        ...(locked.length
          ? [{ severity: 'danger' as const, message: `${contarEs(locked.length, 'cuenta bloqueada', 'cuentas bloqueadas')} por demasiados intentos fallidos` }]
          : []),
        ...(neverLogin.length
          ? [{ severity: 'warning' as const, message: neverLogin.length === 1 ? '1 cuenta activa nunca ha entrado' : `${neverLogin.length} cuentas activas nunca han entrado` }]
          : []),
        ...(stale30.length
          ? [{ severity: 'warning' as const, message: `${contarEs(stale30.length, 'cuenta')} sin entrar en más de 30 días` }]
          : []),
        ...(highRisk.length
          ? [{ severity: 'danger' as const, message: `${contarEs(highRisk.length, 'cuenta')} en riesgo alto` }]
          : []),
      ],
    };
  }

  async listUserSessions(userId: number, companyId?: number | null) {
    await this.assertUserInCompany(userId, companyId);
    return this.prisma.userSession.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        device: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        lastSeenAt: true,
        expiresAt: true,
        revokedAt: true,
        revokeReason: true,
      },
    });
  }

  async revokeSession(sessionId: number, companyId?: number | null, reason = 'admin_revoke') {
    const session = await this.prisma.userSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Sesión no encontrada');
    await this.assertUserInCompany(session.userId, companyId);
    if (session.revokedAt) return session;
    return this.prisma.userSession.update({
      where: { id: sessionId },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
  }

  async revokeAllUserSessions(userId: number, companyId?: number | null, reason = 'admin_force_logout') {
    await this.assertUserInCompany(userId, companyId);
    const result = await this.prisma.userSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
    await this.prisma.auditLog.create({
      data: {
        entityType: 'User',
        entityId: userId,
        action: 'FORCE_LOGOUT',
        changes: { revoked: result.count, reason },
        userId,
      },
    }).catch(() => undefined);
    return { revoked: result.count };
  }

  async unlockUser(userId: number, companyId?: number | null) {
    await this.assertUserInCompany(userId, companyId);
    return this.prisma.user.update({
      where: { id: userId },
      data: { lockedUntil: null, failedLoginCount: 0 },
      select: { id: true, nombre: true, email: true, lockedUntil: true, failedLoginCount: true },
    });
  }

  async bulkSetActive(ids: number[], isActive: boolean, companyId?: number | null) {
    const tenantId = requireCompanyId(companyId);
    const safeIds = ids.filter((id) => Number.isFinite(id) && id > 0);
    if (!safeIds.length) throw new BadRequestException('Sin IDs válidos');
    const users = await this.prisma.user.findMany({
      where: {
        id: { in: safeIds },
        companyMemberships: { some: { companyId: tenantId } },
      },
      select: { id: true, email: true },
    });
    // Ni las cuentas de la plataforma ni las de dirección (Getsemaní, Claudia) se desactivan en bloque.
    const allowed = users
      .filter((u) => !this.isProtectedSuperAdminEmail(u.email) && !isCeoEquivalentEmail(u.email))
      .map((u) => u.id);
    const result = await this.prisma.user.updateMany({
      where: { id: { in: allowed } },
      data: { isActive },
    });
    if (!isActive) {
      await this.prisma.userSession.updateMany({
        where: { userId: { in: allowed }, revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'bulk_deactivate' },
      });
    }
    const toPush = await this.prisma.user.findMany({
      where: { id: { in: allowed } },
      select: { id: true, nombre: true, employeeNumber: true },
    });
    for (const u of toPush) {
      const emp = this.withEmployeeNumber(u).employeeNumber;
      void this.pushAcsFromErp({
        companyId: tenantId,
        userId: u.id,
        employeeNumber: emp,
        name: u.nombre,
        enable: isActive,
      });
    }
    return { updated: result.count, skipped: safeIds.length - allowed.length };
  }

  async getUserAuthActivity(userId: number, companyId?: number | null, limit = 40) {
    await this.assertUserInCompany(userId, companyId);
    return this.prisma.auditLog.findMany({
      where: {
        OR: [
          { userId, entityType: 'Auth' },
          { entityType: 'User', entityId: userId, action: { in: ['FORCE_LOGOUT', 'UNLOCK', 'PASSWORD_RESET'] } },
        ],
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(100, Math.max(1, limit)),
      select: {
        id: true,
        action: true,
        changes: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
      },
    });
  }

  async beginMfaSetup(userId: number) {
    const { generateMfaSecret, buildOtpAuthUrl } = await import('./mfa.util.js');
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, mfaEnabled: true },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    const secret = generateMfaSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaSecret: secret, mfaEnabled: false, mfaEnabledAt: null },
    });
    return {
      secret,
      otpauthUrl: buildOtpAuthUrl(secret, user.email),
      message: 'Escanea el QR en tu app autenticadora y confirma con un código.',
    };
  }

  async confirmMfaSetup(userId: number, token: string) {
    const { verifyTotp } = await import('./mfa.util.js');
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mfaSecret: true },
    });
    if (!user?.mfaSecret) throw new BadRequestException('Inicia el setup MFA primero');
    if (!verifyTotp(user.mfaSecret, token)) {
      throw new BadRequestException('Código MFA inválido');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: true, mfaEnabledAt: new Date() },
    });
    return { mfaEnabled: true };
  }

  async disableMfa(userId: number, token?: string) {
    const { verifyTotp } = await import('./mfa.util.js');
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mfaSecret: true, mfaEnabled: true },
    });
    if (!user) throw new NotFoundException('Usuario no encontrado');
    if (user.mfaEnabled && user.mfaSecret) {
      if (!token || !verifyTotp(user.mfaSecret, token)) {
        throw new BadRequestException('Código MFA requerido para desactivar');
      }
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: false, mfaSecret: null, mfaEnabledAt: null },
    });
    return { mfaEnabled: false };
  }

  async getMfaStatus(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mfaEnabled: true, mfaEnabledAt: true },
    });
    return { mfaEnabled: Boolean(user?.mfaEnabled), mfaEnabledAt: user?.mfaEnabledAt ?? null };
  }
}
