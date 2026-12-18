import { TEMAS_AYUDA } from './ayuda-core.js';
import { detectarIntencion } from './intenciones.js';
import {
  ayudaSegunPerfil,
  BIENVENIDA_GENERAL,
  bienvenidaDe,
  paraEmpezar,
  perfilDeUso,
  perfilParaIA,
  sugerenciasDe,
  textoDeAyuda,
  type PerfilDeUso,
} from './perfil-de-uso.js';

const SIN_GENTE = { isOmniscient: false, reportIds: [] as number[] };

const CEO = perfilDeUso(
  { email: 'gerencia@nexara.com.mx', roleKey: 'ceo' },
  { alcance: { isOmniscient: true, reportIds: [] }, asignaAOtros: true },
);
const JEFE = perfilDeUso({ email: 'david@nexara.com.mx', roleKey: 'coord_operaciones' }, { alcance: { isOmniscient: false, reportIds: [8, 9] }, asignaAOtros: true });
const TECNICO = perfilDeUso({ email: 'oscar@nexara.com.mx', roleKey: 'ing_campo' }, { alcance: SIN_GENTE, asignaAOtros: false });
const RH = perfilDeUso({ email: 'tere@nexara.com.mx', roleKey: 'rh' }, { alcance: SIN_GENTE, asignaAOtros: false });
const TODOS: Array<[string, PerfilDeUso | null]> = [
  ['CEO', CEO],
  ['jefe con equipo', JEFE],
  ['técnico', TECNICO],
  ['RH', RH],
  ['sin perfil', null],
];

describe('perfilDeUso: lo que cada quien hace en la plataforma', () => {
  it('el CEO no lleva actividades ni checa, tiene a toda la empresa y asigna desde el chat', () => {
    expect(CEO).toEqual({
      direccion: true,
      sinActividades: true,
      sinChecador: true,
      conEquipo: true,
      asignaAOtros: true,
      asignaDesdeChat: true,
      cotiza: true,
    });
  });

  it('un técnico lleva actividades, checa, no tiene gente, no asigna a otros y no cotiza', () => {
    expect(TECNICO).toEqual({
      direccion: false,
      sinActividades: false,
      sinChecador: false,
      conEquipo: false,
      asignaAOtros: false,
      asignaDesdeChat: false,
      cotiza: false,
    });
  });

  it('un jefe con gente lleva actividades y además revisa, asigna y cotiza', () => {
    expect(JEFE).toMatchObject({ sinActividades: false, conEquipo: true, asignaAOtros: true, asignaDesdeChat: false, cotiza: true });
  });

  it('RH no lleva actividades ni checa, y sin gente a cargo no revisa', () => {
    expect(RH).toMatchObject({ direccion: false, sinActividades: true, sinChecador: true, conEquipo: false });
  });
});

