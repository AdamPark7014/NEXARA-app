import { MemoriaLecturas } from './memoria-lecturas';

describe('memoria de lecturas de IA', () => {
  it('mismo contenido y empresa = misma llave; otra empresa, proceso o nota = otra', () => {
    const a = MemoriaLecturas.llave(1, 'cctv-ficha', Buffer.from('pdf'));
    expect(MemoriaLecturas.llave(1, 'cctv-ficha', Buffer.from('pdf'))).toBe(a);
    expect(MemoriaLecturas.llave(2, 'cctv-ficha', Buffer.from('pdf'))).not.toBe(a);
    expect(MemoriaLecturas.llave(1, 'cctv-digitalizar', Buffer.from('pdf'))).not.toBe(a);
    expect(MemoriaLecturas.llave(1, 'cctv-ficha', Buffer.from('pdf'), 'nota')).not.toBe(a);
  });

  it('vence a las 24 h y saca la más vieja al llenarse', () => {
    const m = new MemoriaLecturas<number>(2, 1000);
    m.guardar('a', 1, 0);
    expect(m.leer('a', 999)).toBe(1);
    expect(m.leer('a', 1001)).toBeUndefined();
    m.guardar('a', 1, 0);
    m.guardar('b', 2, 0);
    m.guardar('c', 3, 0);
    expect(m.leer('a', 1)).toBeUndefined();
    expect(m.leer('c', 1)).toBe(3);
  });
});
