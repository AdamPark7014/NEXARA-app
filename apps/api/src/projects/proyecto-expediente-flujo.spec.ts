import { ProyectoExpedienteService } from './proyecto-expediente.service.js';

/**
 * Punto 3.1 (Adam, lista del 14-12-2026): el flujo completo del proyecto, del prospecto al cierre. El expediente
 * lo arma con lo que ya existe; aquí se ve que cada paso sale del dato correcto.
 */

const EMPRESA = 7;
const FECHA = new Date('2026-12-20T00:00:00Z');

function build(proyecto: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) {
  const vacio = () => ({ findMany: jest.fn().mockResolvedValue([]) });
  const prisma = {
    operationalProject: {
      findFirst: jest.fn().mockResolvedValue({
        id: 9, companyId: EMPRESA, clientId: 2, cotizacionId: 3, status: 'ACTIVE', fuente: 'PROSPECTO', fuenteRef: '5',
        milestones: [{ plannedDate: FECHA }, { plannedDate: FECHA }],
        ...proyecto,
      }),
    },
    salesLead: { findFirst: jest.fn().mockResolvedValue({ id: 5, name: 'Ana Ruiz', company: 'TaskUs' }) },
    salesClient: vacio(),
    activity: {
      findMany: jest.fn().mockResolvedValue([
        { id: 4, titulo: 'Visita a sitio', estatus: 'Finalizada', ticketTypeCustom: 'Levantamiento', coreKind: 'obra', cotizacionId: null, responsableId: 1, tiempoEstimadoMin: 60, assignees: [] },
      ]),
    },
    cotizacion: {
      findMany: jest.fn().mockResolvedValue([
        { id: 3, status: 'APPROVED', folioEnviado: 'COT-3', projectName: 'CCTV', subtotal: '1000', total: '1160', currency: 'MXN', createdAt: new Date(0), updatedAt: new Date(0), createdById: 1, proyectoId: 9, destino: 'Puebla' },
        // Del mismo cliente pero de otro asunto: no cuenta para el flujo de este proyecto.
        { id: 8, status: 'SENT', folioEnviado: 'COT-8', projectName: 'Otra', subtotal: '1', total: '1', currency: 'MXN', createdAt: new Date(0), updatedAt: new Date(0), createdById: 1, proyectoId: null, destino: null },
      ]),
    },
    projectDocument: {
      findMany: jest.fn().mockResolvedValue([
        { kind: 'PLANO', fileUrl: '/uploads/project-docs/planta-baja.pdf' },
        { kind: 'PLANO', fileUrl: '/uploads/project-docs/cctv-12-plano.pdf' },
      ]),
    },
    cctvDiseno: {
      findMany: jest.fn().mockResolvedValue([
        { id: 12, nombre: 'Bodega', estado: 'LISTO', cotizacionId: null, resumen: null, updatedAt: new Date(0), creadoPorId: 1 },
      ]),
    },
    viatico: vacio(),
    vehicleControl: vacio(),
    toolRequest: vacio(),
    activityWorkSession: vacio(),
    activityTrayecto: vacio(),
    attendance: vacio(),
    invoice: vacio(),
    user: { findMany: jest.fn().mockResolvedValue([{ id: 1, nombre: 'Daniela' }]) },
    ...extra,
  };
  return { service: new ProyectoExpedienteService(prisma as any), prisma };
}

const estados = (r: any) => Object.fromEntries(r.flujo.pasos.map((p: any) => [p.clave, p.estado]));
const detalle = (r: any, clave: string) => r.flujo.pasos.find((p: any) => p.clave === clave).detalle;

