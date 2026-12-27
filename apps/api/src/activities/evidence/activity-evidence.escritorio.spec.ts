import { ActivityEvidenceService } from './activity-evidence.service';

/**
 * Auditoría 19-12-2026: el trabajo de escritorio (cotizar, documentar, dar seguimiento) empieza y termina con un
 * botón, sin foto ni GPS. En campo la foto de entrada y la de salida siguen siendo obligatorias.
 */
function armar(tipoClave: string, status: string) {
  const evidencia = { id: 1, activityId: 5, userId: 9, companyId: 7, status };
  const prisma: any = {
    activity: {
      findFirst: jest.fn().mockResolvedValue({ tipoClave, coreKind: 'tarea', projectId: null, clientId: null, clienteFinalId: null }),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    activityEvidence: {
      findFirst: jest.fn().mockResolvedValue(evidencia),
      findUnique: jest.fn().mockResolvedValue(evidencia),
      create: jest.fn().mockResolvedValue(evidencia),
      update: jest.fn(async ({ data }: any) => ({ ...evidencia, ...data })),
    },
    activityAssignee: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const service = new ActivityEvidenceService(prisma, {} as any, {} as any);
  (service as any).getOrCreateActivityEvidence = jest.fn().mockResolvedValue(evidencia);
  (service as any).registrarInicioReal = jest.fn();
  (service as any).entradaDeGuardia = jest.fn();
  (service as any).avisarAvance = jest.fn();
  (service as any).registrarFinReal = jest.fn();
  return { service, prisma };
}

describe('trabajo de escritorio: empezar y terminar sin foto', () => {
  it('una cotización empieza sin foto ni GPS', async () => {
    const { service, prisma } = armar('comercial.cotizacion', 'ENTRY_PHOTO');
    await service.saveEntryPhoto(5, 9, '', undefined as any, undefined as any, 7);
    const data = prisma.activityEvidence.update.mock.calls[0][0].data;
    expect(data.entryPhotoUrl).toBeNull();
    expect(data.entryLatitude).toBeNull();
    expect(data.status).toBe('EVIDENCE_PHOTOS');
  });

  it('una instalación sin foto de entrada no empieza', async () => {
    const { service } = armar('proyectos.instalacion', 'ENTRY_PHOTO');
    await expect(service.saveEntryPhoto(5, 9, '', 19, -98, 7)).rejects.toThrow('foto de entrada');
  });

  it('doble toque en «Empezar» responde lo guardado', async () => {
    const { service, prisma } = armar('operativo.oficina', 'EVIDENCE_PHOTOS');
    await expect(service.saveEntryPhoto(5, 9, '', undefined as any, undefined as any, 7)).resolves.toMatchObject({ status: 'EVIDENCE_PHOTOS' });
    expect(prisma.activityEvidence.update).not.toHaveBeenCalled();
  });

  it('«Iniciar» algo de escritorio ya deja hecho su primer paso', async () => {
    const { service, prisma } = armar('operativo.oficina', 'ENTRY_PHOTO');
    await expect(service.empezarDeEscritorio({ activityId: 5, userId: 9, companyId: 7, at: new Date() })).resolves.toBe(true);
    expect(prisma.activityEvidence.update.mock.calls[0][0].data.status).toBe('EVIDENCE_PHOTOS');
  });

  it('«Iniciar» en campo no se salta la foto de entrada, ni repite un paso ya hecho', async () => {
    for (const [tipo, estado] of [['proyectos.instalacion', 'ENTRY_PHOTO'], ['operativo.oficina', 'EXIT_PHOTO']]) {
      const { service, prisma } = armar(tipo, estado);
      await expect(service.empezarDeEscritorio({ activityId: 5, userId: 9, companyId: 7, at: new Date() })).resolves.toBe(false);
      expect(prisma.activityEvidence.update).not.toHaveBeenCalled();
    }
  });

  it('una instalación sin foto de salida no termina', async () => {
    const { service } = armar('proyectos.instalacion', 'EXIT_PHOTO');
    await expect(service.saveExitPhoto(5, 9, '', 19, -98, 7)).rejects.toThrow('foto de salida');
  });
});
