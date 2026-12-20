import {
  aplicarParche,
  categoriaDeAviso,
  CATEGORIAS_AVISO,
  decidirEnvio,
  enNoMolestar,
  horaValida,
  leerPreferenciasDe,
  leerPreferenciasGuardadas,
  minutosDelDia,
  NO_MOLESTAR_DE_FABRICA,
  olvidarPreferenciasAvisos,
  pasaNoMolestar,
  PREF_AVISOS,
  PREFERENCIAS_DE_FABRICA,
  serializarPreferencias,
  type PreferenciasAvisos,
} from './avisos-preferencias.js';

/** Hora de México (UTC−6, sin horario de verano desde 2022). */
const mx = (hhmm: string) => new Date(`2026-12-17T${hhmm}:00-06:00`);

const conNoMolestar = (over: Partial<PreferenciasAvisos['noMolestar']> = {}, apagadas: PreferenciasAvisos['apagadas'] = []): PreferenciasAvisos => ({
  apagadas,
  noMolestar: { activo: true, desde: '21:00', hasta: '07:00', ...over },
  actualizadoEl: null,
});

describe('avisos · lo guardado se lee con tolerancia', () => {
  it('sin nada guardado rige lo de fábrica: todo encendido y sin No molestar', () => {
    expect(leerPreferenciasGuardadas(null)).toEqual(PREFERENCIAS_DE_FABRICA);
    expect(leerPreferenciasGuardadas('')).toEqual(PREFERENCIAS_DE_FABRICA);
    expect(PREFERENCIAS_DE_FABRICA.noMolestar).toEqual({ activo: false, desde: '21:00', hasta: '07:00' });
  });

  it('un valor roto, de otro tipo o editado a mano (la persona puede escribir llaves sueltas) no rompe nada', () => {
    for (const valor of ['no es json', '[]', '"texto"', '42', 'null', '{"apagadas":"chat_canal"}']) {
      expect(leerPreferenciasGuardadas(valor)).toEqual(PREFERENCIAS_DE_FABRICA);
    }
  });

  it('ignora categorías que no existen y horas inválidas, y quita repetidas', () => {
    const p = leerPreferenciasGuardadas(
      JSON.stringify({ apagadas: ['chat_canal', 'inventada', 'chat_canal', 7], noMolestar: { activo: true, desde: '25:00', hasta: '06:30' } }),
    );
    expect(p.apagadas).toEqual(['chat_canal']);
    expect(p.noMolestar).toEqual({ activo: true, desde: '21:00', hasta: '06:30' });
  });

  it('un horario con inicio y fin iguales no es un horario: vuelve al de fábrica', () => {
    const p = leerPreferenciasGuardadas(JSON.stringify({ noMolestar: { activo: true, desde: '08:00', hasta: '08:00' } }));
    expect(p.noMolestar).toEqual({ activo: true, desde: '21:00', hasta: '07:00' });
  });

  it('serializar y volver a leer devuelve lo mismo, con la fecha de la última edición', () => {
    const p = aplicarParche(PREFERENCIAS_DE_FABRICA, { categorias: { pagos: false }, noMolestar: { activo: true, desde: '22:15', hasta: '06:00' } });
    if (!p.ok) throw new Error(p.error);
    const fecha = new Date('2026-12-18T10:00:00Z');
    expect(leerPreferenciasGuardadas(serializarPreferencias(p.prefs), fecha)).toEqual({ ...p.prefs, actualizadoEl: fecha.toISOString() });
  });

  it('horaValida: solo HH:MM de 00:00 a 23:59', () => {
    for (const ok of ['00:00', '07:05', '21:00', '23:59']) expect(horaValida(ok)).toBe(true);
    for (const mal of ['24:00', '7:00', '07:60', '0700', '', null, 700, '07:00:00']) expect(horaValida(mal)).toBe(false);
  });
});

