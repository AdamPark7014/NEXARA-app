import { ProyectosProfesionalService } from './proyectos-profesional.service';

/**
 * La ficha del proyecto (`GET /proyectos/:id`) entrega sus actividades ya en orden de trabajo, para que web y
 * apps pinten la misma lista sin ordenar por su cuenta. La regla está en `proyecto-actividades-orden.ts`.
 */
const actividad = (id: number, dia: string, estatus = 'Pendiente') => ({
  id, anNumber: `AN-${id}`, titulo: `Día ${id}`, estatus, fechaInicio: new Date(`${dia}T15:00:00.000Z`),
  fechaEntregaEsperada: null, fechaFinalizacion: estatus === 'Finalizada' ? new Date(`${dia}T23:00:00.000Z`) : null,
  periodoInicio: null, periodoFin: null, projectMilestoneId: null, responsable: null,
});

describe('proyectos · detalle con las actividades en orden de trabajo', () => {
  it('lo abierto sale por el día en que toca y lo cerrado al final, aunque la base lo dé al revés', async () => {
    const prisma = {
      operationalProject: {
        findFirst: jest.fn().mockResolvedValue({
          id: 9, companyId: 7, title: 'Proyecto Norte', cotizacionId: null, cotizacion: null, budgetAmount: null, members: [],
          activities: [actividad(32, '2027-01-21'), actividad(31, '2027-01-20'), actividad(8, '2026-12-18'), actividad(7, '2026-12-17', 'Finalizada')],
        }),
      },
    };
    const service = new ProyectosProfesionalService(prisma as never);
    jest.spyOn(service as never, 'resumen').mockReturnValue({} as never);
    jest.spyOn(service as never, 'exigePapelEquipo').mockResolvedValue(false as never);

    const detalle = await service.detalle(9, 7);

    expect(detalle.activities.map((a: { id: number }) => a.id)).toEqual([8, 31, 32, 7]);
  });
});
