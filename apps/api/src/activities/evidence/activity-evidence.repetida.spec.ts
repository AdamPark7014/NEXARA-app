import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ReglasNuevasService } from '../../common/reglas-nuevas/reglas-nuevas.service';
import { ActivityEvidenceService } from './activity-evidence.service';

/**
 * El segundo envío IDÉNTICO de lo ya guardado responde con la fila (regla `idempotencia_evidencia` activa) en vez de
 * rechazar. En aprendizaje, apagada, sin la regla inyectada o si falla, todo es exactamente como hoy.
 */

let raiz: string;
let carpeta: string;
const antes = process.env.UPLOADS_ROOT;

/** Escribe un archivo en `uploads/activities` (carpeta temporal) y devuelve su ruta como la guarda el servidor. */
function foto(nombre: string, contenido: string): string {
  fs.writeFileSync(path.join(carpeta, nombre), Buffer.from(contenido, 'utf8'));
  return `/activities/${nombre}`;
}

beforeAll(() => {
  raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'evidencia-servicio-'));
  process.env.UPLOADS_ROOT = raiz;
  carpeta = path.join(raiz, 'activities');
  fs.mkdirSync(carpeta, { recursive: true });
});

afterAll(() => {
  if (antes === undefined) delete process.env.UPLOADS_ROOT;
  else process.env.UPLOADS_ROOT = antes;
  fs.rmSync(raiz, { recursive: true, force: true });
});

const INICIO = { lat: 19.0414, lng: -98.2063 };
const SUBIDA = new Date('2026-11-20T15:00:00Z');

type Modo = 'activa' | 'aprendizaje' | 'apagada';

function armar(
  o: {
    evidence?: Record<string, unknown>;
    activity?: Record<string, unknown>;
    cotizacion?: Record<string, unknown> | null;
    asignacion?: Record<string, unknown> | null;
    modo?: Modo;
    sinReglas?: boolean;
    reglas?: any;
  } = {},
) {
  const evidence: any = {
    id: 55,
    activityId: 7,
    userId: 3,
    companyId: 1,
    status: 'EVIDENCE_PHOTOS',
    reviewStatus: 'PENDING',
    entryLatitude: INICIO.lat,
    entryLongitude: INICIO.lng,
    entryPhotoUrl: null,
    entryPhotoUploadedAt: SUBIDA,
    evidencePhotos: [],
    evidencePhotosUploadedAt: null,
    evidencePhotosGeo: null,
    serviceSheetPdfUrl: null,
    serviceSheetUploadedAt: null,
    serviceSheetData: null,
    serviceSheetCompletedAt: null,
    exitPhotoUrl: null,
    exitPhotoUploadedAt: null,
    ...o.evidence,
  };
  const activity: any = {
    id: 7,
    companyId: 1,
    estatus: 'En Proceso',
    coreKind: 'tarea',
    workType: null,
    evidencePhotoRequired: 4,
    responsableId: 3,
    indicaciones: null,
    titulo: 'Mantenimiento',
    anNumber: 'AN-0007',
    ...o.activity,
  };

  const prisma: any = {
    activity: {
      findFirst: jest.fn().mockResolvedValue(activity),
      findUnique: jest.fn().mockResolvedValue(activity),
      update: jest.fn(async ({ data }: any) => Object.assign(activity, data)),
    },
    activityEvidence: {
      // Como la base: solo devuelve la fila de quien pregunta y de su empresa.
      findFirst: jest.fn(async ({ where }: any) => {
        if (where.id !== undefined) return where.id === evidence.id ? evidence : null;
        const ok =
          where.activityId === evidence.activityId &&
          where.userId === evidence.userId &&
          (where.companyId === undefined || where.companyId === evidence.companyId);
        return ok ? evidence : null;
      }),
      findMany: jest.fn().mockResolvedValue([{ userId: 3, status: 'COMPLETED' }]),
      update: jest.fn(async ({ data }: any) => Object.assign(evidence, data)),
      create: jest.fn(async ({ data }: any) => ({ ...evidence, ...data, id: 99, evidencePhotos: [] })),
    },
    activityAssignee: {
      findFirst: jest
        .fn()
        .mockResolvedValue(
          o.asignacion === undefined
            ? { id: 9, retiradoAt: null, inicioRealAt: SUBIDA, finRealAt: null, horasReales: null }
            : o.asignacion,
        ),
      findMany: jest.fn().mockResolvedValue([{ userId: 3, rol: 'TECNICO' }]),
      update: jest.fn(async ({ data }: any) => data),
    },
    user: { findUnique: jest.fn().mockResolvedValue({ id: 3, nombre: 'Antonio', managerId: null }) },
    cotizacion: { findUnique: jest.fn().mockResolvedValue(o.cotizacion ?? null) },
    $transaction: jest.fn(async (fn: any) => fn(prisma)),
  };

  const avisos: any = {
    notifyActivityProgress: jest.fn(),
    notifyEvidenceSubmitted: jest.fn(),
    notifyActivityAutoCompleted: jest.fn(),
  };
  const geofence: any = { validarSalida: jest.fn().mockResolvedValue(undefined), estado: jest.fn() };
  const sesiones: any = { asegurarAbierta: jest.fn().mockResolvedValue(undefined), terminar: jest.fn().mockResolvedValue(undefined) };
  const modo: Modo = o.modo ?? 'activa';
  const reglas: any =
    o.reglas ??
    ({
      decidir: jest.fn(async (_clave: string, d: { chocaria: boolean }) => ({ aplicar: modo === 'activa' && d.chocaria, modo })),
    } as any);
  const service = new ActivityEvidenceService(
    prisma,
    {} as any,
    avisos,
    geofence,
    undefined,
    sesiones,
    undefined,
    undefined,
    o.sinReglas ? undefined : reglas,
  );
  // Lo que cada envío dispara al guardar de verdad: se espía para probar que el camino repetido no lo toca.
  const inicioReal = jest.spyOn(service as any, 'registrarInicioReal').mockResolvedValue(undefined);
  const entradaGuardia = jest.spyOn(service as any, 'entradaDeGuardia').mockResolvedValue(undefined);
  return { service, prisma, avisos, geofence, sesiones, evidence, activity, reglas, inicioReal, entradaGuardia };
}

