import { areaAdmiteTraslado, destinoDe, seccionParaEtiqueta, dudaDeActividad, dudaFinal } from './entendimiento.js';

const base = { tipo: 'tarea' as const, conDestino: false, indicaciones: null };

describe('dudaDeActividad: no deja pasar actividades ambiguas (Adam, 18-12-2026)', () => {
  it('«curso» solo pregunta de qué es y para qué', () => {
    expect(dudaDeActividad({ ...base, titulo: 'Curso' })).toMatch(/De qué es el curso/);
    expect(dudaDeActividad({ ...base, titulo: 'Tomar curso' })).toMatch(/De qué es el curso/);
  });

  it('un curso que dice de qué y para quién se entiende', () => {
    expect(dudaDeActividad({ ...base, titulo: 'Curso de Hik-Connect para técnicos' })).toBeNull();
    expect(dudaDeActividad({ ...base, titulo: 'Dar capacitación de NVR', indicaciones: 'A los guardias de la caseta norte para que sepan exportar video' })).toBeNull();
  });

  it('una cotización sin cliente ni proyecto pregunta para quién', () => {
    expect(dudaDeActividad({ ...base, tipo: 'comercial', titulo: 'Hacer cotización' })).toMatch(/Para qué cliente o proyecto/);
    expect(dudaDeActividad({ ...base, tipo: 'comercial', titulo: 'Cotización de 8 cámaras' })).toMatch(/Para qué cliente/);
  });

  it('la cotización de IPADE con su cliente se entiende', () => {
    expect(dudaDeActividad({ ...base, tipo: 'comercial', titulo: 'Hacer cotización de IPADE', conDestino: true })).toBeNull();
  });

  it('«ver lo de ayer» o «pendientes» no dicen qué se hace', () => {
    expect(dudaDeActividad({ ...base, titulo: 'Ver lo pendiente' })).toMatch(/Qué hay que hacer/);
    expect(dudaDeActividad({ ...base, titulo: 'Junta' })).toMatch(/Con quién es la junta/);
  });

  it('lo normal no pregunta nada', () => {
    expect(dudaDeActividad({ ...base, titulo: 'Revisar DVR que no graba en Angelópolis' })).toBeNull();
    expect(dudaDeActividad({ ...base, tipo: 'servicio', titulo: 'Mantenimiento preventivo', conDestino: true, indicaciones: null })).toBeNull();
    expect(dudaDeActividad({ ...base, tipo: 'servicio', titulo: 'Mantenimiento' })).toMatch(/En qué cliente/);
    expect(dudaDeActividad({ ...base, tipo: 'servicio', titulo: 'Mantenimiento preventivo de cámaras', conDestino: true })).toBeNull();
    expect(dudaDeActividad({ ...base, titulo: 'Levantamiento para catastro en Cholula', conDestino: true })).toBeNull();
    expect(dudaDeActividad({ ...base, titulo: 'Comprar 20 conectores RJ45' })).toBeNull();
  });
});

describe('dudaFinal', () => {
  it('decide el código; la IA pone la redacción; siempre termina en «?»', () => {
    expect(dudaFinal('¿Curso de qué?', 'otra?')).toBe('¿Curso de qué?');
    expect(dudaFinal(null, '¿Para quién?')).toBe('¿Para quién?');
    expect(dudaFinal('  ', null)).toBeNull();
    expect(dudaFinal('Dime de qué es el curso', 'otra?')).toBe('Dime de qué es el curso?');
    // Si el código entiende la actividad, la pregunta de la IA (fecha, quién imparte…) no frena.
    expect(dudaFinal('¿Quién imparte el curso y en qué fecha?', null)).toBeNull();
  });
});

describe('destinoDe: dónde queda la actividad', () => {
  it('proyecto, cliente de servicio, comercial o interna', () => {
    expect(destinoDe({ proyecto: { nombre: 'CCTV IPADE' } }).destino).toBe('PROYECTO');
    expect(destinoDe({ cliente: { nombre: 'IPADE' } }).destino).toBe('SERVICIO');
    expect(destinoDe({ clienteNuevo: 'Catastro' }).etiqueta).toMatch(/se da de alta/);
    expect(destinoDe({ clienteComercial: { nombre: 'Juan Pérez' } }).destino).toBe('COMERCIAL');
    expect(destinoDe({}).destino).toBe('INTERNO');
  });

  it('el cliente de un proyecto no queda en Servicios (22-12-2026)', () => {
    const de = (clave: string | null, sectores: string[]) => destinoDe({ cliente: { nombre: 'Escuela Alameda' }, seccionDelCliente: seccionParaEtiqueta(clave, sectores) }).etiqueta;
    expect(de(null, ['PROYECTO'])).toBe('Proyectos · «Escuela Alameda»');
    expect(de('proyectos.documentacion', ['PROYECTO', 'CORPORATIVO'])).toBe('Proyectos · «Escuela Alameda»');
    expect(de(null, ['PROYECTO', 'CORPORATIVO'])).toBe('Servicios · «Escuela Alameda»');
    expect(de(null, ['COMERCIAL'])).toBe('Comercial · «Escuela Alameda»');
  });

  it('dice el área de Nexara: Operativo, Proyectos, Servicios o Comercial (Adam, 18-12-2026)', () => {
    expect(destinoDe({ proyecto: { nombre: 'CCTV IPADE' } })).toEqual({ destino: 'PROYECTO', area: 'Proyectos', etiqueta: 'Proyectos · «CCTV IPADE»' });
    expect(destinoDe({ cliente: { nombre: 'IPADE' } }).etiqueta).toBe('Servicios · «IPADE»');
    expect(destinoDe({ clienteComercial: { nombre: 'Juan Pérez' } }).area).toBe('Comercial');
    expect(destinoDe({}).etiqueta).toBe('Operativo');
    expect(areaAdmiteTraslado('COMERCIAL')).toBe(true);
    expect(areaAdmiteTraslado('INTERNO')).toBe(true);
  });
});
