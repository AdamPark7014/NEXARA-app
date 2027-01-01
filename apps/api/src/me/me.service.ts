import { Injectable, Optional } from '@nestjs/common';
import { reglasDeVentasPara } from '../crm/crm-reglas.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import { AuthService } from '../auth/auth.service.js';
import {
  ALMACEN_POR_CORREO_URL_RULES,
  MESA_CONTABLE_POR_CORREO_URL_RULES,
  listAllowedUrls,
  type UrlRule,
} from '../common/rbac/url-matrix.js';
import { canManageAlmacen } from '../warehouse/almacen-access.js';
import { canUsarMesaContable } from '../accounting/mesa-contable/mesa-por-correo.js';
import { ALL_ROLES, type RoleKey } from '../common/rbac/roles.v2.js';
import { abreSupervision, supervisa } from '../supervision/supervision-helpers.js';
import { sinActividades } from '../common/platform-accounts.js';
import { recortarExternas } from './navegacion-externas.js';
import { deriveModuleKeysFromPaths } from './navigation-module-map.js';
import { applyModuleAccessOverrides, parseModuleAccess } from './module-access-merge.js';
import { ModulePolicyService } from '../common/tenant/module-policy.service.js';
import { aplicarPoliticaANavegacion } from '../common/tenant/module-policy.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { TeamBoardService } from './team-board.service.js';
import { puedeDisenarCctvSegunGente } from '../cctv-disenos/acceso-cctv.js';
import { clavesDePartes } from '../common/rbac/partes-del-perfil.js';
import { sinLectura } from './lectura-por-modulo.js';
import { esDeTodaLaEmpresa } from './equipo-alcance.js';
import { alcanceDeReportes } from '../exports/reportes/alcance.js';
import { reportesPara } from '../exports/reportes/catalogo.js';

/** Diseñador de videovigilancia: la matriz se lo abre a soporte, RH, contabilidad y diseño, pero solo entra quien lleva gente. */
const MODULO_CCTV = 'erp-videovigilancia';

const lista = (v: unknown): string[] => (Array.isArray(v) ? v : []);

/** Prefijo de panel web → PanelId móvil / hub. */
const PANEL_PREFIXES: Array<{ prefix: string; panel: string }> = [
  { prefix: '/erp', panel: 'erp' },
  { prefix: '/crm', panel: 'crm' },
  { prefix: '/ops', panel: 'ops' },
  { prefix: '/studio', panel: 'studio' },
  { prefix: '/integra', panel: 'integra' },
  { prefix: '/tickets', panel: 'portal' },
  { prefix: '/lab', panel: 'lab' },
];

@Injectable()
export class MeService {
  constructor(
    private readonly auth: AuthService,
    private readonly policy: ModulePolicyService,
    private readonly prisma: PrismaService,
    private readonly teamBoard: TeamBoardService,
    @Optional() private readonly parametros?: ParametrosService,
  ) {}

