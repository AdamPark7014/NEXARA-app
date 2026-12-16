import { ProspectosService } from './prospectos.service.js';

const EMPRESA = 1;
const DAVID = { id: 20, roleKey: 'coord_operaciones', isSuperAdmin: false, permissions: ['ACTIVITIES_MANAGE'] };
const DANIELA = { id: 30, roleKey: 'administrativo', isSuperAdmin: false, permissions: [] as string[] };

const PROSPECTO = {
  id: 5,
  companyId: EMPRESA,
  name: 'Ana Ruiz',
  company: 'TaskUs',
  email: 'ana@taskus.com',
  phone: '2221234567',
  source: 'contacto-page',
  status: 'NEW',
  notes: 'Origen: contacto-page. Página: /contacto.\n\nDos cámaras del piso 3 no dan imagen.',
  ownerId: null as number | null,
  createdAt: new Date('2026-12-15T18:00:00Z'),
  owner: null,
};

function armar(opciones: { prospecto?: Record<string, unknown> | null; reclamados?: number } = {}) {
  const prospecto = opciones.prospecto === undefined ? PROSPECTO : opciones.prospecto;
  const prisma = {
    salesLead: {
      findMany: jest.fn().mockResolvedValue(prospecto ? [prospecto] : []),
      findFirst: jest.fn().mockResolvedValue(prospecto),
      updateMany: jest.fn().mockResolvedValue({ count: opciones.reclamados ?? 1 }),
      update: jest.fn().mockResolvedValue({}),
    },
    serviceClient: {
      findMany: jest.fn().mockResolvedValue([{ id: 1, name: 'IPADE', contactEmail: 'sistemas@ipade.mx', contactPhone: null }]),
      findFirst: jest.fn().mockResolvedValue({ id: 1, name: 'IPADE' }),
    },
    servicioCliente: {
      findMany: jest.fn().mockResolvedValue([
        { id: 7, nombre: 'TaskUs', razonSocial: 'TASKUS MÉXICO, S. DE R.L. DE C.V.', contactoCorreo: 'facilities@taskus.com', contactoTelefono: null },
      ]),
      findFirst: jest.fn().mockResolvedValue({ id: 7, nombre: 'TaskUs', archivadoEn: null }),
    },
    operationalProject: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
  };
  const proyectos = { crear: jest.fn().mockResolvedValue({ id: 88, title: 'CCTV bodega norte' }) };
  const servicios = { crearTicketInterno: jest.fn().mockResolvedValue({ id: 41, folio: 'TUS-0012' }) };
  const servicio = new ProspectosService(prisma as never, proyectos as never, servicios as never);
  return { prisma, proyectos, servicios, servicio };
}

