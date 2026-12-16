import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ProyectosProfesionalService } from './proyectos-profesional.service';

/**
 * Punto 3.10 (Adam, 13-12-2026): «cuando te aparezca a quién puedes agregar en un proyecto, te aparezca que están
 * en otro proyecto y que si los pasas a ese proyecto se van a quitar del otro proyecto… Y esto solo lo pueden hacer
 * los project managers de los proyectos.»
 */
const EMPRESA = 1;
const DAVID = { id: 2, isSuperAdmin: false }; // lleva el proyecto 7
const DANIELA = { id: 30, isSuperAdmin: false }; // gestiona actividades, pero no lleva el 7
const CHRISTIAN = { id: 1, isSuperAdmin: true };
const PEDRO = 15;

function armar(otros: Array<{ id: number; title: string; responsableId: number | null }> = [{ id: 4, title: 'CCTV Plaza Norte', responsableId: 8 }]) {
  const prisma: any = {
    operationalProject: {
      findFirst: jest.fn(async () => ({ id: 7, companyId: EMPRESA, title: 'Renovación CCTV IPADE', responsableId: DAVID.id })),
      findMany: jest.fn(async () => otros),
      update: jest.fn(async () => ({})),
    },
    user: { findFirst: jest.fn(async () => ({ id: PEDRO, nombre: 'Pedro Ruiz' })) },
    projectMember: {
      upsert: jest.fn(async () => ({})),
      deleteMany: jest.fn(async () => ({ count: otros.length })),
    },
  };
  const avisos = { createNotification: jest.fn(async () => ({})) };
  const s = new ProyectosProfesionalService(prisma, undefined, undefined, undefined, undefined, avisos as any);
  // El alcance (a quién puedes poner) y el detalle tienen sus propias pruebas.
  jest.spyOn(s, 'assertAlcanzaA').mockResolvedValue(undefined);
  jest.spyOn(s, 'detalle').mockResolvedValue({ id: 7 } as any);
  return { s, prisma, avisos };
}

const dto = (moverDe?: number[]) => ({ userId: PEDRO, role: 'INSTALADOR', notas: 'Coloca las cámaras', ...(moverDe ? { moverDe } : {}) }) as any;

describe('3.10 · traer a alguien que está en otro proyecto', () => {
  it('sumar a alguien sin moverlo no toca sus otros proyectos', async () => {
    const { s, prisma } = armar();
    await s.agregarMiembro(7, dto(), DANIELA, EMPRESA);
    expect(prisma.projectMember.upsert).toHaveBeenCalled();
    expect(prisma.projectMember.deleteMany).not.toHaveBeenCalled();
  });

  it('quien lleva el proyecto lo trae y sale del otro', async () => {
    const { s, prisma } = armar();
    await s.agregarMiembro(7, dto([4]), DAVID, EMPRESA);

    expect(prisma.operationalProject.findMany.mock.calls[0][0].where).toEqual({
      id: { in: [4] },
      companyId: EMPRESA,
      deletedAt: null,
      status: { in: ['PLANNED', 'ACTIVE', 'ON_HOLD'] },
    });
    expect(prisma.projectMember.upsert).toHaveBeenCalled();
    expect(prisma.projectMember.deleteMany).toHaveBeenCalledWith({ where: { userId: PEDRO, projectId: { in: [4] } } });
  });

  it('dirección también puede', async () => {
    const { s, prisma } = armar();
    await s.agregarMiembro(7, dto([4]), CHRISTIAN, EMPRESA);
    expect(prisma.projectMember.deleteMany).toHaveBeenCalled();
  });

  it('quien no lleva el proyecto no puede sacar a nadie de otro, y no se escribe nada', async () => {
    const { s, prisma } = armar();
    await expect(s.agregarMiembro(7, dto([4]), DANIELA, EMPRESA)).rejects.toThrow(ForbiddenException);
    await expect(s.agregarMiembro(7, dto([4]), DANIELA, EMPRESA)).rejects.toThrow('Solo quien lleva el proyecto puede traer a alguien que está en otro.');
    expect(prisma.projectMember.upsert).not.toHaveBeenCalled();
    expect(prisma.projectMember.deleteMany).not.toHaveBeenCalled();
  });

  it('al responsable de otro proyecto no se le saca de su proyecto: lo dice con el nombre', async () => {
    const { s, prisma } = armar([{ id: 4, title: 'CCTV Plaza Norte', responsableId: PEDRO }]);
    await expect(s.agregarMiembro(7, dto([4]), DAVID, EMPRESA)).rejects.toThrow(BadRequestException);
    await expect(s.agregarMiembro(7, dto([4]), DAVID, EMPRESA)).rejects.toThrow(
      'Pedro Ruiz es responsable de «CCTV Plaza Norte»: allá primero nombren a otro responsable.',
    );
    expect(prisma.projectMember.upsert).not.toHaveBeenCalled();
    expect(prisma.projectMember.deleteMany).not.toHaveBeenCalled();
  });

  it('solo sale de proyectos vivos de la empresa: lo que no se encontró no se toca, y este mismo proyecto se ignora', async () => {
    const { s, prisma } = armar([{ id: 4, title: 'CCTV Plaza Norte', responsableId: 8 }]);
    await s.agregarMiembro(7, dto([4, 99, 7, 4]), DAVID, EMPRESA);
    expect(prisma.operationalProject.findMany.mock.calls[0][0].where.id).toEqual({ in: [4, 99] });
    expect(prisma.projectMember.deleteMany).toHaveBeenCalledWith({ where: { userId: PEDRO, projectId: { in: [4] } } });
  });

  it('le avisa a quien lleva el otro proyecto que perdió a esa persona', async () => {
    const { s, avisos } = armar();
    await s.agregarMiembro(7, dto([4]), DAVID, EMPRESA);
    expect(avisos.createNotification).toHaveBeenCalledTimes(1);
    expect(avisos.createNotification.mock.calls[0][0]).toMatchObject({
      userId: 8,
      title: 'Pedro Ruiz salió del equipo de «CCTV Plaza Norte»',
      message: 'Pasó al proyecto «Renovación CCTV IPADE». Revisa la fecha esperada de tu proyecto y a quién le pasas su trabajo.',
      relatedUrl: '/erp/proyectos/4',
      triggerUserId: DAVID.id,
      companyId: EMPRESA,
    });
  });

  it('no se avisa a uno mismo, y si el aviso falla la persona igual queda movida', async () => {
    const propio = armar([{ id: 4, title: 'CCTV Plaza Norte', responsableId: DAVID.id }]);
    await propio.s.agregarMiembro(7, dto([4]), DAVID, EMPRESA);
    expect(propio.avisos.createNotification).not.toHaveBeenCalled();

    const roto = armar();
    roto.avisos.createNotification.mockRejectedValue(new Error('sin correo'));
    await expect(roto.s.agregarMiembro(7, dto([4]), DAVID, EMPRESA)).resolves.toEqual({ id: 7 });
    expect(roto.prisma.projectMember.deleteMany).toHaveBeenCalled();
  });
});
