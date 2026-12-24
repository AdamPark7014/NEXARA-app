import { loQuePasaDelAnticipo } from './control-nomina.js';
import { ControlNominaService } from './control-nomina.service.js';

/** 24-12-2026: la nómina reembolsaba completo un gasto cuyo dinero ya se había entregado con el viático. */
const t = (id: number, monto: number, dia: string) => ({ id, monto, fechaHora: new Date(`2026-12-${dia}T18:00:00Z`) });

describe('loQuePasaDelAnticipo', () => {
  it('lo que cubre el anticipo no se reembolsa', () => {
    expect([...loQuePasaDelAnticipo(1000, [t(1, 400, '14'), t(2, 600, '15')]).values()]).toEqual([0, 0]);
  });

  it('solo se reembolsa lo que pasó, en los tickets de después', () => {
    const r = loQuePasaDelAnticipo(1000, [t(3, 200.1, '16'), t(1, 700, '14'), t(2, 500.2, '15')]);
    expect([r.get(1), r.get(2), r.get(3)]).toEqual([0, 200.2, 200.1]);
  });

  it('sin monto entregado se reembolsa completo', () => {
    expect(loQuePasaDelAnticipo(0, [t(1, 50, '14')]).get(1)).toBe(50);
  });
});

describe('ControlNominaService · tickets por reembolsar', () => {
  const semana = { gte: new Date('2026-12-14T06:00:00Z'), lte: new Date('2026-12-21T05:59:59Z') };
  const viatico = (id: number, estatus: string) => ({ id, estatus, montoAprobado: 500, montoSolicitado: 800 });

  function armar(filas: any[]) {
    const findMany = jest.fn(async ({ where }: any) =>
      filas.filter((f) =>
        where.viaticoId ? where.viaticoId.in.includes(f.viaticoId) : f.fechaHora >= where.fechaHora.gte && f.fechaHora <= where.fechaHora.lte));
    const servicio = new ControlNominaService({ viaticoTicket: { findMany } } as any, {} as any, {} as any, {} as any);
    return (servicio as any).ticketsPorReembolsar(1, { in: [22] }, semana) as Promise<any[]>;
  }
  const fila = (id: number, v: ReturnType<typeof viatico>, monto: number, dia: string) =>
    ({ ...t(id, monto, dia), usuarioId: 22, tipo: 'COMIDA', estado: 'APROBADO', notas: null, viaticoId: v.id, viatico: v });

  it('un viático ya pagado que cubre sus tickets no entra a la nómina', async () => {
    const pagado = viatico(1, 'Pagado');
    expect(await armar([fila(1, pagado, 300, '15'), fila(2, pagado, 200, '16')])).toEqual([]);
  });

  it('cuenta los tickets de semanas anteriores contra el mismo anticipo', async () => {
    const pagado = viatico(1, 'Pagado');
    const r = await armar([fila(1, pagado, 450, '08'), fila(2, pagado, 200, '15')]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 2, monto: 150, pasoDelAnticipo: true });
  });

  it('si todavía no se paga el viático, el ticket se reembolsa completo', async () => {
    const r = await armar([fila(1, viatico(2, 'Aprobado'), 300, '15')]);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ id: 1, monto: 300, pasoDelAnticipo: false });
  });
});