describe('avisos · el parche de PATCH me/avisos', () => {
  it('apaga y enciende categorías sin tocar las demás ni el horario', () => {
    const a = aplicarParche(PREFERENCIAS_DE_FABRICA, { categorias: { chat_canal: false, pagos: false } });
    if (!a.ok) throw new Error(a.error);
    expect(a.prefs.apagadas).toEqual(['chat_canal', 'pagos']);
    expect(a.prefs.noMolestar).toEqual(NO_MOLESTAR_DE_FABRICA);
    const b = aplicarParche(a.prefs, { categorias: { chat_canal: true } });
    if (!b.ok) throw new Error(b.error);
    expect(b.prefs.apagadas).toEqual(['pagos']);
  });

  it('cambiar solo una hora conserva la otra y el interruptor', () => {
    const a = aplicarParche(conNoMolestar({ desde: '21:00', hasta: '07:00' }), { noMolestar: { hasta: '06:30' } });
    if (!a.ok) throw new Error(a.error);
    expect(a.prefs.noMolestar).toEqual({ activo: true, desde: '21:00', hasta: '06:30' });
  });

  it('rechaza todo el parche si algo viene mal: categoría inexistente, valor no booleano, hora mala, llaves raras', () => {
    const casos: Array<[unknown, RegExp]> = [
      [null, /objeto/],
      [[], /objeto/],
      [{}, /nada que cambiar/],
      [{ otra: 1 }, /No reconozco/],
      [{ categorias: { inventada: false } }, /no existe/],
      [{ categorias: { pagos: 'no' } }, /true o false/],
      [{ categorias: [] }, /objeto/],
      [{ noMolestar: { activo: 'si' } }, /true o false/],
      [{ noMolestar: { desde: '25:00' } }, /HH:MM/],
      [{ noMolestar: { hasta: '7am' } }, /HH:MM/],
      [{ noMolestar: { extra: 1 } }, /no reconozco/],
      [{ noMolestar: { desde: '08:00', hasta: '08:00' } }, /misma hora/],
    ];
    for (const [parche, mensaje] of casos) {
      const r = aplicarParche(PREFERENCIAS_DE_FABRICA, parche);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(mensaje);
    }
  });

  it('no guarda la mitad: si una categoría es válida y otra no, no cambia ninguna', () => {
    const r = aplicarParche(PREFERENCIAS_DE_FABRICA, { categorias: { pagos: false, inventada: false } });
    expect(r.ok).toBe(false);
    expect(PREFERENCIAS_DE_FABRICA.apagadas).toEqual([]);
  });
});

describe('avisos · de qué categoría es cada aviso (con lo que el push ya trae)', () => {
  const casos: Array<[string, Parameters<typeof categoriaDeAviso>[0], string | null]> = [
    ['actividad asignada', { event: 'ACTIVITY_ASSIGNED', kind: 'event' }, 'actividad_asignada'],
    ['actividad reprogramada', { event: 'ACTIVITY_RESCHEDULED' }, 'actividad_asignada'],
    ['actividad vencida', { event: 'ACTIVITY_OVERDUE' }, 'actividad_atraso'],
    ['SLA vencido', { event: 'SLA_BREACH' }, 'actividad_atraso'],
    ['aprobada', { event: 'ACTIVITY_APPROVED' }, 'actividad_revision'],
    ['devuelta con correcciones', { event: 'ACTIVITY_RESUBMIT_REQUESTED' }, 'actividad_revision'],
    ['chat directo', { event: 'CHAT_MESSAGE', kind: 'chat', threadTitle: '' }, 'chat_directo'],
    ['chat directo sin título', { kind: 'chat' }, 'chat_directo'],
    ['chat de canal', { event: 'CHAT_MESSAGE', kind: 'chat', threadTitle: 'Operaciones' }, 'chat_canal'],
    ['mención', { event: 'CHAT_MENTION', kind: 'event' }, 'chat_mencion'],
    ['algo espera mi aprobación', { event: 'WORKFLOW_PENDING' }, 'aprobacion_pendiente'],
    ['baja pendiente', { event: 'BAJA_PENDIENTE' }, 'aprobacion_pendiente'],
    ['RH pendiente', { event: 'RH_VACACIONES_PENDIENTE' }, 'aprobacion_pendiente'],
    ['viático pagado', { event: 'VIATICO_PAID' }, 'pagos'],
    ['recibo de nómina', { event: 'PAYMENT_REGISTERED', category: 'nomina', entityType: 'NominaRecibo' }, 'pagos'],
    ['un pago que no es de nómina', { event: 'PAYMENT_REGISTERED', category: 'cobranza' }, null],
    ['llamada entrante', { event: 'llamada-entrante', channel: 'calls' }, null],
    ['llamada perdida', { event: 'llamada-perdida' }, null],
    ['asistencia', { event: 'ATTENDANCE_CHECKIN', channel: 'attendance' }, null],
    ['sin clasificar', {}, null],
  ];
  it.each(casos)('%s', (_nombre, aviso, esperado) => {
    expect(categoriaDeAviso(aviso)).toBe(esperado);
  });

  it('toda categoría configurable tiene al menos un aviso real que la alcanza', () => {
    const alcanzadas = new Set(casos.map(([, , c]) => c).filter(Boolean));
    expect([...alcanzadas].sort()).toEqual(CATEGORIAS_AVISO.map((c) => c.clave).sort());
  });
});

