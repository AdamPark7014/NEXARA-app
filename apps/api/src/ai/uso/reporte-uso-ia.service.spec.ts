import { reiniciarCachePiloto } from '../../common/piloto/interruptor-piloto';
import { ReporteUsoIaService, alertasRojas, textoReporteUso } from './reporte-uso-ia.service';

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

function armar(modo: string | null, opciones: { yaAvisado?: boolean; sinNotificaciones?: boolean } = {}) {
  const prisma = {
    systemSetting: { findFirst: jest.fn(async () => (modo === null ? null : { value: modo })) },
    user: {
      findFirst: jest.fn(async () => ({ companyMemberships: [{ companyId: 1 }] })),
      findMany: jest.fn(async () => [
        { id: 10, email: 'ceo@x', puesto: 'CEO', managerId: null, roleKey: 'ceo' },
        { id: 11, email: 'dir@x', puesto: 'Director', managerId: 10, roleKey: 'dir_operaciones' },
      ]),
    },
    notification: { findFirst: jest.fn(async () => (opciones.yaAvisado ? { id: 1 } : null)) },
  };
  const notifications = { createNotification: jest.fn(async () => ({ id: 99 })) };
  const svc = new ReporteUsoIaService(prisma as never, opciones.sinNotificaciones ? undefined : (notifications as never));
  return { svc, prisma, notifications };
}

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
});
