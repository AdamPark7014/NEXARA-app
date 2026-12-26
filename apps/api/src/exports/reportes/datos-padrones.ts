/**
 * Los dos padrones de Reportes: clientes y prospectos, y usuarios. Salen como están hoy, sin periodo.
 */
import type { PrismaService } from '../../prisma/prisma.service.js';
import { companyWhere } from '../../common/tenant/tenant-scope.js';
import { ROLE_LABELS, type RoleKey } from '../../common/rbac/roles.v2.js';
import { ETIQUETA_ESTATUS_LEAD, ETIQUETA_ETAPA_OPORTUNIDAD, etiquetaDe } from '../../common/excel/etiquetas.js';
import { ETIQUETA_ORIGEN } from '../../crm/crm-reglas.js';
import { cargarSituaciones } from '../../projects/cliente-de-proyecto-situacion.js';
import type { ColumnaReporte } from '../../common/excel/reporte-excel.js';
import { TOPE_FILAS, num, type ReporteArmado } from './armado.js';

const COMO_ESTA: Record<string, string> = { ACTUAL: 'Actual', PROGRAMADO: 'Programado', ANTERIOR: 'Anterior' };

export type AlcanceClientes = {
  companyId: number;
  userId: number;
  /** Entra a Servicios: ve a los clientes de servicio. */
  servicios: boolean;
  /** Entra a Ventas: ve prospectos y oportunidades. */
  vende: boolean;
  /** Ve las ventas de todos; los demás, lo suyo y lo que nadie ha tomado. */
  todasLasVentas: boolean;
};

const CONTACTO: ColumnaReporte<any>[] = [
  { clave: 'contacto', titulo: 'Contacto', ancho: 26 },
  { clave: 'correo', titulo: 'Correo', ancho: 30 },
  { clave: 'telefono', titulo: 'Teléfono', ancho: 17 },
];