  async navigation(userId: number, companyId?: number | null) {
    const profile = await this.auth.getProfile(userId);
    const roleKeyRaw = profile?.roleKey as string | null | undefined;
    const roleKey: RoleKey | null =
      roleKeyRaw && (ALL_ROLES as string[]).includes(roleKeyRaw)
        ? (roleKeyRaw as RoleKey)
        : null;

    // Almacén (Iván) y Mesa contable (Contadora General) concedidos por persona: también le abren el
    // módulo en el menú de la web y las apps.
    const rules: UrlRule[] = roleKey
      ? [
          ...listAllowedUrls(roleKey),
          ...(canManageAlmacen(profile?.email) ? ALMACEN_POR_CORREO_URL_RULES : []),
          ...(canUsarMesaContable(profile?.email) ? MESA_CONTABLE_POR_CORREO_URL_RULES : []),
          // Ventas por el acceso «También vende» (9.1): le abre el módulo sin cambiarle el puesto.
          ...reglasDeVentasPara({
            id: userId,
            roleKey: roleKeyRaw ?? null,
            isSuperAdmin: roleKey === 'super_admin',
            accesos: Array.isArray((profile as any)?.accesos) ? (profile as any).accesos : [],
          }),
        ]
      : [];
    const paths = rules.map((r) => r.path);
    const panels = this.derivePanels(paths);
    const derived = deriveModuleKeysFromPaths(paths);
    const moduleAccess = parseModuleAccess((profile as any)?.moduleAccess);
    // Política por empresa: quita los módulos que esta empresa reservó a otros roles. Los comodines
    // de panel (`/erp/**`) los abrirían todos, por eso se resta aquí y no en las rutas.
    const ocultos = await this.policy.ocultosPara(
      { roleKey: roleKeyRaw ?? null, isSuperAdmin: roleKey === 'super_admin' },
      companyId ?? null,
    );
    const recortada = aplicarPoliticaANavegacion(
      {
        webModuleIds: applyModuleAccessOverrides(derived.webModuleIds, moduleAccess),
        moduleKeys: derived.moduleKeys,
      },
      ocultos,
    );
    // Sin gente a cargo, soporte (Carolina, Alejandro) no ve el diseñador aunque su rol lo abra.
    if (
      (recortada.webModuleIds.includes(MODULO_CCTV) || recortada.moduleKeys.includes(MODULO_CCTV)) &&
      !(await puedeDisenarCctvSegunGente(this.prisma, {
        id: userId,
        roleKey: roleKeyRaw ?? null,
        isSuperAdmin: roleKey === 'super_admin',
        email: profile?.email ?? null,
      }))
    ) {
      recortada.webModuleIds = recortada.webModuleIds.filter((m) => m !== MODULO_CCTV);
      recortada.moduleKeys = recortada.moduleKeys.filter((m) => m !== MODULO_CCTV);
      recortada.hiddenModuleIds = [...new Set([...recortada.hiddenModuleIds, MODULO_CCTV])].sort();
    }
    // Desempeño (`kpis-equipo`): desde el 14-12-2026 lo ve todo el personal (ranking de su rango); ya no se
    // recorta a quien solo se ve a sí mismo.
    let soloMiPlan = false;
    // Supervisión y Reportes dependen de la persona y no del rol: quien tiene gente, quien lleva un proyecto…
    if (companyId && (recortada.webModuleIds.includes('supervision') || recortada.webModuleIds.includes('exports'))) {
      const suyo = { isActive: true, companyMemberships: { some: { companyId } } };
      const [gente, proyecto] = await Promise.all([
        this.prisma.user.findFirst({ where: { managerId: userId, ...suyo }, select: { id: true } }),
        this.prisma.operationalProject.findFirst({
          where: { companyId, responsableId: userId, deletedAt: null, status: { in: ['ACTIVE', 'PLANNED', 'ON_HOLD'] } },
          select: { id: true },
        }),
      ]);
      const viewer = { id: userId, email: profile?.email ?? null, roleKey: roleKeyRaw ?? null, isSuperAdmin: roleKey === 'super_admin' };
      const fuera = new Set<string>();
      if (!abreSupervision(viewer, { tieneGente: Boolean(gente), llevaProyecto: Boolean(proyecto) })) fuera.add('supervision');
      soloMiPlan = !supervisa(viewer, Boolean(gente));
      const reporta = alcanceDeReportes(
        { ...viewer, puesto: null, accesos: lista((profile as any)?.accesos), permissions: lista((profile as any)?.permissions) },
        { tieneEquipo: Boolean(gente) || esDeTodaLaEmpresa(viewer), llevaProyectos: Boolean(proyecto) },
      );
      if (!reportesPara(reporta).length) fuera.add('exports');
      if (fuera.size) {
        recortada.webModuleIds = recortada.webModuleIds.filter((m) => !fuera.has(m));
        recortada.moduleKeys = recortada.moduleKeys.filter((m) => !fuera.has(m));
        recortada.hiddenModuleIds = [...new Set([...recortada.hiddenModuleIds, ...fuera])];
      }
    }
    // Tere / dirección: supervisan sin «Mis actividades».
    if (sinActividades({ email: profile?.email, roleKey: roleKeyRaw })) {
      const quitar = new Set(['mis-actividades', 'my-activities']);
      recortada.webModuleIds = recortada.webModuleIds.filter((m) => !quitar.has(m));
      recortada.moduleKeys = recortada.moduleKeys.filter((m) => !quitar.has(m));
      recortada.hiddenModuleIds = [...new Set([...recortada.hiddenModuleIds, ...quitar])].sort();
    }
    // Externas (Tere, Liz): sin comida propia; Liz tampoco ve Asistencias (17-12-2026).
    Object.assign(recortada, recortarExternas(recortada, { email: profile?.email, roleKey: roleKeyRaw }));
    // Solo lo que puede leer: un módulo cuya lista respondería 403 no sale en el menú (07-12, Luis y Gastos).
    {
      const puesto = await this.prisma.user
        .findUnique({ where: { id: userId }, select: { puesto: true } })
        .then((u) => u?.puesto ?? null)
        .catch(() => null);
      const sin = sinLectura({
        roleKey,
        permisos: Array.isArray((profile as any)?.permissions) ? (profile as any).permissions : [],
        isSuperAdmin: roleKey === 'super_admin' || Boolean((profile as any)?.isSuperAdmin),
        email: profile?.email ?? null,
        puesto,
      });
      if (sin.web.length || sin.app.length || sin.secciones.length) {
        const fueraWeb = new Set(sin.web);
        const fueraApp = new Set(sin.app);
        recortada.webModuleIds = recortada.webModuleIds.filter((m) => !fueraWeb.has(m));
        recortada.moduleKeys = recortada.moduleKeys.filter((m) => !fueraApp.has(m));
        recortada.hiddenModuleIds = [...new Set([...recortada.hiddenModuleIds, ...sin.web, ...sin.secciones])].sort();
      }
    }
    // Lo que se le quitó a esta persona de su perfil (25-12-2026). Sin atrapar el error: si no se pudo leer, es mejor
    // que el menú falle a que enseñe algo que dirección o RH le quitó.
    const fila = await this.prisma.user.findUnique({ where: { id: userId }, select: { partesOcultas: true } });
    const quitadas = roleKey === 'super_admin' ? { web: [], app: [] } : clavesDePartes(fila?.partesOcultas ?? []);
    if (quitadas.web.length) {
      const web = new Set(quitadas.web);
      const app = new Set(quitadas.app);
      recortada.webModuleIds = recortada.webModuleIds.filter((m) => !web.has(m));
      recortada.moduleKeys = recortada.moduleKeys.filter((m) => !app.has(m));
      recortada.hiddenModuleIds = [...new Set([...recortada.hiddenModuleIds, ...quitadas.web])].sort();
    }
    const webModuleIds = recortada.webModuleIds;
    const moduleKeys = recortada.moduleKeys;
    const porEstrenar = (await this.modulosPorEstrenar(companyId ?? null)).filter((m) => webModuleIds.includes(m));

    return {
      roleKey: roleKeyRaw ?? null,
      orgRoleKey: profile?.orgRoleKey ?? null,
      moduleAccess,
      panels,
      paths,
      /** Claves Android ModuleCatalog — fuente para menú nativo. */
      moduleKeys,
      /** ModuleId web access-matrix — fuente para AppShell / CommandPalette. */
      webModuleIds,
      /**
       * Módulos que la empresa le esconde a este rol aunque una ruta comodín los abra. La web los
       * descarta después del filtro por rutas; las apps ya los reciben recortados de `moduleKeys`.
       */
      hiddenModuleIds: recortada.hiddenModuleIds,
      /** Lo que se le quitó a esta persona, con las claves de las apps: hay módulos que ellas enseñan por puesto. */
      modulosQuitados: quitadas.app,
      /** No supervisa a nadie: el módulo de Supervisión se llama «Mi plan». Solo cambia el nombre, no el permiso. */
      soloMiPlan,
      porEstrenar,
      /**
       * Parámetros de la empresa que web y apps usan sin red (radio de la zona, tamaño de foto,
       * hora de entrada…). Las versiones viejas lo ignoran y siguen con sus valores fijos.
       */
      parametros: this.parametros ? await this.parametros.publicos(companyId ?? null).catch(() => ({})) : {},
      rules: rules.map((r) => ({
        path: r.path,
        methods: r.methods ?? null,
        scope: r.scope ?? null,
      })),
    };
  }

