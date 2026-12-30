import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ViaticosService } from './viaticos.service.js';
import { comprobacionParaApps,
  normalizarPartes,
  repartirEnPartesIguales,
  resumenLiquidacion,
  desgloseComprobacion,
  validarReparto,
} from './viatico-reparto.js';

const EMPRESA = 7;
const OTRA_EMPRESA = 9;

/** Un viático de $1,200 que cubrió dos servicios en la misma salida. */
const VIATICO = {
  id: 50,
  usuarioId: 3,
  actividadId: 101,
  projectId: null,
  companyId: EMPRESA,
  estatus: 'Pendiente',
  montoSolicitado: 1200,
  montoAprobado: null,
  montoComprobado: null,
  approvalTrail: [],
  approvalStep: 0,
};

const ADMIN = { id: 1, nombre: 'Contabilidad', permissions: ['viatics.manage'] };
const CAMPO = { id: 3, nombre: 'Alejandro', permissions: ['viatics.create'] };
const OTRO_CAMPO = { id: 4, nombre: 'Carolina', permissions: ['viatics.create'] };

function build(over: Record<string, any> = {}) {
  const prisma: any = {
    viatico: {
      findFirst: jest.fn().mockResolvedValue({ ...VIATICO }),
      findUnique: jest.fn().mockResolvedValue({ ...VIATICO }),
      update: jest.fn().mockImplementation(({ data }: any) => ({ ...VIATICO, ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
    viaticoReparto: {
      deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      create: jest.fn().mockImplementation((args: any) => args),
      findMany: jest.fn().mockResolvedValue([]),
    },
    activity: {
      // Por defecto, las dos actividades del reparto existen en la empresa activa.
      findMany: jest.fn().mockResolvedValue([{ id: 101 }, { id: 202 }]),
    },
    $transaction: jest.fn().mockResolvedValue([]),
    ...over.prisma,
  };

  const service = new ViaticosService(
    prisma,
    { notifyViaticRequested: jest.fn(), notifyViaticReview: jest.fn(), notifyViaticAssignedToUser: jest.fn() } as any,
    { publishEntityLifecycle: jest.fn(), requestAutoApproval: jest.fn() } as any,
    { postOperationalDisbursement: jest.fn() } as any,
    { log: jest.fn().mockResolvedValue(undefined) } as any,
  );
  return { service, prisma };
}

describe('reparto de un viático entre actividades — la regla del cuadre', () => {
  it('acepta un reparto que suma exactamente el total', () => {
    const partes = normalizarPartes([
      { actividadId: 101, monto: 700 },
      { actividadId: 202, monto: 500 },
    ]);
    expect(validarReparto(partes, 1200)).toEqual({ ok: true });
  });

  it('rechaza un reparto que no llega al total y dice cuánto falta', () => {
    const partes = normalizarPartes([
      { actividadId: 101, monto: 700 },
      { actividadId: 202, monto: 300 },
    ]);
    const r = validarReparto(partes, 1200);
    expect(r.ok).toBe(false);
    // Lo que falta es costo que se pierde: el mensaje tiene que decir la cifra.
    expect((r as { mensaje: string }).mensaje).toContain('faltan');
    expect((r as { mensaje: string }).mensaje).toContain('200.00');
  });

  it('rechaza un reparto que se pasa del total y dice cuánto sobra', () => {
    const partes = normalizarPartes([
      { actividadId: 101, monto: 900 },
      { actividadId: 202, monto: 500 },
    ]);
    const r = validarReparto(partes, 1200);
    expect(r.ok).toBe(false);
    expect((r as { mensaje: string }).mensaje).toContain('sobran');
    expect((r as { mensaje: string }).mensaje).toContain('200.00');
  });

  it('cuadra con decimales que en coma flotante no suman', () => {
    // 0.1 + 0.2 !== 0.3 en binario. Si se comparara en float, este reparto
    // legítimo se rechazaría y nadie entendería por qué.
    const partes = normalizarPartes([
      { actividadId: 101, monto: 0.1 },
      { actividadId: 202, monto: 0.2 },
    ]);
    expect(validarReparto(partes, 0.3)).toEqual({ ok: true });
  });

  it('rechaza una diferencia de un solo centavo', () => {
    const partes = normalizarPartes([
      { actividadId: 101, monto: 600 },
      { actividadId: 202, monto: 599.99 },
    ]);
    expect(validarReparto(partes, 1200).ok).toBe(false);
  });

  it('no deja repetir la misma actividad', () => {
    const partes = normalizarPartes([
      { actividadId: 101, monto: 600 },
      { actividadId: 101, monto: 600 },
    ]);
    const r = validarReparto(partes, 1200);
    expect(r.ok).toBe(false);
    expect((r as { mensaje: string }).mensaje).toContain('#101');
  });

  it('no deja partes en cero ni negativas', () => {
    const partes = normalizarPartes([
      { actividadId: 101, monto: 1200 },
      { actividadId: 202, monto: 0 },
    ]);
    expect(validarReparto(partes, 1200).ok).toBe(false);
  });

  it('cada aviso del reparto cabe en una frase, con el número y el monto del dato', () => {
    const duplicada = validarReparto(
      normalizarPartes([
        { actividadId: 12, monto: 600 },
        { actividadId: 12, monto: 600 },
      ]),
      1200,
    );
    expect(duplicada).toEqual({
      ok: false,
      mensaje: 'La actividad #12 aparece dos veces en el reparto: junta las dos partes en una sola con el monto sumado.',
    });

    const enCero = validarReparto(
      normalizarPartes([
        { actividadId: 12, monto: 0 },
        { actividadId: 13, monto: 1200 },
      ]),
      1200,
    );
    expect(enCero).toEqual({
      ok: false,
      mensaje:
        'La parte de la actividad #12 es de $0.00: cada parte tiene que ser mayor que cero; si esa actividad no carga nada, quítala del reparto.',
    });

    expect(() => normalizarPartes([{ monto: 1200 }])).toThrow(
      'La parte 1 del reparto no indica a qué actividad se carga: elige una actividad.',
    );
    expect(() => normalizarPartes([{ actividadId: 12 }])).toThrow(
      'La parte 1 del reparto no trae un importe válido: captura cuánto carga esa actividad.',
    );

    const corto = validarReparto(
      normalizarPartes([
        { actividadId: 12, monto: 700 },
        { actividadId: 13, monto: 300 },
      ]),
      1200,
    );
    expect(corto).toEqual({
      ok: false,
      mensaje:
        'El reparto suma $1,000.00 y el viático es de $1,200.00, así que faltan $200.00: reparte lo que falta o corrige el monto del viático.',
    });

    const largo = validarReparto(
      normalizarPartes([
        { actividadId: 12, monto: 900 },
        { actividadId: 13, monto: 500 },
      ]),
      1200,
    );
    expect(largo).toEqual({
      ok: false,
      mensaje:
        'El reparto suma $1,400.00 y el viático es de $1,200.00, así que sobran $200.00: baja alguna parte o corrige el monto del viático.',
    });
  });

  it('sin partes no hay reparto: el viático sigue siendo de una sola actividad', () => {
    expect(validarReparto([], 1200)).toEqual({ ok: true });
  });

  it('una parte que no dice a qué actividad va se rechaza al normalizar', () => {
    expect(() => normalizarPartes([{ monto: 1200 }])).toThrow(/actividad/i);
  });
});

describe('setReparto — servidor, no solo pantalla', () => {
  it('guarda el reparto cuando cuadra', async () => {
    const { service, prisma } = build();
    await service.setReparto(
      50,
      [
        { actividadId: 101, monto: 700 },
        { actividadId: 202, monto: 500 },
      ],
      ADMIN,
      EMPRESA,
    );
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.viaticoReparto.create).toHaveBeenCalledTimes(2);
    const primera = prisma.viaticoReparto.create.mock.calls[0][0];
    expect(primera.data.companyId).toBe(EMPRESA);
    expect(primera.data.viaticoId).toBe(50);
  });

  it('rechaza en el servidor un reparto descuadrado aunque la pantalla lo mande', async () => {
    const { service, prisma } = build();
    await expect(
      service.setReparto(50, [{ actividadId: 101, monto: 700 }], ADMIN, EMPRESA),
    ).rejects.toThrow(BadRequestException);
    // Nada se escribió: un reparto a medias es peor que ninguno.
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('una lista vacía deshace el reparto sin dejar partes sueltas', async () => {
    const { service, prisma } = build();
    await service.setReparto(50, [], ADMIN, EMPRESA);
    expect(prisma.viaticoReparto.create).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('no reparte hacia actividades de otra empresa', async () => {
    // La actividad 202 no existe dentro del filtro por empresa.
    const { service } = build({
      prisma: { activity: { findMany: jest.fn().mockResolvedValue([{ id: 101 }]) } },
    });
    await expect(
      service.setReparto(
        50,
        [
          { actividadId: 101, monto: 700 },
          { actividadId: 202, monto: 500 },
        ],
        ADMIN,
        EMPRESA,
      ),
    ).rejects.toThrow(/#202/);
  });

  it('busca las actividades filtrando por la empresa activa', async () => {
    const { service, prisma } = build();
    await service.setReparto(
      50,
      [
        { actividadId: 101, monto: 700 },
        { actividadId: 202, monto: 500 },
      ],
      ADMIN,
      EMPRESA,
    );
    expect(prisma.activity.findMany.mock.calls[0][0].where).toMatchObject({ companyId: EMPRESA });
  });

  it('sin empresa activa no se reparte nada', async () => {
    const { service } = build();
    await expect(
      service.setReparto(50, [{ actividadId: 101, monto: 1200 }], ADMIN, null),
    ).rejects.toThrow(ForbiddenException);
  });

  it('el viático de otra empresa no existe para quien pregunta', async () => {
    const { service } = build({
      prisma: {
        viatico: {
          findFirst: jest.fn().mockResolvedValue(null),
          findUnique: jest.fn().mockResolvedValue(null),
        },
      },
    });
    await expect(
      service.setReparto(50, [{ actividadId: 101, monto: 1200 }], ADMIN, OTRA_EMPRESA),
    ).rejects.toThrow(/no encontrado/i);
  });

  it('quien no administra viáticos no reparte el de otra persona', async () => {
    const { service } = build();
    await expect(
      service.setReparto(50, [{ actividadId: 101, monto: 1200 }], OTRO_CAMPO, EMPRESA),
    ).rejects.toThrow(ForbiddenException);
  });

  it('quien lo pidió sí puede repartir el suyo', async () => {
    const { service, prisma } = build();
    await service.setReparto(50, [{ actividadId: 101, monto: 1200 }], CAMPO, EMPRESA);
    expect(prisma.viaticoReparto.create).toHaveBeenCalledTimes(1);
  });

  it('un viático ya pagado no se re-reparte: el asiento ya salió', async () => {
    const { service } = build({
      prisma: {
        viatico: {
          findFirst: jest.fn().mockResolvedValue({ ...VIATICO, estatus: 'Pagado' }),
          findUnique: jest.fn().mockResolvedValue({ ...VIATICO, estatus: 'Pagado' }),
        },
      },
    });
    await expect(
      service.setReparto(50, [{ actividadId: 101, monto: 1200 }], ADMIN, EMPRESA),
    ).rejects.toThrow(/contabilidad/i);
  });
});

describe('cambiar el monto de un viático repartido', () => {
  it('se rechaza si el reparto viejo deja de cuadrar', async () => {
    const { service } = build({
      prisma: {
        viaticoReparto: {
          deleteMany: jest.fn(),
          create: jest.fn(),
          findMany: jest.fn().mockResolvedValue([
            { actividadId: 101, monto: 700, nota: null },
            { actividadId: 202, monto: 500, nota: null },
          ]),
        },
      },
    });
    await expect(service.update(50, { montoSolicitado: 1500 }, EMPRESA)).rejects.toThrow(
      /reparto/i,
    );
  });

  it('se acepta si el reparto corregido llega en el mismo guardado', async () => {
    const { service, prisma } = build();
    await service.update(
      50,
      {
        montoSolicitado: 1500,
        partes: [
          { actividadId: 101, monto: 900 },
          { actividadId: 202, monto: 600 },
        ],
      },
      EMPRESA,
    );
    expect(prisma.viaticoReparto.create).toHaveBeenCalledTimes(2);
    expect(prisma.viatico.update).toHaveBeenCalled();
  });
});

describe('cuánto va de cuánto, en una frase', () => {
  const de = (aprobado: number, enRevision: number, ticketsSinConfirmar = 0) => desgloseComprobacion({ entregado: 1000, aprobado, enRevision, ticketsSinConfirmar });
  it('de menos, justo y de más', () => {
    expect(de(500, 250)).toBe('Comprobado $500.00 de $1,000.00 · En revisión $250.00 · Falta $250.00');
    expect(de(0, 0)).toBe('Faltan $1,000.00 por comprobar');
    expect(de(0, 250)).toBe('Comprobado $0.00 de $1,000.00 · En revisión $250.00 · Falta $750.00');
    expect(de(1000, 0)).toBe('Comprobado $1,000.00 de $1,000.00');
    expect(de(900, 200.5)).toBe('Comprobado $900.00 de $1,000.00 · En revisión $200.50 · $100.50 de más');
    expect(de(500, 0, 2)).toBe('Comprobado $500.00 de $1,000.00 · Falta $500.00 · 2 tickets repetidos sin confirmar');
  });
});

describe('cierre del anticipo — entregado, comprobado y saldo', () => {
  it('sin comprobar, el saldo no existe todavía', () => {
    expect(resumenLiquidacion({ montoSolicitado: 1200, montoAprobado: 1200 })).toEqual({
      desglose: 'Faltan $1,200.00 por comprobar',
      entregado: 1200,
      comprobado: null,
      saldo: null,
      estado: 'SIN_COMPROBAR',
      enRevision: 0,
      ticketsEnRevision: 0,
      ticketsSinConfirmar: 0,
      comprobacion: 'FALTA',
      faltaComprobar: 1200,
    });
  });

  it('en qué va la comprobación: falta, en revisión o completa (22-12-2026)', () => {
    const t = (id: number, monto: number, mas = {}) => ({ id, estado: 'PENDIENTE', monto, fechaHora: '2026-12-11T18:00:00Z', ...mas });
    const v = { montoSolicitado: 640, montoAprobado: 640 };
    // Ya subió todo: no le falta nada a quien gastó, falta que administración lo revise.
    expect(resumenLiquidacion({ ...v, tickets: [t(1, 640.25)] })).toMatchObject({ comprobacion: 'EN_REVISION', faltaComprobar: 0 });
    expect(resumenLiquidacion({ ...v, tickets: [t(1, 500)] })).toMatchObject({ comprobacion: 'FALTA', faltaComprobar: 140 });
    expect(resumenLiquidacion({ ...v, montoComprobado: 640.25, tickets: [t(1, 640.25, { estado: 'APROBADO' })] })).toMatchObject({ comprobacion: 'COMPLETA', faltaComprobar: 0 });
    expect(resumenLiquidacion({ ...v, montoComprobado: 600, tickets: [t(1, 600, { estado: 'APROBADO' })] })).toMatchObject({ comprobacion: 'FALTA', faltaComprobar: 40 });
  });

  it('con los tickets aprobados, las apps ya instaladas también dejan de decir «Falta comprobar»', () => {
    // Esas versiones solo miran `ticketEvidenciaUrl`, que nadie llena al comprobar ticket por ticket.
    const t = (estado: string, fotoUrl: string) => ({ id: 1, estado, monto: 100, fechaHora: '2026-12-11T18:00:00Z', fotoUrl });
    const v = { montoSolicitado: 100, montoAprobado: 100, ticketEvidenciaUrl: null };
    expect(comprobacionParaApps({ ...v, montoComprobado: 100 }, [t('APROBADO', '/a.jpg')]).ticketEvidenciaUrl).toBe('/a.jpg');
    expect(comprobacionParaApps({ ...v, montoComprobado: null }, [t('PENDIENTE', '/a.jpg')]).ticketEvidenciaUrl).toBeNull();
    expect(comprobacionParaApps({ ...v, montoComprobado: 60 }, [t('APROBADO', '/a.jpg')]).ticketEvidenciaUrl).toBeNull();
    expect(comprobacionParaApps({ ...v, montoComprobado: 100, ticketEvidenciaUrl: '/vieja.jpg' }, [t('APROBADO', '/a.jpg')]).ticketEvidenciaUrl).toBe('/vieja.jpg');
    // Un ticket rechazado no comprueba nada.
    expect(comprobacionParaApps({ ...v, montoComprobado: 100 }, [t('RECHAZADO', '/mala.jpg'), { ...t('APROBADO', '/a.jpg'), id: 2 }]).ticketEvidenciaUrl).toBe('/a.jpg');
  });

  it('de antes, con su foto y sin importe: falta que la revisen, no que la suban', () => {
    const v = { montoSolicitado: 100, montoAprobado: 100, montoComprobado: null, ticketEvidenciaUrl: '/vieja.jpg' };
    expect(comprobacionParaApps(v, []).liquidacion).toMatchObject({ comprobacion: 'EN_REVISION', desglose: 'Faltan $100.00 por comprobar · Foto por revisar' });
    expect(comprobacionParaApps(v, [{ id: 1, estado: 'RECHAZADO', monto: 100, fotoUrl: '/vieja.jpg' }]).liquidacion.comprobacion).toBe('FALTA');
  });

  it('tres tickets por el mismo importe cuentan una vez hasta que alguien confirme (22-12-2026)', () => {
    // Las apps ya instaladas arman su frase con estas dos cifras: decían «3 tickets por $750 … queda comprobado».
    const t = (id: number, mas = {}) => ({ id, estado: 'PENDIENTE', monto: 250, fechaHora: '2026-12-11T18:00:00Z', ...mas });
    const v = { montoSolicitado: 249, montoAprobado: 249 };
    expect(resumenLiquidacion({ ...v, tickets: [t(1), t(2), t(3)] })).toMatchObject({ enRevision: 250, ticketsEnRevision: 1, ticketsSinConfirmar: 2 });
    // Con uno aprobado, los otros dos no aparecen como dinero en revisión.
    expect(resumenLiquidacion({ ...v, montoComprobado: 250, tickets: [t(1), t(2, { estado: 'APROBADO' }), t(3)] }))
      .toMatchObject({ enRevision: 0, ticketsEnRevision: 0, ticketsSinConfirmar: 2 });
    // Confirmado como otro gasto, suma.
    expect(resumenLiquidacion({ ...v, tickets: [t(1), t(2, { gastoDistinto: true })] })).toMatchObject({ enRevision: 500, ticketsEnRevision: 2 });
  });

  it('los tickets que esperan a la gestora se ven aparte y no bajan el saldo todavía (caso Antonio, 21-12-2026)', () => {
    // Le entregaron 1,000; la gestora ya aprobó 500; subió caseta de regreso y gasolina, aún sin revisar.
    const r = resumenLiquidacion({
      montoSolicitado: 1000,
      montoAprobado: 1000,
      montoComprobado: 500,
      tickets: [
        { estado: 'PENDIENTE', monto: 180.5 },
        { estado: 'PENDIENTE', monto: 319.5 },
        { estado: 'APROBADO', monto: 500 },
        { estado: 'RECHAZADO', monto: 99 },
      ],
    });
    expect(r.saldo).toBe(500);
    expect(r.estado).toBe('POR_DEVOLVER');
    expect(r.enRevision).toBe(500);
    expect(r.ticketsEnRevision).toBe(2);
  });

  it('si la consulta ya filtró los pendientes (sin estado), todos cuentan como en revisión', () => {
    const r = resumenLiquidacion({ montoSolicitado: 300, tickets: [{ monto: 100.1 }, { monto: 0.2 }] });
    expect(r.enRevision).toBe(100.3);
    expect(r.ticketsEnRevision).toBe(2);
  });

  it('sobró dinero: la persona lo tiene que devolver', () => {
    const r = resumenLiquidacion({
      montoSolicitado: 1200,
      montoAprobado: 1200,
      montoComprobado: 900,
    });
    expect(r.saldo).toBe(300);
    expect(r.estado).toBe('POR_DEVOLVER');
  });

  it('gastó de más: la empresa le debe el reembolso', () => {
    const r = resumenLiquidacion({
      montoSolicitado: 1200,
      montoAprobado: 1200,
      montoComprobado: 1350,
    });
    expect(r.saldo).toBe(-150);
    expect(r.estado).toBe('POR_REEMBOLSAR');
  });

  it('el saldo se mide contra lo autorizado, no contra lo pedido', () => {
    // Pidió 1,200; le autorizaron 800; comprobó 800. Está a mano, no debe 400.
    const r = resumenLiquidacion({
      montoSolicitado: 1200,
      montoAprobado: 800,
      montoComprobado: 800,
    });
    expect(r.entregado).toBe(800);
    expect(r.estado).toBe('CUADRADO');
  });

  it('sin resolución todavía, lo entregado es lo solicitado', () => {
    expect(resumenLiquidacion({ montoSolicitado: 1200 }).entregado).toBe(1200);
  });
});

describe('comprobar — contrato de autorización', () => {
  const APROBADO = { ...VIATICO, estatus: 'Aprobado', montoAprobado: 1200 };

  function buildAprobado(over: Record<string, any> = {}) {
    return build({
      prisma: {
        viatico: {
          findFirst: jest.fn().mockResolvedValue({ ...APROBADO }),
          findUnique: jest.fn().mockResolvedValue({ ...APROBADO }),
          update: jest.fn().mockImplementation(({ data }: any) => ({ ...APROBADO, ...data })),
          ...over.viatico,
        },
      },
    });
  }

  it('registra lo comprobado y devuelve el saldo', async () => {
    const { service, prisma } = buildAprobado();
    const r: any = await service.comprobar(50, { montoComprobado: 900 }, ADMIN, EMPRESA);
    expect(prisma.viatico.update.mock.calls[0][0].data.montoComprobado).toBe(900);
    expect(prisma.viatico.update.mock.calls[0][0].data.comprobadoPorId).toBe(ADMIN.id);
    expect(r.liquidacion.saldo).toBe(300);
    expect(r.liquidacion.estado).toBe('POR_DEVOLVER');
  });

  it('deja la comprobación anotada en la cadena de autorización', async () => {
    const { service, prisma } = buildAprobado();
    await service.comprobar(50, { montoComprobado: 900 }, ADMIN, EMPRESA);
    const trail = prisma.viatico.update.mock.calls[0][0].data.approvalTrail;
    expect(trail[trail.length - 1]).toMatchObject({ action: 'comprobar', userId: ADMIN.id });
  });

  it('no se comprueba lo que todavía nadie autorizó', async () => {
    const { service } = build();
    await expect(service.comprobar(50, { montoComprobado: 900 }, CAMPO, EMPRESA)).rejects.toThrow(
      /Pendiente/,
    );
  });

  it('quien no administra viáticos no comprueba el de otra persona', async () => {
    const { service } = buildAprobado();
    await expect(
      service.comprobar(50, { montoComprobado: 900 }, OTRO_CAMPO, EMPRESA),
    ).rejects.toThrow(ForbiddenException);
  });

  it('sin empresa activa no se comprueba nada', async () => {
    const { service } = buildAprobado();
    await expect(service.comprobar(50, { montoComprobado: 900 }, ADMIN, null)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('busca el viático filtrando por la empresa activa', async () => {
    const { service, prisma } = buildAprobado();
    await service.comprobar(50, { montoComprobado: 900 }, ADMIN, EMPRESA);
    expect(prisma.viatico.findFirst.mock.calls[0][0].where).toMatchObject({ companyId: EMPRESA });
  });

  it('una cifra disparatada se frena en vez de entrar al P&L', async () => {
    const { service } = buildAprobado();
    await expect(service.comprobar(50, { montoComprobado: 9000 }, ADMIN, EMPRESA)).rejects.toThrow(
      BadRequestException,
    );
  });
});

describe('autorizar por menos de lo solicitado', () => {
  it('sella lo autorizado al aprobar, aunque nadie recorte la cifra', async () => {
    const { service, prisma } = build({
      prisma: {
        viatico: {
          findFirst: jest.fn().mockResolvedValue({ ...VIATICO, approvalStep: 99 }),
          findUnique: jest.fn().mockResolvedValue({ ...VIATICO }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
      },
    });
    await service.approveOrReject(50, { ...ADMIN, isSuperAdmin: true }, 'approve', undefined, EMPRESA);
    const escrito = prisma.viatico.updateMany.mock.calls[0][0].data;
    expect(escrito.estatus).toBe('Aprobado');
    expect(escrito.montoAprobado).toBe(1200);
  });

  it('no deja autorizar más de lo que se pidió', async () => {
    const { service } = build({
      prisma: {
        viatico: {
          findFirst: jest.fn().mockResolvedValue({ ...VIATICO, approvalStep: 99 }),
          findUnique: jest.fn().mockResolvedValue({ ...VIATICO }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
      },
    });
    await expect(
      service.approveOrReject(50, { ...ADMIN, isSuperAdmin: true }, 'approve', undefined, EMPRESA, 5000),
    ).rejects.toThrow(/más de lo solicitado/i);
  });
});

describe('repartirEnPartesIguales', () => {
  it('reparte exacto cuando la división es limpia', () => {
    const partes = repartirEnPartesIguales(300, [1, 2, 3]);
    expect(partes.map((p) => p.monto)).toEqual([100, 100, 100]);
    expect(validarReparto(partes, 300)).toEqual({ ok: true });
  });

  it('da el sobrante a las primeras partes en vez de perder centavos', () => {
    const partes = repartirEnPartesIguales(100, [7, 8, 9]);
    expect(partes.map((p) => p.monto)).toEqual([33.34, 33.33, 33.33]);
    expect(validarReparto(partes, 100)).toEqual({ ok: true });
  });

  it('cuadra al centavo con importes feos', () => {
    const partes = repartirEnPartesIguales(1234.57, [1, 2, 3, 4, 5, 6, 7]);
    expect(validarReparto(partes, 1234.57)).toEqual({ ok: true });
  });

  it('conserva el orden de las actividades que se le dan', () => {
    const partes = repartirEnPartesIguales(90, [42, 7, 13]);
    expect(partes.map((p) => p.actividadId)).toEqual([42, 7, 13]);
  });

  it('se niega si a alguna actividad le tocaría menos de un centavo', () => {
    expect(() => repartirEnPartesIguales(0.02, [1, 2, 3])).toThrow(/menos de un centavo/);
  });

  it('se niega sin actividades', () => {
    expect(() => repartirEnPartesIguales(100, [])).toThrow(/al menos una actividad/);
  });
});
