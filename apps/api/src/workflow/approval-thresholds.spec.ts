import { ConflictException } from '@nestjs/common';
import {
  MARGEN_MINIMO_POR_OMISION,
  margenBajo,
  margenDeCotizacion,
  mensajeDeAutorizacion,
  parsearUmbrales,
  requiereAutorizacion,
  tipoBase,
} from './approval-thresholds.js';
import { ApprovalThresholdService } from './approval-thresholds.service.js';

describe('parsearUmbrales', () => {
  it('sin valor, JSON roto o forma equivocada = sin topes, solo el margen mínimo de omisión', () => {
    const soloMargen = { margenMinimoCotizacion: MARGEN_MINIMO_POR_OMISION };
    expect(MARGEN_MINIMO_POR_OMISION).toBe(10);
    expect(parsearUmbrales(null)).toEqual(soloMargen);
    expect(parsearUmbrales('')).toEqual(soloMargen);
    expect(parsearUmbrales('{no')).toEqual(soloMargen);
    expect(parsearUmbrales('[1]')).toEqual(soloMargen);
  });

  it('lee `desde` y también el número suelto; ignora tipos desconocidos, ceros, negativos y textos', () => {
    expect(
      parsearUmbrales('{"COTIZACION":{"desde":250000},"PURCHASE_ORDER":25000,"EXPENSE":10,"X":{"desde":1}}'),
    ).toEqual({ COTIZACION: { desde: 250000 }, PURCHASE_ORDER: { desde: 25000 }, margenMinimoCotizacion: 10 });
    expect(parsearUmbrales('{"COTIZACION":{"desde":0},"PURCHASE_ORDER":{"desde":"mucho"}}')).toEqual({ margenMinimoCotizacion: 10 });
    expect(parsearUmbrales('{"COTIZACION":{"desde":-5}}')).toEqual({ margenMinimoCotizacion: 10 });
  });
});

describe('requiereAutorizacion', () => {
  const umbrales = parsearUmbrales('{"COTIZACION":{"desde":100000}}');
  it('desde el tope inclusive, no antes; sin tope configurado, nunca', () => {
    expect(requiereAutorizacion(umbrales, 'COTIZACION', 99999.99)).toBe(false);
    expect(requiereAutorizacion(umbrales, 'COTIZACION', 100000)).toBe(true);
    expect(requiereAutorizacion(umbrales, 'PURCHASE_ORDER', 9e9)).toBe(false);
    expect(requiereAutorizacion({}, 'COTIZACION', 9e9)).toBe(false);
    expect(requiereAutorizacion(umbrales, 'COTIZACION', 'x')).toBe(false);
  });
});

describe('tipoBase / mensaje', () => {
  it('COTIZACION_MONTO es una cotización', () => {
    expect(tipoBase('cotizacion_monto')).toBe('COTIZACION');
    expect(tipoBase('PURCHASE_ORDER')).toBe('PURCHASE_ORDER');
  });
  it('el mensaje dice el monto y si la solicitud ya estaba abierta', () => {
    expect(mensajeDeAutorizacion('COTIZACION', 250000, false)).toBe(
      'La cotización es de $250,000.00 y, por su monto, necesita la autorización de dirección: se la pedimos ahora y te avisamos cuando la resuelva.',
    );
    expect(mensajeDeAutorizacion('PURCHASE_ORDER', 30000, true)).toBe(
      'La orden de compra es de $30,000.00 y, por su monto, necesita la autorización de dirección: ya se pidió y sigue esperando su respuesta; te avisamos cuando la resuelva.',
    );
  });
});

