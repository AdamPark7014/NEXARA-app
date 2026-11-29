import { diffSeguido } from '../common/expediente/expediente';
import { VehiclesController } from './vehicles.controller';
import { VehiclesService } from './vehicles.service';

/** El expediente de una unidad: quién hizo el cambio, y que una unidad que desaparece a la mitad no tumbe el PATCH. */
const UNIDAD = { id: 3, companyId: 7, nombre: 'Camioneta 1', placas: 'TXA-12-34', estatus: 'Disponible', activo: true, assignedToId: null };

function build(despues: Record<string, unknown> | null = { ...UNIDAD, assignedToId: 12 }) {
  const prisma = {
    vehicleAsset: {
      findFirst: jest.fn().mockResolvedValue({ ...UNIDAD }),
      update: jest.fn().mockResolvedValue(despues),
    },
  };
  const expediente = { registrar: jest.fn().mockResolvedValue(1) };
  const service = new VehiclesService(prisma as never, { notifyVehicleRequested: jest.fn() } as never, undefined, expediente as never);
  return { service, prisma, expediente };
}

describe('vehículos · updateAsset y el expediente', () => {
  it('guarda quién hizo el cambio', async () => {
    const { service, expediente } = build();
    await service.updateAsset(3, { assignedToId: 12 }, 7, 44);
    expect(expediente.registrar).toHaveBeenCalledTimes(1);
    const cambio = expediente.registrar.mock.calls[0][0];
    expect(cambio).toMatchObject({ tipo: 'VehicleAsset', registroId: 3, companyId: 7, autorId: 44 });
    expect(diffSeguido('VehicleAsset', cambio.antes, cambio.despues)).toEqual({ assignedToId: { antes: null, despues: 12 } });
  });

  it('sin actor (otros llamadores) el cambio se registra sin autor, como antes', async () => {
    const { service, expediente } = build();
    await service.updateAsset(3, { assignedToId: 12 }, 7);
    expect(expediente.registrar.mock.calls[0][0].autorId).toBeNull();
  });

  it('si el update devuelve null (la unidad desapareció entre la lectura y el guardado) no lanza y no registra', async () => {
    const { service, expediente } = build(null);
    await expect(service.updateAsset(3, { activo: false }, 7, 44)).resolves.toBeNull();
    expect(expediente.registrar).not.toHaveBeenCalled();
  });

  it('la empresa del cambio sale de la fila guardada, y si falta, de la petición', async () => {
    const a = build({ ...UNIDAD, companyId: 9 });
    await a.service.updateAsset(3, { activo: false }, 7, 44);
    expect(a.expediente.registrar.mock.calls[0][0].companyId).toBe(9);
    const b = build({ id: 3, assignedToId: 12 });
    await b.service.updateAsset(3, { activo: false }, 7, 44);
    expect(b.expediente.registrar.mock.calls[0][0].companyId).toBe(7);
  });
});

describe('vehículos · PATCH inventory/:id', () => {
  it('el controlador pasa quién es el usuario de la sesión', async () => {
    const updateAsset = jest.fn().mockResolvedValue({});
    const controlador = new VehiclesController({ updateAsset } as never, {} as never, {} as never, {} as never, {} as never);
    await controlador.updateInventory('3', { assignedToId: 12 }, 7, { id: 44, nombre: 'Ana' });
    expect(updateAsset).toHaveBeenCalledWith(3, { assignedToId: 12 }, 7, 44);
    await controlador.updateInventory('3', { activo: false }, 7, undefined);
    expect(updateAsset).toHaveBeenLastCalledWith(3, { activo: false }, 7, null);
  });
});
