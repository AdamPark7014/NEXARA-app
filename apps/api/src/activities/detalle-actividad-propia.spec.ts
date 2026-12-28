import { puedeVerDetalleActividad } from './detalle-actividad-propia';

describe('puedeVerDetalleActividad', () => {
  const act = { responsableId: 5, creadoPorId: 6, assignees: [{ userId: 7 }] };

  it('RH supervisa las de todos: abre cualquiera (Tere, 18-12-2026)', () => {
    expect(puedeVerDetalleActividad({ id: 9, roleKey: 'rh', permissions: [] }, act)).toBe(true);
  });

  it('ventas y contabilidad abren la suya (responsable, creador o equipo) y no la ajena', () => {
    expect(puedeVerDetalleActividad({ id: 5, roleKey: 'contabilidad', permissions: [] }, act)).toBe(true);
    expect(puedeVerDetalleActividad({ id: 6, roleKey: 'contabilidad', permissions: [] }, act)).toBe(true);
    expect(puedeVerDetalleActividad({ id: 7, roleKey: 'contabilidad', permissions: [] }, act)).toBe(true);
    expect(puedeVerDetalleActividad({ id: 9, roleKey: 'vendedor', permissions: [] }, act)).toBe(false);
  });

  it('no cambia nada para los demás roles ni para superadmin', () => {
    expect(puedeVerDetalleActividad({ id: 9, roleKey: 'ing_campo', permissions: [] }, act)).toBe(true);
    expect(puedeVerDetalleActividad({ id: 9, roleKey: 'rh', isSuperAdmin: true }, act)).toBe(true);
  });

  it('quien gestiona actividades ve todas', () => {
    expect(puedeVerDetalleActividad({ id: 9, roleKey: 'arquitecto', permissions: ['activities.manage'] }, act)).toBe(true);
  });

  // Adam, 28-12-2026: Lizeth, ventas y finanzas solo sus propias tareas de Operativo.
  it.each(['coord_admin', 'administrativo', 'vendedor'])('%s no abre una de Operativo ajena, aunque gestione actividades', (roleKey) => {
    expect(puedeVerDetalleActividad({ id: 9, roleKey, permissions: ['activities.manage'] }, act)).toBe(false);
    expect(puedeVerDetalleActividad({ id: 5, roleKey, permissions: [] }, act)).toBe(true);
  });

  it('administración sigue abriendo las de un proyecto', () => {
    expect(puedeVerDetalleActividad({ id: 9, roleKey: 'administrativo', permissions: [] }, { ...act, projectId: 3 })).toBe(true);
  });
});