describe('ProspectosService', () => {
  describe('lista', () => {
    it('solo los que siguen esperando, de la empresa, con el cliente que ya existe reconocido', async () => {
      const { prisma, servicio } = armar();
      const r = await servicio.lista(DAVID, EMPRESA);

      expect(prisma.salesLead.findMany.mock.calls[0][0].where).toEqual({ companyId: EMPRESA, status: { in: ['NEW', 'NURTURING', 'QUALIFIED'] } });
      expect(r.filas).toHaveLength(1);
      expect(r.filas[0]).toMatchObject({
        id: 5,
        nombre: 'Ana Ruiz',
        empresa: 'TaskUs',
        correo: 'ana@taskus.com',
        telefono: '2221234567',
        mensaje: 'Dos cámaras del piso 3 no dan imagen.',
        yaEsCliente: [{ vertiente: 'servicio', id: 7, nombre: 'TaskUs', por: 'nombre' }],
      });
    });

    it('los clientes de proyecto son los que ya tienen un proyecto, y los de servicio los no archivados', async () => {
      const { prisma, servicio } = armar();
      await servicio.lista(DAVID, EMPRESA);
      expect(prisma.serviceClient.findMany.mock.calls[0][0].where).toEqual({
        companyId: EMPRESA,
        isActive: true,
        operationalProjects: { some: { deletedAt: null } },
      });
      expect(prisma.servicioCliente.findMany.mock.calls[0][0].where).toEqual({ companyId: EMPRESA, archivadoEn: null });
    });

    it('dice a qué puede mandar quien mira: proyecto pide gestionar actividades, servicio pide gestión de Servicios', async () => {
      const { servicio } = armar();
      expect((await servicio.lista(DAVID, EMPRESA)).puedes).toEqual({ proyecto: true, servicio: true });
      expect((await servicio.lista(DANIELA, EMPRESA)).puedes).toEqual({ proyecto: false, servicio: true });
      expect((await servicio.lista({ id: 40, roleKey: 'vendedor', isSuperAdmin: false, permissions: [] }, EMPRESA)).puedes).toEqual({ proyecto: false, servicio: false });
    });

    it('sin prospectos no va por los clientes', async () => {
      const { prisma, servicio } = armar({ prospecto: null });
      expect((await servicio.lista(DAVID, EMPRESA)).filas).toEqual([]);
      expect(prisma.serviceClient.findMany).not.toHaveBeenCalled();
      expect(prisma.servicioCliente.findMany).not.toHaveBeenCalled();
    });
  });

  describe('mandar a servicio', () => {
    it('levanta el ticket del cliente con lo que escribió el prospecto y lo deja atendido', async () => {
      const { prisma, servicios, proyectos, servicio } = armar();
      const r = await servicio.mandar(DAVID, EMPRESA, 5, { destino: 'servicio', clienteId: 7, titulo: 'Dos cámaras sin imagen' });

      expect(servicios.crearTicketInterno).toHaveBeenCalledWith(
        expect.objectContaining({ id: 20 }),
        EMPRESA,
        expect.objectContaining({
          clienteId: 7,
          titulo: 'Dos cámaras sin imagen',
          descripcion: 'Dos cámaras del piso 3 no dan imagen.\n\nContacto: Ana Ruiz (TaskUs) · ana@taskus.com · 2221234567',
        }),
      );
      expect(proyectos.crear).not.toHaveBeenCalled();
      expect(prisma.salesLead.updateMany).toHaveBeenCalledWith({
        where: { id: 5, companyId: EMPRESA, status: { in: ['NEW', 'NURTURING', 'QUALIFIED'] } },
        data: { status: 'CONVERTED', ownerId: 20 },
      });
      expect(prisma.salesLead.update.mock.calls[0][0].data.notes).toContain('Mandado a servicio: ticket TUS-0012 de TaskUs');
      expect(r).toEqual({ destino: 'servicio', id: 41, folio: 'TUS-0012', ruta: '/erp/servicios/tickets/41' });
    });
  });

  describe('mandar a proyecto', () => {
    it('el proyecto guarda de qué prospecto nació, para el flujo completo (3.1)', async () => {
      const { prisma, servicio } = armar();
      await servicio.mandar(DAVID, EMPRESA, 5, { destino: 'proyecto', clienteId: 1, titulo: 'CCTV bodega norte' });

      expect(prisma.operationalProject.updateMany).toHaveBeenCalledWith({
        where: { id: 88, companyId: EMPRESA },
        data: { fuente: 'PROSPECTO', fuenteRef: '5' },
      });
    });

    it('si no se pudo anotar el origen, el proyecto igual queda abierto', async () => {
      const { prisma, servicio } = armar();
      prisma.operationalProject.updateMany.mockRejectedValue(new Error('sin conexión'));
      const r = await servicio.mandar(DAVID, EMPRESA, 5, { destino: 'proyecto', clienteId: 1, titulo: 'CCTV bodega norte' });

      expect(r).toMatchObject({ destino: 'proyecto', id: 88 });
    });

    it('un ticket de servicio no toca proyectos', async () => {
      const { prisma, servicio } = armar();
      await servicio.mandar(DANIELA, EMPRESA, 5, { destino: 'servicio', clienteId: 7, titulo: 'Cámaras piso 3' });

      expect(prisma.operationalProject.updateMany).not.toHaveBeenCalled();
    });

    it('abre el proyecto del cliente, planeado y a nombre de quien lo manda', async () => {
      const { prisma, proyectos, servicio } = armar();
      const r = await servicio.mandar(DAVID, EMPRESA, 5, { destino: 'proyecto', clienteId: 1, titulo: 'CCTV bodega norte' });

      expect(proyectos.crear).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'CCTV bodega norte',
          clientId: 1,
          description: 'Dos cámaras del piso 3 no dan imagen.\n\nContacto: Ana Ruiz (TaskUs) · ana@taskus.com · 2221234567',
        }),
        { id: 20, isSuperAdmin: false },
        EMPRESA,
        { permitirIncompleto: true },
      );
      expect(prisma.salesLead.update.mock.calls[0][0].data.notes).toContain('Mandado a proyecto: «CCTV bodega norte» de IPADE');
      expect(r).toEqual({ destino: 'proyecto', id: 88, folio: null, ruta: '/erp/proyectos/88' });
    });

    it('no deja abrir un proyecto a quien no gestiona actividades, y no toca el prospecto', async () => {
      const { prisma, proyectos, servicio } = armar();
      await expect(servicio.mandar(DANIELA, EMPRESA, 5, { destino: 'proyecto', clienteId: 1, titulo: 'CCTV bodega norte' })).rejects.toThrow(
        'Para abrir un proyecto pide a quien gestiona actividades.',
      );
      expect(proyectos.crear).not.toHaveBeenCalled();
      expect(prisma.salesLead.updateMany).not.toHaveBeenCalled();
    });

    it('el cliente tiene que ser de la empresa', async () => {
      const { prisma, proyectos, servicio } = armar();
      prisma.serviceClient.findFirst.mockResolvedValue(null);
      await expect(servicio.mandar(DAVID, EMPRESA, 5, { destino: 'proyecto', clienteId: 999, titulo: 'CCTV bodega norte' })).rejects.toThrow('Ese cliente no existe.');
      expect(prisma.serviceClient.findFirst.mock.calls[0][0].where).toEqual({ id: 999, companyId: EMPRESA, isActive: true });
      expect(proyectos.crear).not.toHaveBeenCalled();
    });
  });

  describe('casos difíciles', () => {
    it('un prospecto de otra empresa no existe', async () => {
      const { prisma, servicio } = armar({ prospecto: null });
      await expect(servicio.mandar(DAVID, EMPRESA, 5, { destino: 'servicio', clienteId: 7, titulo: 'Algo' })).rejects.toThrow('Prospecto no encontrado');
      expect(prisma.salesLead.findFirst.mock.calls[0][0].where).toEqual({ id: 5, companyId: EMPRESA });
    });

    it('uno que ya se atendió no se manda otra vez', async () => {
      const { servicios, servicio } = armar({ prospecto: { ...PROSPECTO, status: 'CONVERTED' } });
      await expect(servicio.mandar(DAVID, EMPRESA, 5, { destino: 'servicio', clienteId: 7, titulo: 'Algo' })).rejects.toThrow('Ese prospecto ya se atendió.');
      expect(servicios.crearTicketInterno).not.toHaveBeenCalled();
    });

    it('doble toque: si otra petición lo ganó, no se crea un segundo ticket', async () => {
      const { servicios, servicio } = armar({ reclamados: 0 });
      await expect(servicio.mandar(DAVID, EMPRESA, 5, { destino: 'servicio', clienteId: 7, titulo: 'Algo' })).rejects.toThrow('Ese prospecto ya se atendió.');
      expect(servicios.crearTicketInterno).not.toHaveBeenCalled();
    });

    it('si el ticket no se pudo crear, el prospecto vuelve a quedar esperando como estaba', async () => {
      const { prisma, servicios, servicio } = armar();
      servicios.crearTicketInterno.mockRejectedValue(new Error('No tienes acceso a esta parte de Servicios.'));
      await expect(servicio.mandar(DAVID, EMPRESA, 5, { destino: 'servicio', clienteId: 7, titulo: 'Algo' })).rejects.toThrow('No tienes acceso a esta parte de Servicios.');
      expect(prisma.salesLead.updateMany).toHaveBeenLastCalledWith({
        where: { id: 5, companyId: EMPRESA, status: 'CONVERTED' },
        data: { status: 'NEW', ownerId: null },
      });
      expect(prisma.salesLead.update).not.toHaveBeenCalled();
    });

    it('respeta a quien ya lo había tomado', async () => {
      const { prisma, servicio } = armar({ prospecto: { ...PROSPECTO, status: 'NURTURING', ownerId: 30 } });
      await servicio.mandar(DAVID, EMPRESA, 5, { destino: 'servicio', clienteId: 7, titulo: 'Algo' });
      expect(prisma.salesLead.updateMany.mock.calls[0][0].data).toEqual({ status: 'CONVERTED', ownerId: 30 });
    });

    it('un cliente de servicio archivado no recibe tickets', async () => {
      const { prisma, servicios, servicio } = armar();
      prisma.servicioCliente.findFirst.mockResolvedValue({ id: 7, nombre: 'TaskUs', archivadoEn: new Date() });
      await expect(servicio.mandar(DAVID, EMPRESA, 5, { destino: 'servicio', clienteId: 7, titulo: 'Algo' })).rejects.toThrow('Ese cliente está archivado.');
      expect(servicios.crearTicketInterno).not.toHaveBeenCalled();
    });

    it('avisa con palabras claras cuando falta un dato', async () => {
      const { servicio } = armar();
      await expect(servicio.mandar(DAVID, EMPRESA, 5, { destino: 'servicio', clienteId: 7 })).rejects.toThrow('Escribe qué pide el cliente.');
    });
  });
});
