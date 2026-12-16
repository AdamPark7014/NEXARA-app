import { ActivitiesService } from './activities.service.js';

/**
 * Adam (16-12-2026): un traslado sigue en Operativo, pero «que sí tengan que ponerle… de qué proyecto es o de qué
 * servicio», y con el título «Traslado Tlaxcala» el sistema «detecte qué cliente es y puedan cambiarlo si está mal».
 */
const ABIERTOS = [
  { id: 11, title: 'Videovigilancia planta Tlaxcala', clientId: 4, client: { name: 'Ánfora Industrial', city: 'Tlaxcala', state: 'Tlaxcala' } },
  { id: 12, title: 'Migración Centro de monitoreo', clientId: 7, client: { name: 'IPADE', city: null, state: null } },
  { id: 13, title: 'Renovación CCTV', clientId: 7, client: { name: 'IPADE', city: null, state: null } },
];

function preparar(exigir = 1) {
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ isActive: true }) },
    operationalProject: {
      findMany: jest.fn().mockResolvedValue(ABIERTOS),
      findFirst: jest.fn(async ({ where }: any) => ABIERTOS.find((p) => p.id === where.id) ?? null),
    },
    activity: { create: jest.fn().mockRejectedValue(new Error('alto: se iba a guardar')) },
  };
  const parametros = { numero: jest.fn().mockResolvedValue(exigir) };
  const servicio = new ActivitiesService(prisma as any, {} as any, {} as any, undefined, undefined, undefined, undefined, undefined, undefined, parametros as any);
  return { servicio, prisma, parametros };
}

const base = { responsableId: 8, creadoPorId: 9, anNumber: 'AN-0900' };

describe('alta de un traslado: siempre de un proyecto o servicio', () => {
  it('«Traslado Tlaxcala» se liga solo al proyecto y al cliente de Tlaxcala', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.create({ ...base, titulo: 'Traslado Tlaxcala' }, 7)).rejects.toThrow('alto');
    expect(prisma.operationalProject.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { companyId: 7, deletedAt: null, status: { notIn: ['COMPLETED', 'CANCELLED'] } } }),
    );
    expect(prisma.activity.create.mock.calls[0][0].data).toMatchObject({ projectId: 11, clientId: 4 });
  });

  it('lo que la persona eligió no se cambia', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.create({ ...base, titulo: 'Traslado Tlaxcala', projectId: 12 }, 7)).rejects.toThrow('alto');
    expect(prisma.operationalProject.findMany).not.toHaveBeenCalled();
    expect(prisma.activity.create.mock.calls[0][0].data).toMatchObject({ projectId: 12, clientId: 7 });
  });

  it('si el cliente es claro pero tiene varios proyectos, pide cuál', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.create({ ...base, titulo: 'Traslado IPADE' }, 7)).rejects.toThrow(
      'Este traslado parece de IPADE: elige cuál de sus proyectos.',
    );
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  it('sin pista en el título, pide de qué proyecto o servicio es', async () => {
    const { servicio, prisma, parametros } = preparar();
    await expect(servicio.create({ ...base, titulo: 'Traslado a la planta' }, 7)).rejects.toThrow(
      '¿De qué proyecto o servicio es este traslado?',
    );
    expect(parametros.numero).toHaveBeenCalledWith('traslados.exigir_destino', 7);
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });

  it('con el parámetro en 0 se guarda sin dueño, o solo con el cliente si se sabe', async () => {
    const libre = preparar(0);
    await expect(libre.servicio.create({ ...base, titulo: 'Traslado a la planta' }, 7)).rejects.toThrow('alto');
    expect(libre.prisma.activity.create.mock.calls[0][0].data.projectId).toBeUndefined();
    const soloCliente = preparar(0);
    await expect(soloCliente.servicio.create({ ...base, titulo: 'Traslado IPADE' }, 7)).rejects.toThrow('alto');
    expect(soloCliente.prisma.activity.create.mock.calls[0][0].data).toMatchObject({ clientId: 7 });
  });

  it('una actividad que no es traslado no se toca', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.create({ ...base, titulo: 'Revisar NVR de Tlaxcala' }, 7)).rejects.toThrow('alto');
    expect(prisma.operationalProject.findMany).not.toHaveBeenCalled();
    expect(prisma.activity.create.mock.calls[0][0].data.projectId).toBeUndefined();
  });
});

describe('propuesta de traslado para el formulario', () => {
  it('dice a qué proyecto se va a ligar y si se exige', async () => {
    const { servicio } = preparar();
    await expect(servicio.propuestaDeTraslado('Traslado Tlaxcala', 7)).resolves.toEqual({
      esTraslado: true,
      exigir: true,
      propuesta: expect.objectContaining({ proyectoId: 11, clienteId: 4, texto: 'Proyecto «Videovigilancia planta Tlaxcala» de Ánfora Industrial (por «Tlaxcala»)' }),
    });
  });

  it('un título que no es traslado no busca nada', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.propuestaDeTraslado('Revisar NVR', 7)).resolves.toEqual({ esTraslado: false, exigir: true, propuesta: null });
    expect(prisma.operationalProject.findMany).not.toHaveBeenCalled();
  });
});