  /**
   * Módulos que la empresa no ha estrenado: ni un registro. El menú los deja al final, plegados, para que
   * no estorben y sigan a la mano el día que alguien los use (Adam, 15-11).
   */
  private async modulosPorEstrenar(companyId: number | null): Promise<string[]> {
    if (!companyId) return [];
    try {
      const donde = { companyId };
      const [stock, movimientos, documentos, requisiciones, ordenes] = await Promise.all([
        this.prisma.stockLevel.count({ where: donde }),
        this.prisma.stockMovement.count({ where: donde }),
        this.prisma.managedDocument.count({ where: donde }),
        this.prisma.purchaseRequisition.count({ where: donde }),
        this.prisma.purchaseOrder.count({ where: donde }),
      ]);
      const ids: string[] = [];
      if (stock + movimientos === 0) ids.push('erp-almacen', 'warehouse');
      if (documentos === 0) ids.push('documents');
      if (requisiciones + ordenes === 0) ids.push('procurement');
      return ids;
    } catch {
      return [];
    }
  }

  private derivePanels(paths: string[]): string[] {
    const set = new Set<string>();
    for (const path of paths) {
      for (const { prefix, panel } of PANEL_PREFIXES) {
        if (
          path === prefix ||
          path.startsWith(`${prefix}/`) ||
          path.startsWith(`${prefix}/**`) ||
          path.startsWith(prefix)
        ) {
          set.add(panel);
        }
      }
      if (path.startsWith('/api/integra')) set.add('integra');
      if (
        path.startsWith('/api/chat') ||
        path.startsWith('/api/viatic') ||
        path.startsWith('/api/attendance') ||
        path.startsWith('/api/documents') ||
        path.startsWith('/api/accounting')
      ) {
        set.add('erp');
      }
      if (
        path.startsWith('/api/activities') ||
        path.startsWith('/api/evidences') ||
        path.startsWith('/api/gps') ||
        path.startsWith('/api/vehicles')
      ) {
        set.add('ops');
      }
      if (
        path.startsWith('/api/cotizaciones') ||
        path.startsWith('/api/ventas') ||
        path.startsWith('/api/clients')
      ) {
        set.add('crm');
      }
    }
    return [...set].sort();
  }
}
