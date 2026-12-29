import { puedeVerPrecios, veTodasLasCotizaciones } from '../common/visibilidad/visibilidad.js';
import { canManageAlmacen } from '../warehouse/almacen-access.js';
import { canUsarMesaContable } from '../accounting/mesa-contable/mesa-por-correo.js';
import { rememberExpiresIn, rememberMaxMs } from '../common/security/session-cookie.js';
import { fallosVigentes } from '../common/security/fallos-login.js';
import { MOBILE_SESSION_IDLE_MS } from './sesion-inactividad.js';
import { ModuleRef } from '@nestjs/core';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Injectable, Logger, Optional, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { JwtService } from '@nestjs/jwt';
import { LoginDto } from './dto/login.dto.js';
import * as bcrypt from 'bcryptjs';
import { PERMISSIONS } from '../common/permissions.js';
import { PERMISOS_SOLO_VIATICOS_Y_VEHICULOS, soloSuAsistencia } from '../common/rbac/solo-lo-suyo.js';
import { NotificationType } from '@prisma/client';
import { detectDeviceDetails } from '../common/device-detector.js';
import {
  isPlatformOwnerEmail,
  isSuperAdminEmail,
  isCeoEquivalentEmail,
} from '../common/platform-accounts.js';
import { LEGACY_TO_V2, ROLES, puedeCotizar, roleKeyFromRoleNombre, type RoleKey } from '../common/rbac/roles.v2.js';
import { DomainEventBusService } from '../domain-events/domain-event-bus.service.js';
import { fechaAviso } from '../notifications/notification-push-meta.js';
import { canManageTools } from '../tool-requests/tools-access.js';

type UserWithRole = {
  roleKey?: string | null;
  role?: {
    nombre?: string | null;
    orgRoleKey?: string | null;
    accesoConsole?: boolean;
    accesoConsoleAdmin?: boolean;
    accesoActividades?: boolean;
    accesoEvidencias?: boolean;
    accesoViaticos?: boolean;
    accesoVehiculos?: boolean;
    accesoAsistencia?: boolean;
    accesoGps?: boolean;
    accesoGestionUsuarios?: boolean;
    accesoGestionWeb?: boolean;
    accesoGestionCvs?: boolean;
    accesoPanelVentas?: boolean;
    accesoContabilidad?: boolean;
    accesoCotizaciones?: boolean;
    accesoInventario?: boolean;
    accesoCompras?: boolean;
    accesoMantenimiento?: boolean;
    accesoDocumentos?: boolean;
    accesoAuditoria?: boolean;
    accesoBI?: boolean;
    accesoBanca?: boolean;
    accesoMultas?: boolean;
    accesoClientes?: boolean;
    accesoLunchBreaks?: boolean;
    accesoRRHH?: boolean;
    accesoCatalogo?: boolean;
    accesoGestionTienda?: boolean;
  } | null;
  email?: string;
};