/** Nada se escribió, avisó ni cerró. (Reanudar el reloj lo hace `getOrCreateActivityEvidence` incluso al rechazar, como hoy.) */
function sinEscrituras(c: ReturnType<typeof armar>) {
  expect(c.prisma.activityEvidence.update).not.toHaveBeenCalled();
  expect(c.prisma.activityEvidence.create).not.toHaveBeenCalled();
  expect(c.prisma.activity.update).not.toHaveBeenCalled();
  expect(c.prisma.activityAssignee.update).not.toHaveBeenCalled();
  expect(c.inicioReal).not.toHaveBeenCalled();
  expect(c.entradaGuardia).not.toHaveBeenCalled();
  expect(c.avisos.notifyActivityProgress).not.toHaveBeenCalled();
  expect(c.avisos.notifyActivityAutoCompleted).not.toHaveBeenCalled();
  expect(c.sesiones.terminar).not.toHaveBeenCalled();
  expect(c.geofence.validarSalida).not.toHaveBeenCalled();
}

/** Lo anterior y además sin reanudar el reloj: es lo que garantiza el camino de «ya estaba guardado». */
function noHizoNada(c: ReturnType<typeof armar>) {
  sinEscrituras(c);
  expect(c.sesiones.asegurarAbierta).not.toHaveBeenCalled();
}

const rechazo = (status: number, code: string) => ({ status, response: { code } });

