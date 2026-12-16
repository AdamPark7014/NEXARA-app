import { dictaminar, type Rastro } from './soporte-dictamen';
import type { ReporteDetectado } from './soporte-intencion';

const hora = (d: Date) => d.toISOString().slice(11, 16);
const a = (hhmm: string) => new Date(`2026-12-16T${hhmm}:00.000Z`);

const reporte: ReporteDetectado = { tema: 'asistencia', marca: 'entrada', diasAtras: 0, minutoDicho: null };
const vacio: Rastro = { registros: [], intentos: [], rechazos: [], general: { errores: 0, personas: 0 }, otrosReportes: 0 };

describe('dictaminar', () => {
  it('sin rastro: dice lo que muestran los registros, pide el dato y no acusa', () => {
    const d = dictaminar(reporte, vacio, hora);
    expect(d.veredicto).toBe('sin-rastro');
    expect(d.avisar).toBe(false);
    expect(d.texto).toContain('Revisé los registros de la plataforma');
    expect(d.texto).toContain('no hay ninguna entrada tuya');
    expect(d.texto).toContain('dime a qué hora');
    expect(d.texto.toLowerCase()).not.toMatch(/mient|mentir|falso/);
  });

  it('registrado: enseña el registro y por qué pudo no verse', () => {
    const d = dictaminar(
      reporte,
      { ...vacio, registros: [{ at: a('14:57'), texto: 'Entrada desde la app Android', nota: 'Está en revisión: fuera del sitio asignado.', liga: '/erp/asistencias' }] },
      hora,
    );
    expect(d.veredicto).toBe('registrado');
    expect(d.avisar).toBe(false);
    expect(d.texto).toContain('Sí quedó');
    expect(d.texto).toContain('14:57');
    expect(d.texto).toContain('Está en revisión: fuera del sitio asignado.');
  });

  it('registrado a otra hora de la que dijo: lo aclara', () => {
    const d = dictaminar(
      { ...reporte, minutoDicho: 14 * 60 + 10 },
      { ...vacio, registros: [{ at: a('14:57'), texto: 'Entrada desde la app Android' }] },
      hora,
      (d2) => d2.getUTCHours() * 60 + d2.getUTCMinutes(),
    );
    expect(d.texto).toContain('no a las 14:10');
  });

  it('rechazado por una regla: explica con el mensaje que dio el servidor y no es falla', () => {
    const d = dictaminar(
      reporte,
      {
        ...vacio,
        intentos: [{ at: a('14:55'), ruta: '/api/attendance', ok: false, httpStatus: 422, codigo: 'UBICACION_APAGADA', mensaje: 'Enciende la ubicación del teléfono para registrar tu entrada.' }],
      },
      hora,
    );
    expect(d.veredicto).toBe('rechazado');
    expect(d.avisar).toBe(false);
    expect(d.texto).toContain('14:55');
    expect(d.texto).toContain('«Enciende la ubicación del teléfono para registrar tu entrada.»');
    expect(d.texto).toContain('No es una falla de la plataforma');
  });

  it('error del servidor en su intento: es falla real y se avisa', () => {
    const d = dictaminar(
      reporte,
      { ...vacio, intentos: [{ at: a('14:55'), ruta: '/api/attendance', ok: false, httpStatus: 500, codigo: null, mensaje: 'Error interno' }] },
      hora,
    );
    expect(d.veredicto).toBe('falla-servidor');
    expect(d.avisar).toBe(true);
    expect(d.texto).toContain('Tienes razón');
    expect(d.texto).toContain('14:55');
  });

  it('falló y al reintentar sí quedó: lo dice y se avisa igual', () => {
    const d = dictaminar(
      reporte,
      {
        ...vacio,
        registros: [{ at: a('14:58'), texto: 'Entrada desde la app Android' }],
        intentos: [{ at: a('14:55'), ruta: '/api/attendance', ok: false, httpStatus: 502, codigo: null, mensaje: null }],
      },
      hora,
    );
    expect(d.veredicto).toBe('falla-servidor');
    expect(d.texto).toContain('sí quedó');
    expect(d.avisar).toBe(true);
  });

  it('sin rastro propio pero la plataforma falló a varias personas: falla probable, se avisa', () => {
    const d = dictaminar(reporte, { ...vacio, general: { errores: 6, personas: 3 } }, hora);
    expect(d.veredicto).toBe('falla-servidor');
    expect(d.avisar).toBe(true);
    expect(d.texto).toContain('3 personas');
  });

  it('varias personas reportan lo mismo sin rastro: se avisa aunque el servidor no muestre error', () => {
    const d = dictaminar(reporte, { ...vacio, otrosReportes: 2 }, hora);
    expect(d.veredicto).toBe('sin-rastro');
    expect(d.avisar).toBe(true);
    expect(d.texto).toContain('Otras 2 personas');
  });

  it('un reporte de la app sin tema concreto no inventa registros', () => {
    const d = dictaminar({ tema: 'app', marca: null, diasAtras: 0, minutoDicho: null }, vacio, hora);
    expect(d.veredicto).toBe('sin-rastro');
    expect(d.texto).toContain('no llegó ningún intento tuyo');
  });

  it('habla del día que dijo la persona', () => {
    const d = dictaminar({ ...reporte, diasAtras: 1 }, vacio, hora);
    expect(d.texto).toContain('ayer');
  });
});