describe('ayudaSegunPerfil: «¿cómo se hace?» según quien pregunta', () => {
  it('al CEO que pregunta cómo subir evidencias le dice que no las sube y cómo revisarlas (Adam, 18-12-2026)', () => {
    const r = ayudaSegunPerfil('evidencias', CEO);
    expect(r.texto).toMatch(/no subes evidencias/i);
    expect(r.texto).toContain('«Por revisar»');
    expect(r.texto).not.toContain('foto de entrada');
    expect(r.enlaces).toEqual([{ titulo: 'Por revisar', ruta: '/erp/pizarra?vista=revision' }]);
  });

  it('al técnico le da los pasos para subirlas', () => {
    const r = ayudaSegunPerfil('evidencias', TECNICO);
    expect(r.texto).toContain('foto de entrada');
    expect(r.texto).not.toContain('Por revisar');
    expect(r.enlaces.map((e) => e.ruta)).toEqual(['/erp/pizarra?vista=mias']);
  });

  it('al jefe que también ejecuta le da los pasos y dónde revisa las de su equipo', () => {
    const r = ayudaSegunPerfil('evidencias', JEFE);
    expect(r.texto).toContain('foto de entrada');
    expect(r.texto).toContain('«Por revisar»');
    expect(r.enlaces.map((e) => e.ruta)).toEqual(['/erp/pizarra?vista=mias', '/erp/pizarra?vista=revision']);
  });

  it('a RH sin equipo no le explica subir ni revisar', () => {
    const r = ayudaSegunPerfil('evidencias', RH);
    expect(r.texto).toMatch(/no subes evidencias/i);
    expect(r.texto).not.toContain('Por revisar');
    expect(r.enlaces).toEqual([]);
  });

  it('sin perfil (no se pudo leer) contesta la respuesta general de siempre', () => {
    const tema = TEMAS_AYUDA.find((t) => t.id === 'evidencias')!;
    expect(textoDeAyuda(ayudaSegunPerfil('evidencias', null))).toBe(`${tema.respuesta}\n[Abrir ${tema.titulo}](${tema.ruta})`);
  });

  it('checar: a quien no checa no le explica la foto de entrada', () => {
    expect(ayudaSegunPerfil('checar', CEO).texto).toMatch(/no checas/i);
    expect(ayudaSegunPerfil('checar', CEO).texto).toContain('Equipo del día');
    expect(ayudaSegunPerfil('checar', RH).texto).not.toContain('Equipo del día');
    expect(ayudaSegunPerfil('checar', TECNICO).texto).toContain('foto obligatoria');
  });

  it('revisar: quien no tiene gente sabe que le toca a su jefe; el jefe recibe los pasos', () => {
    expect(ayudaSegunPerfil('revisar', TECNICO).texto).toMatch(/le toca al jefe/i);
    expect(ayudaSegunPerfil('revisar', JEFE).texto).toContain('«Revisar»');
    expect(ayudaSegunPerfil('revisar', JEFE).enlaces[0].ruta).toBe('/erp/pizarra?vista=revision');
  });

  it('asignar: el CEO también desde el chat; el jefe en Actividades; el técnico solo para sí', () => {
    expect(ayudaSegunPerfil('asignar', CEO).texto).toMatch(/desde aquí/i);
    expect(ayudaSegunPerfil('asignar', JEFE).texto).toContain('«Asignar con IA»');
    expect(ayudaSegunPerfil('asignar', JEFE).texto).not.toMatch(/desde aquí/i);
    expect(ayudaSegunPerfil('asignar', TECNICO).texto).toContain('«Auto-asignarme»');
    expect(ayudaSegunPerfil('asignar', TECNICO).texto).not.toContain('＋ Asignar');
  });

  it('mis actividades, iniciar y auto-asignar: a quien no lleva actividades le dice qué le toca', () => {
    for (const id of ['mis-actividades', 'iniciar-actividad', 'auto-asignar', 'no-cumplida']) {
      expect(ayudaSegunPerfil(id, CEO).texto).toMatch(/no llevas actividades propias|no lleva actividades propias/i);
      expect(ayudaSegunPerfil(id, TECNICO).texto).not.toMatch(/no lleva(s)? actividades propias/i);
    }
  });

  it('cotizaciones: quien no cotiza no recibe los pasos', () => {
    expect(ayudaSegunPerfil('cotizaciones', TECNICO).texto).toMatch(/no cotiza/i);
    expect(ayudaSegunPerfil('cotizaciones', TECNICO).enlaces).toEqual([]);
    expect(ayudaSegunPerfil('cotizaciones', JEFE).texto).toContain('«Nueva cotización»');
  });

  it('equipo: sin gente a cargo lo manda al organigrama', () => {
    expect(ayudaSegunPerfil('equipo', TECNICO).enlaces[0].ruta).toBe('/erp/organigrama');
    expect(ayudaSegunPerfil('equipo', JEFE).texto).toContain('Equipo del día');
  });

  it.each(TODOS)('todos los temas contestan algo con ligas internas para %s', (_n, perfil) => {
    for (const tema of TEMAS_AYUDA) {
      const r = ayudaSegunPerfil(tema.id, perfil);
      expect(r.texto.trim().length).toBeGreaterThan(20);
      for (const e of r.enlaces) expect(e.ruta.startsWith('/erp/')).toBe(true);
    }
  });
});

