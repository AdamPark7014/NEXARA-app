import { choqueDe, horaDe, minutosEntre } from './plan-choques.js';
import { renglonesDeIa, renglonesPorLineas } from './plan-ia.js';
import { renglonVacio } from './plan-renglones.js';

const catalogo = {
  personas: [{ id: 10, nombre: 'Iván Camargo' }, { id: 11, nombre: 'Israel Ramos' }],
  proyectos: [{ id: 2, nombre: 'Bodega Cuautitlán' }],
  clientes: [{ id: 8, nombre: 'Centro de servicio' }],
};

describe('lo que propone la IA al separar un plan', () => {
  it('solo acepta ids de la lista; si no, deja el nombre para elegirlo a mano', () => {
    const [a, b] = renglonesDeIa(
      {
        renglones: [
          { personaId: 10, persona: null, actividad: 'Instalación día 2', como: null, proyectoId: 2, clienteId: 8, desde: '8:30', hasta: '15:00', prioridad: 'alta' },
          { personaId: 99, persona: 'Roberto', actividad: 'Recoger material', como: null, proyectoId: 77, clienteId: null, desde: 'tarde', hasta: null, prioridad: 'urgente' },
          { personaId: 11, actividad: '  ' },
        ],
      },
      catalogo,
    );
    expect(a).toMatchObject({ personaId: 10, personaNombre: 'Iván Camargo', proyectoId: 2, clienteId: null, horarioEstimado: '08:30', horarioFin: '15:00', prioridad: 'alta' });
    expect(b).toMatchObject({ personaId: null, personaNombre: 'Roberto', proyectoId: null, horarioEstimado: '', prioridad: 'media' });
  });

  it('una respuesta vacía no truena', () => {
    expect(renglonesDeIa(null, catalogo)).toEqual([]);
  });
});

describe('sin IA, por líneas', () => {
  it('saca a la persona del principio, el horario y el proyecto', () => {
    const r = renglonesPorLineas(
      'Israel Ramos revisa cámaras en Bodega Cuautitlán de 8:30 a 12:00\nIván: canaliza el andén a las 15:00\nmañana desde 9:00 recoger material\nRamos sube el plano',
      catalogo,
    );
    expect(r[0]).toMatchObject({ personaId: 11, actividad: 'Revisa cámaras en Bodega Cuautitlán', proyectoId: 2, horarioEstimado: '08:30', horarioFin: '12:00' });
    expect(r[1]).toMatchObject({ personaId: 10, actividad: 'Canaliza el andén', horarioEstimado: '15:00', horarioFin: '' });
    expect(r[2]).toMatchObject({ personaId: null, actividad: 'Recoger material', horarioEstimado: '09:00' });
    // Un apellido al principio puede ser otra cosa: se elige a mano.
    expect(r[3]).toMatchObject({ personaId: null, actividad: 'Ramos sube el plano' });
  });
});

describe('horas y choques', () => {
  it('lee la hora como la escriben y no acepta una que no existe', () => {
    expect(horaDe('8:30 a 15:00')).toBe('08:30');
    expect(horaDe('25:00')).toBeNull();
    expect(horaDe('')).toBeNull();
    expect(minutosEntre('08:30', '15:00')).toBe(390);
    expect(minutosEntre('15:00', '08:30')).toBeNull();
  });

  const ctx = (ocupaciones: any[]) => ({
    planId: 1,
    autorId: 50,
    proyectos: new Map([
      [2, { id: 2, nombre: 'Bodega', responsableId: 20 }],
      [3, { id: 3, nombre: 'Biblioteca', responsableId: null }],
    ]),
    nombres: new Map([[20, 'David']]),
    ocupaciones,
  });
  const r = renglonVacio({ personaId: 10, actividad: 'Instalar', proyectoId: 2 });

  it('no choca con el mismo proyecto, con su propio plan ni con la actividad que salió de él', () => {
    expect(choqueDe(r, ctx([{ personaId: 10, proyectoId: 2, titulo: 'x', actividadId: 5 }]))).toBeNull();
    expect(choqueDe(r, ctx([{ personaId: 10, proyectoId: 3, titulo: 'x', actividadId: null, planId: 1 }]))).toBeNull();
    expect(choqueDe({ ...r, actividadCreadaId: 5 }, ctx([{ personaId: 10, proyectoId: 3, titulo: 'x', actividadId: 5 }]))).toBeNull();
    expect(choqueDe(r, ctx([{ personaId: 10, proyectoId: 3, titulo: 'x', actividadId: null, planId: 9 }]))).toMatchObject({ resuelto: false, deciden: [{ id: 20, nombre: 'David' }] });
  });

  it('si ninguno de los dos proyectos tiene responsable, no se queda atorado', () => {
    const c = ctx([{ personaId: 10, proyectoId: 3, titulo: 'x', actividadId: 1 }]);
    c.proyectos.set(2, { id: 2, nombre: 'Bodega', responsableId: null as never });
    expect(choqueDe(r, c)).toMatchObject({ resuelto: true, deciden: [] });
  });
});
