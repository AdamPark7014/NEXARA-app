import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AsistenteConocimientoService } from './asistente-conocimiento.service.js';
import { PLATFORM_DEVELOPER_EMAIL } from '../../common/platform-accounts.js';

const TEXTO = { ambito: 'PERSONAL', titulo: 'Vacaciones', contenido: 'Son 12 días el primer año de trabajo.', audiencia: 'TODOS' };

function armar(opts: { actual?: any; cuantos?: number; filas?: any[] } = {}) {
  const prisma = {
    asistenteConocimiento: {
      findMany: jest.fn().mockResolvedValue(opts.filas ?? []),
      findFirst: jest.fn().mockResolvedValue(opts.actual === undefined ? { id: 3, ...TEXTO, activo: true } : opts.actual),
      count: jest.fn().mockResolvedValue(opts.cuantos ?? 0),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 1, ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  } as any;
  return { svc: new AsistenteConocimientoService(prisma), prisma };
}

const ceo = { id: 1, roleKey: 'admin', email: PLATFORM_DEVELOPER_EMAIL };
const rh = { id: 30, roleKey: 'rh', email: 'tere@nexara.com.mx' };
const tecnico = { id: 5, roleKey: 'ing_campo', email: 'laura@nexara.com.mx' };

describe('AsistenteConocimientoService', () => {
  it('dirección administra todo; RH solo lo del personal; los demás, nada', async () => {
    const { svc } = armar();
    expect(svc.ambitosDe(ceo)).toEqual(['PERSONAL', 'CLIENTES']);
    expect(svc.ambitosDe({ id: 2, roleKey: 'tecnico', isSuperAdmin: true })).toEqual(['PERSONAL', 'CLIENTES']);
    expect(svc.ambitosDe(rh)).toEqual(['PERSONAL']);
    expect(svc.ambitosDe(tecnico)).toEqual([]);
    await expect(svc.listar(tecnico, 1)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(svc.crear(tecnico, 1, TEXTO)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('RH no escribe lo que se dice a los clientes ni lo ve en su lista', async () => {
    const { svc, prisma } = armar();
    await expect(svc.crear(rh, 1, { ...TEXTO, ambito: 'CLIENTES' })).rejects.toBeInstanceOf(ForbiddenException);
    await svc.listar(rh, 1);
    expect(prisma.asistenteConocimiento.findMany.mock.calls[0][0].where).toEqual({ companyId: 1, ambito: { in: ['PERSONAL'] } });
  });

  it('crea con la empresa de la sesión y respeta el tope de textos', async () => {
    const { svc, prisma } = armar();
    await svc.crear(rh, 1, TEXTO);
    expect(prisma.asistenteConocimiento.create.mock.calls[0][0].data).toMatchObject({ companyId: 1, creadoPorId: 30, ambito: 'PERSONAL', activo: true });
    const lleno = armar({ cuantos: 60 });
    await expect(lleno.svc.crear(rh, 1, TEXTO)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('editar no cambia el ámbito y exige que el texto sea de su empresa', async () => {
    const { svc, prisma } = armar();
    await svc.editar(rh, 1, 3, { ambito: 'CLIENTES', titulo: 'Vacaciones 2027' });
    expect(prisma.asistenteConocimiento.findFirst.mock.calls[0][0].where).toEqual({ id: 3, companyId: 1 });
    const cambio = prisma.asistenteConocimiento.updateMany.mock.calls[0][0];
    expect(cambio.where).toEqual({ id: 3, companyId: 1 });
    expect(cambio.data).toMatchObject({ titulo: 'Vacaciones 2027', actualizadoPorId: 30 });
    expect(cambio.data.ambito).toBeUndefined();
    const ajeno = armar({ actual: null });
    await expect(ajeno.svc.editar(rh, 1, 3, { titulo: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(ajeno.svc.borrar(rh, 1, 3)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('a la IA solo viajan los textos activos de las audiencias pedidas, y se recuerda un minuto', async () => {
    const { svc, prisma } = armar({ filas: [{ titulo: 'Vacaciones', contenido: 'Son 12 días.' }] });
    expect(await svc.paraIA(1, 'PERSONAL', ['TODOS', 'JEFES'])).toBe('## Vacaciones\nSon 12 días.');
    expect(prisma.asistenteConocimiento.findMany.mock.calls[0][0].where).toEqual({
      companyId: 1, ambito: 'PERSONAL', activo: true, audiencia: { in: ['TODOS', 'JEFES'] },
    });
    await svc.paraIA(1, 'PERSONAL', ['JEFES', 'TODOS']);
    expect(prisma.asistenteConocimiento.findMany).toHaveBeenCalledTimes(1);
    await svc.crear(ceo, 1, TEXTO);
    await svc.paraIA(1, 'PERSONAL', ['TODOS', 'JEFES']);
    expect(prisma.asistenteConocimiento.findMany).toHaveBeenCalledTimes(2);
  });
});