describe('flujo del proyecto en el expediente (3.1)', () => {
  it('arma el flujo con el prospecto, el levantamiento, la cotización aprobada, los planos y las etapas', async () => {
    const { service } = build();
    const r: any = await service.expediente(9, EMPRESA, {});

    expect(estados(r)).toEqual({
      prospecto: 'hecho',
      levantamiento: 'hecho',
      cotizacion: 'hecho',
      aprobacion: 'hecho',
      planos: 'hecho',
      cronologia: 'hecho',
      cierre: 'actual',
    });
    expect(r.flujo.actual).toBe('cierre');
    expect(detalle(r, 'prospecto')).toBe('Llegó como prospecto: Ana Ruiz (TaskUs)');
  });

  it('el prospecto se busca dentro de la empresa', async () => {
    const { service, prisma } = build();
    await service.expediente(9, EMPRESA, {});
    expect(prisma.salesLead.findFirst.mock.calls[0][0].where).toEqual({ id: 5, companyId: EMPRESA });
  });

  it('un proyecto que no nació de un prospecto (o vino de la NAS) no va por prospectos', async () => {
    const { service, prisma } = build({ fuente: 'NAS', fuenteRef: 'INFRAESTRUCTURA/Proyecto IPADE' });
    const r: any = await service.expediente(9, EMPRESA, {});
    expect(prisma.salesLead.findFirst).not.toHaveBeenCalled();
    expect(estados(r).prospecto).toBe('no_aplica');
  });

  it('solo cuentan las cotizaciones del proyecto, no las otras del cliente', async () => {
    const { service } = build();
    const r: any = await service.expediente(9, EMPRESA, {});
    expect(detalle(r, 'cotizacion')).toBe('1 cotización: COT-3');
  });

  it('el plano que dejó un diseño de cámaras no se cuenta dos veces', async () => {
    const { service } = build();
    const r: any = await service.expediente(9, EMPRESA, {});
    expect(detalle(r, 'planos')).toBe('1 plano y 1 diseño de cámaras');
  });

  it('las etapas canceladas no piden fecha', async () => {
    const { service } = build({ milestones: [{ plannedDate: FECHA, status: 'PENDIENTE' }, { plannedDate: null, status: 'CANCELADO' }] });
    const r: any = await service.expediente(9, EMPRESA, {});
    expect(estados(r).cronologia).toBe('hecho');
  });

  it('cerrado con acta pasa a proyectos anteriores', async () => {
    const { service } = build(
      { status: 'COMPLETED' },
      { projectDocument: { findMany: jest.fn().mockResolvedValue([{ kind: 'ACTA', fileUrl: '/uploads/project-docs/acta.pdf' }]) } },
    );
    const r: any = await service.expediente(9, EMPRESA, {});
    expect(r.flujo.anterior).toBe(true);
    expect(detalle(r, 'cierre')).toBe('Cerrado, con acta de entrega');
  });

  describe('el plano cuenta como actividad del proyecto (3.16, 8.6)', () => {
    const actividadDelPlano = {
      id: 31, titulo: 'Armar planos de la bodega', estatus: 'En Proceso', ticketTypeCustom: null, coreKind: 'obra', cotizacionId: null,
      cctvDisenoId: 40, responsableId: 1, tiempoEstimadoMin: 120,
      assignees: [{ userId: 1, horasPlan: '2', horasReales: '3.5' }],
    };
    const conPlanoPorActividad = () =>
      build({ cotizacionId: null }, {
        activity: { findMany: jest.fn().mockResolvedValue([actividadDelPlano]) },
        cotizacion: { findMany: jest.fn().mockResolvedValue([]) },
        projectDocument: { findMany: jest.fn().mockResolvedValue([]) },
        cctvDiseno: {
          findMany: jest.fn().mockResolvedValue([
            { id: 40, nombre: 'Bodega norte', estado: 'BORRADOR', cotizacionId: null, resumen: null, updatedAt: new Date(0), creadoPorId: 1 },
          ]),
        },
      });

    it('trae el diseño que una actividad del proyecto está armando, aunque todavía no se mande', async () => {
      const { service, prisma } = conPlanoPorActividad();
      await service.expediente(9, EMPRESA, {});

      const where = (prisma.cctvDiseno.findMany as jest.Mock).mock.calls[0][0].where;
      expect(where.companyId).toBe(EMPRESA);
      expect(where.OR).toContainEqual({ id: { in: [40] } });
    });

    it('cada diseño dice de qué actividad sale y cuántas horas lleva', async () => {
      const { service } = conPlanoPorActividad();
      const r: any = await service.expediente(9, EMPRESA, {});

      expect(r.disenos[0].actividad).toEqual({ id: 31, titulo: 'Armar planos de la bodega', estatus: 'En Proceso', horasPlan: 2, horasReales: 3.5 });
    });

    it('un diseño sin actividad queda sin ella', async () => {
      const { service } = build();
      const r: any = await service.expediente(9, EMPRESA, {});

      expect(r.disenos[0].actividad).toBeNull();
    });

    it('ese diseño cuenta en el paso de planos del flujo', async () => {
      const { service } = conPlanoPorActividad();
      const r: any = await service.expediente(9, EMPRESA, {});

      expect(detalle(r, 'planos')).toBe('1 diseño de cámaras');
    });

    it('sin horas por persona, el plan sale del tiempo estimado de la actividad', async () => {
      const { service } = build({ cotizacionId: null }, {
        activity: { findMany: jest.fn().mockResolvedValue([{ ...actividadDelPlano, assignees: [] }]) },
        cctvDiseno: {
          findMany: jest.fn().mockResolvedValue([
            { id: 40, nombre: 'Bodega norte', estado: 'BORRADOR', cotizacionId: null, resumen: null, updatedAt: new Date(0), creadoPorId: 1 },
          ]),
        },
      });
      const r: any = await service.expediente(9, EMPRESA, {});

      expect(r.disenos[0].actividad).toMatchObject({ horasPlan: 2, horasReales: 0 });
    });
  });
});