describe('foto de entrada repetida', () => {
  const nueva = () => foto(`entrada-nueva-${Math.random().toString(36).slice(2)}.jpg`, 'FOTO DE ENTRADA');

  it('(1) regla activa: misma foto → devuelve la fila y no hace nada más', async () => {
    const c = armar({ evidence: { entryPhotoUrl: foto('entrada-guardada-1.jpg', 'FOTO DE ENTRADA') } });
    const out = await c.service.saveEntryPhoto(7, 3, nueva(), INICIO.lat, INICIO.lng, 1);
    expect(out).toBe(c.evidence);
    noHizoNada(c);
    expect(c.reglas.decidir).toHaveBeenCalledWith('idempotencia_evidencia', { companyId: 1, chocaria: true });
  });

  it('(2) regla activa: otra foto → rechaza como hoy y no sobrescribe la guardada', async () => {
    const c = armar({ evidence: { entryPhotoUrl: foto('entrada-guardada-2.jpg', 'FOTO DE ENTRADA') } });
    await expect(
      c.service.saveEntryPhoto(7, 3, foto('entrada-otra.jpg', 'OTRA FOTO DISTINTA'), INICIO.lat, INICIO.lng, 1),
    ).rejects.toMatchObject(rechazo(400, 'FOTO_ENTRADA_YA_GUARDADA'));
    expect(c.prisma.activityEvidence.update).not.toHaveBeenCalled();
    expect(c.reglas.decidir).toHaveBeenCalledWith('idempotencia_evidencia', { companyId: 1, chocaria: false });
  });

  it('(4) sin la regla inyectada: rechaza igual que hoy, sin consultas de más', async () => {
    const c = armar({ sinReglas: true, evidence: { entryPhotoUrl: foto('entrada-guardada-3.jpg', 'FOTO DE ENTRADA') } });
    await expect(c.service.saveEntryPhoto(7, 3, nueva(), INICIO.lat, INICIO.lng, 1)).rejects.toMatchObject(
      rechazo(400, 'FOTO_ENTRADA_YA_GUARDADA'),
    );
    // Solo la lectura de `getOrCreateActivityEvidence`: el camino repetido ni se asoma.
    expect(c.prisma.activityEvidence.findFirst).toHaveBeenCalledTimes(1);
    expect(c.prisma.activity.findFirst).toHaveBeenCalledTimes(1);
  });

  it('regla apagada: rechaza como hoy', async () => {
    const c = armar({ modo: 'apagada', evidence: { entryPhotoUrl: foto('entrada-guardada-4.jpg', 'FOTO DE ENTRADA') } });
    await expect(c.service.saveEntryPhoto(7, 3, nueva(), INICIO.lat, INICIO.lng, 1)).rejects.toMatchObject(
      rechazo(400, 'FOTO_ENTRADA_YA_GUARDADA'),
    );
  });

  it('si la regla falla al decidir, rechaza como hoy', async () => {
    const reglas = {
      decidir: jest.fn(async () => {
        throw new Error('base caída');
      }),
    };
    const c = armar({ reglas, evidence: { entryPhotoUrl: foto('entrada-guardada-5.jpg', 'FOTO DE ENTRADA') } });
    await expect(c.service.saveEntryPhoto(7, 3, nueva(), INICIO.lat, INICIO.lng, 1)).rejects.toMatchObject(
      rechazo(400, 'FOTO_ENTRADA_YA_GUARDADA'),
    );
    sinEscrituras(c);
  });

  it('(11) la persona regresó al paso (ENTRY_PHOTO) y manda la misma foto: guarda normal y avanza', async () => {
    const c = armar({
      evidence: { status: 'ENTRY_PHOTO', entryPhotoUrl: foto('entrada-guardada-6.jpg', 'FOTO DE ENTRADA') },
    });
    const out = await c.service.saveEntryPhoto(7, 3, nueva(), INICIO.lat, INICIO.lng, 1);
    expect(out.status).toBe('EVIDENCE_PHOTOS');
    expect(c.prisma.activityEvidence.update).toHaveBeenCalledTimes(1);
    expect(c.inicioReal).toHaveBeenCalledTimes(1);
    expect(c.sesiones.asegurarAbierta).toHaveBeenCalledTimes(1);
    // En su paso no es candidato a repetido: ni siquiera se cuenta.
    expect(c.reglas.decidir).not.toHaveBeenCalled();
  });

  it('primer envío de todos (sin fila): guarda normal y no cuenta nada', async () => {
    const c = armar();
    c.evidence.status = 'ENTRY_PHOTO';
    const out = await c.service.saveEntryPhoto(7, 3, nueva(), INICIO.lat, INICIO.lng, 1);
    expect(out.status).toBe('EVIDENCE_PHOTOS');
    expect(c.reglas.decidir).not.toHaveBeenCalled();
  });

  it('evidencia APROBADA con la misma foto: sigue rechazando', async () => {
    const c = armar({
      evidence: { status: 'COMPLETED', reviewStatus: 'APPROVED', entryPhotoUrl: foto('entrada-guardada-7.jpg', 'FOTO DE ENTRADA') },
    });
    await expect(c.service.saveEntryPhoto(7, 3, nueva(), INICIO.lat, INICIO.lng, 1)).rejects.toMatchObject(
      rechazo(403, 'EVIDENCIA_APROBADA'),
    );
    expect(c.reglas.decidir).not.toHaveBeenCalled();
  });
});

