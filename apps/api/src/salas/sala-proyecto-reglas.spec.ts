import { carrilesDelProyecto, esSlugDeSalaProyecto, puedeAbrirSalaProyecto, slugDeSalaProyecto } from './sala-proyecto-reglas.js';

describe('Sala del proyecto · carriles', () => {
  const gente = {
    responsableId: 10,
    vendorId: 11,
    cotizaron: [12],
    miembros: [
      { userId: 20, role: 'COORDINADOR' },
      { userId: 21, role: 'INSTALADOR' },
      { userId: 22, role: 'ADMINISTRATIVO' },
      { userId: 23, role: 'APOYO' },
    ],
    ingenieros: [30],
  };

  it('el cliente habla con quien lleva el proyecto; campo no ve dinero; administración no tiene técnicos', () => {
    const c = Object.fromEntries(carrilesDelProyecto(gente).map((x) => [x.clave, x]));
    expect(c.cliente.externa).toBe(true);
    expect(c.cliente.miembros.sort()).toEqual([10, 11, 12, 20]);
    expect(c.campo.miembros.sort()).toEqual([10, 20, 21, 23, 30]);
    expect(c.administracion.miembros.sort()).toEqual([10, 11, 12, 22]);
    for (const tecnico of [21, 23, 30]) {
      expect(c.cliente.miembros).not.toContain(tecnico);
      expect(c.administracion.miembros).not.toContain(tecnico);
    }
  });

  it('sin responsable ni vendedor no mete ceros ni repetidos', () => {
    const c = carrilesDelProyecto({ responsableId: null, vendorId: null, cotizaron: [12, 12], miembros: [], ingenieros: [] });
    expect(c.find((x) => x.clave === 'cliente')!.miembros).toEqual([12]);
    expect(c.find((x) => x.clave === 'campo')!.miembros).toEqual([]);
  });

  it('abre la sala quien está en un carril o dirección', () => {
    const c = carrilesDelProyecto(gente);
    expect(puedeAbrirSalaProyecto(21, c, false)).toBe(true);
    expect(puedeAbrirSalaProyecto(99, c, false)).toBe(false);
    expect(puedeAbrirSalaProyecto(99, c, true)).toBe(true);
  });

  it('slug', () => {
    expect(slugDeSalaProyecto(5)).toBe('proyecto-5');
    expect(esSlugDeSalaProyecto('proyecto-5')).toBe(true);
    expect(esSlugDeSalaProyecto('servicio-5')).toBe(false);
  });
});
