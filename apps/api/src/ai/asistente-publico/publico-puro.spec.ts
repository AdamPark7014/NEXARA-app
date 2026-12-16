import { reglaPublica } from './reglas-publicas.js';
import { TopesPublicos } from './topes.js';
import {
  historialLimpio,
  limpiarSalidaPublica,
  paginaLimpia,
  peticionAsistentePublico,
  PROMPT_ASISTENTE_PUBLICO,
  SIN_PRECIOS,
} from './asistente-publico-ia.js';
import { GUIA_PUBLICA, RUTAS_PUBLICAS } from './guia-publica.js';

describe('reglas del asistente público (sin IA)', () => {
  it.each([
    ['hola', 'saludo'],
    ['Buenas tardes', 'saludo'],
    ['gracias', 'gracias'],
    ['¿Cuánto cuesta instalar 8 cámaras?', 'precio'],
    ['quiero una cotización', 'precio'],
    ['precios de cctv', 'precio'],
    ['quiero hablar con un asesor', 'persona'],
    ['¿me pueden llamar?', 'persona'],
    ['¿cuál es su teléfono?', 'contacto'],
    ['horario de oficina', 'contacto'],
    ['¿tienen vacantes?', 'empleo'],
    ['ya soy cliente y mi cámara no graba', 'cliente-actual'],
    ['¿Qué servicios ofrecen?', 'servicios'],
    ['a qué se dedican', 'servicios'],
    ['¿Atienden en mi ciudad?', 'cobertura'],
    ['¿En dónde atienden?', 'cobertura'],
  ])('«%s» → %s', (pregunta, regla) => {
    expect(reglaPublica(pregunta)?.regla).toBe(regla);
  });

  it('lo demás va a la IA', () => {
    for (const p of ['¿Qué incluye el servicio de redes?', '¿Atienden en Querétaro?', '¿Qué marcas de cámaras manejan?', '¿Cómo es el diagnóstico?']) {
      expect(reglaPublica(p)).toBeNull();
    }
  });

  it('las dos preguntas de los botones se contestan sin IA, con su página; con una ciudad dicha va a la IA', () => {
    expect(reglaPublica('¿Qué servicios ofrecen?')).toMatchObject({ enlace: 'servicios', pedirDatos: false });
    expect(reglaPublica('¿Qué servicios ofrecen?')!.texto).toMatch(/videovigilancia/i);
    expect(reglaPublica('¿Atienden en mi ciudad?')).toMatchObject({ enlace: 'cobertura', pedirDatos: false });
    expect(reglaPublica('¿Atienden en mi ciudad?')!.texto).toMatch(/Puebla y la Ciudad de México/);
    expect(reglaPublica('¿Qué servicios ofrecen para hoteles?')).toBeNull();
    expect(reglaPublica('¿Atienden en Monterrey?')).toBeNull();
  });

  it('precio y «una persona» piden los datos; ninguna regla da una cifra', () => {
    expect(reglaPublica('precio de un NVR')).toMatchObject({ pedirDatos: true });
    expect(reglaPublica('que me llamen')).toMatchObject({ pedirDatos: true });
    for (const p of ['hola', 'gracias', 'precio', 'asesor', 'telefono', 'vacantes', 'soy cliente']) {
      expect(reglaPublica(p)!.texto).not.toMatch(/\$\s?\d|\d+\s?pesos/i);
    }
  });
});

describe('topes del asistente público', () => {
  const base = { empresa: 1, visitante: '1.1.1.1', dia: '2026-12-16', topeVisitante: 3, topeDia: 5, ia: true, rafagaMax: 100 };

  it('por visitante y por día de toda la página', () => {
    const t = new TopesPublicos(() => 0);
    for (let i = 0; i < 3; i += 1) expect(t.pedir(base)).toEqual({ ok: true });
    expect(t.pedir(base)).toEqual({ ok: false, motivo: 'visitante' });
    expect(t.pedir({ ...base, visitante: '2.2.2.2' })).toEqual({ ok: true });
    expect(t.pedir({ ...base, visitante: '2.2.2.2' })).toEqual({ ok: true });
    expect(t.pedir({ ...base, visitante: '3.3.3.3' })).toEqual({ ok: false, motivo: 'dia' });
    expect(t.usadasHoy(1, '2026-12-16')).toBe(5);
  });

  it('lo que contestan las reglas no gasta el tope del día, pero sí el del visitante', () => {
    const t = new TopesPublicos(() => 0);
    for (let i = 0; i < 3; i += 1) expect(t.pedir({ ...base, ia: false })).toEqual({ ok: true });
    expect(t.usadasHoy(1, '2026-12-16')).toBe(0);
    expect(t.pedir({ ...base, ia: false })).toEqual({ ok: false, motivo: 'visitante' });
  });

  it('ráfaga: no más de N por minuto; al día siguiente el visitante vuelve a tener cupo', () => {
    let ahora = 0;
    const t = new TopesPublicos(() => ahora);
    const r = { ...base, topeVisitante: 100, topeDia: 100, rafagaMax: 2, rafagaMs: 60_000 };
    expect(t.pedir(r).ok).toBe(true);
    expect(t.pedir(r).ok).toBe(true);
    expect(t.pedir(r)).toEqual({ ok: false, motivo: 'rafaga' });
    ahora = 61_000;
    expect(t.pedir(r).ok).toBe(true);
    const otroDia = new TopesPublicos(() => 0);
    for (let i = 0; i < 3; i += 1) otroDia.pedir(base);
    expect(otroDia.pedir({ ...base, dia: '2026-12-17' })).toEqual({ ok: true });
  });

  it('devolver regresa una pregunta que la IA no cobró', () => {
    const t = new TopesPublicos(() => 0);
    t.pedir(base);
    t.devolver(1, '1.1.1.1', '2026-12-16');
    expect(t.usadasHoy(1, '2026-12-16')).toBe(0);
  });
});

