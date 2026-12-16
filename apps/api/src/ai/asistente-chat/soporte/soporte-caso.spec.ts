import { casoParaClaude, resumenDeIntento, type CasoParaCopiar } from './soporte-caso';

const base: CasoParaCopiar = {
  id: 12,
  tipo: 'falla',
  tema: 'asistencia',
  veredicto: 'falla-servidor',
  texto: 'registré mi entrada pero no se vio',
  resumen: 'El servidor falló (500) en /api/attendance a las 08:55.',
  detalle: null,
  insistio: false,
  creado: '16-12-2026 08:57',
  persona: { nombre: 'Mariana Estrada Robles', puesto: 'Técnico' },
  evidencia: {
    dia: '2026-12-16',
    registros: [],
    intentos: [{ hora: '08:55', ruta: '/api/attendance', metodo: 'POST', ok: false, httpStatus: 500, codigo: null, mensaje: 'Error interno' }],
    rechazos: [],
    general: { errores: 6, personas: 3 },
    otrosReportes: 2,
  },
};

describe('casoParaClaude', () => {
  it('una falla lleva lo que escribió la persona, lo que se encontró y qué se pide, sin tocar producción', () => {
    const t = casoParaClaude(base);
    expect(t).toContain('Caso de soporte #12 de NEXARA');
    expect(t).toContain('Mariana Estrada Robles (Técnico)');
    expect(t).toContain('«registré mi entrada pero no se vio»');
    expect(t).toContain('El servidor falló (500) en /api/attendance a las 08:55.');
    expect(t).toContain('08:55 POST /api/attendance → 500');
    expect(t).toContain('6 errores del servidor con 3 personas');
    expect(t).toContain('audit_logs');
    expect(t).toContain('No despliegues ni cambies datos de producción');
  });

  it('si la persona insistió, va lo que agregó', () => {
    const t = casoParaClaude({ ...base, veredicto: 'sin-rastro', insistio: true, detalle: 'a las 8:50 desde mi Samsung' });
    expect(t).toContain('La persona insistió y agregó: «a las 8:50 desde mi Samsung»');
  });

  it('una sugerencia pide valorar y parametrizar, y recuerda no quitar controles', () => {
    const t = casoParaClaude({ ...base, id: 13, tipo: 'sugerencia', tema: 'otro', veredicto: 'mejora', texto: 'sugiero ver la ruta en camión', resumen: 'Sugerencia del personal.', evidencia: null });
    expect(t).toContain('Sugerencia #13 del personal para NEXARA');
    expect(t).toContain('«sugiero ver la ruta en camión»');
    expect(t).toContain('parámetro');
    expect(t).toContain('No quites controles');
  });

  it('con intentos manda a esa ruta y esa hora; sin ninguno manda a revisar la app, que es donde se pudo perder', () => {
    expect(casoParaClaude(base)).toContain('empezando por la ruta y la hora de esos intentos');
    const sinIntentos = casoParaClaude({ ...base, veredicto: 'sin-rastro', evidencia: { ...base.evidencia!, intentos: [] } });
    expect(sinIntentos).not.toContain('esos intentos');
    expect(sinIntentos).toContain('Al servidor no llegó ningún intento');
    expect(sinIntentos).toContain('sin señal');
    expect(sinIntentos).toContain('audit_logs');
  });

  it('sin evidencia no truena', () => {
    expect(casoParaClaude({ ...base, evidencia: null })).toContain('Caso de soporte #12');
  });
});

describe('resumenDeIntento', () => {
  it('lo que el servidor anotó por dentro (qué falló y dónde) va para quien lo arregla', () => {
    expect(
      resumenDeIntento({ hora: '08:55', ruta: '/api/evidences/55/fotos', metodo: 'POST', ok: false, httpStatus: 500, codigo: null, mensaje: 'Error interno del servidor', interno: 'PrismaClientKnownRequestError en evidence.update' }),
    ).toBe('08:55 POST /api/evidences/55/fotos → 500 «Error interno del servidor» [PrismaClientKnownRequestError en evidence.update]');
  });

  it('describe un intento con su estado', () => {
    expect(resumenDeIntento({ hora: '08:55', ruta: '/api/attendance', metodo: 'POST', ok: false, httpStatus: 422, codigo: 'UBICACION_APAGADA', mensaje: 'Enciende la ubicación.' })).toBe(
      '08:55 POST /api/attendance → 422 (UBICACION_APAGADA) «Enciende la ubicación.»',
    );
    expect(resumenDeIntento({ hora: '09:01', ruta: '/api/attendance', metodo: 'POST', ok: true, httpStatus: null, codigo: null, mensaje: null })).toBe('09:01 POST /api/attendance → aceptado');
  });
});