export async function armarClientes(prisma: PrismaService, a: AlcanceClientes, dia: string): Promise<ReporteArmado> {
  const deEmpresa = companyWhere(a.companyId);
  const suyas = a.todasLasVentas ? {} : { OR: [{ ownerId: a.userId }, { ownerId: null }] };
  const [situaciones, finales, deServicio, prospectos, oportunidades] = await Promise.all([
    cargarSituaciones(prisma, a.companyId),
    prisma.clienteFinal.findMany({
      where: { ...deEmpresa },
      orderBy: { nombre: 'asc' },
      take: TOPE_FILAS,
      select: { nombre: true, contacto: true, correo: true, telefono: true, rfc: true, notas: true, archivadoAt: true, createdAt: true, _count: { select: { cotizaciones: { where: { deletedAt: null } }, actividades: { where: { deletedAt: null } } } } },
    }),
    a.servicios
      ? prisma.servicioCliente.findMany({
          where: { ...deEmpresa },
          orderBy: { nombre: 'asc' },
          take: TOPE_FILAS,
          select: { nombre: true, razonSocial: true, rfc: true, contactoNombre: true, contactoCorreo: true, contactoTelefono: true, archivadoEn: true, createdAt: true, _count: { select: { sucursales: true, tickets: true } } },
        })
      : Promise.resolve([]),
    a.vende
      ? prisma.salesLead.findMany({
          where: { AND: [{ ...deEmpresa }, suyas] },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: TOPE_FILAS,
          select: { name: true, company: true, email: true, phone: true, source: true, status: true, notes: true, createdAt: true, updatedAt: true, owner: { select: { nombre: true } } },
        })
      : Promise.resolve([]),
    a.vende
      ? prisma.salesOpportunity.findMany({
          where: { AND: [{ ...deEmpresa }, suyas] },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: TOPE_FILAS,
          select: { title: true, stage: true, value: true, probability: true, expectedCloseDate: true, closedAt: true, createdAt: true, client: { select: { name: true } }, lead: { select: { name: true, company: true } }, owner: { select: { nombre: true } } },
        })
      : Promise.resolve([]),
  ]);
  const deProyecto = situaciones.length
    ? await prisma.salesClient.findMany({
        where: { ...deEmpresa, id: { in: situaciones.map((s) => s.salesClientId) } },
        orderBy: { name: 'asc' },
        select: {
          id: true,
          name: true,
          legalName: true,
          taxId: true,
          billingEmail: true,
          billingPhone: true,
          createdAt: true,
          serviceClient: { select: { contactName: true, contactEmail: true, contactPhone: true, _count: { select: { operationalProjects: { where: { deletedAt: null } } } } } },
        },
      })
    : [];
  const situacion = new Map(situaciones.map((s) => [s.salesClientId, s]));
  const hojas: ReporteArmado['hojas'] = [
    {
      hoja: 'De proyecto',
      titulo: 'Clientes de proyecto',
      subtitulo: dia,
      filas: deProyecto.map((c) => ({
        nombre: c.name,
        razon: c.legalName ?? '',
        rfc: c.taxId ?? '',
        situacion: COMO_ESTA[situacion.get(c.id)?.grupo ?? ''] ?? '',
        motivo: situacion.get(c.id)?.texto ?? '',
        proyectos: c.serviceClient?._count.operationalProjects ?? 0,
        contacto: c.serviceClient?.contactName ?? '',
        correo: c.serviceClient?.contactEmail ?? c.billingEmail ?? '',
        telefono: c.serviceClient?.contactPhone ?? c.billingPhone ?? '',
        alta: c.createdAt,
      })),
      columnas: [
        { clave: 'nombre', titulo: 'Cliente', ancho: 32 },
        { clave: 'razon', titulo: 'Razón social', ancho: 34 },
        { clave: 'rfc', titulo: 'RFC', ancho: 15 },
        { clave: 'situacion', titulo: 'Cómo está', ancho: 13 },
        { clave: 'motivo', titulo: 'Por qué', ancho: 34 },
        { clave: 'proyectos', titulo: 'Proyectos', tipo: 'entero', total: 'suma', ancho: 11 },
        ...CONTACTO,
        { clave: 'alta', titulo: 'Desde', tipo: 'fecha' },
      ],
    },
    {
      hoja: 'Finales',
      titulo: 'Clientes finales',
      subtitulo: dia,
      filas: finales.map((c) => ({ ...c, situacion: c.archivadoAt ? 'Archivado' : 'Actual', cotizaciones: c._count.cotizaciones, actividades: c._count.actividades })),
      columnas: [
        { clave: 'nombre', titulo: 'Cliente', ancho: 32 },
        { clave: 'rfc', titulo: 'RFC', ancho: 15 },
        { clave: 'situacion', titulo: 'Cómo está', ancho: 13 },
        { clave: 'cotizaciones', titulo: 'Cotizaciones', tipo: 'entero', total: 'suma', ancho: 13 },
        { clave: 'actividades', titulo: 'Actividades', tipo: 'entero', total: 'suma', ancho: 12 },
        ...CONTACTO,
        { clave: 'notas', titulo: 'Notas', ancho: 36 },
        { clave: 'createdAt', titulo: 'Desde', tipo: 'fecha' },
      ],
    },
  ];
  if (a.servicios) {
    hojas.splice(1, 0, {
      hoja: 'De servicio',
      titulo: 'Clientes de servicio',
      subtitulo: dia,
      filas: deServicio.map((c) => ({
        nombre: c.nombre,
        razon: c.razonSocial ?? '',
        rfc: c.rfc ?? '',
        situacion: c.archivadoEn ? 'Anterior' : 'Actual',
        sucursales: c._count.sucursales,
        tickets: c._count.tickets,
        contacto: c.contactoNombre ?? '',
        correo: c.contactoCorreo ?? '',
        telefono: c.contactoTelefono ?? '',
        alta: c.createdAt,
      })),
      columnas: [
        { clave: 'nombre', titulo: 'Cliente', ancho: 32 },
        { clave: 'razon', titulo: 'Razón social', ancho: 34 },
        { clave: 'rfc', titulo: 'RFC', ancho: 15 },
        { clave: 'situacion', titulo: 'Cómo está', ancho: 13 },
        { clave: 'sucursales', titulo: 'Sucursales', tipo: 'entero', total: 'suma', ancho: 11 },
        { clave: 'tickets', titulo: 'Tickets', tipo: 'entero', total: 'suma', ancho: 10 },
        ...CONTACTO,
        { clave: 'alta', titulo: 'Desde', tipo: 'fecha' },
      ],
    });
  }
  if (a.vende) {
    hojas.push(
      {
        hoja: 'Prospectos',
        titulo: 'Prospectos',
        subtitulo: dia,
        filas: prospectos.map((x) => ({
          nombre: x.company || x.name || 'Sin nombre',
          contacto: x.name ?? '',
          correo: x.email ?? '',
          telefono: x.phone ?? '',
          estado: etiquetaDe(ETIQUETA_ESTATUS_LEAD, x.status),
          origen: x.source ? etiquetaDe(ETIQUETA_ORIGEN, x.source) : '',
          loLleva: x.owner?.nombre ?? 'Nadie todavía',
          notas: x.notes ?? '',
          alta: x.createdAt,
          movido: x.updatedAt,
        })),
        columnas: [
          { clave: 'nombre', titulo: 'Prospecto', ancho: 32 },
          ...CONTACTO,
          { clave: 'estado', titulo: 'Cómo va', ancho: 14 },
          { clave: 'origen', titulo: 'De dónde llegó', ancho: 18 },
          { clave: 'loLleva', titulo: 'Lo lleva', ancho: 24 },
          { clave: 'notas', titulo: 'Notas', ancho: 36 },
          { clave: 'alta', titulo: 'Llegó', tipo: 'fecha' },
          { clave: 'movido', titulo: 'Último movimiento', tipo: 'fecha' },
        ],
      },
      {
        hoja: 'Oportunidades',
        titulo: 'Oportunidades',
        subtitulo: dia,
        filas: oportunidades.map((o) => ({
          titulo: o.title,
          cliente: o.client?.name ?? o.lead?.company ?? o.lead?.name ?? '',
          etapa: etiquetaDe(ETIQUETA_ETAPA_OPORTUNIDAD, o.stage),
          valor: num(o.value),
          probabilidad: o.probability,
          laLleva: o.owner?.nombre ?? 'Nadie todavía',
          cierre: o.expectedCloseDate,
          cerrada: o.closedAt,
          alta: o.createdAt,
        })),
        columnas: [
          { clave: 'titulo', titulo: 'Oportunidad', ancho: 36 },
          { clave: 'cliente', titulo: 'Cliente o prospecto', ancho: 30 },
          { clave: 'etapa', titulo: 'Etapa', ancho: 16 },
          { clave: 'valor', titulo: 'Valor', tipo: 'dinero', total: 'suma' },
          { clave: 'probabilidad', titulo: 'Probabilidad', tipo: 'porcentaje', ancho: 12 },
          { clave: 'laLleva', titulo: 'La lleva', ancho: 24 },
          { clave: 'cierre', titulo: 'Se espera cerrar', tipo: 'fecha' },
          { clave: 'cerrada', titulo: 'Se cerró', tipo: 'fecha' },
          { clave: 'alta', titulo: 'Se abrió', tipo: 'fecha' },
        ],
      },
    );
  }
  return {
    filas: hojas.reduce((s, h) => s + h.filas.length, 0),
    notas: a.vende && !a.todasLasVentas ? ['En prospectos y oportunidades salen los tuyos y los que nadie ha tomado.'] : [],
    hojas,
  };
}

