import 'reflect-metadata';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { UsersService } from './users.service';

/**
 * El listado de usuarios (GET /users) trae el `telefono` del perfil (`UserProfile.telefono`; `User` no tiene teléfono
 * propio). El recorte de quién ve a quién no cambia: quien no tiene permiso de directorio solo se ve a sí mismo.
 */
const EMPRESA = 7;

const fila = (id: number, perfil: { telefono: string | null } | null) => ({
  id,
  nombre: `Persona ${id}`,
  email: `p${id}@demo.invalid`,
  employeeNumber: null,
  isActive: true,
  role: { id: 1, nombre: 'Técnico' },
  department: null,
  manager: null,
  perfil,
  _count: { sessions: 2 },
});

function armar(filas: Array<ReturnType<typeof fila>>) {
  const prisma: any = {
    user: {
      findMany: jest.fn(async () => filas),
      count: jest.fn(async () => filas.length),
    },
  };
  return { prisma, svc: new UsersService(prisma, {} as any, {} as any) };
}

const GESTOR = { id: 1, departmentId: 1, isSuperAdmin: false, permissions: ['users.manage'] };
const RH = { id: 2, departmentId: 1, isSuperAdmin: false, permissions: ['hr.view'] };
const PERSONAL = { id: 9, departmentId: 1, isSuperAdmin: false, permissions: [] as string[] };

describe('GET /users · teléfono', () => {
  it('cada usuario trae `telefono` (recortado) y `null` si no lo capturó; el perfil como tal no sale', async () => {
    const { svc } = armar([fila(10, { telefono: ' 222 111 0010 ' }), fila(11, { telefono: '' }), fila(12, { telefono: null }), fila(13, null)]);
    const r = (await svc.findAllVisible(GESTOR, undefined, EMPRESA)) as Array<Record<string, unknown>>;

    expect(r.map((u) => u['telefono'])).toEqual(['222 111 0010', null, null, null]);
    expect(r.every((u) => !('perfil' in u))).toBe(true);
    // Lo demás del listado sigue igual.
    expect(r[0]).toMatchObject({ id: 10, nombre: 'Persona 10', activeSessions: 2 });
    expect(r[0]).toHaveProperty('riskScore');
  });

  it('pide el teléfono en la misma consulta (no una por persona)', async () => {
    const { svc, prisma } = armar([fila(10, { telefono: '1' })]);
    await svc.findAllVisible(GESTOR, undefined, EMPRESA);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.user.findMany.mock.calls[0][0].include.perfil).toEqual({ select: { telefono: true } });
  });

  it('también en la versión paginada', async () => {
    const { svc } = armar([fila(10, { telefono: '222 111 0010' })]);
    const query = Object.assign(new PaginationQueryDto(), { page: 1, limit: 20 });
    const r: any = await svc.findAllVisible(GESTOR, query, EMPRESA);
    expect(r.data).toHaveLength(1);
    expect(r.data[0]).toMatchObject({ id: 10, telefono: '222 111 0010' });
    expect('perfil' in r.data[0]).toBe(false);
  });

  it('el recorte de quién ve a quién no cambia: RH y dirección ven el directorio; el personal, solo a sí mismo', async () => {
    const dir = armar([fila(10, { telefono: '1' })]);
    await dir.svc.findAllVisible(RH, undefined, EMPRESA);
    expect(JSON.stringify(dir.prisma.user.findMany.mock.calls[0][0].where)).not.toContain('"id":9');

    const propio = armar([fila(9, { telefono: '2' })]);
    await propio.svc.findAllVisible(PERSONAL, undefined, EMPRESA);
    // Sin permiso de directorio, la consulta pide únicamente su propio usuario (y de su empresa).
    expect(JSON.stringify(propio.prisma.user.findMany.mock.calls[0][0].where)).toContain('{"id":9}');
  });

  it('sin empresa activa no se lista a nadie', async () => {
    const { svc, prisma } = armar([]);
    await expect(svc.findAllVisible(GESTOR, undefined, null)).rejects.toThrow();
    expect(prisma.user.findMany).not.toHaveBeenCalled();
  });
});
