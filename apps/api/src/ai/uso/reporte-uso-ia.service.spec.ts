import { reiniciarCachePiloto } from '../../common/piloto/interruptor-piloto';
import type { INotificationPayload } from '../../notifications/notifications.service';
import {
  PuertaRespondioMalError,
  ReporteUsoIaService,
  alertasRojas,
  textoReporteUso,
  type ResultadoReporteUso,
} from './reporte-uso-ia.service';

const AHORA = new Date('2026-11-28T14:15:00Z'); // 08:15 en México
const RESUMEN = {
  dia: '2026-11-27',
  alertas: [
    { nivel: 'rojo', proyecto: 'mailing', regla: 'R1', texto: '84,290 llamadas y 100 % con error: parece un bucle que reintenta sin parar.' },
    { nivel: 'rojo', proyecto: 'nexara', regla: 'R2', texto: '87 llamadas rechazadas por llave o token.' },
    { nivel: 'ambar', proyecto: 'nexara', regla: 'R4', texto: 'gasto raro' },
    { nivel: 'info', proyecto: 'nexara', regla: 'R7', texto: 'función nueva' },
    { nivel: 'rojo', proyecto: 7, texto: null },
  ],
};

type TarjetaGuardada = { id: number; userId: number; category: string; title: string };

/**
 * `yaAvisado`: las dos personas ya tienen la tarjeta del 27-11. `tarjetas`: las tarjetas que hay en la base (el
 * simulacro de `notification.findFirst` SÍ respeta el `where`: userId, category y title que termina en `(día)`).
 * `dueno: null` = no hay dueño de la plataforma activo; `sinEmpresa` = el dueño no es miembro de ninguna empresa;
 * `direccion: []` = la empresa no tiene CEO ni directores reales.
 */
function armar(
  modo: string | null,
  opciones: {
    yaAvisado?: boolean;
    sinNotificaciones?: boolean;
    tarjetas?: TarjetaGuardada[];
    dueno?: null;
    sinEmpresa?: boolean;
    direccion?: Array<Record<string, unknown>>;
    creada?: { id: number } | null;
  } = {},
) {
  const tarjetas: TarjetaGuardada[] = [
    ...(opciones.yaAvisado
      ? [10, 11].map((userId, i) => ({ id: i + 1, userId, category: 'ia-uso', title: 'Uso raro de la IA en 2 proyectos (2026-11-27)' }))
      : []),
    ...(opciones.tarjetas ?? []),
  ];
  const prisma = {
    systemSetting: { findFirst: jest.fn(async () => (modo === null ? null : { value: modo })) },
    user: {
      findFirst: jest.fn(async () => (opciones.dueno === null ? null : { companyMemberships: opciones.sinEmpresa ? [] : [{ companyId: 1 }] })),
      findMany: jest.fn(
        async () =>
          opciones.direccion ?? [
            { id: 10, email: 'ceo@x', puesto: 'CEO', managerId: null, roleKey: 'ceo' },
            { id: 11, email: 'dir@x', puesto: 'Director', managerId: 10, roleKey: 'dir_operaciones' },
          ],
      ),
    },
    notification: {
      findFirst: jest.fn(async ({ where }: { where: { userId: number; category: string; title: { endsWith: string } } }) => {
        const fila = tarjetas.find(
          (t) => t.userId === where.userId && t.category === where.category && t.title.endsWith(where.title.endsWith),
        );
        return fila ? { id: fila.id } : null;
      }),
    },
  };
  const notifications = {
    createNotification: jest.fn(async (_aviso: INotificationPayload) => (opciones.creada === undefined ? { id: 99 } : opciones.creada)),
  };
  const svc = new ReporteUsoIaService(prisma as never, opciones.sinNotificaciones ? undefined : (notifications as never));
  return { svc, prisma, notifications };
}

/** Los textos que el servicio dejó en el log como aviso (warn). */
const avisosDelLog = (svc: ReporteUsoIaService) => jest.spyOn((svc as any).logger, 'warn').mockImplementation(() => undefined);
const lineasDelLog = (svc: ReporteUsoIaService) => jest.spyOn((svc as any).logger, 'log').mockImplementation(() => undefined);