describe('preguntas para empezar según el perfil', () => {
  it('al CEO no le ofrece subir evidencias, sus pendientes ni pedir viáticos', () => {
    const chips = paraEmpezar(CEO);
    expect(chips).not.toContain('¿Cómo subo evidencias?');
    expect(chips).not.toContain('¿Qué tengo pendiente hoy?');
    expect(chips).not.toContain('¿Cómo pido viáticos?');
    expect(chips).toContain('¿Quién está en jornada?');
    expect(chips).toContain('¿Cómo reviso evidencias?');
  });

  it('a quien no tiene gente no le ofrece «¿Quién está en jornada?»', () => {
    expect(paraEmpezar(TECNICO)).not.toContain('¿Quién está en jornada?');
    expect(paraEmpezar(TECNICO)).toContain('¿Cómo subo evidencias?');
    expect(paraEmpezar(RH)).not.toContain('¿Cómo subo evidencias?');
  });

  it.each(TODOS)('para %s todas las sugerencias las contestan las reglas, sin gastar IA', (_n, perfil) => {
    for (const chip of [...paraEmpezar(perfil), ...sugerenciasDe(perfil)]) {
      expect([chip, detectarIntencion(chip).tipo]).not.toEqual([chip, 'ia']);
    }
  });

  it('«¿Cómo reviso evidencias?» y «¿Cómo asigno una actividad?» caen en su tema', () => {
    expect(detectarIntencion('¿Cómo reviso evidencias?')).toEqual({ tipo: 'ayuda', temaId: 'revisar' });
    expect(detectarIntencion('¿Cómo asigno una actividad?')).toEqual({ tipo: 'ayuda', temaId: 'asignar' });
    expect(detectarIntencion('¿Cómo me asigno una actividad?')).toEqual({ tipo: 'ayuda', temaId: 'auto-asignar' });
  });

  it('el CEO al tocar «¿Cómo reviso evidencias?» recibe cómo revisar', () => {
    const intencion = detectarIntencion('¿Cómo reviso evidencias?') as { temaId: string };
    expect(ayudaSegunPerfil(intencion.temaId, CEO).texto).toContain('«Revisar»');
  });
});

describe('perfilParaIA: una línea para que la IA conteste según el puesto', () => {
  it('dice lo que el CEO no hace y lo que sí', () => {
    const linea = perfilParaIA(CEO)!;
    expect(linea).toMatch(/no lleva actividades propias/);
    expect(linea).toMatch(/no sube evidencias/);
    expect(linea).toMatch(/no checa/);
    expect(linea).toMatch(/revisa/);
  });

  it('dice que el técnico no revisa a otros ni cotiza', () => {
    const linea = perfilParaIA(TECNICO)!;
    expect(linea).toMatch(/sube sus evidencias/);
    expect(linea).toMatch(/no tiene gente a cargo/);
    expect(linea).toMatch(/no cotiza/);
  });

  it('sin perfil no manda nada', () => {
    expect(perfilParaIA(null)).toBeNull();
  });
});

describe('bienvenidaDe: lo que el asistente dice al abrirlo', () => {
  it('al CEO no le habla de sus pendientes; sí de quién está en jornada y de asignar', () => {
    const t = bienvenidaDe(CEO);
    expect(t).not.toContain('qué tienes pendiente');
    expect(t).toContain('quién está en jornada');
    expect(t).toContain('pídeme que asigne una actividad');
  });

  it('al técnico no le ofrece asignar ni ver quién está en jornada', () => {
    const t = bienvenidaDe(TECNICO);
    expect(t).toContain('qué tienes pendiente');
    expect(t).not.toContain('asigne');
    expect(t).not.toContain('jornada');
  });

  it('sin perfil, la de siempre', () => {
    expect(bienvenidaDe(null)).toBe(BIENVENIDA_GENERAL);
    expect(BIENVENIDA_GENERAL).toBe(
      'Pregúntame cómo se hace algo en la plataforma, qué tienes pendiente o pídeme que asigne una actividad. Si algo te falló, cuéntamelo: lo reviso contra los registros.',
    );
  });
});
