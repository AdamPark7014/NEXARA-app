import { DOMAIN_EVENTS } from '../domain-events/domain-event.types.js';
import { ViaticosService } from './viaticos.service.js';

/**
 * Adam (16-12-2026): «cuánto va a costar… el pasaje… y que se le genere exactamente ese tema en viáticos».
 * Al terminar un trayecto en transporte, su pasaje nace como solicitud de viáticos de esa persona y sigue
 * la cadena de siempre (la gestora y después dirección). Una sola por tramo.
 */
const EVENTO = { trayectoId: 77, userId: 3, companyId: 1, activityId: 9, tipo: 'IDA' as const, monto: 17, fuente: 'tarifa', abordajes: 2 };
const TRAMO = { id: 77, userId: 3, companyId: 1, activityId: 9, viaticoId: null, activity: { anNumber: 'AN-0412', titulo: 'Revisión de cámaras', destino: { nombre: 'Bodega norte' } } };

function armar(tramo: Record<string, unknown> | null = TRAMO, reclamados = 1) {
  const tx = {
    viatico: { create: jest.fn(async ({ data }: any) => ({ id: 501, ...data, User: { id: 3, nombre: 'Iván Lara' } })) },
    activityTrayecto: { updateMany: jest.fn().mockResolvedValue({ count: reclamados }) },
  };
  const prisma: any = {
    activityTrayecto: { findFirst: jest.fn().mockResolvedValue(tramo) },
    $transaction: jest.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const jerarquia = { notifyViaticRequested: jest.fn().mockResolvedValue(undefined) };
  const bus = { publishEntityLifecycle: jest.fn(), requestAutoApproval: jest.fn(), subscribe: jest.fn() };
  const service = new ViaticosService(prisma, jerarquia as any, bus as any, { postOperationalDisbursement: jest.fn() } as any, { log: jest.fn().mockResolvedValue(undefined) } as any);
  return { service, prisma, tx, jerarquia, bus };
}

describe('viáticos · pasaje de un traslado', () => {
  it('escucha los pasajes de los trayectos', () => {
    const { service, bus } = armar();
    service.onModuleInit();
    expect(bus.subscribe).toHaveBeenCalledWith(DOMAIN_EVENTS.TRASLADO_PASAJE, expect.any(Function));
  });

  it('nace como solicitud de transporte de esa persona, ligada a su actividad, pendiente de aprobar', async () => {
    const { service, tx, jerarquia, bus } = armar();
    const v = await service.registrarPasajeDeTraslado(EVENTO);
    expect(v).toMatchObject({ id: 501 });
    expect(tx.viatico.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          usuarioId: 3,
          actividadId: 9,
          companyId: 1,
          categoria: 'TRANSPORTE',
          origen: 'SOLICITUD',
          montoSolicitado: 17,
          estatus: 'Pendiente',
          approvalStep: 0,
          motivo: 'Pasaje de ida a Bodega norte (AN-0412): 2 camiones',
        }),
      }),
    );
    expect(tx.activityTrayecto.updateMany).toHaveBeenCalledWith({ where: { id: 77, viaticoId: null }, data: { viaticoId: 501 } });
    expect(jerarquia.notifyViaticRequested).toHaveBeenCalledWith(3, 501, 'Iván Lara', 17, 'coord_operaciones');
    expect(bus.requestAutoApproval).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'VIATIC', entityId: 501, userId: 3, companyId: 1 }));
  });

  it('el pasaje alimenta el proyecto de su actividad; sin proyecto queda en Operativo', async () => {
    const conProyecto = armar({ ...TRAMO, activity: { ...TRAMO.activity, projectId: 11 } });
    await conProyecto.service.registrarPasajeDeTraslado(EVENTO);
    expect(conProyecto.tx.viatico.create.mock.calls[0][0].data).toMatchObject({ destino: 'PROYECTO', proyectoId: 11 });
    const suelto = armar();
    await suelto.service.registrarPasajeDeTraslado(EVENTO);
    expect(suelto.tx.viatico.create.mock.calls[0][0].data).toMatchObject({ destino: 'OPERATIVO', proyectoId: null });
  });

  it('dice cuando el monto es aproximado o viene de Google', async () => {
    const aprox = armar();
    await aprox.service.registrarPasajeDeTraslado({ ...EVENTO, tipo: 'REGRESO', monto: 8.5, fuente: 'aproximado', abordajes: 1 });
    expect(aprox.tx.viatico.create.mock.calls[0][0].data.motivo).toBe('Pasaje de regreso de Bodega norte (AN-0412): 1 camión (aproximado)');
    const google = armar();
    await google.service.registrarPasajeDeTraslado({ ...EVENTO, fuente: 'google' });
    expect(google.tx.viatico.create.mock.calls[0][0].data.motivo).toBe('Pasaje de ida a Bodega norte (AN-0412): 2 camiones (tarifa de Google Maps)');
  });

  it('un tramo que ya tiene su solicitud no genera otra', async () => {
    const { service, prisma } = armar({ ...TRAMO, viaticoId: 480 });
    expect(await service.registrarPasajeDeTraslado(EVENTO)).toBeNull();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('si dos avisos llegan a la vez, solo uno deja solicitud', async () => {
    const { service, jerarquia } = armar(TRAMO, 0);
    expect(await service.registrarPasajeDeTraslado(EVENTO)).toBeNull();
    expect(jerarquia.notifyViaticRequested).not.toHaveBeenCalled();
  });

  it('sin tramo, de otra persona o sin monto, no hace nada', async () => {
    expect(await armar(null).service.registrarPasajeDeTraslado(EVENTO)).toBeNull();
    expect(await armar({ ...TRAMO, userId: 8 }).service.registrarPasajeDeTraslado(EVENTO)).toBeNull();
    expect(await armar().service.registrarPasajeDeTraslado({ ...EVENTO, monto: 0 })).toBeNull();
  });
});