describe('(3) modo aprendizaje: cuenta y rechaza igual que hoy', () => {
  function conReglasReales(modo: string | null) {
    const filas = modo ? [{ key: 'reglas.idempotencia_evidencia.modo', value: modo }] : [];
    const reglas = new ReglasNuevasService({ systemSetting: { findMany: jest.fn(async () => filas) } } as never);
    return reglas;
  }
  const cuenta = async (reglas: ReglasNuevasService) =>
    (await reglas.resumen()).reglas.find((r) => r.clave === 'idempotencia_evidencia')!.total;

  it('misma foto: el mismo rechazo de hoy y choques=1', async () => {
    const reglas = conReglasReales('aprendizaje');
    const c = armar({ reglas, evidence: { entryPhotoUrl: foto('apr-guardada-1.jpg', 'FOTO APRENDIZAJE') } });
    await expect(
      c.service.saveEntryPhoto(7, 3, foto('apr-nueva-1.jpg', 'FOTO APRENDIZAJE'), INICIO.lat, INICIO.lng, 1),
    ).rejects.toMatchObject(rechazo(400, 'FOTO_ENTRADA_YA_GUARDADA'));
    sinEscrituras(c);
    // Rechaza como hoy, y como hoy reanuda el reloj (efecto de `getOrCreateActivityEvidence`): nada cambió en aprendizaje.
    expect(c.sesiones.asegurarAbierta).toHaveBeenCalledTimes(1);
    expect(await cuenta(reglas)).toEqual({ evaluadas: 1, choques: 1, aplicadas: 0 });
  });

  it('otra foto: choques=0 y evaluadas=1', async () => {
    const reglas = conReglasReales('aprendizaje');
    const c = armar({ reglas, evidence: { entryPhotoUrl: foto('apr-guardada-2.jpg', 'FOTO APRENDIZAJE') } });
    await expect(
      c.service.saveEntryPhoto(7, 3, foto('apr-nueva-2.jpg', 'OTRA FOTO'), INICIO.lat, INICIO.lng, 1),
    ).rejects.toMatchObject(rechazo(400, 'FOTO_ENTRADA_YA_GUARDADA'));
    expect(await cuenta(reglas)).toEqual({ evaluadas: 1, choques: 0, aplicadas: 0 });
  });

  it('sin filas en la base nace en aprendizaje: rechaza como hoy', async () => {
    const reglas = conReglasReales(null);
    const c = armar({ reglas, evidence: { entryPhotoUrl: foto('apr-guardada-3.jpg', 'FOTO APRENDIZAJE') } });
    await expect(
      c.service.saveEntryPhoto(7, 3, foto('apr-nueva-3.jpg', 'FOTO APRENDIZAJE'), INICIO.lat, INICIO.lng, 1),
    ).rejects.toMatchObject(rechazo(400, 'FOTO_ENTRADA_YA_GUARDADA'));
  });

  it('activa de verdad: responde con la fila y cuenta la aplicada', async () => {
    const reglas = conReglasReales('activa');
    const c = armar({ reglas, evidence: { entryPhotoUrl: foto('apr-guardada-4.jpg', 'FOTO APRENDIZAJE') } });
    const out = await c.service.saveEntryPhoto(7, 3, foto('apr-nueva-4.jpg', 'FOTO APRENDIZAJE'), INICIO.lat, INICIO.lng, 1);
    expect(out).toBe(c.evidence);
    expect(await cuenta(reglas)).toEqual({ evaluadas: 1, choques: 1, aplicadas: 1 });
  });

  it('apagada: rechaza como hoy, no cuenta nada y no gasta consultas de más', async () => {
    const reglas = conReglasReales('apagada');
    const c = armar({ reglas, evidence: { entryPhotoUrl: foto('apr-guardada-6.jpg', 'FOTO APRENDIZAJE') } });
    await expect(
      c.service.saveEntryPhoto(7, 3, foto('apr-nueva-6.jpg', 'FOTO APRENDIZAJE'), INICIO.lat, INICIO.lng, 1),
    ).rejects.toMatchObject(rechazo(400, 'FOTO_ENTRADA_YA_GUARDADA'));
    // Solo la lectura de `getOrCreateActivityEvidence`.
    expect(c.prisma.activityEvidence.findFirst).toHaveBeenCalledTimes(1);
    expect(c.prisma.activity.findFirst).toHaveBeenCalledTimes(1);
    expect(await cuenta(reglas)).toEqual({ evaluadas: 0, choques: 0, aplicadas: 0 });
  });

  it('el botón rojo (todas apagadas) gana aunque la regla esté activa', async () => {
    const filas = [
      { key: 'reglas.idempotencia_evidencia.modo', value: 'activa' },
      { key: 'reglas.todas.apagadas', value: 'true' },
    ];
    const reglas = new ReglasNuevasService({ systemSetting: { findMany: jest.fn(async () => filas) } } as never);
    const c = armar({ reglas, evidence: { entryPhotoUrl: foto('apr-guardada-5.jpg', 'FOTO APRENDIZAJE') } });
    await expect(
      c.service.saveEntryPhoto(7, 3, foto('apr-nueva-5.jpg', 'FOTO APRENDIZAJE'), INICIO.lat, INICIO.lng, 1),
    ).rejects.toMatchObject(rechazo(400, 'FOTO_ENTRADA_YA_GUARDADA'));
  });
});