describe('reporte diario de uso de la IA (en el servidor)', () => {
  const previo = { base: process.env.CLAUDE_BASE_URL, llave: process.env.ANTHROPIC_API_KEY };
  beforeEach(() => {
    reiniciarCachePiloto();
    process.env.CLAUDE_BASE_URL = 'http://puerta-ia:8080/';
    process.env.ANTHROPIC_API_KEY = 'pia_nexara_prueba';
  });
  afterAll(() => {
    for (const [k, v] of [['CLAUDE_BASE_URL', previo.base], ['ANTHROPIC_API_KEY', previo.llave]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('solo cuenta lo rojo y descarta lo que no se entiende', () => {
    expect(alertasRojas(RESUMEN).map((a) => a.proyecto)).toEqual(['mailing', 'nexara']);
    expect(alertasRojas(null)).toEqual([]);
    expect(alertasRojas({ alertas: 'x' })).toEqual([]);
    expect(textoReporteUso('2026-11-27', alertasRojas(RESUMEN)).title).toBe('Uso raro de la IA en 2 proyectos (2026-11-27)');
    expect(textoReporteUso('2026-11-27', alertasRojas(RESUMEN).slice(0, 1)).title).toBe('Uso raro de la IA en mailing (2026-11-27)');
  });

  it('con algo en rojo avisa a dirección una vez por persona, pidiendo AYER a la puerta con el token del proyecto', async () => {
    const { svc, notifications } = armar(null);
    const pedir = jest.fn(async () => RESUMEN);
    expect(await svc.correr(AHORA, pedir)).toEqual({ modo: 'activo', dia: '2026-11-27', motivo: 'avisado', rojas: 2, avisados: 2 });
    expect(pedir).toHaveBeenCalledWith('http://puerta-ia:8080/resumen-diario?dia=2026-11-27', 'pia_nexara_prueba');
    const [aviso] = notifications.createNotification.mock.calls[0] as any[];
    expect(aviso).toMatchObject({ userId: 10, category: 'ia-uso', priority: 'high', entrega: 'siempre' });
    expect(aviso.message).toContain('mailing: 84,290 llamadas');
    expect(aviso.message).not.toContain('gasto raro');
  });

  it('sin rojo no molesta; ya avisado no repite; observar y apagado no mandan', async () => {
    const limpio = armar(null);
    expect((await limpio.svc.correr(AHORA, async () => ({ alertas: [{ nivel: 'ambar', proyecto: 'x', texto: 'y' }] }))).motivo).toBe('sin_rojo');
    expect(limpio.notifications.createNotification).not.toHaveBeenCalled();

    reiniciarCachePiloto();
    const repetido = armar(null, { yaAvisado: true });
    expect(await repetido.svc.correr(AHORA, async () => RESUMEN)).toMatchObject({ motivo: 'ya_avisado', avisados: 0 });
    expect(repetido.notifications.createNotification).not.toHaveBeenCalled();

    reiniciarCachePiloto();
    const observar = armar('observar');
    expect(await observar.svc.correr(AHORA, async () => RESUMEN)).toMatchObject({ motivo: 'observar', rojas: 2, avisados: 0 });
    expect(observar.notifications.createNotification).not.toHaveBeenCalled();

    reiniciarCachePiloto();
    const apagado = armar('apagado');
    const pedir = jest.fn();
    expect((await apagado.svc.correr(AHORA, pedir)).motivo).toBe('apagado');
    expect(pedir).not.toHaveBeenCalled();
  });

  it('nunca manda una llave directa de Anthropic, y si la puerta falla no lanza', async () => {
    process.env.ANTHROPIC_API_KEY = 'sk-ant-api-xxxx';
    const directa = armar(null);
    const pedir = jest.fn();
    expect((await directa.svc.correr(AHORA, pedir)).motivo).toBe('sin_configurar');
    expect(pedir).not.toHaveBeenCalled();

    process.env.ANTHROPIC_API_KEY = 'pia_nexara_prueba';
    reiniciarCachePiloto();
    const caida = armar(null);
    await expect(caida.svc.correr(AHORA, async () => { throw new Error('estado 503'); })).resolves.toMatchObject({ motivo: 'puerta_no_responde' });
  });

  describe('una sola tarjeta por persona y día: el filtro de la búsqueda sí se prueba', () => {
    it('busca por persona, categoría `ia-uso` y título que termina en el día reportado', async () => {
      const { svc, prisma } = armar(null);
      await svc.correr(AHORA, async () => RESUMEN);
      const filtros = prisma.notification.findFirst.mock.calls.map(([args]) => args.where);
      expect(filtros).toEqual([
        { userId: 10, category: 'ia-uso', title: { endsWith: '(2026-11-27)' } },
        { userId: 11, category: 'ia-uso', title: { endsWith: '(2026-11-27)' } },
      ]);
    });

    it('la tarjeta de otro día, de otra categoría o de otra persona NO cuenta como ya avisado', async () => {
      const ajenas: TarjetaGuardada[] = [
        { id: 1, userId: 10, category: 'ia-uso', title: 'Uso raro de la IA en nexara (2026-11-26)' },
        { id: 2, userId: 11, category: 'ia-salud', title: 'Uso raro de la IA en nexara (2026-11-27)' },
        { id: 3, userId: 99, category: 'ia-uso', title: 'Uso raro de la IA en nexara (2026-11-27)' },
      ];
      const { svc, notifications } = armar(null, { tarjetas: ajenas });
      expect(await svc.correr(AHORA, async () => RESUMEN)).toMatchObject({ motivo: 'avisado', avisados: 2 });
      expect(notifications.createNotification.mock.calls.map(([a]) => a.userId)).toEqual([10, 11]);
    });

    it('si una persona ya tiene la del día y la otra no, solo se le avisa a la otra', async () => {
      const { svc, notifications } = armar(null, {
        tarjetas: [{ id: 1, userId: 10, category: 'ia-uso', title: 'Uso raro de la IA en 2 proyectos (2026-11-27)' }],
      });
      expect(await svc.correr(AHORA, async () => RESUMEN)).toMatchObject({ motivo: 'avisado', rojas: 2, avisados: 1 });
      expect(notifications.createNotification.mock.calls.map(([a]) => a.userId)).toEqual([11]);
    });
  });

  describe('no falla en silencio', () => {
    const SIN_ROJO = { alertas: [] };

    it('sin dueño de la plataforma, sin empresa o sin CEO ni directores reales: motivo `sin_destinatarios`, no `observar`', async () => {
      const sinNadie: Array<Parameters<typeof armar>[1]> = [{ dueno: null }, { sinEmpresa: true }, { direccion: [] }];
      for (const opciones of sinNadie) {
        reiniciarCachePiloto();
        const { svc, notifications } = armar(null, opciones);
        expect(await svc.correr(AHORA, async () => RESUMEN)).toEqual({
          modo: 'activo', dia: '2026-11-27', motivo: 'sin_destinatarios', rojas: 2, avisados: 0,
        });
        expect(notifications.createNotification).not.toHaveBeenCalled();
      }
    });

    it('sin nada en rojo no se busca a nadie: sigue siendo `sin_rojo` aunque no haya destinatarios', async () => {
      const { svc, prisma } = armar(null, { dueno: null });
      expect((await svc.correr(AHORA, async () => SIN_ROJO)).motivo).toBe('sin_rojo');
      expect(prisma.user.findFirst).not.toHaveBeenCalled();
    });

    it('en observar con algo en rojo sigue siendo `observar` (no manda, y no es un fallo)', async () => {
      const { svc } = armar('observar', { dueno: null });
      expect((await svc.correr(AHORA, async () => RESUMEN)).motivo).toBe('observar');
    });

    it('si hay destinatarios pero no se creó ningún aviso, lo deja como aviso en el log', async () => {
      const { svc } = armar(null, { creada: null });
      const warn = avisosDelLog(svc);
      expect(await svc.correr(AHORA, async () => RESUMEN)).toMatchObject({ motivo: 'observar', avisados: 0 });
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toContain('2 destinatario(s)');
    });

    it('cron() deja el resultado en el log: sin_configurar, puerta_no_responde y sin_destinatarios como aviso (warn)', async () => {
      const casos: Array<[ResultadoReporteUso, 'warn' | 'log']> = [
        [{ modo: 'activo', dia: null, motivo: 'sin_configurar', rojas: 0, avisados: 0 }, 'warn'],
        [{ modo: 'activo', dia: '2026-11-27', motivo: 'puerta_no_responde', rojas: 0, avisados: 0 }, 'warn'],
        [{ modo: 'activo', dia: '2026-11-27', motivo: 'sin_destinatarios', rojas: 2, avisados: 0 }, 'warn'],
        [{ modo: 'activo', dia: '2026-11-27', motivo: 'avisado', rojas: 2, avisados: 2 }, 'log'],
        [{ modo: 'activo', dia: '2026-11-27', motivo: 'sin_rojo', rojas: 0, avisados: 0 }, 'log'],
        [{ modo: 'observar', dia: '2026-11-27', motivo: 'observar', rojas: 2, avisados: 0 }, 'log'],
        [{ modo: 'apagado', dia: null, motivo: 'apagado', rojas: 0, avisados: 0 }, 'log'],
      ];
      for (const [resultado, nivel] of casos) {
        const { svc } = armar(null);
        jest.spyOn(svc, 'correr').mockResolvedValue(resultado);
        const warn = avisosDelLog(svc);
        const log = lineasDelLog(svc);
        await svc.cron();
        const [usado, otro] = nivel === 'warn' ? [warn, log] : [log, warn];
        expect(usado).toHaveBeenCalledTimes(1);
        expect(otro).not.toHaveBeenCalled();
        const texto = String(usado.mock.calls[0]![0]);
        expect(texto).toContain(`motivo=${resultado.motivo}`);
        expect(texto).toContain(`día=${resultado.dia ?? 'ninguno'}`);
        expect(texto).toContain(`rojas=${resultado.rojas}`);
        expect(texto).toContain(`avisados=${resultado.avisados}`);
      }
    });

    it('cron() de punta a punta sin configurar: queda el aviso en el log y no lanza', async () => {
      process.env.ANTHROPIC_API_KEY = 'sk-ant-api-xxxx';
      const { svc } = armar(null);
      const warn = avisosDelLog(svc);
      await expect(svc.cron()).resolves.toBeUndefined();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0]![0])).toContain('motivo=sin_configurar');
    });

    it('el error de la puerta lleva su código HTTP y un nombre propio, sin texto de la respuesta, token ni dirección', async () => {
      expect(new PuertaRespondioMalError(401)).toMatchObject({ name: 'PuertaRespondioMalError', estado: 401, message: 'estado 401' });
      const fetchFalso = jest
        .spyOn(globalThis, 'fetch')
        .mockResolvedValue(new Response('{"error":"token pia_nexara_prueba rechazado"}', { status: 401 }));
      try {
        const { svc } = armar(null);
        const warn = avisosDelLog(svc);
        expect(await svc.correr(AHORA)).toMatchObject({ motivo: 'puerta_no_responde', dia: '2026-11-27' });
        expect(fetchFalso).toHaveBeenCalledWith('http://puerta-ia:8080/resumen-diario?dia=2026-11-27', expect.anything());
        expect(warn).toHaveBeenCalledTimes(1);
        const texto = String(warn.mock.calls[0]![0]);
        expect(texto).toContain('PuertaRespondioMalError');
        expect(texto).toContain('401');
        expect(texto).not.toMatch(/pia_|rechazado|puerta-ia|resumen-diario/);
      } finally {
        fetchFalso.mockRestore();
      }
    });

    it('un fallo de red deja el nombre del error, sin código HTTP', async () => {
      const fetchFalso = jest.spyOn(globalThis, 'fetch').mockRejectedValue(Object.assign(new Error('ECONNREFUSED http://puerta-ia:8080'), { name: 'TypeError' }));
      try {
        const { svc } = armar(null);
        const warn = avisosDelLog(svc);
        expect((await svc.correr(AHORA)).motivo).toBe('puerta_no_responde');
        const texto = String(warn.mock.calls[0]![0]);
        expect(texto).toContain('TypeError');
        expect(texto).not.toMatch(/HTTP|ECONNREFUSED|puerta-ia/);
      } finally {
        fetchFalso.mockRestore();
      }
    });
  });
});
