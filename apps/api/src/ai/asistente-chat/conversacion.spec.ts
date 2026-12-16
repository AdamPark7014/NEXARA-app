import { transcripcion } from './conversacion.js';

describe('transcripcion: lo que la IA recuerda de la conversación privada', () => {
  it('sin turnos previos no hay nada que mandar', () => {
    expect(transcripcion([])).toBe('');
  });
  it('pone quién dijo qué, del más viejo al más nuevo, y quita ligas y pastillas', () => {
    const t = transcripcion([
      { rol: 'persona', texto: '¿Cómo pido viáticos?' },
      { rol: 'asistente', texto: 'En Viáticos › Nueva solicitud.\n[Abrir Viáticos](/erp/viaticos)' },
    ]);
    expect(t).toBe('Persona: ¿Cómo pido viáticos?\nAsistente: En Viáticos › Nueva solicitud. Abrir Viáticos');
  });
  it('solo los últimos turnos y cada uno recortado', () => {
    const turnos = Array.from({ length: 12 }, (_, i) => ({ rol: i % 2 ? ('asistente' as const) : ('persona' as const), texto: `turno ${i} ${'x'.repeat(900)}` }));
    const t = transcripcion(turnos);
    expect(t).not.toContain('turno 5 ');
    expect(t).toContain('turno 6 ');
    expect(t).toContain('turno 11 ');
    expect(t.split('\n').every((l) => l.length <= 520)).toBe(true);
  });
});