describe('(5) foto de salida repetida', () => {
  const salidaGuardada = (nombre: string) => ({
    status: 'COMPLETED',
    reviewStatus: 'PENDING',
    exitPhotoUrl: foto(nombre, 'FOTO DE SALIDA'),
    exitPhotoUploadedAt: SUBIDA,
  });

  it('en revisión + misma foto, regla activa → la fila, sin cerrar tiempos ni avisar otra vez', async () => {
    const c = armar({ evidence: salidaGuardada('salida-g-1.jpg') });
    const out = await c.service.saveExitPhoto(7, 3, foto('salida-n-1.jpg', 'FOTO DE SALIDA'), INICIO.lat, INICIO.lng, 1);
    expect(out).toBe(c.evidence);
    noHizoNada(c);
    expect(c.prisma.activityEvidence.findMany).not.toHaveBeenCalled();
  });

  it('aprobada + misma foto → rechaza EVIDENCIA_APROBADA', async () => {
    const c = armar({ evidence: { ...salidaGuardada('salida-g-2.jpg'), reviewStatus: 'APPROVED' } });
    await expect(
      c.service.saveExitPhoto(7, 3, foto('salida-n-2.jpg', 'FOTO DE SALIDA'), INICIO.lat, INICIO.lng, 1),
    ).rejects.toMatchObject(rechazo(403, 'EVIDENCIA_APROBADA'));
    noHizoNada(c);
  });

  it('devuelta a corregir (REJECTED) → no entra al camino repetido y sigue el flujo normal', async () => {
    const c = armar({
      evidence: { status: 'EXIT_PHOTO', reviewStatus: 'REJECTED', rejectedSteps: ['EXIT_PHOTO'], exitPhotoUrl: foto('salida-g-3.jpg', 'FOTO DE SALIDA') },
    });
    const out = await c.service.saveExitPhoto(7, 3, foto('salida-n-3.jpg', 'FOTO DE SALIDA'), INICIO.lat, INICIO.lng, 1);
    expect(out.status).toBe('COMPLETED');
    expect(c.reglas.decidir).not.toHaveBeenCalled();
    expect(c.prisma.activityEvidence.update).toHaveBeenCalledTimes(1);
    expect(c.geofence.validarSalida).toHaveBeenCalledTimes(1);
  });

  it('otra foto en revisión → rechaza EVIDENCIA_EN_REVISION y no escribe', async () => {
    const c = armar({ evidence: salidaGuardada('salida-g-4.jpg') });
    await expect(
      c.service.saveExitPhoto(7, 3, foto('salida-n-4.jpg', 'UNA FOTO DISTINTA'), INICIO.lat, INICIO.lng, 1),
    ).rejects.toMatchObject(rechazo(403, 'EVIDENCIA_EN_REVISION'));
    expect(c.prisma.activityEvidence.update).not.toHaveBeenCalled();
    expect(c.geofence.validarSalida).not.toHaveBeenCalled();
  });

  it('en aprendizaje, misma foto en revisión → el rechazo de hoy', async () => {
    const c = armar({ modo: 'aprendizaje', evidence: salidaGuardada('salida-g-5.jpg') });
    await expect(
      c.service.saveExitPhoto(7, 3, foto('salida-n-5.jpg', 'FOTO DE SALIDA'), INICIO.lat, INICIO.lng, 1),
    ).rejects.toMatchObject(rechazo(403, 'EVIDENCIA_EN_REVISION'));
    noHizoNada(c);
  });

  it('el primer envío de la salida (en su paso) guarda normal', async () => {
    const c = armar({ evidence: { status: 'EXIT_PHOTO' } });
    const out = await c.service.saveExitPhoto(7, 3, foto('salida-n-6.jpg', 'FOTO DE SALIDA'), INICIO.lat, INICIO.lng, 1);
    expect(out.status).toBe('COMPLETED');
    expect(c.reglas.decidir).not.toHaveBeenCalled();
  });
});

describe('(6) actividades cerradas nunca responden éxito', () => {
  const guardada = () => ({ status: 'COMPLETED', reviewStatus: 'PENDING', exitPhotoUrl: foto('cerrada-g.jpg', 'FOTO DE SALIDA') });
  const mismaFoto = () => foto(`cerrada-n-${Math.random().toString(36).slice(2)}.jpg`, 'FOTO DE SALIDA');

  it("«No cumplida» + foto ya guardada → ACTIVIDAD_NO_CUMPLIDA", async () => {
    const c = armar({ activity: { estatus: 'No cumplida' }, evidence: guardada() });
    await expect(c.service.saveExitPhoto(7, 3, mismaFoto(), INICIO.lat, INICIO.lng, 1)).rejects.toMatchObject(
      rechazo(403, 'ACTIVIDAD_NO_CUMPLIDA'),
    );
    expect(c.reglas.decidir).not.toHaveBeenCalled();
  });

  it('cancelada → ACTIVIDAD_CANCELADA', async () => {
    const c = armar({ activity: { estatus: 'Cancelada' }, evidence: guardada() });
    await expect(c.service.saveExitPhoto(7, 3, mismaFoto(), INICIO.lat, INICIO.lng, 1)).rejects.toMatchObject(
      rechazo(403, 'ACTIVIDAD_CANCELADA'),
    );
  });

  it('aprobada → ACTIVIDAD_APROBADA', async () => {
    const c = armar({ activity: { estatus: 'Aprobada' }, evidence: guardada() });
    await expect(c.service.saveExitPhoto(7, 3, mismaFoto(), INICIO.lat, INICIO.lng, 1)).rejects.toMatchObject(
      rechazo(403, 'ACTIVIDAD_APROBADA'),
    );
  });

  it('quien ya no está en la actividad (se la pasaron a otro) no recibe éxito', async () => {
    const c = armar({
      activity: { responsableId: 8 },
      asignacion: { retiradoAt: new Date('2026-11-19T10:00:00Z') },
      evidence: guardada(),
    });
    await expect(c.service.saveExitPhoto(7, 3, mismaFoto(), INICIO.lat, INICIO.lng, 1)).rejects.toMatchObject({ status: 403 });
    expect(c.reglas.decidir).not.toHaveBeenCalled();
    noHizoNada(c);
  });
});

