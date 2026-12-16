import { ContactMessagesService } from './contact-messages.service.js';

function armar(existente: { id: number; notes: string | null } | null = null) {
  const prisma = {
    companyProfile: { findFirst: jest.fn().mockResolvedValue({ id: 1 }) },
    salesLead: {
      findFirst: jest.fn().mockResolvedValue(existente),
      create: jest.fn().mockImplementation(async ({ data }: any) => ({ id: 70, ...data })),
      update: jest.fn().mockImplementation(async ({ where, data }: any) => ({ id: where.id, ...data })),
    },
  } as any;
  const realtime = { emitToCompany: jest.fn() } as any;
  const svc = new ContactMessagesService(prisma, realtime, {} as any);
  const aviso = jest.spyOn(svc as any, 'sendInternalNotification').mockResolvedValue(undefined);
  return { svc, prisma, realtime, aviso };
}

const DATOS = { nombre: 'Ana López', telefono: '2221234567', correo: null, notas: 'Lo que preguntó:\n• ¿Instalan cámaras en Tlaxcala?', pagina: '/servicios' };

describe('ContactMessagesService.crearProspectoDeAsistente', () => {
  let aviso: jest.SpyInstance;
  beforeEach(() => {
    aviso = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => aviso.mockRestore());

  it('crea el prospecto en el CRM con origen «asistente-web», sin correo obligatorio, y avisa a ventas', async () => {
    const { svc, prisma, realtime, aviso: correo } = armar();
    expect(await svc.crearProspectoDeAsistente(DATOS)).toEqual({ id: 70, nuevo: true });
    const data = prisma.salesLead.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ name: 'Ana López', phone: '2221234567', email: null, source: 'asistente-web', status: 'NEW', companyId: 1 });
    expect(data.notes).toContain('¿Instalan cámaras en Tlaxcala?');
    expect(data.notes).toContain('Página: /servicios');
    expect(data.score).toBeGreaterThanOrEqual(45);
    expect(realtime.emitToCompany).toHaveBeenCalledWith(1, 'leads:changed', expect.objectContaining({ type: 'created' }));
    expect(correo).toHaveBeenCalledWith(expect.objectContaining({ category: 'VENTAS', name: 'Ana López', phone: '2221234567', source: 'asistente-web' }));
  });

  it('si ya era prospecto (mismo WhatsApp o correo) no lo duplica: le agrega la nota', async () => {
    const { svc, prisma } = armar({ id: 12, notes: 'Nota anterior' });
    expect(await svc.crearProspectoDeAsistente({ ...DATOS, correo: 'ana@empresa.mx' })).toEqual({ id: 12, nuevo: false });
    expect(prisma.salesLead.findFirst.mock.calls[0][0].where).toEqual({
      companyId: 1,
      OR: [{ phone: '2221234567' }, { email: 'ana@empresa.mx' }],
    });
    expect(prisma.salesLead.create).not.toHaveBeenCalled();
    const notas = prisma.salesLead.update.mock.calls[0][0].data.notes as string;
    expect(notas.startsWith('Nota anterior\n\n')).toBe(true);
    expect(notas).toContain('¿Instalan cámaras en Tlaxcala?');
  });

  it('si el correo de aviso falla, el prospecto queda guardado', async () => {
    const { svc, aviso: correo } = armar();
    correo.mockRejectedValue(new Error('SMTP caído'));
    await expect(svc.crearProspectoDeAsistente(DATOS)).resolves.toEqual({ id: 70, nuevo: true });
  });

  it('sin WhatsApp ni correo no crea nada', async () => {
    const { svc, prisma } = armar();
    await expect(svc.crearProspectoDeAsistente({ ...DATOS, telefono: null })).rejects.toThrow();
    expect(prisma.salesLead.create).not.toHaveBeenCalled();
  });
});
