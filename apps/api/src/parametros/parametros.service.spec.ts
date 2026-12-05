import { BadRequestException } from '@nestjs/common';
import { ParametrosService } from './parametros.service';

function armar(filas: Array<{ key: string; value: string; companyId: number | null }>) {
  const prisma: any = {
    systemSetting: {
      findMany: jest.fn(async () => filas),
      findFirst: jest.fn(async ({ where }: any) => {
        const f = filas.find((x) => x.key === where.key && x.companyId === where.companyId);
        return f ? { id: 1, ...f } : null;
      }),
      create: jest.fn(async () => ({})),
      update: jest.fn(async () => ({})),
      delete: jest.fn(async () => ({})),
    },
  };
  const audit: any = { log: jest.fn(async () => undefined) };
  return { s: new ParametrosService(prisma, audit), prisma, audit };
}

describe('ParametrosService', () => {
  it('la empresa manda sobre la plataforma y sin fila rige el de fábrica', async () => {
    const { s } = armar([
      { key: 'actividades.radio_geocerca_m', value: '700', companyId: null },
      { key: 'actividades.radio_geocerca_m', value: '900', companyId: 1 },
    ]);
    expect(await s.numero('actividades.radio_geocerca_m', 1)).toBe(900);
    expect(await s.numero('evidencias.lote_max', 1)).toBe(100);
  });

  it('guarda con validación, deja bitácora y borra la caché', async () => {
    const { s, prisma, audit } = armar([]);
    await s.numero('actividades.radio_geocerca_m', 1);
    await s.guardar(1, 'actividades.radio_geocerca_m', '800', 7);
    expect(prisma.systemSetting.create).toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalled();
    await s.numero('actividades.radio_geocerca_m', 1);
    expect(prisma.systemSetting.findMany).toHaveBeenCalledTimes(2); // la primera lectura y la de después de guardar
  });

  it('rechaza valores fuera de rango o claves que no existen', async () => {
    const { s } = armar([]);
    await expect(s.guardar(1, 'actividades.radio_geocerca_m', '10', 7)).rejects.toBeInstanceOf(BadRequestException);
    await expect(s.guardar(1, 'no.existe', '1', 7)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('vacío vuelve al valor de fábrica', async () => {
    const { s, prisma } = armar([{ key: 'jornada.gracia_min', value: '20', companyId: 1 }]);
    const r = await s.guardar(1, 'jornada.gracia_min', '', 7);
    expect(prisma.systemSetting.delete).toHaveBeenCalled();
    expect(r).toMatchObject({ valor: 15, esPorOmision: true });
  });
});
