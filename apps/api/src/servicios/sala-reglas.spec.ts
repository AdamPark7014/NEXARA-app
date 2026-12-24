import { carrilesDeLaSala, clavesQueVeElPortal, carrilPorOmision, esSlugDeSala } from './sala-reglas.js';

const sucursales = [
  { id: 19, clave: '214', nombre: 'Puebla Centro' },
  { id: 20, clave: '102', nombre: 'Cholula' },
];

describe('sala del cliente: carriles', () => {
  const carriles = carrilesDeLaSala({ sucursales, equipo: [7, 1, 7], tecnicos: [9] });

  it('tiene cliente, un hilo por sucursal, campo y administración', () => {
    expect(carriles.map((c) => c.clave)).toEqual(['cliente', 'sucursal:19', 'sucursal:20', 'campo', 'administracion']);
    expect(carriles[1].nombre).toBe('Sucursal 214 · Puebla Centro');
  });

  it('los técnicos solo están en Campo; el cliente solo ve los externos', () => {
    for (const c of carriles) expect(c.miembros.includes(9)).toBe(c.clave === 'campo');
    expect(carriles.filter((c) => c.externa).map((c) => c.clave)).toEqual(['cliente', 'sucursal:19', 'sucursal:20']);
    expect(carriles[0].miembros).toEqual([7, 1]);
  });

  it('el cliente ve lo suyo y todas sus sucursales; una sucursal, solo su hilo', () => {
    expect([...clavesQueVeElPortal({ tipo: 'cliente', sucursalId: null }, carriles)]).toEqual(['cliente', 'sucursal:19', 'sucursal:20']);
    expect([...clavesQueVeElPortal({ tipo: 'sucursal', sucursalId: 20 }, carriles)]).toEqual(['sucursal:20']);
    // Una sucursal apagada (sin hilo) no ve nada, ni el carril del cliente.
    expect([...clavesQueVeElPortal({ tipo: 'sucursal', sucursalId: 99 }, carriles)]).toEqual([]);
  });

  it('un mensaje sin carril en la sala va al carril interno de quien escribe, nunca al del cliente', () => {
    const carriles = [
      { id: 1, clave: 'cliente', miembros: [7, 9] },
      { id: 2, clave: 'campo', miembros: [7, 9] },
      { id: 3, clave: 'administracion', miembros: [7, 1] },
    ];
    expect(carrilPorOmision(carriles, 9)).toBe(2);
    expect(carrilPorOmision(carriles, 1)).toBe(3);
    expect(carrilPorOmision(carriles, 50)).toBeNull();
    expect(esSlugDeSala('servicio-12')).toBe(true);
    expect(esSlugDeSala('servicio-')).toBe(false);
    expect(esSlugDeSala('general')).toBe(false);
    expect(esSlugDeSala('proyecto-3')).toBe(true);
    expect(esSlugDeSala(null)).toBe(false);
  });
});
