import {
  ActividadDeCotizacionService,
  cotizacionYaEnviada,
  hojaDeCotizacion,
  lugarDeLaActividad,
  motivoParaNoCotizar,
  seArchivaAlRechazar,
  tituloActividadDeCotizacion,
} from './actividad-de-cotizacion.js';

describe('toda cotización es una actividad (Adam, 18-12-2026)', () => {
  it('para cotizar, la actividad tiene que estar iniciada', () => {
    expect(motivoParaNoCotizar({ estatus: 'En Proceso', titulo: 'Cotización IPADE' })).toBeNull();
    expect(motivoParaNoCotizar({ estatus: 'Asignada', titulo: 'Cotización IPADE' })).toMatch(/Primero inicia la actividad «Cotización IPADE»/);
    expect(motivoParaNoCotizar({ estatus: 'Pendiente', titulo: '' })).toMatch(/de la cotización/);
    expect(motivoParaNoCotizar({ estatus: 'Cancelada' })).toMatch(/cancelada/);
    expect(motivoParaNoCotizar(null)).toMatch(/no existe/);
    // «Iniciar» marca el inicio real aunque la actividad siga «Asignada».
    expect(motivoParaNoCotizar({ estatus: 'Asignada', assignees: [{ inicioRealAt: new Date() }] })).toBeNull();
  });

  it('el título de la actividad dice qué, de quién y el folio', () => {
    expect(tituloActividadDeCotizacion({ quoteNumber: 'NEX-0007', clientCompany: 'IPADE', projectName: 'CCTV campus' })).toBe(
      'Cotización CCTV campus de IPADE (NEX-0007)',
    );
    expect(tituloActividadDeCotizacion({ quoteNumber: 'NEX-0008', clientName: 'Juan' })).toBe('Cotización de Juan (NEX-0008)');
  });

  it('la evidencia está hecha cuando la cotización salió al cliente', () => {
    expect(cotizacionYaEnviada('SENT')).toBe(true);
    expect(cotizacionYaEnviada('APPROVED')).toBe(true);
    expect(cotizacionYaEnviada('DRAFT')).toBe(false);
    expect(cotizacionYaEnviada('REJECTED')).toBe(false);
  });

  it('una perdida o vencida también cubre la hoja, sin inventar que se envió (Daniela, 28-12-2026)', () => {
    const c = { id: 500, quoteNumber: 'NEX-0007', sentAt: null, rejectedReason: ' Duplicada ' };
    expect(hojaDeCotizacion({ ...c, status: 'REJECTED' })).toEqual({
      tipo: 'cotizacion', cotizacionId: 500, folio: 'NEX-0007', enviadaAt: null, resultado: 'rechazada', motivo: 'Duplicada',
    });
    const enviada = new Date('2026-12-01T18:00:00Z');
    expect(hojaDeCotizacion({ ...c, status: 'EXPIRED', sentAt: enviada })).toMatchObject({ enviadaAt: enviada, resultado: 'vencida' });
    expect(hojaDeCotizacion({ ...c, status: 'SENT', sentAt: enviada })).toEqual({ tipo: 'cotizacion', cotizacionId: 500, folio: 'NEX-0007', enviadaAt: enviada });
    // De vuelta en borrador sigue en curso, aunque conserve el motivo de antes.
    expect(hojaDeCotizacion({ ...c, status: 'DRAFT' })).toBeNull();
    expect(hojaDeCotizacion(null)).toBeNull();
  });

  it('la actividad se va al proyecto o al cliente final de la cotización; servicios no la mueve', () => {
    expect(lugarDeLaActividad({ destino: 'PROYECTO', proyectoId: 3 }, 9)).toEqual({ projectId: 3, clientId: 9, clienteFinalId: null });
    expect(lugarDeLaActividad({ destino: 'OPERATIVO', clienteFinalId: 40 }, null)).toEqual({ projectId: null, clientId: null, clienteFinalId: 40 });
    expect(lugarDeLaActividad({ destino: 'SERVICIO' }, null)).toBeNull();
    expect(lugarDeLaActividad({ destino: null }, null)).toBeNull();
  });

  it('solo se archiva el cliente que no tiene más trabajo', () => {
    expect(seArchivaAlRechazar({ otrasCotizacionesVivas: 0, proyectosVivos: 0, actividadesAbiertas: 0 })).toBe(true);
    expect(seArchivaAlRechazar({ otrasCotizacionesVivas: 1, proyectosVivos: 0, actividadesAbiertas: 0 })).toBe(false);
    expect(seArchivaAlRechazar({ otrasCotizacionesVivas: 0, proyectosVivos: 1, actividadesAbiertas: 0 })).toBe(false);
    expect(seArchivaAlRechazar({ otrasCotizacionesVivas: 0, proyectosVivos: 0, actividadesAbiertas: 2 })).toBe(false);
  });
});