describe('nunca para otra persona ni otra empresa', () => {
  const fila = () => ({
    status: 'COMPLETED',
    reviewStatus: 'PENDING',
    exitPhotoUrl: foto('ajena-g.jpg', 'FOTO DE SALIDA'),
  });

  it('otra persona con la misma foto no recibe la fila de quien la guardó', async () => {
    const c = armar({ asignacion: null, evidence: fila() });
    // El compañero 4 manda los bytes de la foto de la persona 3: no hay fila suya y no está en la actividad, así que
    // ni siquiera se le crea una (auditoría 19-12: antes se creaba y regía su paso).
    await expect(
      c.service.saveExitPhoto(7, 4, foto('ajena-n-1.jpg', 'FOTO DE SALIDA'), INICIO.lat, INICIO.lng, 1),
    ).rejects.toMatchObject({ status: 403 });
    expect(c.prisma.activityEvidence.findFirst).toHaveBeenCalledWith({ where: { activityId: 7, userId: 4, companyId: 1 } });
    expect(c.reglas.decidir).not.toHaveBeenCalled();
  });

  it('otra empresa no ve la fila: sigue el flujo de siempre (404)', async () => {
    const c = armar({ evidence: fila() });
    await expect(
      c.service.saveExitPhoto(7, 3, foto('ajena-n-2.jpg', 'FOTO DE SALIDA'), INICIO.lat, INICIO.lng, 2),
    ).rejects.toMatchObject({ status: 404 });
    expect(c.prisma.activityEvidence.findFirst).toHaveBeenCalledWith({ where: { activityId: 7, userId: 3, companyId: 2 } });
    expect(c.reglas.decidir).not.toHaveBeenCalled();
  });

  it('sin empresa en el encabezado: el mismo error de siempre', async () => {
    const c = armar({ evidence: fila() });
    await expect(
      c.service.saveExitPhoto(7, 3, foto('ajena-n-3.jpg', 'FOTO DE SALIDA'), INICIO.lat, INICIO.lng, null),
    ).rejects.toMatchObject({ status: 403 });
    expect(c.reglas.decidir).not.toHaveBeenCalled();
  });
});

describe('(7) fotos de evidencia repetidas', () => {
  const guardadas = () => ['e1', 'e2', 'e3', 'e4'].map((n) => foto(`${n}-g.jpg`, `FOTO ${n}`));
  const reenviar = (cuales: string[]) => cuales.map((n) => foto(`${n}-${Math.random().toString(36).slice(2)}.jpg`, `FOTO ${n}`));
  const enPaso = () => ({
    status: 'SERVICE_SHEET_PDF',
    evidencePhotos: guardadas(),
    evidencePhotosUploadedAt: SUBIDA,
  });

  it('las mismas 4 fotos con el paso ya enviado → la fila', async () => {
    const c = armar({ evidence: enPaso() });
    const out = await c.service.saveEvidencePhotos(7, 3, reenviar(['e1', 'e2', 'e3', 'e4']), 1);
    expect(out).toBe(c.evidence);
    noHizoNada(c);
  });

  it('solo una parte de las guardadas (pantalla atrasada) → la fila', async () => {
    const c = armar({ evidence: enPaso() });
    expect(await c.service.saveEvidencePhotos(7, 3, reenviar(['e2', 'e3']), 1)).toBe(c.evidence);
  });

  it('4 fotos de las que una es nueva → PASO_INCORRECTO («Este paso ya se envió»)', async () => {
    const c = armar({ evidence: enPaso() });
    const promesa = c.service.saveEvidencePhotos(7, 3, reenviar(['e1', 'e2', 'e3', 'e9']), 1);
    await expect(promesa).rejects.toMatchObject(rechazo(400, 'PASO_INCORRECTO'));
    await expect(promesa).rejects.toThrow(/Este paso ya se envió/);
    expect(c.prisma.activityEvidence.update).not.toHaveBeenCalled();
  });

  it('en aprendizaje las mismas 4 fotos rechazan como hoy', async () => {
    const c = armar({ modo: 'aprendizaje', evidence: enPaso() });
    await expect(c.service.saveEvidencePhotos(7, 3, reenviar(['e1', 'e2', 'e3', 'e4']), 1)).rejects.toMatchObject(
      rechazo(400, 'PASO_INCORRECTO'),
    );
    sinEscrituras(c);
  });

  it('primer envío en su paso: guarda y avanza, y no cuenta nada', async () => {
    const c = armar({ evidence: { status: 'EVIDENCE_PHOTOS', evidencePhotos: [] } });
    const out = await c.service.saveEvidencePhotos(7, 3, reenviar(['e1', 'e2', 'e3', 'e4']), 1);
    expect(out.status).toBe('SERVICE_SHEET_DATA');
    expect(out.evidencePhotos).toHaveLength(4);
    expect(c.reglas.decidir).not.toHaveBeenCalled();
  });
});

