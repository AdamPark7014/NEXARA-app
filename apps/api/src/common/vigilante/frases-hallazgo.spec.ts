import { FRASES_HALLAZGO, fraseDeHallazgo } from './frases-hallazgo';
import { REGLAS_VIGILANTE } from './reglas-vigilante';

describe('Hallazgos del vigilante en palabras', () => {
  it('cada regla del catálogo tiene su frase, y no sobra ninguna', () => {
    expect(Object.keys(FRASES_HALLAZGO).sort()).toEqual(REGLAS_VIGILANTE.map((r) => r.id).sort());
  });

  it('singular, plural y «más de»', () => {
    expect(fraseDeHallazgo('R38', 1, false, 'x')).toBe('1 persona es su propio jefe');
    expect(fraseDeHallazgo('R38', 3, false, 'x')).toBe('3 personas son su propio jefe');
    expect(fraseDeHallazgo('R3', 50, true, 'x')).toBe('Más de 50 actividades finalizadas sin fecha de término');
  });

  it('una regla sin frase enseña lo que debe cumplirse, sin punto', () => {
    expect(fraseDeHallazgo('R99', 2, false, 'Todo cuadra.')).toBe('Todo cuadra');
  });
});
