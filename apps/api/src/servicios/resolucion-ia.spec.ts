import { peticionResolucion, resolucionParaCliente } from './resolucion-ia';

describe('resolución en limpio para el cliente (12.2)', () => {
  it('usa el texto de la IA solo si es razonable; si no, la nota original', () => {
    const nota = 'se cambio camara 3 del estacionamiento x una nueva domo, quedo grabando ok';
    expect(resolucionParaCliente(nota, { texto: 'Se cambió la cámara 3 del estacionamiento por una domo nueva; ya graba.' })).toMatch(/^Se cambió/);
    expect(resolucionParaCliente(nota, { texto: 'Ticket: NVR no graba. Nota del técnico: Se formateó el disco 2.' })).toBe('Se formateó el disco 2.');
    expect(resolucionParaCliente(nota, { texto: '' })).toBe(nota);
    expect(resolucionParaCliente(nota, null)).toBe(nota);
    expect(resolucionParaCliente('ok listo hoy', { texto: 'x'.repeat(500) })).toBe('ok listo hoy');
  });

  it('manda a Haiku con esfuerzo bajo, sin reintentos y con la nota recortada', () => {
    const p = peticionResolucion({ titulo: 'Falla cámara', nota: 'n'.repeat(3000) });
    expect(p).toMatchObject({ modelo: 'claude-haiku-5-5', esfuerzo: 'low', reintentos: 0 });
    expect(p.usuario.length).toBeLessThan(2300);
  });
});
