import { aprobadoPorElFlujoSolo } from './aprobacion-automatica';

/**
 * Cuando el flujo de aprobación aprueba solo, el evento llega con el nombre de quien pidió el trámite. Esto decide si
 * esa aprobación la dio el sistema (y entonces el historial no debe poner a la persona como autora).
 */
const EMPRESA = 7;
const REGISTRO = { entityType: 'VIATIC', entityId: 50, companyId: EMPRESA };

const AUTOMATICA = {
  comments: '[AUTO] amount <= 1500',
  decidedById: 3,
  step: { autoApproveCondition: 'amount <= 1500' },
  instance: { startedById: 3 },
};

const base = (fila: unknown) => ({ workflowApproval: { findFirst: jest.fn(async () => fila) } });

describe('aprobadoPorElFlujoSolo', () => {
  it('sí: el último paso aprobado lo dio el flujo (comentario [AUTO], paso con condición, decide quien pidió)', async () => {
    expect(await aprobadoPorElFlujoSolo(base(AUTOMATICA), REGISTRO)).toBe(true);
  });

  it('lee solo lo aprobado y ya completo de ese registro, en su empresa, lo más reciente primero', async () => {
    const prisma = base(AUTOMATICA);
    await aprobadoPorElFlujoSolo(prisma, REGISTRO);
    expect(prisma.workflowApproval.findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.workflowApproval.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { status: 'APPROVED', instance: { entityType: 'VIATIC', entityId: 50, isComplete: true, isCancelled: false, companyId: EMPRESA } },
        orderBy: [{ decidedAt: 'desc' }, { id: 'desc' }],
      }),
    );
  });

  it('no: aprobó una persona (su comentario no empieza con [AUTO]), aunque sea quien pidió', async () => {
    expect(await aprobadoPorElFlujoSolo(base({ ...AUTOMATICA, comments: 'Va, adelante.', decidedById: 12 }), REGISTRO)).toBe(false);
    expect(await aprobadoPorElFlujoSolo(base({ ...AUTOMATICA, comments: null }), REGISTRO)).toBe(false);
  });

  it('no: un comentario con [AUTO] escrito por otra persona, o en un paso sin condición automática, no vale', async () => {
    expect(await aprobadoPorElFlujoSolo(base({ ...AUTOMATICA, decidedById: 12 }), REGISTRO)).toBe(false);
    expect(await aprobadoPorElFlujoSolo(base({ ...AUTOMATICA, step: { autoApproveCondition: null } }), REGISTRO)).toBe(false);
    expect(await aprobadoPorElFlujoSolo(base({ ...AUTOMATICA, step: { autoApproveCondition: '  ' } }), REGISTRO)).toBe(false);
    expect(await aprobadoPorElFlujoSolo(base({ ...AUTOMATICA, decidedById: null }), REGISTRO)).toBe(false);
  });

  it('no: sin ninguna aprobación del flujo para ese registro', async () => {
    expect(await aprobadoPorElFlujoSolo(base(null), REGISTRO)).toBe(false);
  });

  it('ante cualquier duda dice que no, y no lanza: sin empresa, sin base, sin tabla o con la base caída', async () => {
    const prisma = base(AUTOMATICA);
    expect(await aprobadoPorElFlujoSolo(prisma, { ...REGISTRO, companyId: null })).toBe(false);
    expect(await aprobadoPorElFlujoSolo(prisma, { ...REGISTRO, companyId: undefined })).toBe(false);
    expect(prisma.workflowApproval.findFirst).not.toHaveBeenCalled();
    expect(await aprobadoPorElFlujoSolo(undefined, REGISTRO)).toBe(false);
    expect(await aprobadoPorElFlujoSolo(null, REGISTRO)).toBe(false);
    expect(await aprobadoPorElFlujoSolo({} as never, REGISTRO)).toBe(false);
    const caida = { workflowApproval: { findFirst: jest.fn().mockRejectedValue(new Error('base caída')) } };
    expect(await aprobadoPorElFlujoSolo(caida, REGISTRO)).toBe(false);
    const sincrona = { workflowApproval: { findFirst: () => { throw new Error('revienta de golpe'); } } };
    expect(await aprobadoPorElFlujoSolo(sincrona, REGISTRO)).toBe(false);
  });
});
