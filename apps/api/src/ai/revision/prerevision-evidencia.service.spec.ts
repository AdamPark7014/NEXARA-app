import { PrerevisionEvidenciaService } from './prerevision-evidencia.service.js';

function armar(opts: { disponible?: boolean; candidatas?: any[]; parametro?: number } = {}) {
  const prisma: any = {
    activityEvidence: { findMany: jest.fn().mockResolvedValue(opts.candidatas ?? []), update: jest.fn().mockResolvedValue({}) },
    activityEvidenceField: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const claude: any = { disponible: () => opts.disponible ?? true, json: jest.fn() };
  const parametros: any = { numero: jest.fn().mockResolvedValue(opts.parametro ?? 1) };
  return { s: new PrerevisionEvidenciaService(prisma, claude, parametros), prisma, claude };
}

const ev = (extra: Record<string, unknown> = {}) => ({
  id: 1, userId: 3, companyId: 2, activityId: 9, completedAt: new Date('2026-12-21T18:00:00Z'), correctionSubmittedAt: null,
  prerevisionAt: null, prerevision: null, evidencePhotos: [], activity: { titulo: 'Revisar NVR', tipoClave: null, coreKind: null }, ...extra,
});

describe('PrerevisionEvidenciaService', () => {
  const ahora = new Date('2026-12-21T20:00:00Z');

  it('sin IA configurada no consulta nada', async () => {
    const { s, prisma } = armar({ disponible: false });
    expect(await s.correr(ahora)).toEqual({ miradas: 0, fallidas: 0 });
    expect(prisma.activityEvidence.findMany).not.toHaveBeenCalled();
  });

  it('sin fotos legibles se marca como vista sin gastar IA', async () => {
    const { s, prisma, claude } = armar({ candidatas: [ev()] });
    expect(await s.correr(ahora)).toEqual({ miradas: 1, fallidas: 0 });
    expect(claude.json).not.toHaveBeenCalled();
    expect(prisma.activityEvidence.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 1 } }));
  });

  it('lo ya visto no se vuelve a mirar, salvo una corrección posterior', async () => {
    const leida = { fotos: [], at: '2026-12-21T19:00:00Z', v: 2 };
    const vista = ev({ prerevisionAt: new Date('2026-12-21T19:00:00Z'), prerevision: leida });
    const corregida = ev({ id: 2, prerevisionAt: new Date('2026-12-21T19:00:00Z'), prerevision: leida, correctionSubmittedAt: new Date('2026-12-21T19:30:00Z') });
    const { s, prisma } = armar({ candidatas: [vista, corregida] });
    expect((await s.correr(ahora)).miradas).toBe(1);
    expect(prisma.activityEvidence.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 2 } }));
  });

  it('lo mirado con una versión vieja del prompt se vuelve a mirar', async () => {
    const vieja = ev({ prerevisionAt: new Date('2026-12-21T19:00:00Z'), prerevision: { fotos: [], at: '2026-12-21T19:00:00Z' } });
    const { s, prisma } = armar({ candidatas: [vieja] });
    expect((await s.correr(ahora)).miradas).toBe(1);
    expect(prisma.activityEvidence.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 1 } }));
  });

  it('con el parámetro en 0 no hace nada', async () => {
    const { s, prisma } = armar({ candidatas: [ev()], parametro: 0 });
    expect((await s.correr(ahora)).miradas).toBe(0);
    expect(prisma.activityEvidence.update).not.toHaveBeenCalled();
  });
});
