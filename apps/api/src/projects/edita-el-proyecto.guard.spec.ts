import { ForbiddenException, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PERMISSIONS } from '../common/permissions.js';
import { EditaElProyectoGuard, SOLO_QUIEN_LO_LLEVA } from './edita-el-proyecto.guard.js';
import { OperationalProjectsController } from './operational-projects.controller.js';
import { ProyectosProfesionalController } from './proyectos-profesional.controller.js';

const proyecto = { responsableId: 5, vendorId: 7, cotizacion: { createdById: 8 }, cotizacionesLigadas: [{ createdById: 9 }] };

function preparar(fila: unknown = proyecto) {
  const findUnique = jest.fn(async () => fila);
  const guard = new EditaElProyectoGuard(new Reflector(), { operationalProject: { findUnique } } as never);
  const pasa = (user: unknown, handler: unknown = ProyectosProfesionalController.prototype.actualizar, id = '3') =>
    guard.canActivate({
      getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => ({ user, params: { id } }) }),
    } as unknown as ExecutionContext);
  return { pasa, findUnique };
}

const administrativo = (id: number) => ({ id, roleKey: 'administrativo', permissions: [PERMISSIONS.CONSOLE_ACCESS] });

describe('quién cambia un proyecto', () => {
  it('su responsable, quien lo vendió y quien lo cotizó, aunque no administren actividades', async () => {
    const { pasa } = preparar();
    for (const id of [5, 7, 8, 9]) await expect(pasa(administrativo(id))).resolves.toBe(true);
  });

  it('los demás de su mismo puesto no, y se les dice por qué', async () => {
    const { pasa } = preparar();
    await expect(pasa(administrativo(6))).rejects.toThrow(new ForbiddenException(SOLO_QUIEN_LO_LLEVA));
  });

  it('un proyecto que no existe tampoco', async () => {
    await expect(preparar(null).pasa(administrativo(5))).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('quien administra actividades pasa como siempre, sin consultar de más', async () => {
    const { pasa, findUnique } = preparar();
    await expect(pasa({ id: 6, roleKey: 'coord_operaciones', permissions: [PERMISSIONS.ACTIVITIES_MANAGE] })).resolves.toBe(true);
    await expect(pasa({ id: 1, isSuperAdmin: true, permissions: [] })).resolves.toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('ver el proyecto no pasa por aquí', async () => {
    const { pasa, findUnique } = preparar();
    await expect(pasa(administrativo(6), ProyectosProfesionalController.prototype.detalle)).resolves.toBe(true);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('sin administrar actividades, la actividad del proyecto solo se la pone a sí mismo', () => {
    const createProjectActivity = jest.fn(async () => ({ id: 1 }));
    const c = new OperationalProjectsController({ createProjectActivity } as never, {} as never);
    expect(() => c.createActivity(3, { responsableId: 12 } as never, administrativo(5), 2)).toThrow(ForbiddenException);
    expect(createProjectActivity).not.toHaveBeenCalled();
    c.createActivity(3, { responsableId: 5 } as never, administrativo(5), 2);
    c.createActivity(3, { responsableId: 12 } as never, { id: 6, permissions: [PERMISSIONS.ACTIVITIES_MANAGE] }, 2);
    expect(createProjectActivity).toHaveBeenCalledTimes(2);
  });
});
