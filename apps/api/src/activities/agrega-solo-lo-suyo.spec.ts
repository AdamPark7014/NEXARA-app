import { ForbiddenException } from '@nestjs/common';
import { ActivitiesService } from './activities.service';
import { SOLO_TUS_TAREAS } from './asignacion-departamento';

/**
 * Adam, 28-12-2026: Lizeth, ventas y finanzas «no tienen por qué agregar para otras personas». La regla está en el alta
 * misma, así que proyectos, reuniones y el plan de Supervisión no la brincan. El responsable desactivado sirve de tope: si
 * se llega a él, la regla dejó pasar.
 */
const PASO = /está desactivado/;
function build(roleKey: string, email = 'persona@prueba.test') {
  const findUnique = jest.fn(async ({ where }: { where: { id: number } }) =>
    where.id === 1 ? { roleKey, email, isActive: false, nombre: 'Quien crea' } : { isActive: false, nombre: 'Otra' },
  );
  const prisma = { user: { findUnique }, activity: { findFirst: jest.fn(), create: jest.fn() } };
  return new ActivitiesService(prisma as never, {} as never, { publishEntityLifecycle: jest.fn() } as never);
}
const alta = (responsableId: number) => ({ titulo: 'Revisión', creadoPorId: 1, responsableId }) as never;

describe('agregar tareas para otra persona', () => {
  it.each(['coord_admin', 'administrativo', 'coord_ventas', 'vendedor'])('%s no puede', async (rol) => {
    await expect(build(rol).create(alta(2), 1)).rejects.toThrow(new ForbiddenException(SOLO_TUS_TAREAS));
  });

  it('para sí misma sí', async () => {
    await expect(build('administrativo').create(alta(1), 1)).rejects.toThrow(PASO);
  });

  it('si la aceptó quien la va a hacer, sí', async () => {
    await expect(build('administrativo').create(alta(2), 1, { aceptada: true })).rejects.toThrow(PASO);
  });

  it('coordinación de operaciones y dirección siguen igual', async () => {
    await expect(build('coord_operaciones').create(alta(2), 1)).rejects.toThrow(PASO);
    await expect(build('dir_operaciones').create(alta(2), 1)).rejects.toThrow(PASO);
  });
});
