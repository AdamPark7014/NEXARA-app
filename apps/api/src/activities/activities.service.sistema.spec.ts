import { BadRequestException } from '@nestjs/common';
import { ActivitiesService } from './activities.service.js';

/**
 * Adam (20-12-2026): «muchos sub apartados necesitan el campo otro y debes de poder especificar por escrito otro tipo».
 * El «Sistema» de la actividad (cámaras, control de acceso…, u «Otro: texto») se guarda ya normalizado.
 */
function preparar() {
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue({ isActive: true }) },
    clienteFinal: { findFirst: jest.fn().mockResolvedValue({ id: 3 }), create: jest.fn() },
    operationalProject: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn().mockResolvedValue(null) },
    activity: {
      create: jest.fn().mockRejectedValue(new Error('alto: se iba a guardar')),
      findFirst: jest.fn().mockResolvedValue({ id: 5, companyId: 7, responsableId: 8, creadoPorId: 9, estatus: 'Pendiente' }),
      update: jest.fn().mockRejectedValue(new Error('alto: se iba a guardar')),
    },
  };
  const parametros = { numero: jest.fn().mockResolvedValue(0) };
  const servicio = new ActivitiesService(prisma as any, {} as any, {} as any, undefined, undefined, undefined, undefined, undefined, undefined, parametros as any);
  return { servicio, prisma };
}

const base = { responsableId: 8, creadoPorId: 9, anNumber: 'AN-0901', titulo: 'Instalar cámaras en bodega' };

describe('«Sistema» al crear', () => {
  it('uno del catálogo se guarda con su nombre oficial', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.create({ ...base, sistema: 'camaras (cctv)' } as any, 7)).rejects.toThrow('alto');
    expect(prisma.activity.create.mock.calls[0][0].data.sistema).toBe('Cámaras (CCTV)');
  });

  it('«Otro: texto» se guarda limpio', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.create({ ...base, sistema: 'Otro:  Cercas   eléctricas ' } as any, 7)).rejects.toThrow('alto');
    expect(prisma.activity.create.mock.calls[0][0].data.sistema).toBe('Otro: Cercas eléctricas');
  });

  it('sin sistema, o vacío, no se guarda ninguno', async () => {
    const sin = preparar();
    await expect(sin.servicio.create({ ...base } as any, 7)).rejects.toThrow('alto');
    expect(sin.prisma.activity.create.mock.calls[0][0].data.sistema).toBeUndefined();
    const vacio = preparar();
    await expect(vacio.servicio.create({ ...base, sistema: '   ' } as any, 7)).rejects.toThrow('alto');
    expect(vacio.prisma.activity.create.mock.calls[0][0].data.sistema).toBeUndefined();
  });

  it('un «Otro» sin texto o demasiado corto se rechaza con su motivo y no guarda nada', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.create({ ...base, sistema: 'Otro' } as any, 7)).rejects.toThrow(BadRequestException);
    await expect(servicio.create({ ...base, sistema: 'Otro: ab' } as any, 7)).rejects.toThrow('Escribe al menos 3 caracteres del sistema');
    expect(prisma.activity.create).not.toHaveBeenCalled();
  });
});

describe('«Sistema» al editar', () => {
  it('se guarda normalizado y vacío lo quita', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.update(5, { sistema: 'ups' } as any, { id: 9 }, 7)).rejects.toThrow('alto');
    expect(prisma.activity.update.mock.calls[0][0].data.sistema).toBe('Energía y UPS');
    await expect(servicio.update(5, { sistema: null } as any, { id: 9 }, 7)).rejects.toThrow('alto');
    expect(prisma.activity.update.mock.calls[1][0].data.sistema).toBeNull();
  });

  it('un «Otro» sin texto se rechaza', async () => {
    const { servicio, prisma } = preparar();
    await expect(servicio.update(5, { sistema: 'Otro: x' } as any, { id: 9 }, 7)).rejects.toThrow('Escribe al menos 3 caracteres del sistema');
    expect(prisma.activity.update).not.toHaveBeenCalled();
  });
});
