import { PanelGastosService } from './panel-gastos.service';

/** El panel entero de viáticos: al arquitecto, solo los suyos y los de los proyectos que lleva (Adam, 29-12-2026). */
describe('panel de gastos del arquitecto', () => {
  const dondeCon = async (actor: unknown) => {
    const servicio: any = new (PanelGastosService as any)({ viatico: { findMany: jest.fn().mockResolvedValue([]) } });
    servicio.conFirma = async (_r: unknown, filas: unknown) => filas;
    servicio.conNomina = async (filas: unknown) => filas;
    await servicio.panel(1, {}, actor);
    return servicio.prisma.viatico.findMany.mock.calls.at(-1)[0].where;
  };

  it('filtra los ajenos solo para él', async () => {
    const arq = await dondeCon({ id: 30, roleKey: 'arquitecto', permissions: ['viatics.manage'] });
    expect(arq.companyId).toBe(1);
    expect(arq.AND[0].OR).toEqual([{ usuarioId: 30 }, { proyecto: { responsableId: 30 } }, { destino: null, Activity: { project: { responsableId: 30 } } }]);
    expect((await dondeCon({ id: 5, roleKey: 'dir_operaciones' })).AND).toBeUndefined();
  });
});