describe('avisos · horario de No molestar', () => {
  it('cruza la medianoche: 21:00 → 07:00', () => {
    const nm = { activo: true, desde: '21:00', hasta: '07:00' };
    expect(enNoMolestar(nm, mx('20:59'))).toBe(false);
    expect(enNoMolestar(nm, mx('21:00'))).toBe(true);
    expect(enNoMolestar(nm, mx('23:59'))).toBe(true);
    expect(enNoMolestar(nm, mx('00:00'))).toBe(true);
    expect(enNoMolestar(nm, mx('06:59'))).toBe(true);
    expect(enNoMolestar(nm, mx('07:00'))).toBe(false);
    expect(enNoMolestar(nm, mx('12:00'))).toBe(false);
  });

  it('dentro del mismo día: 13:00 → 15:30', () => {
    const nm = { activo: true, desde: '13:00', hasta: '15:30' };
    expect(enNoMolestar(nm, mx('12:59'))).toBe(false);
    expect(enNoMolestar(nm, mx('13:00'))).toBe(true);
    expect(enNoMolestar(nm, mx('15:29'))).toBe(true);
    expect(enNoMolestar(nm, mx('15:30'))).toBe(false);
  });

  it('apagado no silencia nada, a cualquier hora', () => {
    expect(enNoMolestar({ activo: false, desde: '21:00', hasta: '07:00' }, mx('23:00'))).toBe(false);
  });

  it('lee la hora en México aunque el servidor esté en UTC', () => {
    // 03:30 UTC del 18 = 21:30 en México del 17.
    expect(minutosDelDia(new Date('2026-12-18T03:30:00Z'))).toBe(21 * 60 + 30);
    expect(enNoMolestar({ activo: true, desde: '21:00', hasta: '07:00' }, new Date('2026-12-18T03:30:00Z'))).toBe(true);
    // 14:00 UTC = 08:00 en México: ya pasó el silencio.
    expect(enNoMolestar({ activo: true, desde: '21:00', hasta: '07:00' }, new Date('2026-12-17T14:00:00Z'))).toBe(false);
  });
});

describe('avisos · qué atraviesa No molestar', () => {
  it('las llamadas, las alertas de seguridad y lo marcado urgente; la prioridad alta sola no', () => {
    expect(pasaNoMolestar({ channel: 'calls' })).toBe(true);
    expect(pasaNoMolestar({ event: 'llamada-entrante' })).toBe(true);
    expect(pasaNoMolestar({ channel: 'alerts' })).toBe(true);
    expect(pasaNoMolestar({ category: 'security' })).toBe(true);
    expect(pasaNoMolestar({ urgente: true, event: 'ACTIVITY_OVERDUE' })).toBe(true);
    expect(pasaNoMolestar({ event: 'ACTIVITY_ASSIGNED', kind: 'event' })).toBe(false);
    expect(pasaNoMolestar({ event: 'CHAT_MESSAGE', kind: 'chat' })).toBe(false);
  });
});