// Una sesión móvil sin usar este tiempo ya no se renueva y pide iniciar sesión otra vez (`sesion-inactividad.ts`).

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    @Optional() private readonly domainEvents?: DomainEventBusService,
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {}

  /** Christian, Adam y la cuenta de pruebas de Claudia (mismos permisos que Christian). */
  private isSuperAdmin(email: string) {
    return isSuperAdminEmail(email) || isCeoEquivalentEmail(email);
  }

  private isPlatformOwner(email: string) {
    return isPlatformOwnerEmail(email);
  }

  /** roleKey del usuario o inferido desde Role.orgRoleKey (v2). */
  resolveEffectiveRoleKey(user: UserWithRole): RoleKey | null {
    if (user.email && this.isPlatformOwner(user.email)) return ROLES.CEO;
    const validKeys = new Set<string>(Object.values(ROLES));
    if (user.roleKey && validKeys.has(user.roleKey)) {
      return user.roleKey as RoleKey;
    }
    const orgKey = user.role?.orgRoleKey;
    if (orgKey && validKeys.has(orgKey)) {
      return orgKey as RoleKey;
    }
    if (orgKey && LEGACY_TO_V2[orgKey]) {
      return LEGACY_TO_V2[orgKey];
    }
    return roleKeyFromRoleNombre(user.role?.nombre);
  }

  /**
   * Permisos efectivos.
   * Con `roleKey` v2 válido: se ignoran flags `acceso*` (fuente = roleKey + url-matrix).
   * Sin roleKey: modelo legacy por flags de Role.
   */
  resolveUserPermissions(user: UserWithRole, isSuperAdmin = false): string[] {
    const roleKey = this.resolveEffectiveRoleKey(user);
    if (roleKey) {
      return this.applyMesaContableByEmail(
        this.applyAlmacenByEmail(
          this.addV2RolePermissions(this.buildBaseAuthenticatedPermissions(isSuperAdmin), roleKey, user.email),
          user.email,
        ),
        user.email,
      );
    }
    const legacy = this.buildPermissions(user.role, isSuperAdmin);
    // TOOLS_MANAGE es por email (Christian / Iván), no por flag legacy de consola.
    return this.applyMesaContableByEmail(
      this.applyAlmacenByEmail(this.applyToolsManageByEmail(legacy, user.email), user.email),
      user.email,
    );
  }

  /** Control de almacén concedido por persona (`warehouse/almacen-access.ts`), sin cambiar su rol. */
  private applyAlmacenByEmail(permissions: string[], email?: string | null): string[] {
    if (!canManageAlmacen(email)) return permissions;
    const set = new Set(permissions);
    for (const p of [
      PERMISSIONS.STOCK_VIEW,
      PERMISSIONS.STOCK_MANAGE,
      PERMISSIONS.WAREHOUSE_VIEW,
      PERMISSIONS.WAREHOUSE_MANAGE,
      PERMISSIONS.CATALOG_VIEW,
      // Dar de alta y corregir artículos (por código de barras o desde el formulario).
      PERMISSIONS.CATALOG_MANAGE,
      // Corrige las unidades que ya están; darlas de alta es de Lizeth y de dirección (Adam, 28-12-2026).
      PERMISSIONS.VEHICLES_VIEW,
      PERMISSIONS.VEHICLES_INVENTORY,
    ]) {
      set.add(p);
    }
    return Array.from(set);
  }

  /**
   * Mesa contable concedida por persona (`accounting/mesa-contable/mesa-por-correo.ts`), sin cambiar
   * su rol. Lo mismo que trae el rol `contabilidad` para la Mesa, menos `CONTABILIDAD_MANAGE`: ese
   * permiso deja ver los pagos a personal de todos (`EmployeePaymentsService.canViewAll`).
   */
  private applyMesaContableByEmail(permissions: string[], email?: string | null): string[] {
    if (!canUsarMesaContable(email)) return permissions;
    const set = new Set(permissions);
    for (const p of [
      PERMISSIONS.ACCOUNTING_VIEW,
      PERMISSIONS.ACCOUNTING_MANAGE,
      PERMISSIONS.ACCOUNTING_POST,
      PERMISSIONS.ACCOUNTING_CLOSE_PERIOD,
      PERMISSIONS.INVOICING_VIEW,
      PERMISSIONS.INVOICING_MANAGE,
      PERMISSIONS.BANKING_VIEW,
      PERMISSIONS.BANKING_MANAGE,
      PERMISSIONS.BANKING_RECONCILE,
    ]) {
      set.add(p);
    }
    return Array.from(set);
  }

  /** Permisos mínimos de cualquier empleado autenticado (sin flags acceso*). */
  private buildBaseAuthenticatedPermissions(isSuperAdmin = false): string[] {
    const permissions: string[] = [
      PERMISSIONS.KB_VIEW,
      PERMISSIONS.WORKFLOW_VIEW,
      PERMISSIONS.PANEL_SUPPORT,
      PERMISSIONS.SUPPORT_VIEW,
      PERMISSIONS.PANEL_PEOPLE,
      PERMISSIONS.PEOPLE_VIEW,
      PERMISSIONS.SEARCH_VIEW,
    ];
    if (isSuperAdmin) {
      permissions.push(
        PERMISSIONS.CVS_SUPERADMIN_REVIEW,
        PERMISSIONS.CVS_ADMIN_REVIEW,
        PERMISSIONS.CVS_MANAGE,
        PERMISSIONS.KB_MANAGE,
        PERMISSIONS.SALES_TARGETS_MANAGE,
        PERMISSIONS.SALES_TARGETS_VIEW,
        PERMISSIONS.COMPANY_SETTINGS_VIEW,
        PERMISSIONS.COMPANY_SETTINGS_MANAGE,
        PERMISSIONS.WORKFLOW_MANAGE,
        PERMISSIONS.EXECUTIVE_DASHBOARD,
        PERMISSIONS.PANEL_NOC,
        PERMISSIONS.PANEL_LAB,
        PERMISSIONS.NOC_VIEW,
        PERMISSIONS.NOC_MANAGE,
        PERMISSIONS.SUPPORT_MANAGE,
        PERMISSIONS.PEOPLE_MANAGE,
        PERMISSIONS.LAB_ACCESS,
      );
    }
    return permissions;
  }

  private buildPermissions(role: UserWithRole['role'], isSuperAdmin = false) {
    const permissions: string[] = [];
    const isConsoleUser = Boolean(role?.accesoConsole);
    const isConsoleAdmin = Boolean(role?.accesoConsoleAdmin);

    if (isConsoleUser) {
      permissions.push(
        PERMISSIONS.CONSOLE_ACCESS,
        PERMISSIONS.ACTIVITIES_VIEW,
        PERMISSIONS.EVIDENCES_VIEW,
        PERMISSIONS.EVIDENCES_CREATE,
        PERMISSIONS.VIATICS_VIEW,
        PERMISSIONS.VIATICS_CREATE,
        PERMISSIONS.VEHICLES_VIEW,
        PERMISSIONS.VEHICLES_REQUEST,
        PERMISSIONS.ATTENDANCE_VIEW,
        PERMISSIONS.GPS_VIEW,
        PERMISSIONS.TOOLS_VIEW,
        PERMISSIONS.TOOLS_REQUEST,
      );
    }

    if (isConsoleAdmin) {
      permissions.push(
        PERMISSIONS.CONSOLE_ADMIN,
        PERMISSIONS.ACTIVITIES_VIEW,
        PERMISSIONS.ACTIVITIES_MANAGE,
        PERMISSIONS.ACTIVITIES_EXPORT,
        PERMISSIONS.ACTIVITIES_IMPORT,
        PERMISSIONS.EVIDENCES_VIEW,
        PERMISSIONS.EVIDENCES_REVIEW,
        PERMISSIONS.EVIDENCES_EXPORT,
        PERMISSIONS.EVIDENCES_IMPORT,
        PERMISSIONS.VIATICS_VIEW,
        PERMISSIONS.VIATICS_MANAGE,
        PERMISSIONS.VIATICS_EXPORT,
        PERMISSIONS.VIATICS_IMPORT,
        PERMISSIONS.VEHICLES_VIEW,
        PERMISSIONS.VEHICLES_REVIEW,
        PERMISSIONS.VEHICLES_INVENTORY,
        PERMISSIONS.VEHICLES_CREATE,
        PERMISSIONS.VEHICLES_EXPORT,
        PERMISSIONS.VEHICLES_IMPORT,
        PERMISSIONS.ATTENDANCE_VIEW,
        PERMISSIONS.ATTENDANCE_MANAGE,
        PERMISSIONS.GPS_VIEW,
        PERMISSIONS.GPS_MANAGE,
        PERMISSIONS.USERS_MANAGE,
        PERMISSIONS.USERS_REVIEW,
        PERMISSIONS.ROLES_MANAGE,
        PERMISSIONS.TOOLS_VIEW,
        PERMISSIONS.TOOLS_REQUEST,
        PERMISSIONS.TOOLS_INVENTORY,
        PERMISSIONS.PANEL_VENTAS,
        PERMISSIONS.SALES_VIEW,
        PERMISSIONS.SALES_MANAGE,
        PERMISSIONS.SALES_REPORTS_VIEW,
        PERMISSIONS.SALES_REPORTS_EXPORT,
        PERMISSIONS.SALES_TEMPLATES_MANAGE,
        PERMISSIONS.SALES_AUDIT_VIEW,
        PERMISSIONS.CVS_ADMIN_REVIEW,
        PERMISSIONS.FINES_VIEW,
        PERMISSIONS.FINES_MANAGE,
        PERMISSIONS.CLIENTS_VIEW,
        PERMISSIONS.CLIENTS_MANAGE,
        PERMISSIONS.LUNCH_BREAKS_VIEW,
        PERMISSIONS.LUNCH_BREAKS_MANAGE,
        PERMISSIONS.HR_VIEW,
        PERMISSIONS.HR_MANAGE,
        PERMISSIONS.HR_APPROVE_LEAVE,
        PERMISSIONS.COTIZACIONES_ACCESS,
      );
    }

    if (role?.accesoGestionUsuarios) {
      permissions.push(PERMISSIONS.USERS_MANAGE, PERMISSIONS.USERS_REVIEW);
    }
    if (role?.accesoGestionTienda) permissions.push(PERMISSIONS.PANEL_TIENDA);
    if (role?.accesoGestionWeb) permissions.push(PERMISSIONS.PANEL_WEB);
    if (role?.accesoGestionCvs) permissions.push(PERMISSIONS.CVS_MANAGE);
    if (role?.accesoPanelVentas) {
      permissions.push(
        PERMISSIONS.PANEL_VENTAS,
        PERMISSIONS.SALES_VIEW,
        PERMISSIONS.SALES_MANAGE,
        PERMISSIONS.SALES_REPORTS_VIEW,
        PERMISSIONS.SALES_REPORTS_EXPORT,
        PERMISSIONS.SALES_TEMPLATES_MANAGE,
        PERMISSIONS.SALES_AUDIT_VIEW,
        PERMISSIONS.TENDERS_VIEW,
        PERMISSIONS.TENDERS_MANAGE,
        PERMISSIONS.CRM_ACTIVITIES_VIEW,
        PERMISSIONS.CRM_ACTIVITIES_MANAGE,
        PERMISSIONS.SALES_TARGETS_VIEW,
        PERMISSIONS.KB_VIEW,
      );
    }
    if (role?.accesoContabilidad) {
      permissions.push(
        PERMISSIONS.CONTABILIDAD_VIEW,
        PERMISSIONS.CONTABILIDAD_MANAGE,
        PERMISSIONS.ATTENDANCE_VIEW,
        PERMISSIONS.ATTENDANCE_MANAGE,
        PERMISSIONS.VIATICS_VIEW,
        PERMISSIONS.VIATICS_MANAGE,
        PERMISSIONS.VIATICS_EXPORT,
        PERMISSIONS.VEHICLES_VIEW,
      );
    }
    if (role?.accesoCotizaciones) {
      permissions.push(PERMISSIONS.COTIZACIONES_ACCESS);
    }
    if (role?.accesoAsistencia) {
      permissions.push(PERMISSIONS.ATTENDANCE_VIEW, PERMISSIONS.ATTENDANCE_MANAGE);
    }
    if (role?.accesoActividades) {
      permissions.push(
        PERMISSIONS.ACTIVITIES_VIEW, PERMISSIONS.ACTIVITIES_MANAGE,
        PERMISSIONS.ACTIVITIES_EXPORT, PERMISSIONS.ACTIVITIES_IMPORT,
      );
    }
    if (role?.accesoEvidencias) {
      permissions.push(
        PERMISSIONS.EVIDENCES_VIEW, PERMISSIONS.EVIDENCES_CREATE,
        PERMISSIONS.EVIDENCES_REVIEW, PERMISSIONS.EVIDENCES_EXPORT,
        PERMISSIONS.EVIDENCES_IMPORT,
      );
    }
    if (role?.accesoViaticos) {
      permissions.push(
        PERMISSIONS.VIATICS_VIEW, PERMISSIONS.VIATICS_CREATE,
        PERMISSIONS.VIATICS_MANAGE, PERMISSIONS.VIATICS_EXPORT,
        PERMISSIONS.VIATICS_IMPORT,
      );
    }
    if (role?.accesoVehiculos) {
      permissions.push(
        PERMISSIONS.VEHICLES_VIEW, PERMISSIONS.VEHICLES_REQUEST,
        PERMISSIONS.VEHICLES_REVIEW, PERMISSIONS.VEHICLES_INVENTORY,
        PERMISSIONS.VEHICLES_EXPORT, PERMISSIONS.VEHICLES_IMPORT,
      );
    }
    if (role?.accesoGps) {
      permissions.push(PERMISSIONS.GPS_VIEW, PERMISSIONS.GPS_MANAGE);
    }

    // ── ERP Industrial Permissions ──────────────────────────────
    if (role?.accesoInventario) {
      permissions.push(
        PERMISSIONS.WAREHOUSE_VIEW, PERMISSIONS.WAREHOUSE_MANAGE,
        PERMISSIONS.STOCK_VIEW, PERMISSIONS.STOCK_MANAGE,
      );
    }
    if (role?.accesoCompras) {
      permissions.push(
        PERMISSIONS.PROCUREMENT_VIEW, PERMISSIONS.PROCUREMENT_REQUEST,
        PERMISSIONS.PROCUREMENT_APPROVE, PERMISSIONS.PROCUREMENT_MANAGE,
      );
    }
    if (role?.accesoMantenimiento) {
      permissions.push(
        PERMISSIONS.MAINTENANCE_VIEW, PERMISSIONS.MAINTENANCE_MANAGE,
        PERMISSIONS.ASSETS_VIEW, PERMISSIONS.ASSETS_MANAGE,
      );
    }
    if (role?.accesoDocumentos) {
      permissions.push(
        PERMISSIONS.DOCUMENTS_VIEW, PERMISSIONS.DOCUMENTS_MANAGE,
        PERMISSIONS.DOCUMENTS_APPROVE,
      );
    }
    if (role?.accesoAuditoria) {
      permissions.push(PERMISSIONS.AUDIT_VIEW);
    }
    if (role?.accesoBI) {
      permissions.push(PERMISSIONS.BI_VIEW, PERMISSIONS.BI_MANAGE);
    }
    if (role?.accesoBanca) {
      permissions.push(
        PERMISSIONS.ACCOUNTING_VIEW, PERMISSIONS.ACCOUNTING_MANAGE,
        PERMISSIONS.ACCOUNTING_POST, PERMISSIONS.ACCOUNTING_CLOSE_PERIOD,
        PERMISSIONS.INVOICING_VIEW, PERMISSIONS.INVOICING_MANAGE,
        PERMISSIONS.BANKING_VIEW, PERMISSIONS.BANKING_MANAGE,
        PERMISSIONS.BANKING_RECONCILE,
      );
    }
    if (role?.accesoMultas) {
      permissions.push(PERMISSIONS.FINES_VIEW, PERMISSIONS.FINES_MANAGE);
    }
    if (role?.accesoClientes) {
      permissions.push(PERMISSIONS.CLIENTS_VIEW, PERMISSIONS.CLIENTS_MANAGE);
    }
    if (role?.accesoLunchBreaks) {
      permissions.push(PERMISSIONS.LUNCH_BREAKS_VIEW, PERMISSIONS.LUNCH_BREAKS_MANAGE);
    }
    if (role?.accesoRRHH) {
      permissions.push(
        PERMISSIONS.HR_VIEW,
        PERMISSIONS.HR_MANAGE,
        PERMISSIONS.HR_APPROVE_LEAVE,
        PERMISSIONS.USERS_MANAGE,
        PERMISSIONS.USERS_REVIEW,
      );
    }
    if (role?.accesoCatalogo || role?.accesoPanelVentas || role?.accesoCotizaciones) {
      permissions.push(PERMISSIONS.CATALOG_VIEW);
    }
    if (role?.accesoCatalogo && role?.accesoInventario) {
      permissions.push(PERMISSIONS.CATALOG_MANAGE);
    }

    if (isSuperAdmin) {
      permissions.push(PERMISSIONS.CVS_SUPERADMIN_REVIEW, PERMISSIONS.CVS_ADMIN_REVIEW, PERMISSIONS.CVS_MANAGE);
    }

    // Acceso a Knowledge Base — todos los usuarios autenticados pueden leer; admin gestiona
    permissions.push(PERMISSIONS.KB_VIEW);
    if (isConsoleAdmin || isSuperAdmin) {
      permissions.push(
        PERMISSIONS.KB_MANAGE,
        PERMISSIONS.SALES_TARGETS_MANAGE,
        PERMISSIONS.SALES_TARGETS_VIEW,
        PERMISSIONS.COMPANY_SETTINGS_VIEW,
        PERMISSIONS.COMPANY_SETTINGS_MANAGE,
        PERMISSIONS.WORKFLOW_VIEW,
        PERMISSIONS.WORKFLOW_MANAGE,
        PERMISSIONS.EXECUTIVE_DASHBOARD,
        PERMISSIONS.PANEL_SUPPORT,
        PERMISSIONS.PANEL_NOC,
        PERMISSIONS.PANEL_PEOPLE,
        PERMISSIONS.PANEL_LAB,
        PERMISSIONS.NOC_VIEW,
        PERMISSIONS.NOC_MANAGE,
        PERMISSIONS.SUPPORT_MANAGE,
        PERMISSIONS.SUPPORT_VIEW,
        PERMISSIONS.PEOPLE_VIEW,
        PERMISSIONS.PEOPLE_MANAGE,
        PERMISSIONS.LAB_ACCESS,
      );
    }
    // Workflow: cualquier usuario que pueda aprobar (managers) ve sus pendientes
    permissions.push(PERMISSIONS.WORKFLOW_VIEW);
    // Support: cualquier usuario puede levantar tickets internos para sí mismo
    permissions.push(PERMISSIONS.PANEL_SUPPORT, PERMISSIONS.SUPPORT_VIEW);
    // People: todos los empleados ven su propia info de RH
    permissions.push(PERMISSIONS.PANEL_PEOPLE, PERMISSIONS.PEOPLE_VIEW);

    // Rol legacy con flags acceso* en false (Líder de Diseño, Administrativo):
    // igual crea su actividad, se la asigna y sube la foto. No abre gestión ajena.
    const legacyRole = roleKeyFromRoleNombre(role?.nombre);
    if (role && legacyRole !== ROLES.CLIENTE) {
      permissions.push(
        PERMISSIONS.CONSOLE_ACCESS,
        PERMISSIONS.ACTIVITIES_VIEW,
        PERMISSIONS.EVIDENCES_VIEW,
        PERMISSIONS.EVIDENCES_CREATE,
        PERMISSIONS.GPS_VIEW,
      );
    }

    return Array.from(new Set(permissions));
  }

  /**
   * Enriquece la lista de permisos legacy con los que corresponden al
   * `roleKey` v2 del usuario. Permite que v2 users sin flags de BD
   * (accesoBI, accesoRRHH, etc.) accedan correctamente a los endpoints
   * protegidos por `RbacGuard`.
   */
  /** TOOLS_MANAGE solo para Christian (gerencia@) e Iván (administracion.ventas@). */
  private applyToolsManageByEmail(permissions: string[], email?: string | null): string[] {
    const set = new Set(permissions);
    set.delete(PERMISSIONS.TOOLS_MANAGE);
    if (canManageTools(email)) {
      set.add(PERMISSIONS.TOOLS_MANAGE);
      set.add(PERMISSIONS.TOOLS_VIEW);
      set.add(PERMISSIONS.TOOLS_INVENTORY);
    }
    return Array.from(set);
  }

  private addV2RolePermissions(
    permissions: string[],
    roleKey: string | null | undefined,
    email?: string | null,
  ): string[] {
    if (!roleKey) return this.applyToolsManageByEmail(permissions, email);
    const set = new Set(permissions);

    // Todo el personal interno crea su actividad, se la autoasigna y registra
    // foto y GPS de lo suyo. ACTIVITIES_MANAGE (asignar a otros) no entra aquí.
    if (roleKey !== 'cliente') {
      set.add(PERMISSIONS.CONSOLE_ACCESS);
      set.add(PERMISSIONS.ACTIVITIES_VIEW);
      set.add(PERMISSIONS.EVIDENCES_VIEW);
      set.add(PERMISSIONS.EVIDENCES_CREATE);
      set.add(PERMISSIONS.GPS_VIEW);
    }

    // ── BI / Analytics ─────────────────────────────────────────────
    const V2_BI_ROLES = new Set(['ceo', 'dir_admin', 'dir_operaciones', 'coord_ventas', 'coord_operaciones', 'coord_admin', 'arquitecto']);
    if (V2_BI_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.BI_VIEW);
      set.add(PERMISSIONS.BI_MANAGE);
      set.add(PERMISSIONS.EXECUTIVE_DASHBOARD);
    }

    // ── RH / HR ────────────────────────────────────────────────────
    const V2_HR_ROLES = new Set(['ceo', 'dir_admin', 'coord_admin']);
    if (V2_HR_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.HR_VIEW);
      set.add(PERMISSIONS.HR_MANAGE);
      set.add(PERMISSIONS.HR_APPROVE_LEAVE);
      set.add(PERMISSIONS.CVS_ADMIN_REVIEW);
    }
    // RH role: recruiter access (technical screening + CV management)
    if (roleKey === 'rh') {
      set.add(PERMISSIONS.HR_VIEW);
      set.add(PERMISSIONS.HR_MANAGE);
      set.add(PERMISSIONS.CVS_MANAGE);
      set.add(PERMISSIONS.DOCUMENTS_VIEW);
    }

    // ── Ventas / CRM ────────────────────────────────────────────────
    if (roleKey === 'vendedor' || roleKey === 'coord_ventas') {
      set.add(PERMISSIONS.SALES_VIEW);
      set.add(PERMISSIONS.SALES_MANAGE);
      set.add(PERMISSIONS.PANEL_VENTAS);
      set.add(PERMISSIONS.CLIENTS_VIEW);
      set.add(PERMISSIONS.CLIENTS_MANAGE);
      set.add(PERMISSIONS.CATALOG_VIEW);
    }

    // Dirección: CEO y directores consultan cotizaciones (detalle + PDF)
    if (roleKey === 'ceo' || roleKey === 'dir_admin' || roleKey === 'dir_operaciones') {
      set.add(PERMISSIONS.SALES_VIEW);
      set.add(PERMISSIONS.CATALOG_VIEW);
    }

    // Lab sandbox — CEO (page-matrix /lab/** + Hexa /lab/flags)
    if (roleKey === 'ceo') {
      set.add(PERMISSIONS.PANEL_LAB);
      set.add(PERMISSIONS.LAB_ACCESS);
    }
    if (roleKey === 'coord_ventas') {
      set.add(PERMISSIONS.SALES_REPORTS_VIEW);
      set.add(PERMISSIONS.SALES_TARGETS_VIEW);
    }

    // Contabilidad: lectura de cotizaciones vinculadas a facturación
    if (roleKey === 'contabilidad') {
      set.add(PERMISSIONS.DOCUMENTS_VIEW);
      // Catálogo de proyectos al ligar viáticos (GET ventas/proyectos).
      set.add(PERMISSIONS.VIATICS_VIEW);
      set.add(PERMISSIONS.SALES_VIEW);
      // Mesa contable (29-10): la contadora registra pólizas, concilia el banco y cierra el mes.
      // Antes solo los daba el flag viejo `accesoBanca`, así que con el rol v2 no podía hacerlo.
      set.add(PERMISSIONS.ACCOUNTING_POST);
      set.add(PERMISSIONS.ACCOUNTING_CLOSE_PERIOD);
      set.add(PERMISSIONS.BANKING_RECONCILE);
    }

    /**
     * Quién cotiza (`cotizaciones.access`) — una sola regla, no cuatro sueltas.
     *
     * Adam (20-09): **cotizan los encargados de área**, además de dirección y del equipo comercial.
     * La lista vive en `ROLES_QUE_COTIZAN` (roles.v2.ts), que es la misma fuente que usan la matriz
     * de URLs y el selector de «Enviar a un compañero»: si mañana cambia quién cotiza, se cambia
     * ahí y los tres sitios se enteran. Escribir vs. solo leer lo sigue decidiendo la matriz.
     */
    if (puedeCotizar(roleKey)) {
      set.add(PERMISSIONS.COTIZACIONES_ACCESS);
    }

    // ── Contabilidad / Finanzas ─────────────────────────────────────
    const V2_ACCOUNTING_ROLES = new Set(['ceo', 'dir_admin', 'coord_admin', 'contabilidad']);
    if (V2_ACCOUNTING_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.CONTABILIDAD_VIEW);
      set.add(PERMISSIONS.CONTABILIDAD_MANAGE);
      set.add(PERMISSIONS.ACCOUNTING_VIEW);
      set.add(PERMISSIONS.ACCOUNTING_MANAGE);
      set.add(PERMISSIONS.BANKING_VIEW);
      set.add(PERMISSIONS.BANKING_MANAGE);
    }

    // Facturas: «Mónica y todos administrativos deben poder facturar» (Adam, 24-12-2026; reemplaza la regla del
    // 13-12, solo la contadora). Va aparte de Contabilidad: administrativo factura, pero no ve pólizas ni bancos.
    // coord_admin y rh (externas) no facturan: lo confirmó Adam el 24-12-2026.
    const FACTURAN_POR_ROL = new Set(['ceo', 'dir_admin', 'contabilidad', 'administrativo']);
    if (FACTURAN_POR_ROL.has(roleKey)) {
      set.add(PERMISSIONS.INVOICING_VIEW);
      set.add(PERMISSIONS.INVOICING_MANAGE);
    }

    // ── Compras, almacen y documentos corporativos ─────────────────
    // Roles administrativos que gestionan compras, inventario y control documental
    const V2_ERP_ADMIN_ROLES = new Set(['ceo', 'dir_admin', 'coord_admin', 'dir_operaciones']);
    if (V2_ERP_ADMIN_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.PROCUREMENT_VIEW);
      set.add(PERMISSIONS.PROCUREMENT_REQUEST);
      set.add(PERMISSIONS.WAREHOUSE_VIEW);
      set.add(PERMISSIONS.STOCK_VIEW);
      // Dirección de operaciones consulta el almacén y las compras, y pide lo que le falta: la matriz de rutas le niega
      // mover existencias y decidir compras. Con el permiso puesto, web y apps le pintaban botones que contestaban 403.
      if (roleKey !== 'dir_operaciones') {
        set.add(PERMISSIONS.PROCUREMENT_APPROVE);
        set.add(PERMISSIONS.PROCUREMENT_MANAGE);
        set.add(PERMISSIONS.WAREHOUSE_MANAGE);
        set.add(PERMISSIONS.STOCK_MANAGE);
      }
      set.add(PERMISSIONS.DOCUMENTS_VIEW);
      set.add(PERMISSIONS.DOCUMENTS_MANAGE);
      set.add(PERMISSIONS.DOCUMENTS_APPROVE);
    }

    // ── Gobierno ERP (usuarios y roles) ─────────────────────────────
    const V2_GOV_ROLES = new Set(['ceo', 'dir_admin', 'coord_admin']);
    if (V2_GOV_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.USERS_MANAGE);
      set.add(PERMISSIONS.USERS_REVIEW);
      set.add(PERMISSIONS.ROLES_MANAGE);
      // Sustituye accesoConsoleAdmin legacy para endpoints @RBAC(CONSOLE_ADMIN)
      set.add(PERMISSIONS.CONSOLE_ADMIN);
      set.add(PERMISSIONS.WORKFLOW_MANAGE);
      set.add(PERMISSIONS.AUDIT_VIEW);
    }
    if (roleKey === 'dir_operaciones' || roleKey === 'arquitecto') {
      set.add(PERMISSIONS.CONSOLE_ADMIN);
      set.add(PERMISSIONS.WORKFLOW_MANAGE);
    }

    // ── Gobierno ERP (empresas del grupo) ───────────────────────────
    const V2_COMPANY_GOV_ROLES = new Set(['ceo', 'dir_admin', 'coord_admin', 'administrativo']);
    if (V2_COMPANY_GOV_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.COMPANY_SETTINGS_VIEW);
      set.add(PERMISSIONS.COMPANY_SETTINGS_MANAGE);
    }

    // ── Actividades y evidencias (scope de equipo) ──────────────────
    // Solo permisos específicos — no se otorga CONSOLE_ADMIN completo para evitar
    // conceder USERS_MANAGE, ROLES_MANAGE, PANEL_VENTAS, etc.
    const V2_OPS_MANAGER_ROLES = new Set(['ceo', 'dir_admin', 'dir_operaciones', 'arquitecto', 'coord_operaciones', 'coord_admin']);
    if (V2_OPS_MANAGER_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.CONSOLE_ACCESS);
      set.add(PERMISSIONS.ACTIVITIES_MANAGE);
      set.add(PERMISSIONS.ACTIVITIES_VIEW);
      set.add(PERMISSIONS.ACTIVITIES_EXPORT);
      set.add(PERMISSIONS.EVIDENCES_REVIEW);
      set.add(PERMISSIONS.EVIDENCES_VIEW);
      set.add(PERMISSIONS.EVIDENCES_CREATE);
      // VEHICLES_VIEW faltaba: los mandos de operaciones podían *revisar* y
      // gestionar el inventario de vehículos, pero el listado exige
      // `vehicles.view` y se les negaba. Resultado absurdo: el ingeniero de
      // campo veía los vehículos y su coordinador —quien asigna personal y
      // controla materiales— no.
      set.add(PERMISSIONS.VEHICLES_VIEW);
      // El arquitecto consulta la flotilla y pide la suya: aprobar, prestar y dar de alta se lo niega la matriz.
      if (roleKey !== 'arquitecto') {
        set.add(PERMISSIONS.VEHICLES_REVIEW);
        set.add(PERMISSIONS.VEHICLES_INVENTORY);
      }
      // «Solo Liz debe dar de alta vehículos y usuarios de rango alto» (Adam, 28-12-2026; reemplaza lo del 04-11, que lo
      // dejaba en Iván). Los mandos de operaciones corrigen la unidad, no la crean.
      if (roleKey === 'ceo' || roleKey === 'dir_admin' || roleKey === 'coord_admin') set.add(PERMISSIONS.VEHICLES_CREATE);
      // TOOLS_MANAGE solo Christian/Iván (applyToolsManageByEmail). Inventario de consulta para mandos.
      set.add(PERMISSIONS.TOOLS_VIEW);
      set.add(PERMISSIONS.TOOLS_INVENTORY);
      set.add(PERMISSIONS.VIATICS_MANAGE);
      set.add(PERMISSIONS.VIATICS_VIEW);
      set.add(PERMISSIONS.ATTENDANCE_MANAGE);
      set.add(PERMISSIONS.ATTENDANCE_VIEW);
      // GPS_VIEW: fichar propio (consent + POST). GPS en vivo del equipo
      // (gps/team) es GPS_MANAGE — solo dirección, no coordinadores de campo.
      set.add(PERMISSIONS.GPS_VIEW);
      set.add(PERMISSIONS.MAINTENANCE_VIEW);
      set.add(PERMISSIONS.MAINTENANCE_MANAGE);
      set.add(PERMISSIONS.ASSETS_VIEW);
      set.add(PERMISSIONS.ASSETS_MANAGE);
      set.add(PERMISSIONS.NOC_VIEW);
    }

    // GPS en vivo (mapa del equipo / trayectoria ajena): dueño y dirección.
    // Coordinadores ven checadas (entrada/salida + punto al fichar), no telemetría.
    const V2_GPS_LIVE_ROLES = new Set(['ceo', 'dir_admin', 'dir_operaciones']);
    if (V2_GPS_LIVE_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.GPS_MANAGE);
    }

    // ── Personal administrativo (operación día a día ERP) ─────────────
    if (roleKey === 'administrativo') {
      set.add(PERMISSIONS.ATTENDANCE_VIEW);
      set.add(PERMISSIONS.LUNCH_BREAKS_VIEW);
      set.add(PERMISSIONS.DOCUMENTS_VIEW);
      set.add(PERMISSIONS.DOCUMENTS_MANAGE);
      set.add(PERMISSIONS.VIATICS_VIEW);
      set.add(PERMISSIONS.VIATICS_CREATE);
      set.add(PERMISSIONS.CONTABILIDAD_VIEW);
      // CRM ya está en PAGE_MATRIX; hace falta para GET ventas/proyectos (viáticos).
      set.add(PERMISSIONS.SALES_VIEW);
      set.add(PERMISSIONS.CLIENTS_VIEW);
      // Compras «Sí, sin aprobar» (Adam, 25-12-2026): ve, pide y arma órdenes; aprobar, rechazar y adjudicar no.
      set.add(PERMISSIONS.PROCUREMENT_VIEW);
      set.add(PERMISSIONS.PROCUREMENT_REQUEST);
      set.add(PERMISSIONS.PROCUREMENT_MANAGE);
    }

    // ── Asistencia personal (ventas, studio y otros con check-in propio) ─
    const V2_SELF_ATTENDANCE_ROLES = new Set([
      'vendedor',
      'coord_ventas',
      'lider_diseno',
      'disenador',
    ]);
    if (V2_SELF_ATTENDANCE_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.ATTENDANCE_VIEW);
      set.add(PERMISSIONS.LUNCH_BREAKS_VIEW);
    }

    // ── Personal Core de oficina (administración, diseño, finanzas, RH) ───
    // También recibe tareas y actividades: las abre, las ejecuta con evidencia y checa su jornada
    // con GPS como cualquier persona del equipo. Sin esto la app les daba 403 al abrir una actividad.
    const V2_CORE_OFFICE_ROLES = new Set(['administrativo', 'lider_diseno', 'disenador', 'coord_admin', 'contabilidad', 'rh']);
    if (V2_CORE_OFFICE_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.CONSOLE_ACCESS);
      set.add(PERMISSIONS.ACTIVITIES_VIEW);
      set.add(PERMISSIONS.EVIDENCES_VIEW);
      set.add(PERMISSIONS.EVIDENCES_CREATE);
      set.add(PERMISSIONS.ATTENDANCE_VIEW);
      set.add(PERMISSIONS.LUNCH_BREAKS_VIEW);
      set.add(PERMISSIONS.GPS_VIEW);
    }

    // ── Studio / diseño web ──────────────────────────────────────────
    if (roleKey === 'lider_diseno' || roleKey === 'disenador') {
      set.add(PERMISSIONS.PANEL_WEB);
      set.add(PERMISSIONS.STUDIO_CONTENT_VIEW);
      set.add(PERMISSIONS.STUDIO_CONTENT_MANAGE);
    }

    // ── Ingeniero de campo ───────────────────────────────────────────
    if (roleKey === 'ing_campo') {
      set.add(PERMISSIONS.CONSOLE_ACCESS);
      set.add(PERMISSIONS.ACTIVITIES_VIEW);
      set.add(PERMISSIONS.EVIDENCES_VIEW);
      set.add(PERMISSIONS.EVIDENCES_CREATE);
      set.add(PERMISSIONS.VIATICS_VIEW);
      set.add(PERMISSIONS.VIATICS_CREATE);
      set.add(PERMISSIONS.VEHICLES_VIEW);
      set.add(PERMISSIONS.VEHICLES_REQUEST);
      set.add(PERMISSIONS.TOOLS_VIEW);
      set.add(PERMISSIONS.TOOLS_REQUEST);
      set.add(PERMISSIONS.ATTENDANCE_VIEW);
      set.add(PERMISSIONS.GPS_VIEW);
    }

    // Lo de pedir es de todo el personal (Adam, 04-11-2026): herramienta, vehículo y viático. Autorizar,
    // entregar y dar de alta siguen en cada rol. Dirección no pide, y un cliente no es personal.
    if (roleKey !== 'ceo' && roleKey !== 'super_admin' && roleKey !== 'cliente') {
      set.add(PERMISSIONS.TOOLS_VIEW);
      set.add(PERMISSIONS.TOOLS_REQUEST);
      set.add(PERMISSIONS.VEHICLES_VIEW);
      set.add(PERMISSIONS.VEHICLES_REQUEST);
      set.add(PERMISSIONS.VIATICS_VIEW);
      set.add(PERMISSIONS.VIATICS_CREATE);
    }

    // ── Ingeniero de soporte — ejecuta OT asignadas (no asigna ni administra) ──
    if (roleKey === 'ing_soporte') {
      set.add(PERMISSIONS.CONSOLE_ACCESS);
      set.add(PERMISSIONS.ACTIVITIES_VIEW);
      set.add(PERMISSIONS.EVIDENCES_VIEW);
      set.add(PERMISSIONS.EVIDENCES_CREATE);
      set.add(PERMISSIONS.TOOLS_VIEW);
      set.add(PERMISSIONS.TOOLS_REQUEST);
      set.add(PERMISSIONS.VEHICLES_VIEW);
      set.add(PERMISSIONS.VEHICLES_REQUEST);
      set.add(PERMISSIONS.SUPPORT_VIEW);
      set.add(PERMISSIONS.ATTENDANCE_VIEW);
      // Ve subtree (entrada/salida / en sitio al fichar); sin GPS_MANAGE en vivo.
      set.add(PERMISSIONS.ATTENDANCE_MANAGE);
      set.add(PERMISSIONS.GPS_VIEW);
      set.add(PERMISSIONS.KB_VIEW);
      set.add(PERMISSIONS.DOCUMENTS_VIEW);
      // Viáticos propios — el soporte también viaja y necesita reportar gastos
      set.add(PERMISSIONS.VIATICS_VIEW);
      set.add(PERMISSIONS.VIATICS_CREATE);
    }
    // ── Encargado de soporte — igual que soporte + ACTIVITIES_MANAGE (puede asignar) ──
    if (roleKey === 'enc_soporte') {
      set.add(PERMISSIONS.CONSOLE_ACCESS);
      set.add(PERMISSIONS.ACTIVITIES_VIEW);
      set.add(PERMISSIONS.ACTIVITIES_MANAGE);
      set.add(PERMISSIONS.EVIDENCES_VIEW);
      set.add(PERMISSIONS.EVIDENCES_CREATE);
      set.add(PERMISSIONS.TOOLS_VIEW);
      set.add(PERMISSIONS.TOOLS_REQUEST);
      set.add(PERMISSIONS.VEHICLES_VIEW);
      set.add(PERMISSIONS.VEHICLES_REQUEST);
      set.add(PERMISSIONS.SUPPORT_VIEW);
      set.add(PERMISSIONS.ATTENDANCE_VIEW);
      set.add(PERMISSIONS.ATTENDANCE_MANAGE);
      set.add(PERMISSIONS.GPS_VIEW);
      set.add(PERMISSIONS.KB_VIEW);
      set.add(PERMISSIONS.DOCUMENTS_VIEW);
      set.add(PERMISSIONS.VIATICS_VIEW);
      set.add(PERMISSIONS.VIATICS_CREATE);
    }


    // Acceso CRM per diagrama org chart
    // Coordinador Administrativo (Administracion): Cotizaciones + Seguimiento clientes
    if (roleKey === 'coord_admin') {
      set.add(PERMISSIONS.SALES_VIEW);
      set.add(PERMISSIONS.PANEL_VENTAS);
      set.add(PERMISSIONS.CLIENTS_VIEW);
      set.add(PERMISSIONS.CLIENTS_MANAGE);
      set.add(PERMISSIONS.CATALOG_VIEW);
    }

    // Arquitecto: diseno y planeacion de proyectos CRM - necesita ver proyectos comerciales
    // Coordinador de Operaciones: ve proyectos CRM para coordinar ejecucion
    if (roleKey === 'arquitecto' || roleKey === 'coord_operaciones') {
      set.add(PERMISSIONS.SALES_VIEW);
      set.add(PERMISSIONS.PANEL_VENTAS);
    }

    // ── Recursos de Core: herramientas y vehículos para todo el personal ─────
    // Cualquier persona interna pide herramienta o vehículo y ve lo suyo (`/erp/almacen/herramientas`,
    // `/erp/vehiculos`). Aprobar, entregar e inventariar sigue siendo TOOLS_MANAGE / VEHICLES_REVIEW.
    if (roleKey !== 'cliente') {
      set.add(PERMISSIONS.TOOLS_VIEW);
      set.add(PERMISSIONS.TOOLS_REQUEST);
      set.add(PERMISSIONS.VEHICLES_VIEW);
      set.add(PERMISSIONS.VEHICLES_REQUEST);
    }

    // ── Almacén de consulta (`/erp/almacen`) ────────────────────────────
    // Coordinadores de campo y administración consultan existencias; mover stock sigue siendo
    // de los roles de `V2_ERP_ADMIN_ROLES` (STOCK_MANAGE / WAREHOUSE_MANAGE).
    const V2_WAREHOUSE_READ_ROLES = new Set(['administrativo', 'coord_operaciones', 'arquitecto']);
    if (V2_WAREHOUSE_READ_ROLES.has(roleKey)) {
      set.add(PERMISSIONS.WAREHOUSE_VIEW);
      set.add(PERMISSIONS.STOCK_VIEW);
    }

    // Pagar un viático: quien lleva la contabilidad y la gestora, que no ve nada más del dinero (28-12-2026).
    if (set.has(PERMISSIONS.CONTABILIDAD_MANAGE)) set.add(PERMISSIONS.VIATICS_PAY);
    if (roleKey === 'coord_admin') {
      for (const permiso of set) if (!PERMISOS_SOLO_VIATICOS_Y_VEHICULOS.has(permiso)) set.delete(permiso);
    }

    // El arquitecto solo ve la suya (Adam, 29-12-2026).
    if (soloSuAsistencia({ roleKey, email })) set.delete(PERMISSIONS.ATTENDANCE_MANAGE);

    return this.applyToolsManageByEmail(Array.from(set), email);
  }

  private pickRoleFlags(role: any) {
    if (!role) {
      return {
        accesoConsole: false,
        accesoConsoleAdmin: false,
        accesoActividades: false,
        accesoEvidencias: false,
        accesoViaticos: false,
        accesoVehiculos: false,
        accesoAsistencia: false,
        accesoGps: false,
        accesoGestionUsuarios: false,
        accesoGestionWeb: false,
        accesoGestionCvs: false,
        accesoPanelVentas: false,
        accesoContabilidad: false,
        accesoCotizaciones: false,
        accesoInventario: false,
        accesoCompras: false,
        accesoMantenimiento: false,
        accesoDocumentos: false,
        accesoAuditoria: false,
        accesoBI: false,
        accesoBanca: false,
        accesoMultas: false,
        accesoClientes: false,
        accesoLunchBreaks: false,
        accesoRRHH: false,
        accesoCatalogo: false,
      };
    }
    return {
      accesoConsole: Boolean(role.accesoConsole),
      accesoConsoleAdmin: Boolean(role.accesoConsoleAdmin),
      accesoActividades: Boolean(role.accesoActividades),
      accesoEvidencias: Boolean(role.accesoEvidencias),
      accesoViaticos: Boolean(role.accesoViaticos),
      accesoVehiculos: Boolean(role.accesoVehiculos),
      accesoAsistencia: Boolean(role.accesoAsistencia),
      accesoGps: Boolean(role.accesoGps),
      accesoGestionUsuarios: Boolean(role.accesoGestionUsuarios),
      accesoGestionWeb: Boolean(role.accesoGestionWeb),
      accesoGestionCvs: Boolean(role.accesoGestionCvs),
      accesoPanelVentas: Boolean(role.accesoPanelVentas),
      accesoContabilidad: Boolean(role.accesoContabilidad),
      accesoCotizaciones: Boolean(role.accesoCotizaciones),
      accesoInventario: Boolean(role.accesoInventario),
      accesoCompras: Boolean(role.accesoCompras),
      accesoMantenimiento: Boolean(role.accesoMantenimiento),
      accesoDocumentos: Boolean(role.accesoDocumentos),
      accesoAuditoria: Boolean(role.accesoAuditoria),
      accesoBI: Boolean(role.accesoBI),
      accesoBanca: Boolean(role.accesoBanca),
      accesoMultas: Boolean(role.accesoMultas),
      accesoClientes: Boolean(role.accesoClientes),
      accesoLunchBreaks: Boolean(role.accesoLunchBreaks),
      accesoRRHH: Boolean(role.accesoRRHH),
      accesoCatalogo: Boolean(role.accesoCatalogo),
    };
  }

  private mapSessionUser(user: any, permissions: string[], isSuperAdmin: boolean, loginDevice?: string) {
    const roleKey = this.resolveEffectiveRoleKey(user) ?? user.roleKey ?? null;
    return {
      id: user.id,
      nombre: user.nombre,
      email: user.email,
      role: user.role?.nombre ?? '',
      roleId: user.roleId,
      // RBAC v2: clave canónica de rol (roles.v2.ts). Coexiste con roleId
      // legacy hasta que terminemos la migración de toda la base de usuarios.
      roleKey,
      orgRoleKey: user.role?.orgRoleKey ?? null,
      nivelAutoridad: user.role?.nivelAutoridad ?? 0,
      // Con roleKey v2 los flags acceso* ya no otorgan permisos — se reportan apagados.
      roleFlags: roleKey ? this.pickRoleFlags(null) : this.pickRoleFlags(user.role),
      department: user.department?.nombre ?? '',
      departmentId: user.departmentId,
      permissions,
      isSuperAdmin,
      isPlatformOwner: this.isPlatformOwner(user.email),
      avatarUrl: user.avatarUrl,
      moduleAccess: user.moduleAccess ?? null,
      // Quién ve qué (20-11-2026): accesos por persona y lo que habilitan, para que web y apps decidan.
      accesos: Array.isArray(user.accesos) ? user.accesos : [],
      capacidades: {
        verPrecios: puedeVerPrecios({ id: user.id, isSuperAdmin, accesos: user.accesos }),
        verTodasCotizaciones: veTodasLasCotizaciones({ id: user.id, isSuperAdmin, accesos: user.accesos }),
      },
      ...(loginDevice ? { loginDevice } : {}),
    };
  }

  /** NotificationsModule importa AuthModule: se resuelve en tiempo de ejecución para no crear un ciclo. */
  private resolveNotificationsService(): NotificationsService | null {
    try {
      return this.moduleRef?.get(NotificationsService, { strict: false }) ?? null;
    } catch {
      return null;
    }
  }

  /**
   * Aviso de inicio de sesión al estilo Instagram/Facebook: qué equipo, qué sistema y cuándo.
   * «Iniciaste sesión desde iPhone 16 Pro Max (iOS 18.1) · app NEXARA — hoy a las 10:31 p. m.»
   */
  private async createLoginNotification(userId: number, device: string, at: Date = new Date()) {
    const cuando = fechaAviso(at);
    const baseData = {
      userId,
      category: 'security',
      title: `Nuevo inicio de sesión en ${device.split(' · ')[0].replace(/ \(.*\)$/, '')}`,
      message: `Iniciaste sesión desde ${device} el ${cuando}. Si no fuiste tú, cambia tu contraseña y avisa a administración.`,
      entityType: 'auth',
      priority: 'normal' as const,
    };

    // Con push (NotificationsService); si no se puede resolver, queda solo en la campana como antes.
    const notifications = this.resolveNotificationsService();
    if (notifications) {
      try {
        await notifications.createNotification({
          ...baseData,
          type: NotificationType.ATTENDANCE_CHECKIN,
          relatedUrl: '/erp/my-profile',
          dedupeSeconds: 0,
        });
        return;
      } catch (error) {
        this.logger.debug(error instanceof Error ? error.message : String(error));
      }
    }

    try {
      await this.prisma.notification.create({
        data: {
          ...baseData,
          type: NotificationType.ATTENDANCE_CHECKIN,
        },
      });
      return;
    } catch (error) {
      // Fallback para entornos donde el enum de NotificationType no está migrado.
      this.logger.warn(
        `Fallo ATTENDANCE_CHECKIN para login userId=${userId}. Reintentando con tipo legacy.`,
      );
      this.logger.debug(error instanceof Error ? error.message : String(error));
    }

    try {
      await this.prisma.notification.create({
        data: {
          ...baseData,
          type: NotificationType.QUOTE_EXPIRING,
        },
      });
    } catch (fallbackError) {
      this.logger.warn(
        `No se pudo crear notificación de login para userId=${userId} ni con fallback. Continuando login.`,
      );
      this.logger.debug(fallbackError instanceof Error ? fallbackError.message : String(fallbackError));
    }
  }

  async validateUser(email: string, password: string) {
    const normalizedEmail = email.trim();
    const user = await this.prisma.user.findFirst({
      where: {
        email: {
          equals: normalizedEmail,
          mode: 'insensitive',
        },
      },
      include: { role: true, department: true },
    });
    if (!user) {
      throw new UnauthorizedException('Credenciales inválidas');
    }
    if (user.isActive === false) {
      throw new UnauthorizedException('Usuario inactivo');
    }
    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      const mins = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60_000);
      throw new UnauthorizedException(`Cuenta bloqueada temporalmente: reintenta en ${mins} min.`);
    }
    const isPasswordMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordMatch) {
      // Tras un bloqueo ya vencido se empieza de cero (antes el primer error volvía a bloquear 15 min).
      const failures = fallosVigentes(user) + 1;
      const lockThreshold = 5;
      const lockMinutes = 15;
      const lockedNow = failures >= lockThreshold;
      const lockedUntil = lockedNow ? new Date(Date.now() + lockMinutes * 60_000) : undefined;
      await this.prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginCount: failures,
          // El bloqueo vencido se borra con sus fallos: si se quedara, el contador volvería a cero en cada error.
          lockedUntil: lockedUntil ?? null,
        },
      });
      if (lockedNow) {
        const memberships = await this.prisma.userCompany.findMany({
          where: { userId: user.id },
          select: { companyId: true },
          take: 20,
        });
        const companyIds: number[] = memberships.map((m) => m.companyId);
        if (!companyIds.length) {
          const primary = await this.prisma.companyProfile.findFirst({
            where: { isPrimary: true },
            select: { id: true },
          });
          if (primary) companyIds.push(primary.id);
        }
        for (const companyId of companyIds) {
          if (this.domainEvents) {
            this.domainEvents.publishEntityLifecycle('updated', {
              entityType: 'USER',
              entityId: user.id,
              companyId,
              payload: {
                alertType: 'locked',
                userId: user.id,
                email: user.email,
                failures,
                lockedUntil: lockedUntil?.toISOString(),
              },
            });
          }
        }
      }
      throw new UnauthorizedException('Credenciales inválidas');
    }
    return user;
  }

  async login(loginDto: LoginDto, req?: any) {
    const userAgent = req?.headers?.['user-agent'] || req?.headers?.['User-Agent'];
    const ipAddress = String(req?.headers?.['x-forwarded-for'] || req?.ip || '')
      .split(',')[0]
      ?.trim();
    let user;
    try {
      user = await this.validateUser(loginDto.email, loginDto.password);
    } catch (err) {
      try {
        await this.prisma.auditLog.create({
          data: {
            entityType: 'Auth',
            entityId: 0,
            action: 'LOGIN_FAILED',
            changes: { email: String(loginDto.email || '').trim().toLowerCase() },
            ipAddress: ipAddress || null,
            userAgent: userAgent ? String(userAgent).slice(0, 500) : null,
          },
        });
      } catch {
        // no bloquear
      }
      throw err;
    }

    const isSuperAdmin = this.isSuperAdmin(user.email);
    const permissions = this.resolveUserPermissions(user, isSuperAdmin);

    if (loginDto.panel === 'ventas' && !isSuperAdmin && !permissions.includes(PERMISSIONS.PANEL_VENTAS)) {
      throw new UnauthorizedException('Tu usuario no tiene acceso al panel de ventas');
    }

    if (user.mfaEnabled && user.mfaSecret) {
      const { verifyTotp } = await import('../users/mfa.util.js');
      if (!loginDto.mfaCode) {
        throw new UnauthorizedException({
          statusCode: 401,
          message: 'MFA_REQUIRED',
          error: 'Se requiere código MFA',
        });
      }
      if (!verifyTotp(user.mfaSecret, loginDto.mfaCode)) {
        // Cuenta como intento fallido: sin esto, con la contraseña en la mano se podía probar
        // códigos sin límite (solo el límite por IP).
        const fallos = fallosVigentes(user) + 1;
        await this.prisma.user.update({
          where: { id: user.id },
          data: {
            failedLoginCount: fallos,
            lockedUntil: fallos >= 5 ? new Date(Date.now() + 15 * 60_000) : null,
          },
        });
        throw new UnauthorizedException('Código MFA inválido');
      }
    }

    return this.issueSession(user, req, {
      authMethod: 'password',
      remember: loginDto.rememberMe === true,
    });
  }

  /** Login vía OIDC (SSO). El IdP ya autenticó; no exige MFA local. */
  /**
   * «Cerrar sesión» revoca la sesión del token en el servidor (antes solo se borraba la cookie y el
   * JWT seguía sirviendo hasta vencer). Solo esa sesión: las de otras pestañas o equipos siguen.
   */
  async revocarSesionDeToken(token: string | null): Promise<void> {
    if (!token) return;
    let claims: { sub?: number; jti?: string } | null = null;
    try {
      claims = this.jwtService.verify(token, { ignoreExpiration: true });
    } catch {
      return;
    }
    if (!claims?.jti || !claims.sub) return;
    await this.prisma.userSession
      .updateMany({
        where: { jti: claims.jti, userId: Number(claims.sub), revokedAt: null },
        data: { revokedAt: new Date(), revokeReason: 'logout' },
      })
      .catch(() => undefined);
  }

  async loginWithOidcUser(user: any, req?: any, remember = false) {
    return this.issueSession(user, req, { authMethod: 'oidc', remember });
  }

  private async issueSession(
    user: any,
    req: any,
    opts: { authMethod: string; remember?: boolean },
  ) {
    const userAgent = req?.headers?.['user-agent'] || req?.headers?.['User-Agent'];
    const ipAddress = String(req?.headers?.['x-forwarded-for'] || req?.ip || '')
      .split(',')[0]
      ?.trim();
    const device = detectDeviceDetails(userAgent, req?.headers);
    const detectedDevice = (device.label || device.summary || 'Este dispositivo').slice(0, 255);
    const isSuperAdmin = this.isSuperAdmin(user.email);
    const permissions = this.resolveUserPermissions(user, isSuperAdmin);

    const { randomUUID } = await import('node:crypto');
    const jti = randomUUID().replace(/-/g, '');
    // "Recordarme": sesión larga; sin marcar se conserva JWT_EXPIRES_IN.
    const remember = opts.remember === true;
    const expiresInRaw = remember ? rememberExpiresIn() : process.env.JWT_EXPIRES_IN || '4h';
    const expiresMs = this.parseExpiresToMs(expiresInRaw);
    const expiresAt = new Date(Date.now() + expiresMs);

    const payload = {
      sub: user.id,
      roleId: user.roleId,
      roleKey: this.resolveEffectiveRoleKey(user) ?? user.roleKey ?? null,
      orgRoleKey: user.role?.orgRoleKey ?? null,
      departmentId: user.departmentId,
      permissions,
      isSuperAdmin,
      isPlatformOwner: this.isPlatformOwner(user.email),
      jti,
      ...(remember ? { rem: true } : {}),
    };

    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        lastLoginAt: new Date(),
        lastLoginIp: ipAddress ? String(ipAddress).slice(0, 45) : null,
        lastLoginDevice: detectedDevice,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });

    try {
      await this.prisma.userSession.create({
        data: {
          userId: user.id,
          jti,
          device: detectedDevice,
          ipAddress: ipAddress ? String(ipAddress).slice(0, 45) : null,
          userAgent: userAgent ? String(userAgent).slice(0, 500) : null,
          expiresAt,
        },
      });
    } catch (sessionErr) {
      this.logger.warn(`No se pudo registrar UserSession para userId=${user.id}`);
      this.logger.debug(sessionErr instanceof Error ? sessionErr.message : String(sessionErr));
    }

    await this.createLoginNotification(user.id, device.friendly || detectedDevice);

    try {
      await this.prisma.auditLog.create({
        data: {
          entityType: 'Auth',
          entityId: user.id,
          action: 'LOGIN_SUCCESS',
          source: opts.authMethod === 'oidc' ? 'oidc' : 'http',
          changes: {
            email: user.email,
            roleKey: payload.roleKey,
            device: detectedDevice,
            jti,
            authMethod: opts.authMethod,
          },
          userId: user.id,
          ipAddress: ipAddress || null,
          userAgent: userAgent ? String(userAgent).slice(0, 500) : null,
        },
      });
    } catch {
      // no bloquear login
    }

    const firstName = String(user.nombre || '')
      .trim()
      .split(/\s+/)[0] || 'equipo';

    return {
      access_token: this.jwtService.sign(payload, { expiresIn: expiresInRaw as any }),
      // Caducidad explícita: el cliente ya no puede leer el JWT para deducirla
      // cuando la sesión viaja en una cookie HttpOnly.
      expiresAt: expiresAt.toISOString(),
      rememberMe: remember,
      loginDevice: detectedDevice,
      loginGreeting: `Hola, ${firstName}`,
      loginDeviceLabel: detectedDevice,
      user: this.mapSessionUser(user, permissions, isSuperAdmin, detectedDevice),
    };
  }

  /** Parsea JWT_EXPIRES_IN estilo "4h" / "30m" / "7d" a milisegundos. */
  private parseExpiresToMs(raw: string): number {
    const m = String(raw).trim().match(/^(\d+)([smhd])$/i);
    if (!m) return 4 * 60 * 60 * 1000;
    const n = Number(m[1]);
    const unit = m[2].toLowerCase();
    if (unit === 's') return n * 1000;
    if (unit === 'm') return n * 60_000;
    if (unit === 'h') return n * 3_600_000;
    return n * 86_400_000;
  }


  /**
   * Sliding session: re-emite JWT y empuja expiresAt (+JWT_EXPIRES_IN),
   * con tope absoluto de 7 días desde createdAt de la UserSession.
   */
  async extendSession(userId: number, jti: string | undefined, _req?: any, rememberFlag?: boolean) {
    const remember = rememberFlag === true;
    if (!jti) {
      throw new UnauthorizedException('Sesión sin jti; vuelve a iniciar sesión.');
    }
    await this.assertSessionActive(jti, userId);

    const session = await this.prisma.userSession.findUnique({ where: { jti } });
    if (!session || session.userId !== userId) {
      throw new UnauthorizedException('Sesión inválida');
    }

    // Con "Recordarme" el tope absoluto es la duración larga (30d por defecto).
    const ABSOLUTE_MAX_MS = remember
      ? Math.max(rememberMaxMs(), 7 * 24 * 60 * 60 * 1000)
      : 7 * 24 * 60 * 60 * 1000;
    const createdMs = session.createdAt.getTime();
    if (Date.now() - createdMs >= ABSOLUTE_MAX_MS) {
      throw new UnauthorizedException(
        remember
          ? 'Sesión máxima alcanzada. Vuelve a iniciar sesión.'
          : 'Sesión máxima alcanzada (7 días). Vuelve a iniciar sesión.',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, department: true },
    });
    if (!user || user.isActive === false) {
      throw new UnauthorizedException('Usuario inactivo o inexistente');
    }

    const isSuperAdmin = this.isSuperAdmin(user.email);
    const permissions = this.resolveUserPermissions(user, isSuperAdmin);
    const expiresInRaw = remember ? rememberExpiresIn() : process.env.JWT_EXPIRES_IN || '4h';
    const expiresMs = this.parseExpiresToMs(expiresInRaw);
    let expiresAt = new Date(Date.now() + expiresMs);
    const absoluteCap = new Date(createdMs + ABSOLUTE_MAX_MS);
    if (expiresAt.getTime() > absoluteCap.getTime()) {
      expiresAt = absoluteCap;
    }

    await this.prisma.userSession.update({
      where: { jti },
      data: { expiresAt, lastSeenAt: new Date() },
    });

    const payload = {
      sub: user.id,
      roleId: user.roleId,
      roleKey: this.resolveEffectiveRoleKey(user) ?? user.roleKey ?? null,
      orgRoleKey: user.role?.orgRoleKey ?? null,
      departmentId: user.departmentId,
      permissions,
      isSuperAdmin,
      isPlatformOwner: this.isPlatformOwner(user.email),
      jti,
      ...(remember ? { rem: true } : {}),
    };

    return {
      access_token: this.jwtService.sign(payload, { expiresIn: expiresInRaw as any }),
      expiresAt: expiresAt.toISOString(),
      rememberMe: remember,
    };
  }

  /**
   * Renovación de las apps móviles (`POST auth/session/refresh`). Acepta el JWT aunque ya
   * haya vencido —la firma sí se valida— y lo renueva mientras la sesión no esté revocada, el
   * usuario siga activo y la sesión se haya usado en los últimos 30 días. Sin tope absoluto:
   * en el teléfono la sesión dura hasta que la persona la cierra o un administrador la revoca.
   */
  async refreshSession(token: string | null | undefined) {
    if (!token) {
      throw new UnauthorizedException('Sin sesión');
    }
    let claims: { sub?: number; jti?: string; isClient?: boolean; isBranchUser?: boolean; rem?: boolean };
    try {
      claims = this.jwtService.verify(token, { ignoreExpiration: true });
    } catch {
      throw new UnauthorizedException('Token inválido');
    }
    if (!claims?.sub || !claims.jti || claims.isClient || claims.isBranchUser) {
      throw new UnauthorizedException('Token inválido');
    }
    const userId = Number(claims.sub);
    const jti = String(claims.jti);

    const session = await this.prisma.userSession.findUnique({ where: { jti } });
    if (!session || session.userId !== userId) {
      throw new UnauthorizedException('Sesión inválida');
    }
    if (session.revokedAt) {
      throw new UnauthorizedException('Sesión revocada. Vuelve a iniciar sesión.');
    }
    const lastUseMs = Math.max(session.lastSeenAt.getTime(), session.createdAt.getTime());
    if (Date.now() - lastUseMs > MOBILE_SESSION_IDLE_MS) {
      throw new UnauthorizedException('Sesión sin uso por más de 30 días. Vuelve a iniciar sesión.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, department: true },
    });
    if (!user || user.isActive === false) {
      throw new UnauthorizedException('Usuario inactivo o inexistente');
    }

    const isSuperAdmin = this.isSuperAdmin(user.email);
    const permissions = this.resolveUserPermissions(user, isSuperAdmin);
    const remember = claims.rem === true;
    const expiresInRaw = remember ? rememberExpiresIn() : process.env.JWT_EXPIRES_IN || '4h';
    const expiresAt = new Date(Date.now() + this.parseExpiresToMs(expiresInRaw));

    await this.prisma.userSession.update({
      where: { jti },
      data: { expiresAt, lastSeenAt: new Date() },
    });

    const payload = {
      sub: user.id,
      roleId: user.roleId,
      roleKey: this.resolveEffectiveRoleKey(user) ?? user.roleKey ?? null,
      orgRoleKey: user.role?.orgRoleKey ?? null,
      departmentId: user.departmentId,
      permissions,
      isSuperAdmin,
      isPlatformOwner: this.isPlatformOwner(user.email),
      jti,
      ...(remember ? { rem: true } : {}),
    };

    return {
      access_token: this.jwtService.sign(payload, { expiresIn: expiresInRaw as any }),
      expiresAt: expiresAt.toISOString(),
      rememberMe: remember,
    };
  }

  async assertSessionActive(jti: string | undefined, userId: number): Promise<void> {
    // Tokens legacy sin jti siguen válidos hasta expirar (compat).
    if (!jti) return;
    const session = await this.prisma.userSession.findUnique({ where: { jti } });
    if (!session || session.userId !== userId) {
      throw new UnauthorizedException('Sesión inválida');
    }
    if (session.revokedAt) {
      throw new UnauthorizedException('Sesión revocada. Vuelve a iniciar sesión.');
    }
    if (session.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException('Sesión expirada');
    }
    // Touch lastSeen (fire-and-forget), como mucho cada 5 min: antes era una escritura por cada petición.
    if (debeTocarLastSeen(session.lastSeenAt)) {
      void this.prisma.userSession
        .update({ where: { id: session.id }, data: { lastSeenAt: new Date() } })
        .catch(() => undefined);
    }
  }

  async getProfile(userId: number) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true, department: true },
    });

    if (!user) {
      throw new UnauthorizedException('Usuario inactivo o inexistente');
    }

    if (user.isActive === false) {
      throw new UnauthorizedException('Usuario inactivo');
    }

    const isSuperAdmin = this.isSuperAdmin(user.email);
    const permissions = this.resolveUserPermissions(user, isSuperAdmin);
    return this.mapSessionUser(user, permissions, isSuperAdmin);
  }
}

/** «Visto por última vez» se guarda como mucho cada 5 min (Programa Velocidad, 18-11-2026). */
export const LAST_SEEN_CADA_MS = 5 * 60_000;
export function debeTocarLastSeen(lastSeenAt: Date | null | undefined, ahora = Date.now()): boolean {
  return !lastSeenAt || ahora - new Date(lastSeenAt).getTime() >= LAST_SEEN_CADA_MS;
}
