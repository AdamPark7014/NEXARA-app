import { construirPropuestas, type AccionPlan, type CatalogosNexara, type PersonaAsignable } from './asistente-actividades.js';
import { accionesParaMi, soloParaQuienEscribe, tiposParaMi } from './para-mi.js';

/**
 * Fila 3.17 (Adam, 13-12-2026): «hoy en día no pueden autoasignarse las actividades con IA». Quien no tiene gente a
 * cargo dicta lo que va a hacer y la propuesta sale a su nombre, lista para crearse con `POST me/activities`.
 */
const yo: PersonaAsignable = {
  id: 61,
  nombre: 'Antonio Hernández Ruiz',
  email: 'antonio.hernandez@nexara.com.mx',
  horaEntrada: '08:00',
  horaSalida: '17:00',
  recibe: ['tarea', 'administrativa'],
};

const catalogos: CatalogosNexara = {
  personas: [yo],
  clientes: [{ id: 2, name: 'Banorte' }],
  sucursales: [],
  proyectos: [],
};

const accion: AccionPlan = {
  tipo: 'tarea',
  subtipo: 'Instalación',
  titulo: 'Instalar 3 cámaras en Banorte',
  indicaciones: null,
  responsable: null,
  cliente: 'Banorte',
  sitio: null,
  fecha: '2026-12-16',
  hora: '11:00',
  fechaLimite: null,
  horaLimite: null,
  duracionMin: null,
  prioridad: 'Media',
  encargo: null,
};

// 16-12-2026 09:00 en CDMX
const ahora = new Date('2026-12-16T15:00:00Z');
const instruccion = 'voy a instalar 3 cámaras en Banorte a las 11 con Juan, llevo la escalera, que lo repartan entre 4';

function propuestasParaMi(acciones: AccionPlan[]) {
  const mias = accionesParaMi(acciones, yo);
  return soloParaQuienEscribe(
    construirPropuestas(mias, catalogos, { creadoPorId: yo.id, ahora, instruccion, tiposPermitidos: ['tarea'] }),
    yo,
  );
}

describe('«Asignar con IA» solo para quien escribe', () => {
  it('cada acción queda a nombre de quien escribe y para hacerla en persona, diga lo que diga la IA', () => {
    const mias = accionesParaMi([accion, { ...accion, responsable: 'Juan González', encargo: 'despacho' }], yo);
    expect(mias.map((a) => a.responsable)).toEqual([yo.nombre, yo.nombre]);
    expect(mias.map((a) => a.encargo)).toEqual(['ejecucion', 'ejecucion']);
  });

  it('la propuesta sale lista: responsable uno mismo, sin nada que elegir', () => {
    const [p] = propuestasParaMi([accion]);
    expect(p.responsable).toEqual({ id: 61, nombre: 'Antonio Hernández Ruiz' });
    expect(p.responsableOrigen).toBe('dicho');
    expect(p.responsableCandidatos).toEqual([]);
    expect(p.notaResponsable).toBeNull();
    expect(p.faltantes).not.toContain('responsable');
    expect(p.payload.responsableId).toBe(61);
    expect(p.payload.assignmentCharge).toBe('ejecucion');
    expect(p.encargo).toBe('ejecucion');
    expect(p.resumen).toContain('para Antonio Hernández Ruiz');
  });

  it('no arma equipo ni reparte: sin ayudantes ni cupo', () => {
    const [p] = propuestasParaMi([accion]);
    expect(p.ayudantes).toEqual([]);
    expect(p.cupo).toBeNull();
    expect(p.avisos.join(' ')).not.toContain('Van también');
  });

  it('no trae lo que solo define quien administra actividades: campos de evidencia ni herramientas', () => {
    const [p] = propuestasParaMi([accion]);
    expect(p.camposEvidencia).toEqual([]);
    expect(p.herramientas).toEqual([]);
    // Qué fotografiar se sigue leyendo en las indicaciones.
    expect(p.indicaciones ?? '').toMatch(/cámara/i);
  });

  it('aunque una propuesta llegara a nombre de otra persona, queda a nombre de quien escribe', () => {
    const otra = construirPropuestas(
      [{ ...accion, responsable: 'Juan González' }],
      { ...catalogos, personas: [yo, { id: 9, nombre: 'Juan González' }] },
      { creadoPorId: yo.id, ahora, instruccion },
    );
    expect(otra[0].responsable?.id).toBe(9);
    const [p] = soloParaQuienEscribe(otra, yo);
    expect(p.responsable).toEqual({ id: 61, nombre: 'Antonio Hernández Ruiz' });
    expect(p.payload.responsableId).toBe(61);
    expect(p.resumen).toContain('para Antonio Hernández Ruiz');
    expect(p.resumen).not.toContain('Juan González');
    expect(p.correcciones.some((c) => c.campo === 'responsable')).toBe(false);
  });

  it('no cambia la propuesta que recibe: devuelve otra', () => {
    const original = construirPropuestas([{ ...accion, responsable: yo.nombre }], catalogos, { creadoPorId: yo.id, ahora, instruccion });
    const copia = JSON.parse(JSON.stringify(original));
    soloParaQuienEscribe(original, yo);
    expect(original).toEqual(copia);
  });

  describe('tipos que uno puede darse', () => {
    it('lo que puede crear y además recibir', () => {
      expect(tiposParaMi(['tarea', 'comercial', 'administrativa'], ['tarea', 'comercial', 'administrativa'])).toEqual(['tarea', 'comercial', 'administrativa']);
      // El técnico que solo «crea» tareas también se da lo que le asignan (Adam, 24-12-2026).
      expect(tiposParaMi(['tarea'], ['tarea', 'proyecto', 'obra'])).toEqual(['tarea', 'proyecto', 'obra']);
    });

    it('siempre puede darse una tarea (como en el formulario)', () => {
      expect(tiposParaMi([], [])).toEqual(['tarea']);
      expect(tiposParaMi(['proyecto'], ['servicio'])).toEqual(['tarea', 'proyecto', 'servicio']);
    });
  });
});
