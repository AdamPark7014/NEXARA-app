import { motivoParaNoAutorizar } from './autorizacion-gasto.js';

describe('motivoParaNoAutorizar (FIN-08)', () => {
  const gasto = { usuarioId: 7, createdById: 9, montoSolicitado: 1200 };

  it('nadie autoriza un gasto que pidió', () => {
    expect(motivoParaNoAutorizar(gasto, { id: 7, esDireccion: false })).toMatch(/suyo/);
  });

  it('nadie autoriza un gasto que registró, ni dirección', () => {
    expect(motivoParaNoAutorizar(gasto, { id: 9, esDireccion: true })).toMatch(/suyo/);
  });

  it('otra persona autoriza hasta $5,000', () => {
    expect(motivoParaNoAutorizar(gasto, { id: 3, esDireccion: false })).toBeNull();
    expect(motivoParaNoAutorizar({ ...gasto, montoSolicitado: '5000.00' }, { id: 3, esDireccion: false })).toBeNull();
  });

  it('más de $5,000 solo dirección', () => {
    const grande = { ...gasto, montoSolicitado: '5000.01' };
    expect(motivoParaNoAutorizar(grande, { id: 3, esDireccion: false })).toMatch(/dirección/);
    expect(motivoParaNoAutorizar(grande, { id: 3, esDireccion: true })).toBeNull();
  });
});

describe('editar un gasto no salta la autorización (FIN-08)', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { ExpensesService } = require('./expenses.service');
  function servicio(gasto: Record<string, unknown>) {
    const prisma: any = {
      expense: {
        findFirst: jest.fn().mockResolvedValue({ id: 8, companyId: 1, deletedAt: null, isAdministrative: true, ...gasto }),
        update: jest.fn().mockImplementation(({ data }: any) => Promise.resolve({ id: 8, ...data })),
      },
    };
    const s = new ExpensesService(prisma, {} as any, {} as any, { log: jest.fn().mockResolvedValue(undefined) } as any);
    return { s, prisma };
  }

  it('no deja subir el monto de un gasto aprobado', async () => {
    const { s } = servicio({ estatusPago: 'Aprobado', montoSolicitado: 4000 });
    await expect(s.update(8, { montoSolicitado: 50000 } as any, 1, 3)).rejects.toThrow('ya autorizado');
  });

  it('no deja cambiar quién lo registró', async () => {
    const { s, prisma } = servicio({ estatusPago: 'Pendiente', montoSolicitado: 4000 });
    await s.update(8, { createdById: 99, descripcion: 'x' } as any, 1, 3);
    expect(prisma.expense.update.mock.calls[0][0].data).not.toHaveProperty('createdById');
  });
});