describe('ActividadDeCotizacionService', () => {
  function armar(over: Record<string, any> = {}) {
    const prisma: any = {
      activity: {
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      cotizacion: { findUnique: jest.fn(), count: jest.fn().mockResolvedValue(0) },
      operationalProject: { findFirst: jest.fn().mockResolvedValue({ clientId: 9 }) },
      clienteFinal: { findFirst: jest.fn().mockResolvedValue(null), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      salesClient: { findFirst: jest.fn().mockResolvedValue(null), update: jest.fn().mockResolvedValue({}) },
      serviceClient: { findFirst: jest.fn().mockResolvedValue(null) },
      ...over,
    };
    const crear = jest.fn().mockResolvedValue({ id: 77 });
    const service = new ActividadDeCotizacionService(prisma);
    // En la app se toma del módulo de actividades (import dinámico, que jest no carga): aquí, el doble.
    jest.spyOn(service as any, 'actividades').mockResolvedValue({ create: crear });
    return { prisma, crear, service };
  }

  it('no deja cotizar desde una actividad sin iniciar', async () => {
    const { prisma, service } = armar();
    prisma.activity.findFirst.mockResolvedValue({ estatus: 'Asignada', titulo: 'Cotización IPADE' });
    await expect(service.exigirIniciada(5, 1)).rejects.toThrow(/Primero inicia la actividad/);
    prisma.activity.findFirst.mockResolvedValue({ estatus: 'En Proceso', titulo: 'Cotización IPADE' });
    await expect(service.exigirIniciada(5, 1)).resolves.toBeUndefined();
  });

  it('una cotización sin actividad crea la suya, comercial y a nombre de quien cotiza, y la pone con su cliente de servicio', async () => {
    const { prisma, crear, service } = armar();
    prisma.cotizacion.findUnique
      .mockResolvedValueOnce({ destino: null, proyectoId: null, clienteFinalId: null, companyId: 1 })
      .mockResolvedValueOnce({ salesClientId: 12, companyId: 1 });
    prisma.salesClient.findFirst.mockResolvedValue({ serviceClientId: 31 });
    prisma.serviceClient.findFirst.mockResolvedValue({ id: 31, name: 'Cadena Sur', servicioCliente: { archivadoEn: null }, salesClients: [], operationalProjects: [] });
    const id = await service.crearParaCotizacion({ id: 500, quoteNumber: 'NEX-0007', clientCompany: 'IPADE', salesClientId: 12, companyId: 1 }, 4);
    expect(id).toBe(77);
    expect(crear.mock.calls[0][0]).toMatchObject({ coreKind: 'comercial', responsableId: 4, creadoPorId: 4, titulo: 'Cotización de IPADE (NEX-0007)' });
    // Con la hora de este momento nacía «Atrasada»: nadie la había iniciado.
    expect(crear.mock.calls[0][0].fechaInicio).toBeUndefined();
    expect(prisma.activity.update).toHaveBeenCalledWith({ where: { id: 77 }, data: { cotizacionId: 500 } });
    expect(prisma.activity.updateMany.mock.calls[0][0].data).toEqual({ clientId: 31 });
  });

  it.each([
    ['de un proyecto abierto: va en su proyecto', [{ id: 8, status: 'ACTIVE' }], null, { clientId: 31, projectId: 8 }],
    ['comercial con cliente final: va con él, no como cliente de servicio', [], { id: 3 }, { clienteFinalId: 3 }],
  ])('la cotización de un cliente que no está en Servicios, %s', async (_n, proyectos, final, data) => {
    const { prisma, service } = armar();
    prisma.cotizacion.findUnique
      .mockResolvedValueOnce({ destino: null, proyectoId: null, clienteFinalId: null, companyId: 1 })
      .mockResolvedValueOnce({ salesClientId: 12, companyId: 1 });
    prisma.salesClient.findFirst.mockResolvedValue({ serviceClientId: 31 });
    prisma.clienteFinal.findFirst.mockResolvedValue(final);
    prisma.serviceClient.findFirst.mockResolvedValue({ id: 31, name: 'Museo del Valle', servicioCliente: null, salesClients: [{ id: 12, name: 'Museo del Valle', tipo: 'COMERCIAL' }], operationalProjects: proyectos });
    await service.ubicar(500);
    expect(prisma.activity.updateMany.mock.calls[0][0].data).toEqual(data);
  });

  it('no crea otra actividad si la cotización ya tiene una', async () => {
    const { prisma, crear, service } = armar();
    prisma.activity.count.mockResolvedValue(1);
    expect(await service.crearParaCotizacion({ id: 500, quoteNumber: 'X', companyId: 1 }, 4)).toBeNull();
    expect(crear).not.toHaveBeenCalled();
  });

  it('al mandar la cotización a un proyecto, su actividad abierta se va con ella', async () => {
    const { prisma, service } = armar();
    prisma.cotizacion.findUnique.mockResolvedValue({ destino: 'PROYECTO', proyectoId: 3, clienteFinalId: null, companyId: 1 });
    prisma.activity.updateMany.mockResolvedValue({ count: 1 });
    expect(await service.moverConSuCotizacion(500)).toBe(1);
    expect(prisma.activity.updateMany.mock.calls[0][0]).toMatchObject({
      where: { cotizacionId: 500, companyId: 1, deletedAt: null },
      data: { projectId: 3, clientId: 9, clienteFinalId: null },
    });
  });

  it('rechazada: archiva el cliente final y deja inactivo al prospecto que no tenía nada más', async () => {
    const { prisma, service } = armar();
    prisma.cotizacion.findUnique.mockResolvedValue({ companyId: 1, clienteFinalId: 40, salesClientId: 12 });
    prisma.salesClient.findFirst.mockResolvedValue({ tipo: 'COMERCIAL', serviceClientId: null, status: null, sectors: [{ sector: 'COMERCIAL' }] });
    expect(await service.archivarClienteSiRechazo(500)).toEqual({ clienteFinal: true, prospecto: true });
    expect(prisma.clienteFinal.updateMany.mock.calls[0][0].where).toMatchObject({ id: 40, archivadoAt: null });
    expect(prisma.salesClient.update).toHaveBeenCalledWith({ where: { id: 12 }, data: { status: 'Inactivo' } });
  });

  it('rechazada: un cliente con otra cotización viva o que también es de servicio no se archiva', async () => {
    const { prisma, service } = armar();
    prisma.cotizacion.findUnique.mockResolvedValue({ companyId: 1, clienteFinalId: 40, salesClientId: 12 });
    prisma.cotizacion.count.mockResolvedValue(1);
    prisma.salesClient.findFirst.mockResolvedValue({ tipo: 'COMERCIAL', serviceClientId: 31, status: null, sectors: [] });
    expect(await service.archivarClienteSiRechazo(500)).toEqual({ clienteFinal: false, prospecto: false });
    expect(prisma.clienteFinal.updateMany).not.toHaveBeenCalled();
    expect(prisma.salesClient.update).not.toHaveBeenCalled();
  });
});
