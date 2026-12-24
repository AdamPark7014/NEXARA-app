import { ExpedienteService } from './expediente.service.js';

function crear() {
  const prisma: any = {
    user: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
    },
    userProfile: { upsert: jest.fn() },
    userDocument: { create: jest.fn(), findFirst: jest.fn(), deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    incidenciaPersonal: { findMany: jest.fn().mockResolvedValue([]) },
    leaveRequest: { findMany: jest.fn().mockResolvedValue([]), updateMany: jest.fn() },
    empleadoEvento: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
    empleadoPerfil: { upsert: jest.fn() },
    solicitudAprobacionRh: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
  };
  const aprobaciones = {
    idsDireccion: jest.fn().mockResolvedValue([1]),
    crear: jest.fn().mockResolvedValue({ id: 9, estado: 'PENDIENTE' }),
    decidir: jest.fn().mockResolvedValue({ id: 9, estado: 'APROBADA' }),
    cancelarCambioRh: jest.fn().mockResolvedValue({ ok: true }),
  };
  prisma.$transaction = jest.fn((f: any) => f(prisma));
  return { servicio: new ExpedienteService(prisma, aprobaciones as any), prisma, aprobaciones };
}

const rh = { id: 10, email: 'tere@nexara.com.mx', roleKey: 'rh', isActive: true, nombre: 'Tere' };
const jefe = { id: 8, email: 'jefe@nexara.com.mx', roleKey: 'coord_operaciones', isActive: true, nombre: 'Jefe' };

describe('ExpedienteService permisos', () => {
  it('RH ve datos sensibles', async () => {
    const { servicio, prisma } = crear();
    prisma.user.findUnique.mockResolvedValue(rh);
    prisma.user.findFirst.mockResolvedValue({
      id: 50,
      nombre: 'Ana',
      email: 'ana@nexara.com.mx',
      employeeNumber: 'NEX-001',
      puesto: 'Técnico',
      tipoContrato: 'Planta',
      estadoRRHH: 'Activo',
      isActive: true,
      fechaIngreso: null,
      fechaCreacion: new Date(),
      managerId: 8,
      department: { id: 1, nombre: 'Ops' },
      role: { id: 2, nombre: 'Campo' },
      manager: { id: 8, nombre: 'Jefe', email: 'jefe@nexara.com.mx', employeeNumber: null },
      perfil: { rfc: 'XAXX010101000', curp: null, nss: null, sueldoSemanal: 1000, telefono: null, fechaNacimiento: null },
      empleadoPerfil: { area: 'Campo', contratoVenceAt: null },
      documentos: [],
    });
    const out = await servicio.obtener({ id: 10 }, 50, 7);
    expect(out.permisosVista.sensibles).toBe(true);
    expect(out.sensibles?.rfc).toBe('XAXX010101000');
  });

  it('un jefe no ve datos sensibles de su gente', async () => {
    const { servicio, prisma } = crear();
    prisma.user.findUnique.mockResolvedValue(jefe);
    prisma.user.findFirst
      .mockResolvedValueOnce({ id: 50 })
      .mockResolvedValueOnce({
        id: 50,
        nombre: 'Ana',
        email: 'ana@nexara.com.mx',
        employeeNumber: 'NEX-001',
        puesto: 'Técnico',
        tipoContrato: 'Planta',
        estadoRRHH: 'Activo',
        isActive: true,
        fechaIngreso: null,
        fechaCreacion: new Date(),
        managerId: 8,
        department: null,
        role: null,
        manager: null,
        perfil: { telefono: '555', fechaNacimiento: null },
        empleadoPerfil: null,
        documentos: [],
      });
    const out = await servicio.obtener({ id: 8 }, 50, 7);
    expect(out.permisosVista.sensibles).toBe(false);
    expect(out.sensibles).toBeNull();
    expect(out.laborales.puesto).toBe('Técnico');
  });
});

describe('ExpedienteService cambios y documentos', () => {
  const persona = { id: 50, nombre: 'Ana', puesto: 'Técnico', managerId: 8, perfil: { sueldoSemanal: 1000 } };
  const ceo = { id: 1, email: 'gerencia@nexara.com.mx', roleKey: 'ceo', isActive: true, nombre: 'Dirección' };
  const ajuste = { userId: 50, tipo: 'AJUSTE_SUELDO' as const, valor: 2500 };

  it('lo que pide RH espera a dirección', async () => {
    const { servicio, prisma, aprobaciones } = crear();
    prisma.user.findUnique.mockResolvedValue(rh);
    prisma.user.findFirst.mockResolvedValue(persona);
    await expect(servicio.solicitarCambio({ id: 10 }, 7, ajuste)).resolves.toMatchObject({ estado: 'PENDIENTE' });
    expect(aprobaciones.decidir).not.toHaveBeenCalled();
  });

  it('lo que captura dirección se aplica al momento', async () => {
    const { servicio, prisma, aprobaciones } = crear();
    prisma.user.findUnique.mockResolvedValue(ceo);
    prisma.user.findFirst.mockResolvedValue(persona);
    await expect(servicio.solicitarCambio({ id: 1 }, 7, ajuste)).resolves.toMatchObject({ estado: 'APROBADA' });
    expect(aprobaciones.decidir).toHaveBeenCalledWith(9, 7, 1, 'APROBADA');
  });

  it('un jefe no cancela cambios de expediente; RH sí', async () => {
    const { servicio, prisma, aprobaciones } = crear();
    prisma.user.findUnique.mockResolvedValueOnce(jefe).mockResolvedValueOnce(rh);
    await expect(servicio.cancelarCambio({ id: 8 }, 7, 9)).rejects.toThrow('Solo RH o dirección');
    await servicio.cancelarCambio({ id: 10 }, 7, 9);
    expect(aprobaciones.cancelarCambioRh).toHaveBeenCalledWith(9, 7, 10);
  });

  it('RH quita un documento y queda en la línea de tiempo con su archivo', async () => {
    const { servicio, prisma } = crear();
    prisma.user.findUnique.mockResolvedValue(rh);
    prisma.userDocument.findFirst.mockResolvedValue({ id: 3, userId: 50, tipo: 'INE', estatus: 'Aprobado', archivoUrl: '/uploads/user-docs/a.pdf' });
    await expect(servicio.quitarDocumento({ id: 10 }, 7, 3)).resolves.toEqual({ ok: true });
    expect(prisma.empleadoEvento.create.mock.calls[0][0].data.detalle).toMatchObject({ quitado: true, archivoUrl: '/uploads/user-docs/a.pdf' });
  });

  it('la persona solo quita el suyo mientras nadie lo revisa', async () => {
    const { servicio, prisma } = crear();
    prisma.user.findUnique.mockResolvedValue(jefe);
    prisma.userDocument.findFirst.mockResolvedValueOnce({ id: 3, userId: 8, tipo: 'INE', estatus: 'Pendiente', archivoUrl: 'x' });
    await expect(servicio.quitarDocumento({ id: 8 }, 7, 3)).resolves.toEqual({ ok: true });
    prisma.userDocument.findFirst.mockResolvedValueOnce({ id: 3, userId: 8, tipo: 'INE', estatus: 'Aprobado', archivoUrl: 'x' });
    await expect(servicio.quitarDocumento({ id: 8 }, 7, 3)).rejects.toThrow('ya fue revisado');
  });
});
