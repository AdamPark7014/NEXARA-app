import { construirPropuestas, planDeSalida, preguntasDe, type AccionIA, type CatalogosNexara } from './asistente-actividades';
import { juntarPreguntas, preguntaProyecto, SIN_SISTEMA } from './preguntas';

/** Lo que en la práctica se quedaba vacío ahora se pregunta en un módulo (Adam, 24-12-2026). Nombres inventados. */
const CATALOGO = {
  personas: [{ id: 1, nombre: 'Héctor Zamudio Prieto', roleKey: 'ing_campo', horaEntrada: '08:00', horaSalida: '17:00' }],
  clientes: [
    { id: 10, name: 'Instituto Alameda', sectores: ['PROYECTO'] },
    { id: 12, name: 'Cadena Mirasur', sectores: ['CORPORATIVO'] },
  ],
  sucursales: [
    { id: 20, clientId: 10, clientName: 'Instituto Alameda', name: 'Campus Centro' },
    { id: 22, clientId: 12, clientName: 'Cadena Mirasur', name: 'Tienda Sur' },
  ],
  proyectos: [{ id: 30, title: 'Videovigilancia Alameda', clientId: 10, clientName: 'Instituto Alameda' }],
} as unknown as CatalogosNexara;
const accion = (titulo: string, x: Partial<AccionIA> = {}): AccionIA =>
  ({ tipo: 'proyecto', sub: null, titulo, detalle: null, quien: ['Héctor'], cliente: 'Instituto Alameda', lugar: null, inicio: null, limite: null, min: null, prio: 'Media', encargo: null, comp: null, cant: null, elem: null, duda: null, ...x }) as AccionIA;
const leer = (mensajes: string[], a: AccionIA, modulos = true) => {
  const ps = construirPropuestas(planDeSalida({ acciones: [a], aclaracion: null }).acciones, CATALOGO, {
    creadoPorId: 9, ahora: new Date('2026-11-10T15:00:00Z'), instruccion: mensajes.join('. '), mensajes, modulos,
  });
  return { p: ps[0]!, claves: preguntasDe(ps).map((q) => q.clave), preguntas: preguntasDe(ps) };
};
const PEDIDO = 'Héctor instale equipo en Instituto Alameda';

describe('lo que falta se pregunta como módulo', () => {
  it('una instalación sin sistema, cantidad ni día los pide; el sistema es obligatorio', () => {
    const { claves, preguntas } = leer([PEDIDO], accion('Instalar equipo'));
    expect(claves).toEqual(['sistema', 'proyecto', 'cuando', 'cantidad']);
    expect(preguntas.map((q) => q.obligatoria)).toEqual([true, false, false, false]);
    expect(preguntas[0]).toMatchObject({ titulo: 'Sistema', entrada: 'opciones', frase: 'Sistema de «Instalar equipo»: {r}' });
    expect(preguntas[0]!.opciones).toContain(SIN_SISTEMA);
    expect(preguntas[1]).toMatchObject({ opciones: ['Videovigilancia Alameda', 'Es un proyecto nuevo'] });
    expect(preguntas[3]).toMatchObject({ entrada: 'numero', opciones: [] });
  });

  it('una pantalla de antes no las recibe: no sabría darlas por resueltas', () => {
    expect(leer([PEDIDO], accion('Instalar equipo'), false).claves).toEqual([]);
  });

  it('lo contestado entra a la actividad y no se vuelve a preguntar', () => {
    const r = leer([PEDIDO, 'Sistema de «Instalar equipo»: Cámaras (CCTV)\nVideovigilancia Alameda\nHoy\nEn «Instalar equipo» son 8 cámaras'], accion('Instalar 8 cámaras', { inicio: '2026-11-10' } as never));
    expect(r.claves).toEqual([]);
    expect(r.p.payload.sistema).toBe('Cámaras (CCTV)');
    expect(r.p.camposEvidencia.filter((c) => /^Cámara \d/.test(c.nombre))).toHaveLength(8);
  });

  it('se acepta un sistema que no está en la lista, o ninguno', () => {
    const otro = leer([PEDIDO, 'Sistema de «Instalar equipo»: Plumas de estacionamiento'], accion('Instalar equipo'));
    expect(otro.p.payload.sistema).toBe('Otro: Plumas de estacionamiento');
    const ninguno = leer([PEDIDO, `Sistema de «Instalar equipo»: ${SIN_SISTEMA}`], accion('Instalar equipo'));
    expect(ninguno.p.payload.sistema).toBeUndefined();
    expect([...otro.claves, ...ninguno.claves]).not.toContain('sistema');
  });

  it('pintar un muro no pregunta sistema ni cuántos equipos', () => {
    expect(leer(['Héctor pinte el muro en Instituto Alameda'], accion('Pintar muro de acceso')).claves).toEqual(['proyecto', 'cuando']);
  });

  it('un correctivo sin detalle pregunta qué falla; si el título ya lo dice, no', () => {
    const c = { tipo: 'servicio', cliente: 'Cadena Mirasur' } as Partial<AccionIA>;
    expect(leer(['Héctor revise la cámara en Cadena Mirasur'], accion('Revisar cámara', c)).claves).toEqual(['cuando', 'falla']);
    expect(leer(['Héctor revise la cámara que no graba en Cadena Mirasur'], accion('Revisar cámara que no graba', c)).claves).toEqual(['cuando']);
  });

  it('un levantamiento de un proyecto queda como levantamiento, en su proyecto', () => {
    const { p } = leer(['Héctor haga el levantamiento de cámaras en Instituto Alameda'], accion('Levantamiento de cámaras'));
    expect(p.payload).toMatchObject({ tipoClave: 'proyectos.levantamiento', projectId: 30, sistema: 'Cámaras (CCTV)' });
  });

  it('en el módulo la pregunta no repite las opciones', () => {
    const [q] = juntarPreguntas([[preguntaProyecto('Instituto Alameda', ['Red', 'Videovigilancia'])]]);
    expect(q).toMatchObject({ corta: '¿De qué proyecto de Instituto Alameda es?', texto: '¿De qué proyecto de Instituto Alameda es: «Red» o «Videovigilancia»?' });
  });

  it('nunca más de seis, y sobra lo que se puede saltar', () => {
    const q = (n: number, obligatoria: boolean) => ({ clave: 'lugar' as const, texto: `¿${n}?`, opciones: [], obligatoria });
    const r = juntarPreguntas([Array.from({ length: 9 }, (_, n) => q(n, n > 6))]);
    expect(r).toHaveLength(6);
    expect(r.slice(0, 2).every((x) => x.obligatoria)).toBe(true);
  });
});
