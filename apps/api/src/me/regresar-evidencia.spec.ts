import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { MyActivitiesService } from './my-activities.service.js';
import { puedeRegresarEvidencia } from './revision-evidencias.js';
import { ActivityEvidenceService } from '../activities/evidence/activity-evidence.service.js';

// Regresar a revisión una evidencia aprobada por error (Adam, 20-12-2026).
const CEO = { id: 1, email: null, roleKey: 'ceo', isSuperAdmin: false, permissions: [] };
const LUIS = { id: 2, email: 'luis@x', roleKey: 'dir_operaciones', isSuperAdmin: false, permissions: [] };
const horas = (h: number) => new Date(Date.now() - h * 3_600_000);

describe('quién puede regresar una aprobación', () => {
  const ahora = new Date('2026-12-20T12:00:00Z');
  const hace = (h: number) => new Date(ahora.getTime() - h * 3_600_000);
  it('quien la aprobó, en 24 horas', () => {
    expect(puedeRegresarEvidencia({ direccion: false, aproboEl: true, aprobadaAt: hace(23), ahora }).ok).toBe(true);
    expect(puedeRegresarEvidencia({ direccion: false, aproboEl: true, aprobadaAt: hace(25), ahora })).toMatchObject({
      ok: false,
      motivo: expect.stringContaining('dirección'),
    });
  });
  it('otro jefe no', () => {
    expect(puedeRegresarEvidencia({ direccion: false, aproboEl: false, aprobadaAt: hace(1), ahora }).ok).toBe(false);
  });
  it('dirección, siempre', () => {
    expect(puedeRegresarEvidencia({ direccion: true, aproboEl: false, aprobadaAt: hace(24 * 365), ahora }).ok).toBe(true);
  });
});

function armar(ultima: { decision: string; reviewerId: number; createdAt: Date } | null) {
  const prisma = { activityEvidenceReview: { findFirst: jest.fn().mockResolvedValue(ultima) } };
  const evidence = { regresarARevision: jest.fn().mockResolvedValue({ message: 'La evidencia volvió a revisión' }) };
  const service = new MyActivitiesService(prisma as any, {} as any, {} as any, evidence as any, {} as any, {} as any);
  return { service, evidence };
}

describe('regresar a revisión', () => {
  const MOTIVO = { motivo: 'Faltaba la foto de la salida' };
  it('quien la aprobó hace una hora la regresa', async () => {
    const { service, evidence } = armar({ decision: 'APROBADA', reviewerId: 2, createdAt: horas(1) });
    await service.regresarEvidencia(LUIS, 1, 10, 58, MOTIVO);
    expect(evidence.regresarARevision).toHaveBeenCalledWith({ activityId: 10, evidenceUserId: 58, porId: 2, motivo: 'Faltaba la foto de la salida', companyId: 1 });
  });
  it('sin motivo no', async () => {
    const { service } = armar({ decision: 'APROBADA', reviewerId: 2, createdAt: horas(1) });
    await expect(service.regresarEvidencia(LUIS, 1, 10, 58, { motivo: 'corto' })).rejects.toThrow(BadRequestException);
  });
  it('si la última decisión fue devolver, no', async () => {
    const { service } = armar({ decision: 'DEVUELTA_PASOS', reviewerId: 2, createdAt: horas(1) });
    await expect(service.regresarEvidencia(LUIS, 1, 10, 58, MOTIVO)).rejects.toThrow('aprobada');
  });
  it('otro jefe no; dirección sí', async () => {
    const a = armar({ decision: 'APROBADA', reviewerId: 9, createdAt: horas(1) });
    await expect(a.service.regresarEvidencia(LUIS, 1, 10, 58, MOTIVO)).rejects.toThrow(ForbiddenException);
    const b = armar({ decision: 'APROBADA', reviewerId: 9, createdAt: horas(100) });
    await b.service.regresarEvidencia(CEO, 1, 10, 58, MOTIVO);
    expect(b.evidence.regresarARevision).toHaveBeenCalled();
  });
  it('nadie la suya', async () => {
    const { service } = armar({ decision: 'APROBADA', reviewerId: 1, createdAt: horas(1) });
    await expect(service.regresarEvidencia(CEO, 1, 10, 1, MOTIVO)).rejects.toThrow(ForbiddenException);
  });
});

describe('lo que cambia en la base', () => {
  function servicio(estatus: string) {
    const tx: any = {
      activityEvidenceReview: { create: jest.fn().mockResolvedValue({}) },
      activityEvidence: { update: jest.fn().mockResolvedValue({}) },
      activity: { update: jest.fn().mockResolvedValue({}) },
    };
    const prisma: any = {
      activityEvidence: {
        findFirst: jest.fn().mockResolvedValue({ id: 5, activityId: 10, userId: 58, companyId: 1, reviewStatus: 'APPROVED', reviewedAt: new Date(), reviewedById: 2, eficienciaScore: 5 }),
      },
      activity: { findFirst: jest.fn().mockResolvedValue({ id: 10, estatus }) },
      $transaction: jest.fn(async (fn: any) => fn(tx)),
    };
    const svc = Object.create(ActivityEvidenceService.prototype) as ActivityEvidenceService;
    (svc as any).prisma = prisma;
    return { svc, tx, prisma };
  }
  it('vuelve a «Por revisar» y la actividad finalizada vuelve a «Por Validar»', async () => {
    const { svc, tx } = servicio('Finalizada');
    const r = await svc.regresarARevision({ activityId: 10, evidenceUserId: 58, porId: 1, motivo: 'Faltaba la foto', companyId: 1 });
    expect(r.actividadReabierta).toBe(true);
    expect(tx.activityEvidenceReview.create.mock.calls[0][0].data).toMatchObject({ decision: 'REGRESADA', notes: 'Faltaba la foto', reviewerId: 1 });
    expect(tx.activityEvidence.update.mock.calls[0][0].data).toMatchObject({ reviewStatus: 'PENDING', eficienciaScore: null });
    expect(tx.activity.update.mock.calls[0][0].data).toMatchObject({ estatus: 'Por Validar', fechaFinalizacion: null });
  });
  it('si la actividad no estaba finalizada no se toca', async () => {
    const { svc, tx } = servicio('Por Validar');
    await svc.regresarARevision({ activityId: 10, evidenceUserId: 58, porId: 1, motivo: 'Faltaba la foto', companyId: 1 });
    expect(tx.activity.update).not.toHaveBeenCalled();
  });
  it('una evidencia sin aprobar no', async () => {
    const { svc, prisma } = servicio('Por Validar');
    prisma.activityEvidence.findFirst.mockResolvedValue({ id: 5, reviewStatus: 'REJECTED' });
    await expect(svc.regresarARevision({ activityId: 10, evidenceUserId: 58, porId: 1, motivo: 'x', companyId: 1 })).rejects.toThrow(BadRequestException);
  });
});
