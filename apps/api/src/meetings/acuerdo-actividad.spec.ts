import { actividadDeAcuerdo } from './acuerdo-actividad.js';

const HOY = '2026-12-24';
const reunion = { titulo: 'Avance de IPADE', fecha: new Date('2026-12-22T00:00:00Z') };
const acuerdo = (fecha: string | null) => ({
  descripcion: 'Mandar el diagrama corregido',
  responsableId: 3,
  fechaCompromiso: fecha ? new Date(`${fecha}T00:00:00Z`) : null,
});

describe('de acuerdo a actividad', () => {
  it('es de un solo día: el del compromiso, no desde la reunión', () => {
    const dto = actividadDeAcuerdo(acuerdo('2026-12-29'), reunion, 1, 'alta', HOY);
    expect(dto).toMatchObject({ periodoInicio: '2026-12-29', periodoFin: '2026-12-29', prioridad: 'Alta', responsableId: 3, creadoPorId: 1 });
  });

  it('un compromiso que ya pasó cae hoy y lo dice', () => {
    const dto = actividadDeAcuerdo(acuerdo('2026-12-23'), reunion, 1, null, HOY);
    expect(dto).toMatchObject({ periodoInicio: HOY, periodoFin: HOY });
    expect(dto.indicaciones).toContain('Se había quedado para el 2026-12-23');
  });

  it('sin fecha queda sin programar', () => {
    const dto = actividadDeAcuerdo(acuerdo(null), reunion, 1, null, HOY);
    expect(dto.periodoInicio).toBeUndefined();
  });

  it('se queda en el proyecto o el cliente de servicio de la reunión', () => {
    const enProyecto = actividadDeAcuerdo(acuerdo(null), { ...reunion, proyecto: { id: 9, clientId: 4 }, clientId: null }, 1, null, HOY);
    expect(enProyecto).toMatchObject({ projectId: 9, clientId: 4 });
    const enServicio = actividadDeAcuerdo(acuerdo(null), { ...reunion, proyecto: null, clientId: 7 }, 1, null, HOY);
    expect(enServicio.projectId).toBeUndefined();
    expect(enServicio.clientId).toBe(7);
  });

  it('de un cliente final queda interna y dice de quién es', () => {
    const dto = actividadDeAcuerdo(acuerdo(null), { ...reunion, clienteFinal: { nombre: 'Ferretería Demo' } }, 1, null, HOY);
    expect(dto.clientId).toBeUndefined();
    expect(dto.indicaciones).toContain('Cliente: Ferretería Demo.');
  });
});