describe('(8) borrador: el doble toque no duplica la foto', () => {
  it('regla activa: los mismos bytes dos veces → la lista queda con UNA foto', async () => {
    const c = armar({ evidence: { status: 'EVIDENCE_PHOTOS', evidencePhotos: [] } });
    await c.service.addEvidencePhoto(7, 3, foto('bor-1.jpg', 'LA FOTO'), null, 1);
    const out = await c.service.addEvidencePhoto(7, 3, foto('bor-2.jpg', 'LA FOTO'), null, 1);
    expect(c.evidence.evidencePhotos).toEqual(['/activities/bor-1.jpg']);
    expect(out).toBe(c.evidence);
    expect(c.prisma.activityEvidence.update).toHaveBeenCalledTimes(1);
  });

  it('otra foto sí se agrega', async () => {
    const c = armar({ evidence: { status: 'EVIDENCE_PHOTOS', evidencePhotos: [] } });
    await c.service.addEvidencePhoto(7, 3, foto('bor-3.jpg', 'LA FOTO'), null, 1);
    await c.service.addEvidencePhoto(7, 3, foto('bor-4.jpg', 'OTRA FOTO'), null, 1);
    expect(c.evidence.evidencePhotos).toEqual(['/activities/bor-3.jpg', '/activities/bor-4.jpg']);
  });

  it('en aprendizaje se queda como hoy: la misma foto con otro nombre entra dos veces', async () => {
    const c = armar({ modo: 'aprendizaje', evidence: { status: 'EVIDENCE_PHOTOS', evidencePhotos: [] } });
    await c.service.addEvidencePhoto(7, 3, foto('bor-5.jpg', 'LA FOTO'), null, 1);
    await c.service.addEvidencePhoto(7, 3, foto('bor-6.jpg', 'LA FOTO'), null, 1);
    expect(c.evidence.evidencePhotos).toEqual(['/activities/bor-5.jpg', '/activities/bor-6.jpg']);
  });

  it('sin la regla inyectada se queda como hoy', async () => {
    const c = armar({ sinReglas: true, evidence: { status: 'EVIDENCE_PHOTOS', evidencePhotos: [] } });
    await c.service.addEvidencePhoto(7, 3, foto('bor-7.jpg', 'LA FOTO'), null, 1);
    await c.service.addEvidencePhoto(7, 3, foto('bor-8.jpg', 'LA FOTO'), null, 1);
    expect(c.evidence.evidencePhotos).toHaveLength(2);
  });
});

