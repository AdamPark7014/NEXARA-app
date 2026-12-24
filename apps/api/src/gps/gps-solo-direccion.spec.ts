import { ForbiddenException } from '@nestjs/common';
import { GpsService } from './gps.service.js';
import { PERMISSIONS } from '../common/permissions.js';

/**
 * El GPS en vivo es de dirección y Tere; Luis y David, solo el de su gente (Adam, 24-12-2026).
 *
 * Antes, cualquiera con `gps.manage` veía el mapa del equipo, y con
 * `attendance.manage` el recorrido completo de sus subordinados. Eso es seguir
 * a alguien por la ciudad; para comprobar que llegó están su checada, el punto
 * desde el que fichó y su distancia al sitio (contrato del viernes 18-09, A).
 */

function build() {
  const prisma: any = {
    user: { findMany: jest.fn().mockResolvedValue([{ id: 9 }]) },
    locationTracking: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
    },
    attendanceDay: { findFirst: jest.fn().mockResolvedValue({ isOpen: true }) },
  };
  return { service: new GpsService(prisma as any), prisma };
}

const christian = {
  id: 1,
  email: 'gerencia@nexara.com.mx',
  permissions: [PERMISSIONS.GPS_MANAGE],
};
const claudia = { id: 2, email: 'claudia.bernal@nexara.com.mx', permissions: [] as string[] };
const coordinador = {
  id: 3,
  email: 'coordinador@nexara.com.mx',
  permissions: [PERMISSIONS.GPS_MANAGE, PERMISSIONS.ATTENDANCE_MANAGE, PERMISSIONS.CONSOLE_ADMIN],
  isSuperAdmin: true,
};

describe('mapa del equipo', () => {
  it('Christian lo ve', async () => {
    const { service } = build();
    await expect(service.findTeamLocations(christian as any, 7)).resolves.toEqual([]);
  });

  it('Claudia, su cuenta de pruebas, también', async () => {
    const { service } = build();
    await expect(service.findTeamLocations(claudia as any, 7)).resolves.toEqual([]);
  });

  it('Tere (RH) también: «CEO y Tere todos, cada quien lo suyo» (Adam, 21-12-2026)', async () => {
    const { service } = build();
    const tere = { id: 23, email: 'tere.garcia@nexara.com.mx', roleKey: 'rh', permissions: [] as string[] };
    await expect(service.findTeamLocations(tere as any, 7)).resolves.toEqual([]);
    await expect(service.getTrajectoryForUser(tere as any, 9, '2026-09-17', 7)).resolves.toEqual([]);
  });

  it('un coordinador con gps.manage y console.admin, no', async () => {
    const { service, prisma } = build();
    await expect(service.findTeamLocations(coordinador as any, 7)).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.locationTracking.findMany).not.toHaveBeenCalled();
  });
});

describe('trayectoria del día', () => {
  it('la de un subordinado ya no es asunto de su encargado', async () => {
    const { service } = build();
    await expect(
      service.getTrajectoryForUser(coordinador as any, 9, '2026-09-17', 7),
    ).rejects.toThrow(/el jefe de cada quien/);
  });

  it('ni la suya propia: el recorrido es telemetría, no asistencia', async () => {
    const { service } = build();
    await expect(
      service.getTrajectoryForUser(coordinador as any, coordinador.id, '2026-09-17', 7),
    ).rejects.toThrow(ForbiddenException);
  });

  it('dirección sí, la de quien sea', async () => {
    const { service } = build();
    await expect(
      service.getTrajectoryForUser(christian as any, 9, '2026-09-17', 7),
    ).resolves.toEqual([]);
  });
});

describe('Luis y David: solo su gente (Adam, 24-12-2026)', () => {
  // 7 Luis (servicios) → 8 David → 27 técnico; 40 no le reporta a ninguno.
  const EMPRESA = [
    { id: 7, email: 'luis@ejemplo.test', managerId: 1 },
    { id: 8, email: 'david@ejemplo.test', managerId: 7 },
    { id: 27, email: 'tecnico@ejemplo.test', managerId: 8 },
    { id: 40, email: 'otra@ejemplo.test', managerId: 1 },
  ];
  const luis = { id: 7, email: 'luis@ejemplo.test', roleKey: 'dir_operaciones' };
  const david = { id: 8, email: 'david@ejemplo.test', roleKey: 'coord_operaciones' };

  function conEmpresa() {
    const { service, prisma } = build();
    prisma.user.findMany = jest.fn(async ({ where }: any) =>
      EMPRESA.filter((p) => !where.id || where.id.in.includes(p.id)),
    );
    return { service, prisma };
  }
  const pedidos = (prisma: any) => [...prisma.locationTracking.findMany.mock.calls[0][0].where.usuarioId.in].sort((a: number, b: number) => a - b);

  it('David ve a su técnico y no a su jefe ni a otra área', async () => {
    const { service, prisma } = conEmpresa();
    await service.findTeamLocations(david as any, 7);
    expect(pedidos(prisma)).toEqual([8, 27]);
  });

  it('Luis ve también a quien le reporta a David', async () => {
    const { service, prisma } = conEmpresa();
    await service.findTeamLocations(luis as any, 7);
    expect(pedidos(prisma)).toEqual([7, 8, 27]);
  });

  it('el recorrido, igual: el de su técnico sí, el de su jefe y el de otra área no', async () => {
    const { service } = conEmpresa();
    await expect(service.getTrajectoryForUser(david as any, 27, '2026-12-23', 7)).resolves.toEqual([]);
    await expect(service.getTrajectoryForUser(david as any, 7, '2026-12-23', 7)).rejects.toThrow(/te reporta/);
    await expect(service.getTrajectoryForUser(luis as any, 40, '2026-12-23', 7)).rejects.toThrow(/te reporta/);
  });
});

describe('un punto suelto por id', () => {
  it('no sale de la empresa de quien pregunta', async () => {
    const { service, prisma } = build();
    await service.findOneWithUser(55, 7);
    expect(prisma.locationTracking.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ id: 55, companyId: 7 }) }),
    );
  });
});
