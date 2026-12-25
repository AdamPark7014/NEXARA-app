import { ActivityEvidenceService } from './activity-evidence.service';

describe('dos personas revisan la misma evidencia a la vez', () => {
  function armar(count: number) {
    const evidencia = { id: 5, activityId: 10, userId: 58, companyId: 1, status: 'COMPLETED', reviewStatus: null };
    const prisma: any = {
      user: { findUnique: jest.fn(async () => ({ id: 2, nombre: 'Luis' })) },
      activity: { findFirst: jest.fn(async () => ({ id: 10, companyId: 1, coreKind: 'instalacion', titulo: 'x' })), findUnique: jest.fn(async () => null), update: jest.fn() },
      activityEvidence: { findFirst: jest.fn(async () => evidencia), updateMany: jest.fn(async () => ({ count })), findUniqueOrThrow: jest.fn(async () => evidencia) },
      activityEvidenceReview: { create: jest.fn() },
    };
    const s = Object.create(ActivityEvidenceService.prototype) as ActivityEvidenceService;
    Object.assign(s, { prisma, finalizeIfAllApproved: jest.fn(async () => false) });
    return { s, prisma };
  }
  const base = { activityId: 10, evidenceUserId: 58, reviewerId: 2, observaciones: 'Falta la foto', calificacion: 3, companyId: 1 };

  it.each([
    { decision: 'aprobar' as const },
    { decision: 'devolver' as const, pasos: ['EVIDENCE_PHOTOS'] },
    { decision: 'devolver' as const, todo: true },
  ])('la segunda no deja historial ni mueve la actividad (%j)', async (p) => {
    const { s, prisma } = armar(0);
    await expect(s.reviewEvidence({ ...base, ...p })).rejects.toThrow('Alguien más la acaba de revisar');
    expect(prisma.activityEvidenceReview.create).not.toHaveBeenCalled();
    expect(prisma.activity.update).not.toHaveBeenCalled();
  });

  it('la primera sí', async () => {
    const { s, prisma } = armar(1);
    await s.reviewEvidence({ ...base, decision: 'devolver', pasos: ['EVIDENCE_PHOTOS'] });
    expect(prisma.activityEvidenceReview.create).toHaveBeenCalledTimes(1);
    expect(prisma.activity.update).toHaveBeenCalledTimes(1);
  });
});
