import { saldoDelPersonal } from './destino-gasto.js';
import { PanelGastosService } from './panel-gastos.service.js';

/**
 * Saldo de viáticos del personal (punto 7.3). Adam, 13-12-2026: «Pueden solicitar viáticos, pueden ver los viáticos que
 * tienen asignados, ir comprobando gastos que van teniendo. Como que, por ejemplo, ahí les aparece cuánto tienen para
 * gastar. Si no tienen para gastar, pues van y lo ponen y se les aprueba».
 */
describe('saldoDelPersonal', () => {
  it('lo que tiene para gastar es lo que ya le entregaron y aún no comprueba', () => {
    const s = saldoDelPersonal([
      { etapa: 'POR_COMPROBAR', monto: 800.1 },
      { etapa: 'POR_COMPROBAR', monto: 800.1 },
      { etapa: 'POR_COMPROBAR', monto: 800.1 },
      { etapa: 'CERRADO', monto: 500 },
    ]);
    // En centavos enteros: 800.10 × 3 en coma flotante da 2400.2999999999997.
    expect(s.paraGastar).toBe(2400.3);
    expect(s.porComprobar).toBe(3);
  });

  it('lo aprobado que no le han entregado va aparte: todavía no lo puede gastar', () => {
    const s = saldoDelPersonal([
      { etapa: 'POR_PAGAR', monto: 300 },
      { etapa: 'POR_PAGAR', monto: 150.5 },
    ]);
    expect(s).toEqual({ paraGastar: 0, porComprobar: 0, porRecibir: 450.5, porRecibirCuantos: 2, porAprobar: 0, porAprobarCuantos: 0 });
  });

  it('lo que pidió y nadie ha aprobado se cuenta, y lo rechazado o cerrado no suma en nada', () => {
    const s = saldoDelPersonal([
      { etapa: 'POR_APROBAR', monto: 200 },
      { etapa: 'RECHAZADO', monto: 900 },
      { etapa: 'CERRADO', monto: 700 },
    ]);
    expect(s).toEqual({ paraGastar: 0, porComprobar: 0, porRecibir: 0, porRecibirCuantos: 0, porAprobar: 200, porAprobarCuantos: 1 });
  });

  it('sin viáticos, todo en cero', () => {
    expect(saldoDelPersonal([])).toEqual({ paraGastar: 0, porComprobar: 0, porRecibir: 0, porRecibirCuantos: 0, porAprobar: 0, porAprobarCuantos: 0 });
  });
});

describe('PanelGastosService.mio', () => {
  const fila = (id: number, estatus: string, monto: number, montoComprobado: number | null = null) => ({
    id,
    estatus,
    destino: 'OPERATIVO',
    categoria: 'ALIMENTACION',
    motivo: null,
    origen: 'SOLICITUD',
    foraneo: false,
    montoSolicitado: monto,
    montoAprobado: null,
    montoComprobado,
    fechaSolicitud: new Date('2026-12-15T18:00:00.000Z'),
    ticketEvidenciaUrl: null,
    comprobantePagoUrl: null,
    User: { id: 9, nombre: 'Joan Sánchez' },
  });

  it('entrega el saldo junto con sus viáticos, sin cambiar lo que ya daba', async () => {
    const prisma = {
      viatico: {
        findMany: jest.fn().mockResolvedValue([fila(1, 'Pagado', 500), fila(2, 'Aprobado', 300), fila(3, 'Pendiente', 120), fila(4, 'Pagado', 400, 380)]),
      },
      vehicleControl: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const servicio = new PanelGastosService(prisma as never);

    const r = await servicio.mio(7, 9);

    expect(r.saldo).toEqual({ paraGastar: 520, porComprobar: 2, porRecibir: 300, porRecibirCuantos: 1, porAprobar: 120, porAprobarCuantos: 1 });
    expect(r.porComprobar).toBe(520); // el 4 entregó 400 y comprobó 380: le faltan 20
    expect(r.filas).toHaveLength(4);
    expect(r.vehiculo).toBeNull();
  });
  it('el panel de administración dice cuántos tickets faltan de revisar, por viático y en total', async () => {
    const prisma = { viatico: { findMany: jest.fn().mockResolvedValue([{ ...fila(1, 'Pagado', 500), tickets: [{ estado: 'PENDIENTE' }, { estado: 'PENDIENTE' }, { estado: 'APROBADO' }] }, fila(2, 'Pagado', 300)]) } };
    const r = await new PanelGastosService(prisma as never).panel(7, {});
    expect(r.resumen.ticketsPorRevisar).toBe(2);
    expect(r.filas.map((f) => [f.ticketsPorRevisar, f.ticketsSubidos])).toEqual([[2, 3], [0, 0]]);
  });
  it('para gastar descuenta lo que ya comprobó con tickets', () => {
    const s = saldoDelPersonal([
      { etapa: 'POR_COMPROBAR', monto: 1000, comprobado: 500 },
      { etapa: 'POR_COMPROBAR', monto: 470, comprobado: 180 },
    ]);
    expect(s.paraGastar).toBe(790);
    expect(s.porComprobar).toBe(2);
  });
});
