/** «Aprobar y repartir» con 10 segundos para deshacer (maqueta del 24-12-2026). Sin base: el doble guarda una fila. */
import { DESHACER_MS, GrabacionService } from './grabacion.service.js';

type Fila = Record<string, any>;

/** ¿La fila cumple el `where`? Solo lo que usan estas rutas. */
const cumple = (f: Fila, where: Fila) =>
  Object.entries(where).every(([k, v]) => {
    if (v && typeof v === 'object' && !(v instanceof Date)) {
      if ('not' in v) return f[k] !== v.not;
      if ('lt' in v) return f[k] && +f[k] < +v.lt;
    }
    return v instanceof Date ? f[k] && +f[k] === +v : f[k] === v;
  });

function armar(over: Fila = {}) {
  const fila: Fila = {
    id: 40, meetingId: 5, companyId: 7, estado: 'LISTA', minuta: { resumen: 'x' }, notas: [], error: null, usdIa: 0,
    iniciadaAt: new Date(), concluidaAt: new Date(), minutaAt: new Date(),
    acuerdosConfirmadosAt: null, repartirAt: null, reparto: null, aprobadaPorId: null, ...over,
  };
  const prisma = {
    operationalMeeting: { findFirst: jest.fn().mockResolvedValue({ id: 5, titulo: 'Junta', fecha: new Date(), tipo: 'DIARIA' }) },
    meetingRecording: {
      findUnique: jest.fn(async () => ({ ...fila })),
      findMany: jest.fn(async ({ where }: Fila) => (cumple(fila, where) ? [{ ...fila }] : [])),
      update: jest.fn(async ({ data }: Fila) => Object.assign(fila, data)),
      updateMany: jest.fn(async ({ where, data }: Fila) => {
        if (!cumple(fila, where)) return { count: 0 };
        // `reparto: Prisma.DbNull` es un objeto especial: en la fila queda null.
        Object.assign(fila, data, 'reparto' in data && !data.reparto?.acuerdos ? { reparto: null } : {});
        return { count: 1 };
      }),
    },
    meetingRecordingPart: { findMany: jest.fn().mockResolvedValue([]) },
    user: { findUnique: jest.fn().mockResolvedValue({ id: 3, nombre: 'Persona Demo' }) },
  };
  const jobs = { register: jest.fn(), enqueue: jest.fn().mockResolvedValue(undefined) };
  const meetings = {
    exigirPersonas: jest.fn().mockResolvedValue(undefined),
    addAgreement: jest.fn().mockResolvedValue({ activity: { id: 1 } }),
    avisarMinuta: jest.fn().mockResolvedValue(undefined),
  };
  const s = new GrabacionService(prisma as any, jobs as any, { url: () => 'http://voz' } as any, {} as any, meetings as any, {} as any);
  const enviar = jest.spyOn(s, 'enviar').mockResolvedValue({ enviados: 4 });
  return { s, fila, jobs, meetings, prisma, enviar };
}

const ACUERDOS = [
  { tipo: 'ACUERDO', descripcion: 'Mandar el diagrama', responsableId: 3, fechaCompromiso: '2026-12-29', crearActividad: true },
  { tipo: 'LECCION', descripcion: 'Pedir el plano antes', responsableId: null, fechaCompromiso: null },
];

