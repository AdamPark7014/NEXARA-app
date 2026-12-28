import { quienDaDeAlta, type PersonaDeAlta } from './quien-da-de-alta.js';

const p = (id: number, nombre: string, roleKey: string, managerId: number | null, puesto: string | null = null): PersonaDeAlta => ({ id, nombre, email: `p${id}@ejemplo.mx`, roleKey, managerId, puesto });
const gente = [
  p(1, 'Dora Directora', 'ceo', null),
  p(7, 'Leo Operaciones', 'dir_operaciones', 1),
  p(8, 'Coral Campo', 'coord_operaciones', 7),
  p(39, 'Saúl Soporte', 'enc_soporte', 7),
  p(5, 'Mara Cuentas', 'administrativo', 7, 'Contabilidad'),
  p(38, 'Vera Ventas', 'administrativo', 7, 'Encargada comercial'),
  p(64, 'Gil Cuadrilla', 'ing_campo', 8),
  p(13, 'Caro Redes', 'ing_soporte', 39),
];

describe('a quién le llega «Solicitar» (Adam, 27-12-2026)', () => {
  it('a quien lleva cada área', () => {
    expect(quienDaDeAlta(gente, 64)).toEqual({
      proyectos: { id: 8, nombre: 'Coral Campo' },
      servicios: { id: 39, nombre: 'Saúl Soporte' },
      comercial: { id: 38, nombre: 'Vera Ventas' },
    });
  });
  it('si lo pide esa misma persona, a su jefe', () => {
    expect(quienDaDeAlta(gente, 8).proyectos?.id).toBe(7);
    expect(quienDaDeAlta(gente, 38).comercial?.id).toBe(7);
  });
  it('sin nadie en el puesto sube por la línea de mando y al final va a dirección', () => {
    expect(quienDaDeAlta(gente.filter((g) => g.id !== 8), 13).proyectos?.id).toBe(7);
    expect(quienDaDeAlta(gente.filter((g) => ![7, 8, 39].includes(g.id)), 64).proyectos?.id).toBe(1);
  });
});