// ── Usuarios ──────────────────────────────────────────────────────────────────

export async function armarUsuarios(prisma: PrismaService, companyId: number, dia: string): Promise<ReporteArmado> {
  const usuarios = await prisma.user.findMany({
    where: { companyMemberships: { some: { companyId } } },
    orderBy: [{ isActive: 'desc' }, { nombre: 'asc' }],
    take: TOPE_FILAS,
    select: {
      nombre: true,
      email: true,
      employeeNumber: true,
      puesto: true,
      roleKey: true,
      isActive: true,
      fechaIngreso: true,
      fechaCreacion: true,
      lastLoginAt: true,
      role: { select: { nombre: true } },
      department: { select: { nombre: true } },
      manager: { select: { nombre: true } },
    },
  });
  return {
    filas: usuarios.length,
    hojas: [
      {
        hoja: 'Usuarios',
        titulo: 'Usuarios',
        subtitulo: dia,
        filas: usuarios.map((u) => ({
          nombre: u.nombre,
          correo: u.email,
          numero: u.employeeNumber ?? '',
          puesto: u.puesto ?? '',
          rol: ROLE_LABELS[u.roleKey as RoleKey]?.es ?? u.role?.nombre ?? '',
          area: u.department?.nombre ?? '',
          jefe: u.manager?.nombre ?? '',
          cuenta: u.isActive ? 'Activa' : 'Desactivada',
          ingreso: u.fechaIngreso,
          alta: u.fechaCreacion,
          acceso: u.lastLoginAt,
        })),
        columnas: [
          { clave: 'nombre', titulo: 'Persona', ancho: 30 },
          { clave: 'correo', titulo: 'Correo', ancho: 34 },
          { clave: 'numero', titulo: 'Número de empleado', ancho: 13 },
          { clave: 'puesto', titulo: 'Puesto', ancho: 28 },
          { clave: 'rol', titulo: 'Tipo de cuenta', ancho: 26 },
          { clave: 'area', titulo: 'Área', ancho: 20 },
          { clave: 'jefe', titulo: 'Le reporta a', ancho: 28 },
          { clave: 'cuenta', titulo: 'Cuenta', ancho: 13 },
          { clave: 'ingreso', titulo: 'Ingresó', tipo: 'fecha' },
          { clave: 'alta', titulo: 'Cuenta creada', tipo: 'fecha' },
          { clave: 'acceso', titulo: 'Último acceso', tipo: 'fechaHora' },
        ],
      },
    ],
  };
}
