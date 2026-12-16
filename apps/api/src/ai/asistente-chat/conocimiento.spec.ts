import { audienciasDe, bloqueConocimiento, limpiarConocimiento, TOPE_BLOQUE } from './conocimiento.js';

describe('conocimiento del asistente', () => {
  describe('audienciasDe: a quién alcanza cada texto', () => {
    it('una persona sin equipo solo alcanza lo de TODOS', () => {
      expect(audienciasDe({ esDireccion: false, esRh: false, tieneEquipo: false })).toEqual(['TODOS']);
    });
    it('un jefe suma JEFES; RH suma RH', () => {
      expect(audienciasDe({ esDireccion: false, esRh: false, tieneEquipo: true })).toEqual(['TODOS', 'JEFES']);
      expect(audienciasDe({ esDireccion: false, esRh: true, tieneEquipo: false })).toEqual(['TODOS', 'RH']);
    });
    it('dirección alcanza todo', () => {
      expect(audienciasDe({ esDireccion: true, esRh: false, tieneEquipo: false })).toEqual(['TODOS', 'JEFES', 'RH', 'DIRECCION']);
    });
  });

  describe('bloqueConocimiento: lo que viaja a la IA', () => {
    it('cada texto con su título, en el orden recibido', () => {
      const b = bloqueConocimiento([
        { titulo: 'Vacaciones', contenido: 'Se piden con 15 días de anticipación.' },
        { titulo: 'Viáticos', contenido: 'Comida: 80 pesos al día.' },
      ]);
      expect(b).toBe('## Vacaciones\nSe piden con 15 días de anticipación.\n\n## Viáticos\nComida: 80 pesos al día.');
    });
    it('sin textos queda vacío', () => {
      expect(bloqueConocimiento([])).toBe('');
    });
    it('no pasa del tope: deja fuera los textos que ya no caben enteros', () => {
      const largo = 'x'.repeat(TOPE_BLOQUE - 100);
      const b = bloqueConocimiento([
        { titulo: 'Uno', contenido: largo },
        { titulo: 'Dos', contenido: 'y'.repeat(500) },
        { titulo: 'Tres', contenido: 'corto' },
      ]);
      expect(b.length).toBeLessThanOrEqual(TOPE_BLOQUE);
      expect(b).toContain('## Uno');
      expect(b).not.toContain('## Dos');
      expect(b).toContain('## Tres');
    });
  });

  describe('limpiarConocimiento: lo que se acepta guardar', () => {
    const base = { ambito: 'PERSONAL', titulo: 'Vacaciones', contenido: 'Se piden con 15 días de anticipación.', audiencia: 'TODOS' };
    it('acepta un texto completo y recorta espacios', () => {
      expect(limpiarConocimiento({ ...base, titulo: '  Vacaciones ' })).toEqual({
        ok: true,
        valor: { ambito: 'PERSONAL', titulo: 'Vacaciones', contenido: base.contenido, audiencia: 'TODOS', activo: true },
      });
    });
    it('lo de CLIENTES siempre es para TODOS (la página pública no tiene perfiles)', () => {
      expect(limpiarConocimiento({ ...base, ambito: 'CLIENTES', audiencia: 'DIRECCION' })).toMatchObject({
        ok: true,
        valor: { ambito: 'CLIENTES', audiencia: 'TODOS' },
      });
    });
    it.each([
      [{ ...base, titulo: 'ab' }, /título/i],
      [{ ...base, contenido: 'corto' }, /texto/i],
      [{ ...base, contenido: 'x'.repeat(8001) }, /8,000/],
      [{ ...base, ambito: 'OTRO' }, /ámbito/i],
      [{ ...base, audiencia: 'CLIENTE' }, /audiencia/i],
    ])('rechaza %#', (entrada, error) => {
      const r = limpiarConocimiento(entrada);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toMatch(error);
    });
  });
});
