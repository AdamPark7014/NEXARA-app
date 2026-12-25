import { avisoDeDecisionRepetida, quienDecidio } from './decision-ya-tomada.js';

describe('una decisión que llega cuando ya se decidió', () => {
  const luis = { id: 3, nombre: 'Luis' };
  it.each([
    ['approve', { autorizada: true, quien: luis }, 3, 'o', 'Ya estaba autorizado.'],
    ['approve', { autorizada: true, quien: luis }, 9, 'o', 'Ya lo había autorizado Luis.'],
    ['approve', { autorizada: true, quien: null }, 9, 'a', 'Ya estaba autorizada.'],
    ['reject', { autorizada: false, quien: luis }, 9, 'a', 'Ya la había rechazado Luis.'],
  ] as const)('%s que ya estaba así se contesta con su aviso', (pide, tomada, yo, genero, texto) => {
    expect(avisoDeDecisionRepetida(pide, tomada, yo, genero)).toBe(texto);
  });

  it('si quedó al revés, se dice quién', () => {
    expect(() => avisoDeDecisionRepetida('approve', { autorizada: false, quien: luis }, 9)).toThrow('Ya lo había rechazado Luis.');
    expect(() => avisoDeDecisionRepetida('approve', { autorizada: false, quien: luis }, 3)).toThrow('Ya lo habías rechazado.');
    expect(() => avisoDeDecisionRepetida('reject', { autorizada: true }, 9, 'a')).toThrow('Ya estaba autorizada.');
  });

  it('lee al último que decidió en los pasos del documento', () => {
    const pasos = [
      { action: 'approve', userId: 1, userName: 'Iván' },
      { action: 'approve', userId: 3, userName: 'Luis' },
      { action: 'comprobar', userId: 8, userName: 'Pablo' },
    ];
    expect(quienDecidio(pasos, true)).toEqual(luis);
    expect(quienDecidio(pasos, false)).toBeNull();
    expect(quienDecidio(null, true)).toBeNull();
  });
});
