import { NotFoundException } from '@nestjs/common';
import { TeamBoardService } from './team-board.service';

/**
 * Mi equipo (GET /me/board y /me/board/:userId): cada tarjeta trae el `telefono` del perfil (`UserProfile.telefono`)
 * de la persona, que es quien mira ya tiene dentro de su alcance. Fuera de su alcance no hay tarjeta, y por tanto
 * tampoco teléfono.
 */
const AHORA = new Date('2026-12-14T18:00:00.000Z');

const base = { avatarUrl: null, puesto: 'Ingeniero', roleKey: 'ing_campo' };
const LUIS = { id: 7, nombre: 'Luis', email: 'direccion.operaciones@nexara.com.mx', ...base, roleKey: 'coord_operaciones', managerId: 1, perfil: { telefono: '222 000 0007' } };
const ANA = { id: 13, nombre: 'Ana', email: 'ana@demo.invalid', ...base, managerId: 7, perfil: { telefono: ' 222 000 0013 ' } };
const BETO = { id: 14, nombre: 'Beto', email: 'beto@demo.invalid', ...base, managerId: 7, perfil: { telefono: null } };
const CARO = { id: 15, nombre: 'Caro', email: 'caro@demo.invalid', ...base, managerId: 7, perfil: null };
// Trabaja en la misma empresa pero reporta a otra rama: Luis no la ve.
const AJENA = { id: 40, nombre: 'Ajena', email: 'ajena@demo.invalid', ...base, managerId: 30, perfil: { telefono: '222 999 9999' } };

function armar() {
  const prisma = {
    user: { findMany: jest.fn().mockResolvedValue([LUIS, ANA, BETO, CARO, AJENA]) },
    activityAssignee: { findMany: jest.fn().mockResolvedValue([]) },
    activity: { findMany: jest.fn().mockResolvedValue([]) },
    attendance: { findMany: jest.fn().mockResolvedValue([]) },
    lunchBreak: { findMany: jest.fn().mockResolvedValue([]) },
    locationTracking: { findMany: jest.fn().mockResolvedValue([]) },
    activityPeerRequest: { count: jest.fn().mockResolvedValue(0) },
  };
  return { prisma, servicio: new TeamBoardService(prisma as never) };
}

const MANDO = { id: 7, email: LUIS.email, roleKey: 'coord_operaciones' };

describe('Mi equipo · teléfono en la tarjeta', () => {
  beforeEach(() => jest.useFakeTimers({ now: AHORA }));
  afterEach(() => jest.useRealTimers());

  it('cada tarjeta trae el teléfono (recortado) o null; sin la persona fuera de su alcance', async () => {
    const { servicio } = armar();
    const tablero = await servicio.getBoard(MANDO, 1);
    const tel = Object.fromEntries(tablero.users.map((u) => [u.id, u.telefono]));

    expect(tel).toMatchObject({ 13: '222 000 0013', 14: null, 15: null });
    // La rama de otro jefe no está en el tablero, así que su número no viaja en ninguna parte.
    expect(tablero.users.map((u) => u.id)).not.toContain(40);
    expect(JSON.stringify(tablero)).not.toContain('9999');
  });

  it('pide el teléfono en la misma consulta de personas (no una por tarjeta)', async () => {
    const { servicio, prisma } = armar();
    await servicio.getBoard(MANDO, 1);
    expect(prisma.user.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.user.findMany.mock.calls[0]![0].select.perfil).toEqual({ select: { telefono: true } });
  });

  it('la tarjeta de una persona (/me/board/:userId) también lo trae; si no es de su alcance, 404', async () => {
    const { servicio } = armar();
    const tarjeta = await servicio.getBoardUser(MANDO, 1, 13);
    expect(tarjeta.telefono).toBe('222 000 0013');
    await expect(servicio.getBoardUser(MANDO, 1, 40)).rejects.toBeInstanceOf(NotFoundException);
  });
});
