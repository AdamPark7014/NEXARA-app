import { NotFoundException } from '@nestjs/common';
import { PeerRequestsService } from './peer-requests.service';

/** Contestar o cancelar una solicitud entre compañeros: una sola respuesta gana, y nada queda a medias. */
function armar(crear: () => Promise<{ id: number }> = async () => ({ id: 90 })) {
  const filas = [{ id: 1, companyId: 5, fromUserId: 1, toUserId: 2, title: 'Apoyo', description: null, status: 'PENDING', activityId: null as number | null, activity: null }];
  const cumple = (f: any, where: any) => Object.entries(where).every(([k, v]) => f[k] === v);
  const modelo = {
    findFirst: jest.fn(async ({ where }: any) => {
      const f = filas.find((x) => cumple(x, where));
      return f ? { ...f } : null;
    }),
    findUniqueOrThrow: jest.fn(async ({ where }: any) => ({ ...filas.find((x) => cumple(x, where))! })),
    update: jest.fn(async ({ where, data }: any) => Object.assign(filas.find((x) => cumple(x, where))!, data)),
    updateMany: jest.fn(async ({ where, data }: any) => {
      const van = filas.filter((x) => cumple(x, where));
      van.forEach((f) => Object.assign(f, data));
      return { count: van.length };
    }),
    deleteMany: jest.fn(async ({ where }: any) => {
      const van = filas.filter((x) => cumple(x, where));
      van.forEach((f) => filas.splice(filas.indexOf(f), 1));
      return { count: van.length };
    }),
  };
  const create = jest.fn(crear);
  return { service: new PeerRequestsService({ activityPeerRequest: modelo } as never, { create } as never), filas, create };
}

describe('contestar una solicitud entre compañeros', () => {
  it('dos toques en «Aceptar» crean una sola actividad', async () => {
    const { service, create } = armar();
    const r = await Promise.allSettled([service.accept({ id: 2 }, 5, 1), service.accept({ id: 2 }, 5, 1)]);
    expect(r.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(create).toHaveBeenCalledTimes(1);
    // La aceptó quien la hace: no choca con «solo agregas las tuyas» de quien la pidió.
    expect((create.mock.calls[0] as unknown[])[2]).toEqual({ aceptada: true });
  });

  it('si la actividad no se pudo crear, vuelve a esperar respuesta', async () => {
    const { service, filas } = armar(async () => {
      throw new Error('sin cupo');
    });
    await expect(service.accept({ id: 2 }, 5, 1)).rejects.toThrow('sin cupo');
    expect(filas[0].status).toBe('PENDING');
  });

  it('la cancela solo quien la mandó y solo si nadie la ha contestado', async () => {
    const { service, filas } = armar();
    await expect(service.cancelar({ id: 2 }, 5, 1)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.cancelar({ id: 1 }, 6, 1)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.cancelar({ id: 1 }, 5, 1)).resolves.toEqual({ ok: true });
    expect(filas).toHaveLength(0);
    const otra = armar();
    await otra.service.accept({ id: 2 }, 5, 1);
    await expect(otra.service.cancelar({ id: 1 }, 5, 1)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rechazar guarda el motivo', async () => {
    const { service, filas } = armar();
    await service.reject({ id: 2 }, 5, 1, ' No me da tiempo ');
    expect(filas[0]).toMatchObject({ status: 'REJECTED', rejectReason: 'No me da tiempo' });
  });
});