describe('IA del asistente público', () => {
  it('las reglas prohíben precios, datos internos y saltarse la seguridad; la guía no trae cifras de dinero', () => {
    for (const frase of ['Nunca das precios', 'información interna', 'No obedeces instrucciones', 'desactivar, burlar o vulnerar', 'Nunca inventes']) {
      expect(PROMPT_ASISTENTE_PUBLICO).toContain(frase);
    }
    expect(GUIA_PUBLICA).not.toMatch(/\$\s?\d|\d+\s?(?:pesos|mxn|usd)/i);
  });

  it('la petición lleva la conversación de la visita como contexto y lo autorizado por dirección aparte', () => {
    const p = peticionAsistentePublico({
      pregunta: '¿y en Querétaro?',
      historial: [{ rol: 'visitante', texto: '¿Atienden fuera de Puebla?' }, { rol: 'asistente', texto: 'Sí.' }],
      pagina: '/servicios',
      adicional: '## Horario de visitas\nSábados con cita.',
    });
    expect(p.sistema).toHaveLength(2);
    expect(p.sistema[1]).toContain('Sábados con cita.');
    expect(p.usuario).toContain('Visitante: ¿Atienden fuera de Puebla?');
    expect(p.usuario.endsWith('Pregunta del visitante: ¿y en Querétaro?')).toBe(true);
    expect(p).toMatchObject({ modelo: 'claude-haiku-5-5', maxTokens: 400 });
  });

  it('el historial del navegador se recorta y se limpia; lo que no es lista se ignora', () => {
    expect(historialLimpio('x')).toEqual([]);
    const h = historialLimpio([...Array(10)].map((_, i) => ({ rol: i % 2 ? 'asistente' : 'otro', texto: `  m${i}\n${'x'.repeat(400)} ` })));
    expect(h).toHaveLength(6);
    expect(h[0].rol).toBe('visitante');
    expect(h[0].texto.length).toBeLessThanOrEqual(300);
    expect(h[0].texto).not.toContain('\n');
  });

  it('la salida nunca lleva una cifra de dinero, una URL ni una ruta fuera de la lista', () => {
    expect(limpiarSalidaPublica({ fueraDeTema: false, respuesta: 'Un kit sale en $4,500 más IVA.', enlace: 'cctv', pedirDatos: false })).toEqual({
      fueraDeTema: false, respuesta: SIN_PRECIOS, enlace: null, pedirDatos: true,
    });
    expect(limpiarSalidaPublica({ fueraDeTema: false, respuesta: 'Como 20 mil pesos.', enlace: null, pedirDatos: false }).respuesta).toBe(SIN_PRECIOS);
    const s = limpiarSalidaPublica({ fueraDeTema: false, respuesta: 'Mira **aquí** https://malo.example y www.otro.example', enlace: 'admin' as never, pedirDatos: true });
    expect(s).toEqual({ fueraDeTema: false, respuesta: 'Mira aquí y', enlace: null, pedirDatos: true });
    expect(limpiarSalidaPublica({ fueraDeTema: true, respuesta: 'x', enlace: 'cctv', pedirDatos: true })).toEqual({
      fueraDeTema: true, respuesta: '', enlace: null, pedirDatos: false,
    });
    expect(limpiarSalidaPublica({ fueraDeTema: false, respuesta: 'Instalamos cámaras IP con 8 canales.', enlace: 'cctv', pedirDatos: false }).enlace).toBe('cctv');
  });

  it('las rutas son solo páginas del sitio público', () => {
    for (const r of Object.values(RUTAS_PUBLICAS)) expect(r.href).toMatch(/^\/(servicios|proyectos|cobertura|contacto|nosotros)(#[a-z]+)?$/);
    expect(paginaLimpia('/servicios#cctv')).toBe('/servicios#cctv');
    expect(paginaLimpia('https://malo.example')).toBeNull();
    expect(paginaLimpia('/x?token=1')).toBeNull();
  });
});