describe('ApprovalThresholdService.exigir', () => {
  const DIRECCION = { roleKey: 'ceo', role: { nombre: 'CEO', accesoConsoleAdmin: false } };
  const VENDEDOR = { roleKey: 'vendedor', role: { nombre: 'Ventas', accesoConsoleAdmin: false } };

  function crear(opts: { setting?: string | null; actor?: any; autorizada?: boolean; abierta?: boolean; sinDefinicion?: boolean; falla?: boolean } = {}) {
    const workflowInstance = {
      findFirst: jest.fn(async ({ where }: any) => {
        if (where.isComplete === true) return opts.autorizada ? { id: 1 } : null;
        return opts.abierta ? { id: 2 } : null;
      }),
      updateMany: jest.fn(async () => ({ count: opts.abierta ? 1 : 0 })),
    };
    const workflowDefinition = { findFirst: jest.fn(async () => (opts.sinDefinicion ? null : { id: 3 })) };
    const prisma: any = {
      systemSetting: {
        findMany: jest.fn(async () =>
          opts.setting === null ? [] : [{ companyId: 7, value: opts.setting ?? '{"COTIZACION":{"desde":100000},"PURCHASE_ORDER":{"desde":25000}}' }],
        ),
      },
      user: { findUnique: jest.fn(async () => opts.actor ?? VENDEDOR) },
      workflowInstance,
      workflowDefinition,
    };
    const workflow: any = {
      requestApproval: jest.fn(async () => {
        if (opts.falla) throw new Error('sin definición');
        return {};
      }),
      createDefinition: jest.fn(async () => ({})),
    };
    return { servicio: new ApprovalThresholdService(prisma, workflow), prisma, workflow };
  }

  const cot = (over: Partial<Parameters<ApprovalThresholdService['exigir']>[0]> = {}) => ({
    tipo: 'COTIZACION' as const,
    entityId: 40,
    monto: 250000,
    actorId: 11,
    companyId: 7,
    ...over,
  });

  it('margen debajo del mínimo pide la firma aunque el monto sea chico, y lo dice', async () => {
    const { servicio, workflow } = crear({ setting: '{"COTIZACION":{"margenMinimo":20}}' });
    await expect(servicio.exigir(cot({ monto: 5000, margen: 12.5 }))).rejects.toThrow(/12\.5 % de margen, debajo del 20 %/);
    expect(workflow.requestApproval).toHaveBeenCalled();
  });

  it('con margen suficiente y monto chico pasa sin pedir nada', async () => {
    const { servicio, workflow } = crear({ setting: '{"COTIZACION":{"desde":100000,"margenMinimo":20}}' });
    await expect(servicio.exigir(cot({ monto: 5000, margen: 25 }))).resolves.toBeUndefined();
    expect(workflow.requestApproval).not.toHaveBeenCalled();
  });

  it('si ya no necesita firma, retira la solicitud que quedó abierta; la de una orden de compra no se toca', async () => {
    const { servicio, prisma } = crear({ setting: '{"COTIZACION":{"margenMinimo":10}}', abierta: true });
    await servicio.exigir(cot({ monto: 5000, margen: 12 }));
    expect(prisma.workflowInstance.updateMany).toHaveBeenCalledWith({
      where: { companyId: 7, entityType: 'COTIZACION_MONTO', entityId: 40, isComplete: false, isCancelled: false },
      data: { isCancelled: true, completedAt: expect.any(Date) },
    });
    prisma.workflowInstance.updateMany.mockClear();
    await servicio.exigir(cot({ tipo: 'PURCHASE_ORDER', monto: 10 }));
    expect(prisma.workflowInstance.updateMany).not.toHaveBeenCalled();
  });

  it('sin tope configurado no cambia nada', async () => {
    const { servicio, workflow } = crear({ setting: null });
    await expect(servicio.exigir(cot())).resolves.toBeUndefined();
    expect(workflow.requestApproval).not.toHaveBeenCalled();
  });

  it('monto por debajo del tope o acción del sistema (sin actor): pasa', async () => {
    const { servicio, workflow } = crear();
    await expect(servicio.exigir(cot({ monto: 99000 }))).resolves.toBeUndefined();
    await expect(servicio.exigir(cot({ actorId: null }))).resolves.toBeUndefined();
    expect(workflow.requestApproval).not.toHaveBeenCalled();
  });

  it('dirección envía o aprueba lo suyo sin pedirse permiso a sí misma', async () => {
    const { servicio, workflow } = crear({ actor: DIRECCION });
    await expect(servicio.exigir(cot())).resolves.toBeUndefined();
    expect(workflow.requestApproval).not.toHaveBeenCalled();
  });

  it('ya autorizada por dirección: pasa', async () => {
    const { servicio, workflow } = crear({ autorizada: true });
    await expect(servicio.exigir(cot())).resolves.toBeUndefined();
    expect(workflow.requestApproval).not.toHaveBeenCalled();
  });

  it('cotización sobre el tope de un vendedor: crea el flujo la primera vez, pide la autorización y responde 409 con el monto', async () => {
    const { servicio, workflow } = crear({ sinDefinicion: true });
    const promesa = servicio.exigir(cot());
    await expect(promesa).rejects.toBeInstanceOf(ConflictException);
    await expect(servicio.exigir(cot())).rejects.toThrow(/\$250,000\.00.*autorización de dirección/);
    expect(workflow.createDefinition).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: 'COTIZACION_MONTO', steps: [expect.objectContaining({ stepNumber: 1 })] }),
      7,
    );
    expect(workflow.requestApproval).toHaveBeenCalledWith({ entityType: 'COTIZACION_MONTO', entityId: 40, startedById: 11, companyId: 7 });
  });

  it('con la solicitud ya abierta no la duplica y avisa que sigue esperando', async () => {
    const { servicio, workflow } = crear({ abierta: true });
    await expect(servicio.exigir(cot())).rejects.toThrow(/: ya se pidió y sigue esperando su respuesta; te avisamos/);
    expect(workflow.requestApproval).not.toHaveBeenCalled();
  });

  it('«Pedir aprobación» la solicita sin rechazar, y preguntar no pide nada', async () => {
    const { servicio, workflow } = crear();
    await expect(servicio.consultar(cot())).resolves.toEqual({ motivo: 'monto', estado: 'por_pedir' });
    expect(workflow.requestApproval).not.toHaveBeenCalled();
    await expect(servicio.pedir(cot())).resolves.toEqual({ motivo: 'monto', estado: 'pendiente' });
    expect(workflow.requestApproval).toHaveBeenCalledTimes(1);
  });

  it('pedirla dos veces, o cuando no hace falta, no crea otra solicitud', async () => {
    const abierta = crear({ abierta: true });
    await expect(abierta.servicio.pedir(cot())).resolves.toEqual({ motivo: 'monto', estado: 'pendiente' });
    const autorizada = crear({ autorizada: true });
    await expect(autorizada.servicio.pedir(cot())).resolves.toEqual({ motivo: 'monto', estado: 'autorizada' });
    const direccion = crear({ actor: DIRECCION });
    await expect(direccion.servicio.pedir(cot())).resolves.toEqual({ motivo: null, estado: null });
    for (const c of [abierta, autorizada, direccion]) expect(c.workflow.requestApproval).not.toHaveBeenCalled();
  });

  it('OC: usa el flujo «toda OC» que ya existe y no crea definición', async () => {
    const { servicio, workflow } = crear({ sinDefinicion: true });
    await expect(servicio.exigir({ tipo: 'PURCHASE_ORDER', entityId: 9, monto: 30000, actorId: 11, companyId: 7 })).rejects.toBeInstanceOf(ConflictException);
    expect(workflow.createDefinition).not.toHaveBeenCalled();
    expect(workflow.requestApproval).toHaveBeenCalledWith(expect.objectContaining({ entityType: 'PURCHASE_ORDER', entityId: 9 }));
  });

  it('si no se puede pedir la autorización, igual no deja pasar y explica qué hacer', async () => {
    const { servicio } = crear({ falla: true });
    await expect(servicio.exigir(cot())).rejects.toThrow(/no se pudo pedir la autorización a dirección/);
  });

  it('la política de una empresa no afecta a otra', async () => {
    const { servicio, prisma } = crear();
    prisma.systemSetting.findMany.mockImplementation(async (a: any) => (a.where.OR.some((o: any) => o.companyId === 7) ? [{ companyId: 7, value: '{"COTIZACION":{"desde":1}}' }] : []));
    await expect(servicio.exigir(cot({ companyId: 9 }))).resolves.toBeUndefined();
    await expect(servicio.exigir(cot({ companyId: 7 }))).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('margen mínimo de cotizaciones (decisión 2, 18-12-2026)', () => {
  it('se lee de COTIZACION.margenMinimo y convive con el tope por monto', () => {
    expect(parsearUmbrales('{"COTIZACION":{"desde":232000,"margenMinimo":20}}')).toEqual({
      COTIZACION: { desde: 232000 },
      margenMinimoCotizacion: 20,
    });
    expect(parsearUmbrales('{"COTIZACION":{"margenMinimo":20}}')).toEqual({ margenMinimoCotizacion: 20 });
    expect(parsearUmbrales('{"COTIZACION":{"margenMinimo":"x"}}')).toEqual({ margenMinimoCotizacion: 10 });
  });

  it('sin margenMinimo rige el 10 % de Adam; con 0 se apaga a propósito', () => {
    expect(parsearUmbrales('{"COTIZACION":{"desde":232000}}')).toEqual({ COTIZACION: { desde: 232000 }, margenMinimoCotizacion: 10 });
    expect(parsearUmbrales('{"COTIZACION":{"desde":232000,"margenMinimo":0}}')).toEqual({ COTIZACION: { desde: 232000 } });
  });

  it('el margen puede ir por partida o general (Adam, 18-12-2026)', () => {
    // Solo margen general del 10 %, sin costos: 10 %.
    expect(margenDeCotizacion([{ unitPrice: 100 }, { unitPrice: 50, qty: 2 }], 10)).toEqual({ capturado: true, porcentaje: 10 });
    // Margen propio por partida sin costo: 25 % y 5 % sobre ventas iguales → costo 80 + 95.24 → 14.13 %.
    expect(margenDeCotizacion([{ unitPrice: 100, marginPercent: 25 }, { unitPrice: 100, marginPercent: 5 }], null).porcentaje).toBe(14.13);
    // Una partida al 5 % con costo y margen general del 10 % encima: 15.5 %.
    expect(margenDeCotizacion([{ unitPrice: 105, unitCost: 100 }], 10).porcentaje).toBe(15.5);
    // Partida sin costo ni margen propio y sin margen general: no se puede medir.
    expect(margenDeCotizacion([{ unitPrice: 100, unitCost: 80 }, { unitPrice: 50 }], null).porcentaje).toBeNull();
  });

  it('mide el margen sobre el costo, con descuento y margen general, sin IVA', () => {
    // 2 × 100 de costo, vendido a 120 con 10 % de descuento = 216; margen general 10 % → 237.6; +18.8 %.
    const m = margenDeCotizacion([{ unitPrice: 120, unitCost: 100, qty: 2, discount: 10 }], 10);
    expect(m).toEqual({ capturado: true, porcentaje: 18.8 });
  });

  it('sin costo en alguna partida no juzga, pero sabe si hay margen capturado', () => {
    expect(margenDeCotizacion([{ unitPrice: 100, marginPercent: 25 }, { unitPrice: 50 }], null)).toEqual({ capturado: true, porcentaje: null });
    expect(margenDeCotizacion([{ unitPrice: 100 }], null)).toEqual({ capturado: false, porcentaje: null });
  });

  it('margenBajo solo con mínimo fijado y margen medible', () => {
    expect(margenBajo({ margenMinimoCotizacion: 20 }, 15)).toBe(true);
    expect(margenBajo({ margenMinimoCotizacion: 20 }, 20)).toBe(false);
    expect(margenBajo({ margenMinimoCotizacion: 20 }, null)).toBe(false);
    expect(margenBajo({}, 5)).toBe(false);
  });
});
