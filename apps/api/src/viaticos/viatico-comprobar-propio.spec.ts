import { ViaticosService } from './viaticos.service.js';

/** 24-12-2026: quien gastó tecleaba un total sin fotos y el viático quedaba comprobado sin que nadie lo revisara. */
const VIATICO = { id: 50, usuarioId: 3, companyId: 7, estatus: 'Pagado', montoSolicitado: 1000, montoAprobado: 1000, montoComprobado: null, approvalTrail: [], tickets: [] as any[] };
const DUENO = { id: 3, nombre: 'Alejandro', permissions: ['viatics.create'] };
const ADMIN = { id: 1, nombre: 'Contabilidad', permissions: ['viatics.manage'] };

function armar() {
  const fila = { ...VIATICO, tickets: [] as any[] };
  const prisma: any = {
    viatico: {
      findFirst: jest.fn(async () => ({ ...fila })),
      update: jest.fn(async ({ data }: any) => ({ ...fila, ...data })),
    },
  };
  const gestion = {
    crearTicket: jest.fn(async (_s: any, _c: any, body: any, fotoUrl: string) => {
      fila.tickets.push({ id: 1, estado: 'PENDIENTE', monto: body.monto, fotoUrl, createdAt: new Date(), fechaHora: new Date() });
      return { id: 1, fotoUrl, yaEstaba: false };
    }),
  };
  const servicio = new ViaticosService(prisma, {} as any, {} as any, {} as any, { log: jest.fn(async () => undefined) } as any, undefined, undefined, gestion as any);
  return { servicio, prisma, gestion };
}

describe('comprobar el propio viático', () => {
  it('sin foto no se registra un total tecleado', async () => {
    const { servicio, prisma, gestion } = armar();
    await expect(servicio.comprobar(50, { montoComprobado: 1000 }, DUENO, 7)).rejects.toThrow(/foto de cada ticket/);
    expect(prisma.viatico.update).not.toHaveBeenCalled();
    expect(gestion.crearTicket).not.toHaveBeenCalled();
  });

  it('con foto (apps instaladas) queda un ticket por revisar y el viático sigue abierto', async () => {
    const { servicio, prisma, gestion } = armar();
    const foto = Buffer.from('foto');
    const r: any = await servicio.comprobar(50, { montoComprobado: 1000, ticketEvidenciaUrl: '/uploads/viatics/a', foto, nota: 'Gasolina' }, DUENO, 7);
    expect(gestion.crearTicket).toHaveBeenCalledWith(DUENO, 7, { viaticoId: 50, monto: 1000, notas: 'Gasolina' }, '/uploads/viatics/a', foto);
    expect(prisma.viatico.update).not.toHaveBeenCalled();
    expect(r.montoComprobado).toBeNull();
    expect(r.liquidacion).toMatchObject({ comprobacion: 'EN_REVISION', ticketsEnRevision: 1 });
  });

  it('quien administra viáticos registra el de otra persona como siempre', async () => {
    const { servicio, prisma } = armar();
    await servicio.comprobar(50, { montoComprobado: 900 }, ADMIN, 7);
    expect(prisma.viatico.update.mock.calls[0][0].data).toMatchObject({ montoComprobado: 900, comprobadoPorId: 1 });
  });
});
