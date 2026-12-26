import { ActivitiesService } from './activities.service.js';

describe('lista de actividades: lo abierto no se pierde por el tope', () => {
  const servicio = (paginas: any[][]) => {
    const findMany = jest.fn();
    paginas.forEach((p) => findMany.mockResolvedValueOnce(p));
    const s = Object.create(ActivitiesService.prototype) as ActivitiesService;
    (s as any).prisma = { activity: { findMany } };
    return { s, findMany };
  };
  const filas = (n: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));

  it('si cupieron todas, no consulta de más', async () => {
    const { s, findMany } = servicio([filas(3)]);
    await expect(s.findByResponsible(5, 1)).resolves.toHaveLength(3);
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['de una persona', (s: ActivitiesService) => s.findByResponsible(5, 1)],
    ['de un equipo', (s: ActivitiesService) => s.findByAllowedUsers([5, 6], 1)],
    ['de la empresa', (s: ActivitiesService) => s.findAll(undefined, 1)],
  ])('con más de 200 %s, agrega las viejas que siguen abiertas', async (_, pedir) => {
    const { s, findMany } = servicio([filas(200), [{ id: 999 }]]);
    const r = (await pedir(s)) as any[];
    expect(r).toHaveLength(201);
    expect(r[200].id).toBe(999);
    const { where } = findMany.mock.calls[1][0];
    expect(where.AND[0]).toMatchObject({ deletedAt: null, companyId: 1 });
    expect(JSON.stringify(where.AND[2])).toContain('Finalizada');
  });
});