describe('avisos · decidirEnvio', () => {
  it('sin preferencias todo sale, a cualquier hora', () => {
    expect(decidirEnvio(PREFERENCIAS_DE_FABRICA, { event: 'ACTIVITY_ASSIGNED' }, mx('23:30'))).toEqual({ enviar: true });
  });

  it('una categoría apagada no sale, de día o de noche', () => {
    const p = conNoMolestar({ activo: false }, ['chat_canal']);
    const canal = { event: 'CHAT_MESSAGE', kind: 'chat', threadTitle: 'Obra Norte' } as const;
    expect(decidirEnvio(p, canal, mx('12:00'))).toEqual({ enviar: false, motivo: 'categoria' });
    // El directo sigue llegando: solo apagó los canales.
    expect(decidirEnvio(p, { event: 'CHAT_MESSAGE', kind: 'chat' }, mx('12:00'))).toEqual({ enviar: true });
  });

  it('en No molestar se detiene lo normal y pasan las llamadas, las alertas y lo urgente', () => {
    const p = conNoMolestar();
    expect(decidirEnvio(p, { event: 'ACTIVITY_ASSIGNED' }, mx('22:00'))).toEqual({ enviar: false, motivo: 'no_molestar' });
    expect(decidirEnvio(p, { event: 'ACTIVITY_ASSIGNED' }, mx('10:00'))).toEqual({ enviar: true });
    expect(decidirEnvio(p, { event: 'llamada-entrante', channel: 'calls' }, mx('22:00'))).toEqual({ enviar: true });
    expect(decidirEnvio(p, { event: 'SLA_BREACH', channel: 'alerts' }, mx('22:00'))).toEqual({ enviar: true });
    expect(decidirEnvio(p, { event: 'ACTIVITY_OVERDUE', urgente: true }, mx('22:00'))).toEqual({ enviar: true });
  });

  it('lo que no tiene categoría (asistencia, GPS…) no se puede apagar, solo lo calla No molestar', () => {
    const p = conNoMolestar({ activo: false }, CATEGORIAS_AVISO.map((c) => c.clave));
    expect(decidirEnvio(p, { event: 'ATTENDANCE_CHECKIN', channel: 'attendance' }, mx('10:00'))).toEqual({ enviar: true });
    expect(decidirEnvio({ ...p, noMolestar: { activo: true, desde: '21:00', hasta: '07:00' } }, { event: 'ATTENDANCE_CHECKIN' }, mx('22:00'))).toEqual({
      enviar: false,
      motivo: 'no_molestar',
    });
  });
});

describe('avisos · lectura con caché', () => {
  const fila = (valor: string) => ({ value: valor, updatedAt: new Date('2026-12-18T10:00:00Z') });
  beforeEach(() => olvidarPreferenciasAvisos());

  it('lee una vez y guarda 30 s; después de guardar, olvidarPreferenciasAvisos lee lo nuevo', async () => {
    const findUnique = jest.fn().mockResolvedValue(fila(JSON.stringify({ apagadas: ['pagos'] })));
    const prisma = { userPreference: { findUnique } };
    const t0 = 1_000_000;
    expect((await leerPreferenciasDe(prisma, 5, t0)).apagadas).toEqual(['pagos']);
    await leerPreferenciasDe(prisma, 5, t0 + 29_000);
    expect(findUnique).toHaveBeenCalledTimes(1);
    expect(findUnique.mock.calls[0]![0].where).toEqual({ userId_key: { userId: 5, key: PREF_AVISOS } });

    findUnique.mockResolvedValue(fila(JSON.stringify({ apagadas: [] })));
    olvidarPreferenciasAvisos(5);
    expect((await leerPreferenciasDe(prisma, 5, t0 + 29_500)).apagadas).toEqual([]);
    // Pasados 30 s vuelve a leer sola.
    await leerPreferenciasDe(prisma, 5, t0 + 29_500 + 31_000);
    expect(findUnique).toHaveBeenCalledTimes(3);
  });

  it('cada persona tiene la suya', async () => {
    const findUnique = jest
      .fn()
      .mockImplementation(async ({ where }: any) => fila(JSON.stringify({ apagadas: where.userId_key.userId === 1 ? ['pagos'] : [] })));
    const prisma = { userPreference: { findUnique } };
    expect((await leerPreferenciasDe(prisma, 1)).apagadas).toEqual(['pagos']);
    expect((await leerPreferenciasDe(prisma, 2)).apagadas).toEqual([]);
  });

  it('si no se puede leer (la base cae, o el mock no tiene la tabla) rige lo de fábrica: no se esconde nada', async () => {
    const cae = { userPreference: { findUnique: jest.fn().mockRejectedValue(new Error('caída')) } };
    expect(await leerPreferenciasDe(cae, 7)).toEqual(PREFERENCIAS_DE_FABRICA);
    olvidarPreferenciasAvisos();
    expect(await leerPreferenciasDe({}, 7)).toEqual(PREFERENCIAS_DE_FABRICA);
  });
});
