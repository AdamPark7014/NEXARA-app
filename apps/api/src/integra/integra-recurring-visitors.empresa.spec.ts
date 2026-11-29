import {
  IntegraRecurringVisitorsService,
  TODAS_LAS_EMPRESAS,
} from './integra-recurring-visitors.service';

/**
 * `expireDue`: una empresa que falta ya no se lee como «todas» (parte de N2 del informe del 29-11-2026).
 *
 * Antes `...(companyId ? { companyId } : {})` dejaba la consulta sin filtro si la empresa venía nula o en cero. El cron
 * de cada hora SÍ debe recorrer todas las empresas (resuelve cada visita con la suya); ahora lo pide por escrito con
 * `TODAS_LAS_EMPRESAS`, y cualquier otra falta de empresa no toca nada.
 */

const VISITAS = [
  { id: 1, companyId: 1, siteId: 10, status: 'SYNCED', validTo: new Date('2020-01-01') },
  { id: 2, companyId: 2, siteId: 20, status: 'ACTIVE', validTo: new Date('2020-01-01') },
  { id: 3, companyId: 2, siteId: 20, status: 'EXPIRED', validTo: new Date('2020-01-01') },
];

function montar() {
  const consultas: Array<Record<string, unknown>> = [];
  const actualizadas: number[] = [];
  const prisma = {
    integraRecurringVisitor: {
      findMany: jest.fn(async ({ where }: { where: Record<string, any> }) => {
        consultas.push(where);
        return VISITAS.filter(
          (v) =>
            where.status.in.includes(v.status) &&
            (where.companyId === undefined || where.companyId === v.companyId) &&
            (where.siteId === undefined || where.siteId === v.siteId),
        );
      }),
      update: jest.fn(async ({ where }: { where: { id: number } }) => {
        actualizadas.push(where.id);
        return {};
      }),
    },
  };
  // Sin ISAPI: la visita solo se marca vencida, sin hablar con ningún equipo.
  const sites = { resolveClient: jest.fn(async () => ({ provider: 'ARTEMIS', isapiForHost: null })) };
  const svc = new IntegraRecurringVisitorsService(prisma as never, sites as never, {} as never, {} as never, {} as never);
  return { svc, prisma, consultas, actualizadas };
}

describe('expireDue · la empresa que falta nunca es «todas»', () => {
  it('con una empresa: solo sus visitas', async () => {
    const { svc, consultas, actualizadas } = montar();

    const r = await svc.expireDue(2);

    expect(r).toEqual({ expired: 1 });
    expect(consultas[0]).toMatchObject({ companyId: 2 });
    expect(actualizadas).toEqual([2]);
  });

  it('con la empresa y el sitio: igual que siempre', async () => {
    const { svc, consultas } = montar();
    await svc.expireDue(2, 20);
    expect(consultas[0]).toMatchObject({ companyId: 2, siteId: 20 });
  });

  it.each([null, 0, undefined])('empresa %p: no toca ninguna visita de nadie', async (falta) => {
    const { svc, consultas, actualizadas } = montar();

    const r = await svc.expireDue(falta as never);

    expect(r).toEqual({ expired: 0 });
    expect(consultas[0]).toMatchObject({ companyId: -1 });
    expect(actualizadas).toEqual([]);
  });

  it('el cron pide TODAS_LAS_EMPRESAS y recorre las de todas, cada una con la suya', async () => {
    const { svc, consultas, actualizadas } = montar();

    const r = await svc.expireDue(TODAS_LAS_EMPRESAS);

    expect(r).toEqual({ expired: 2 });
    expect(consultas[0]).not.toHaveProperty('companyId');
    expect(actualizadas.sort()).toEqual([1, 2]);
  });

  it('cronExpire lo llama con TODAS_LAS_EMPRESAS (si no, ya no vencería nada)', async () => {
    const { svc } = montar();
    const espia = jest.spyOn(svc, 'expireDue').mockResolvedValue({ expired: 0 });

    await svc.cronExpire();

    expect(espia).toHaveBeenCalledWith(TODAS_LAS_EMPRESAS);
  });
});
