import { indicacionesBase, indicacionesComoTexto, indicacionesValidas, tituloConPaso } from './indicaciones-paso.js';

describe('indicaciones por paso del proyecto (Adam, 18-12-2026)', () => {
  it('el título dice el paso, así el flujo cuenta el levantamiento', () => {
    expect(tituloConPaso('levantamiento', 'Renovación IPADE')).toBe('Levantamiento: Renovación IPADE');
    expect(tituloConPaso('levantamiento', 'Levantamiento en sitio')).toBe('Levantamiento en sitio');
    expect(tituloConPaso(undefined, 'Instalar cámaras')).toBe('Instalar cámaras');
  });

  it('sin IA hay una lista base de qué documentar', () => {
    const b = indicacionesBase('levantamiento', 'IPADE');
    expect(b.titulo).toBe('Levantamiento: IPADE');
    expect(b.indicaciones.length).toBeGreaterThanOrEqual(4);
  });

  it('de la IA acepta de 2 a 10 renglones de texto', () => {
    expect(indicacionesValidas({ indicaciones: ['a', ' b '] })).toEqual(['a', 'b']);
    expect(indicacionesValidas({ indicaciones: ['solo uno'] })).toBeNull();
    expect(indicacionesValidas({ nada: true })).toBeNull();
  });

  it('las indicaciones van a la actividad una por renglón', () => {
    expect(indicacionesComoTexto(['Fotos', '', 'Medidas'])).toBe('• Fotos\n• Medidas');
  });
});