describe('(9) formulario repetido', () => {
  const datos = { cliente: 'ACME', horas: 2, notas: { a: 1, b: 2 } };
  const conFormulario = () => ({ status: 'EXIT_PHOTO', serviceSheetData: datos, serviceSheetCompletedAt: SUBIDA });

  it('el mismo JSON con otro orden de llaves → la fila', async () => {
    const c = armar({ evidence: conFormulario() });
    const out = await c.service.completeServiceSheetForm(7, 3, { notas: { b: 2, a: 1 }, horas: 2, cliente: 'ACME' }, 1);
    expect(out).toBe(c.evidence);
    noHizoNada(c);
  });

  it('otro valor → PASO_INCORRECTO y no sobrescribe', async () => {
    const c = armar({ evidence: conFormulario() });
    await expect(
      c.service.completeServiceSheetForm(7, 3, { ...datos, horas: 5 }, 1),
    ).rejects.toMatchObject(rechazo(400, 'PASO_INCORRECTO'));
    expect(c.prisma.activityEvidence.update).not.toHaveBeenCalled();
    expect(c.evidence.serviceSheetData).toEqual(datos);
  });

  it('en su paso guarda normal', async () => {
    const c = armar({ evidence: { status: 'SERVICE_SHEET_DATA' } });
    const out = await c.service.completeServiceSheetForm(7, 3, datos, 1);
    expect(out.status).toBe('EXIT_PHOTO');
    expect(c.reglas.decidir).not.toHaveBeenCalled();
  });

  // Adam, 18-12-2026: «la evidencia de esa actividad, si es una cotización, debe de ser hacer la cotización y enviársela».
  it('actividad de cotización sin enviar: no se llena a mano, pide terminarla y enviarla', async () => {
    const c = armar({
      activity: { coreKind: 'comercial', cotizacionId: 500 },
      cotizacion: { id: 500, quoteNumber: 'NEX-0007', status: 'DRAFT', sentAt: null },
      evidence: { status: 'SERVICE_SHEET_DATA' },
    });
    await expect(c.service.completeServiceSheetForm(7, 3, datos, 1)).rejects.toThrow(/La evidencia de esta actividad es la cotización/);
    expect(c.evidence.status).toBe('SERVICE_SHEET_DATA');
  });

  it('actividad de cotización ya enviada: el paso queda hecho con la cotización', async () => {
    const c = armar({
      activity: { coreKind: 'comercial', cotizacionId: 500 },
      cotizacion: { id: 500, quoteNumber: 'NEX-0007', status: 'SENT', sentAt: SUBIDA },
      evidence: { status: 'SERVICE_SHEET_DATA' },
    });
    const out = await c.service.completeServiceSheetForm(7, 3, datos, 1);
    expect(out.status).toBe('EXIT_PHOTO');
    expect(out.serviceSheetData).toMatchObject({ tipo: 'cotizacion', cotizacionId: 500, folio: 'NEX-0007' });
  });

  it('actividad de cotización rechazada sin enviarse: no se queda atorada y guarda el motivo', async () => {
    const c = armar({
      activity: { coreKind: 'comercial', cotizacionId: 500 },
      cotizacion: { id: 500, quoteNumber: 'NEX-0007', status: 'REJECTED', sentAt: null, rejectedReason: 'Duplicada' },
      evidence: { status: 'SERVICE_SHEET_DATA' },
    });
    const out = await c.service.completeServiceSheetForm(7, 3, datos, 1);
    expect(out.status).toBe('EXIT_PHOTO');
    expect(out.serviceSheetData).toMatchObject({ resultado: 'rechazada', motivo: 'Duplicada', enviadaAt: null });
  });
});

describe('(10) hoja de servicio PDF repetida', () => {
  const conPdf = () => ({
    status: 'SERVICE_SHEET_DATA',
    serviceSheetPdfUrl: foto('hoja-g.pdf', '%PDF-1.4 hoja'),
    serviceSheetUploadedAt: SUBIDA,
  });

  it('el mismo PDF con el paso ya enviado → la fila', async () => {
    const c = armar({ activity: { coreKind: 'servicio' }, evidence: conPdf() });
    const out = await c.service.saveServiceSheetPdf(7, 3, foto('hoja-n-1.pdf', '%PDF-1.4 hoja'), 1);
    expect(out).toBe(c.evidence);
    noHizoNada(c);
  });

  it('otro PDF → PASO_INCORRECTO', async () => {
    const c = armar({ activity: { coreKind: 'servicio' }, evidence: conPdf() });
    await expect(c.service.saveServiceSheetPdf(7, 3, foto('hoja-n-2.pdf', '%PDF-1.4 OTRA'), 1)).rejects.toMatchObject(
      rechazo(400, 'PASO_INCORRECTO'),
    );
    expect(c.prisma.activityEvidence.update).not.toHaveBeenCalled();
  });
});

describe('archivoEnUso (lo que pregunta el controlador antes de borrar)', () => {
  it('dice si la evidencia de esa persona usa el archivo', async () => {
    const c = armar({ evidence: { exitPhotoUrl: '/activities/x.jpg', evidencePhotos: ['/activities/y.jpg'] } });
    expect(await c.service.archivoEnUso(7, 3, 1, '/activities/x.jpg')).toBe(true);
    expect(await c.service.archivoEnUso(7, 3, 1, '/activities/y.jpg')).toBe(true);
    expect(await c.service.archivoEnUso(7, 3, 1, '/activities/otro.jpg')).toBe(false);
  });

  it('sin fila de esa persona no lo usa nadie', async () => {
    const c = armar({ evidence: { exitPhotoUrl: '/activities/x.jpg' } });
    expect(await c.service.archivoEnUso(7, 4, 1, '/activities/x.jpg')).toBe(false);
  });

  it('si no se puede saber, responde que sí (el archivo se queda)', async () => {
    const c = armar();
    c.prisma.activityEvidence.findFirst.mockRejectedValueOnce(new Error('base caída'));
    expect(await c.service.archivoEnUso(7, 3, 1, '/activities/x.jpg')).toBe(true);
    expect(await c.service.archivoEnUso(7, 3, null, '/activities/x.jpg')).toBe(true);
  });
});