describe('aprobar y repartir', () => {
  it('no reparte al momento: lo deja programado y lo hace la cola', async () => {
    const { s, fila, jobs, meetings } = armar();
    const antes = Date.now();
    const r: any = await s.aprobar(5, { acuerdos: ACUERDOS }, 3, 7);
    expect(+fila.repartirAt).toBeGreaterThanOrEqual(antes + DESHACER_MS);
    expect(fila.aprobadaPorId).toBe(3);
    expect(meetings.addAgreement).not.toHaveBeenCalled();
    expect(jobs.enqueue.mock.calls[0][0]).toBe('reunion.repartir');
    expect(jobs.enqueue.mock.calls[0][2].delayMs).toBeGreaterThan(DESHACER_MS);
    expect(r.repartirAt).toEqual(fila.repartirAt);
    expect(r.aprobadaPor).toEqual({ id: 3, nombre: 'Persona Demo' });
  });

  it('un acuerdo sin responsable se rechaza con su nombre, y no se aprueba nada', async () => {
    const { s, fila } = armar();
    await expect(s.aprobar(5, { acuerdos: [{ tipo: 'ACUERDO', descripcion: 'Comprar cable' }] }, 3, 7)).rejects.toThrow('Falta a quién le toca «Comprar cable»');
    await expect(s.aprobar(5, { acuerdos: [{ tipo: 'ACUERDO', descripcion: ' ', responsableId: 3 }] }, 3, 7)).rejects.toThrow('sin texto');
    await expect(s.aprobar(5, { acuerdos: 'x' }, 3, 7)).rejects.toThrow('inválida');
    expect(fila.repartirAt).toBeNull();
  });

  it('sin minuta lista no hay qué aprobar', async () => {
    await expect(armar({ estado: 'CONCLUYENDO' }).s.aprobar(5, {}, 3, 7)).rejects.toThrow('todavía no tiene minuta');
  });

  it('dos veces seguidas: la segunda no pasa', async () => {
    const { s, jobs } = armar();
    await s.aprobar(5, { acuerdos: ACUERDOS }, 3, 7);
    await expect(s.aprobar(5, { acuerdos: ACUERDOS }, 3, 7)).rejects.toThrow('ya está aprobada');
    expect(jobs.enqueue).toHaveBeenCalledTimes(1);
  });

  it('deshacer la regresa a «por aprobar» y el trabajo de la cola ya no reparte', async () => {
    const { s, fila, meetings } = armar();
    await s.aprobar(5, { acuerdos: ACUERDOS }, 3, 7);
    await s.deshacerAprobacion(5, 7);
    expect(fila).toMatchObject({ repartirAt: null, reparto: null, aprobadaPorId: null, acuerdosConfirmadosAt: null });
    await s.repartir(7, 5);
    expect(meetings.addAgreement).not.toHaveBeenCalled();
  });

  it('deshacer dos veces no asusta: sigue por aprobar', async () => {
    const { s, fila } = armar();
    await s.aprobar(5, { acuerdos: ACUERDOS }, 3, 7);
    await s.deshacerAprobacion(5, 7);
    await expect(s.deshacerAprobacion(5, 7)).resolves.toMatchObject({ existe: true, repartirAt: null, acuerdosConfirmadosAt: null });
    expect(fila.repartirAt).toBeNull();
  });

  it('deshacer cuando ya se repartió avisa', async () => {
    await expect(armar({ acuerdosConfirmadosAt: new Date(), repartirAt: new Date() }).s.deshacerAprobacion(5, 7)).rejects.toThrow('Ya se repartió');
  });

  it('mientras corre la cuenta no se edita ni se vuelve a escribir', async () => {
    const { s } = armar({ repartirAt: new Date(Date.now() + 5000), reparto: { acuerdos: [], correo: false } });
    await expect(s.editarMinuta(5, {} as any, 7)).rejects.toThrow('deshaz la aprobación');
    await expect(s.regenerar(5, 7)).rejects.toThrow('deshaz la aprobación');
  });

  it('al vencer guarda acuerdos, actividades, manda el PDF y avisa; una sola vez', async () => {
    const { s, fila, meetings, enviar } = armar({
      repartirAt: new Date(Date.now() - 100), aprobadaPorId: 3, reparto: { acuerdos: ACUERDOS, correo: true },
    });
    await Promise.all([s.repartir(7, 5), s.repartir(7, 5)]);
    await s.repartir(7, 5);
    expect(meetings.addAgreement).toHaveBeenCalledTimes(2);
    expect(meetings.addAgreement.mock.calls[0]).toEqual([5, expect.objectContaining({ descripcion: 'Mandar el diagrama', crearActividad: true }), 7, 3]);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(meetings.avisarMinuta).toHaveBeenCalledWith(5, 7, 3);
    expect(fila.acuerdosConfirmadosAt).toBeInstanceOf(Date);
    expect(fila.reparto.resultado).toEqual({ guardados: 2, actividades: 1, enviados: 4, errores: [] });
  });

  it('si el correo falla, lo demás queda y se dice', async () => {
    const { s, fila, enviar } = armar({ repartirAt: new Date(Date.now() - 100), aprobadaPorId: 3, reparto: { acuerdos: ACUERDOS, correo: true } });
    enviar.mockRejectedValue(new Error('Ningún convocado tiene correo registrado'));
    await s.repartir(7, 5);
    expect(fila.reparto.resultado).toMatchObject({ guardados: 2, enviados: 0 });
    expect(fila.reparto.resultado.errores[0]).toContain('Correo: Ningún convocado');
  });

  it('sin la casilla no manda correo', async () => {
    const { s, enviar } = armar({ repartirAt: new Date(Date.now() - 100), reparto: { acuerdos: [], correo: false } });
    await s.repartir(7, 5);
    expect(enviar).not.toHaveBeenCalled();
  });

  it('se aprobó, se deshizo y se aprobó otra vez: el primer trabajo no se adelanta', async () => {
    const { s, meetings } = armar({ repartirAt: new Date(Date.now() + 8000), reparto: { acuerdos: ACUERDOS, correo: false } });
    await s.repartir(7, 5);
    expect(meetings.addAgreement).not.toHaveBeenCalled();
  });

  it('la app de siempre (guardar acuerdos) tampoco duplica con doble toque', async () => {
    const { s, meetings } = armar();
    const [a, b] = await Promise.allSettled([s.confirmarAcuerdos(5, ACUERDOS as any, 3, 7), s.confirmarAcuerdos(5, ACUERDOS as any, 3, 7)]);
    expect([a.status, b.status].sort()).toEqual(['fulfilled', 'rejected']);
    expect(meetings.addAgreement).toHaveBeenCalledTimes(2);
  });
});
