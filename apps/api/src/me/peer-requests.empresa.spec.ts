import { NotFoundException } from '@nestjs/common';
import { PeerRequestsService } from './peer-requests.service';

/**
 * H4: pedirle una actividad a una persona de OTRA empresa. La respuesta traía su nombre y su correo, y recorriendo
 * ids se podía listar a todos los usuarios de las demás empresas. Dos empresas (5 y 6) en una tabla en memoria que
 * respeta `companyMemberships: { some: { companyId } }`.
 */
const EMPRESA = 5;
const OTRA = 6;

type Usuario = { id: number; nombre: string; email: string; avatarUrl: null; puesto: string; roleKey: string; isActive: boolean; empresas: number[] };
const USUARIOS: Usuario[] = [
  { id: 1, nombre: 'Daniela', email: 'daniela@nexara.com.mx', avatarUrl: null, puesto: 'Coordinadora', roleKey: 'coord_operaciones', isActive: true, empresas: [EMPRESA] },
  { id: 2, nombre: 'Ana Ruiz', email: 'ana.ruiz@nexara.com.mx', avatarUrl: null, puesto: 'Técnica', roleKey: 'ing_campo', isActive: true, empresas: [EMPRESA] },
  { id: 3, nombre: 'Luis de baja', email: 'luis.baja@nexara.com.mx', avatarUrl: null, puesto: 'Técnico', roleKey: 'ing_campo', isActive: false, empresas: [EMPRESA] },
  { id: 60, nombre: 'Zoe Ajena Secreta', email: 'zoe@otra-empresa.mx', avatarUrl: null, puesto: 'Gerente', roleKey: 'ceo', isActive: true, empresas: [OTRA] },
];

function armar() {
  const guardadas: any[] = [];
  const prisma = {
    user: {
      findFirst: jest.fn(async ({ where, select }: any) => {
        const u = USUARIOS.find((x) => {
          if (where.id != null && x.id !== where.id) return false;
          const e = where.companyMemberships?.some?.companyId;
          return e == null || x.empresas.includes(e);
        });
        if (!u) return null;
        return Object.fromEntries(Object.keys(select).map((k) => [k, (u as any)[k]]));
      }),
      // El `findUnique` de antes: por id solo, sin empresa. Si alguien lo vuelve a usar para el destinatario, se nota.
      findUnique: jest.fn(async ({ where, select }: any) => {
        const u = USUARIOS.find((x) => x.id === where.id);
        return u ? Object.fromEntries(Object.keys(select).map((k) => [k, (u as any)[k]])) : null;
      }),
    },
    activityPeerRequest: {
      create: jest.fn(async ({ data }: any) => {
        const quien = (id: number) => {
          const u = USUARIOS.find((x) => x.id === id)!;
          return { id: u.id, nombre: u.nombre, email: u.email, avatarUrl: u.avatarUrl, puesto: u.puesto, roleKey: u.roleKey };
        };
        const fila = { id: 700 + guardadas.length, ...data, fromUser: quien(data.fromUserId), toUser: quien(data.toUserId), activity: null };
        guardadas.push(fila);
        return fila;
      }),
    },
  };
  return { service: new PeerRequestsService(prisma as never, {} as never), prisma, guardadas };
}

describe('pedirle una actividad a un compañero: solo de la misma empresa', () => {
  it('a alguien de la misma empresa se la pide igual que siempre', async () => {
    const { service, guardadas } = armar();
    const r = await service.create({ id: 1 }, EMPRESA, { toUserId: 2, title: '  Revisar cámara 4 ', description: ' Sin imagen ' });
    expect(guardadas).toHaveLength(1);
    expect(r).toMatchObject({
      fromUserId: 1,
      toUserId: 2,
      title: 'Revisar cámara 4',
      description: 'Sin imagen',
      companyId: EMPRESA,
      status: 'PENDING',
      activity: null,
    });
    expect(r.toUser).toMatchObject({ id: 2, nombre: 'Ana Ruiz' });
    expect(r.fromUser).toMatchObject({ id: 1, nombre: 'Daniela' });
  });

  it('a alguien de OTRA empresa da 404: no se crea nada ni se devuelve su nombre ni su correo', async () => {
    const { service, guardadas, prisma } = armar();
    const e = await service.create({ id: 1 }, EMPRESA, { toUserId: 60, title: 'Hola' }).catch((x) => x);
    expect(e).toBeInstanceOf(NotFoundException);
    expect(guardadas).toHaveLength(0);
    expect(prisma.activityPeerRequest.create).not.toHaveBeenCalled();
    expect(JSON.stringify(e.getResponse())).not.toMatch(/Zoe|otra-empresa|Gerente/);
  });

  it('la persona ajena responde igual que una que no existe y que una de baja', async () => {
    const { service } = armar();
    const ajena = await service.create({ id: 1 }, EMPRESA, { toUserId: 60, title: 'Hola' }).catch((x) => x);
    const inexistente = await service.create({ id: 1 }, EMPRESA, { toUserId: 999, title: 'Hola' }).catch((x) => x);
    const baja = await service.create({ id: 1 }, EMPRESA, { toUserId: 3, title: 'Hola' }).catch((x) => x);
    for (const e of [ajena, inexistente, baja]) expect(e).toBeInstanceOf(NotFoundException);
    expect(ajena.message).toBe('No encontramos a esa persona');
    expect(ajena.message).toBe(inexistente.message);
    expect(ajena.message).toBe(baja.message);
  });

  it('la consulta del destinatario lleva la empresa de la sesión, la misma que usa la lista de candidatos', async () => {
    const { service, prisma } = armar();
    await service.create({ id: 1 }, EMPRESA, { toUserId: 2, title: 'Hola' });
    const destinatario = (prisma.user.findFirst as jest.Mock).mock.calls[0][0];
    expect(destinatario.where).toEqual({ id: 2, companyMemberships: { some: { companyId: EMPRESA } } });
    expect(prisma.user.findUnique).toHaveBeenCalledTimes(1); // solo quien pide (él mismo)
    expect((prisma.user.findUnique as jest.Mock).mock.calls[0][0].where).toEqual({ id: 1 });
  });

  it('desde la otra empresa, la persona de la primera tampoco se alcanza', async () => {
    const { service, guardadas } = armar();
    await expect(service.create({ id: 60 }, OTRA, { toUserId: 2, title: 'Hola' })).rejects.toThrow(NotFoundException);
    expect(guardadas).toHaveLength(0);
  });

  it('las validaciones de antes siguen: título, destinatario válido y no a uno mismo', async () => {
    const { service } = armar();
    await expect(service.create({ id: 1 }, EMPRESA, { toUserId: 2, title: '   ' })).rejects.toThrow('El título es obligatorio');
    await expect(service.create({ id: 1 }, EMPRESA, { toUserId: 0, title: 'x' })).rejects.toThrow('Destinatario inválido');
    await expect(service.create({ id: 1 }, EMPRESA, { toUserId: 1, title: 'x' })).rejects.toThrow('No puedes enviarte una solicitud a ti mismo');
    await expect(service.create({ id: 1 }, null, { toUserId: 2, title: 'x' })).rejects.toThrow('Se requiere empresa activa');
  });
});
