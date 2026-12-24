import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import { AccountingService } from './accounting.service.js';

/** 24-12-2026: el primer pago de una empresa nueva pedía dos cuentas a la vez, las dos sembraban el catálogo y una chocaba (409). */
describe('el primer asiento de una empresa sin cuentas', () => {
  const choque = (code: string) => new Prisma.PrismaClientKnownRequestError('x', { code, clientVersion: 'x' });
  const armar = (upsert: jest.Mock) => {
    const s = new (AccountingService as any)({ account: { upsert, findUnique: jest.fn(async ({ where }: any) => ({ id: 1, code: where.companyId_code.code })) } });
    s.resolveCompanyId = async () => 7;
    return s;
  };

  it('no falla si otra petición acaba de crear la misma cuenta', async () => {
    const s = armar(jest.fn().mockRejectedValueOnce(choque('P2002')).mockResolvedValue({}));
    await expect(s.getAccountByCode('102.01', 7)).resolves.toMatchObject({ code: '102.01' });
  });

  it('cualquier otro error de la base sí se avisa', async () => {
    const s = armar(jest.fn().mockRejectedValue(choque('P1001')));
    await expect(s.getAccountByCode('102.01', 7)).rejects.toMatchObject({ code: 'P1001' });
  });
});
