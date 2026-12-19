import { bloquesDelCuerpo } from '../../../documentos/documentos-reglas.js';
import { cifrasDe, cuerpoDeResumen, entradaParaIA, grupoDe, nombreArchivo, parrafoPorReglas, type ActividadResumen } from './resumen-trabajo.js';
import { destinosEfectivos, nombreBonito } from './nexi-acciones.service.js';

const AHORA = new Date('2026-12-19T20:00:00Z');
const fila = (x: Partial<ActividadResumen>): ActividadResumen => ({
  anNumber: 'AN-0001',
  titulo: 'Revisar cámaras',
  estatus: 'EN_PROCESO',
  responsable: 'Raúl Pérez',
  fechaAsignacion: new Date('2026-12-01T16:00:00Z'),
  fechaFinalizacion: null,
  limite: null,
  proyecto: 'IPADE Santa Fe',
  sitio: null,
  ...x,
});

describe('Nexi: cuerpo del informe', () => {
  const filas = [
    fila({ anNumber: 'AN-0010', estatus: 'FINALIZADA', fechaFinalizacion: new Date('2026-12-05T18:00:00Z') }),
    fila({ anNumber: 'AN-0011', estatus: 'EN_VALIDACION', responsable: 'Ana Ruiz' }),
    fila({ anNumber: 'AN-0012', estatus: 'PENDIENTE', limite: new Date('2026-12-10T18:00:00Z') }),
    fila({ anNumber: 'AN-0013', estatus: 'CANCELADA' }),
  ];

  it('agrupa por estatus y cuenta vencidas', () => {
    expect(grupoDe('FINALIZADA')).toBe('terminadas');
    expect(grupoDe('EN_VALIDACION')).toBe('revision');
    expect(grupoDe('CANCELADA')).toBe('canceladas');
    expect(grupoDe('ASIGNADA')).toBe('curso');
    const c = cifrasDe(filas, AHORA);
    expect(c).toMatchObject({ total: 4, terminadas: 1, revision: 1, curso: 1, canceladas: 1, vencidas: 1 });
    expect(c.personas).toEqual(['Raúl Pérez', 'Ana Ruiz']);
  });

  it('el párrafo por reglas no inventa nada', () => {
    const p = parrafoPorReglas('IPADE', 'este mes', cifrasDe(filas, AHORA));
    expect(p).toContain('4 actividades de IPADE');
    expect(p).toContain('1 pasó su fecha límite');
    expect(p).toContain('Raúl Pérez y Ana Ruiz');
  });

  it('sale en el formato de Documentos (apartados y viñetas) y con la nota de permisos', () => {
    const cuerpo = cuerpoDeResumen({ tema: 'IPADE', periodo: 'este mes', filas, parrafo: 'Párrafo.', pedidoPor: 'Adam', ahora: AHORA });
    const bloques = bloquesDelCuerpo(cuerpo);
    const titulos = bloques.filter((b) => b.tipo === 'titulo').map((b) => b.texto);
    expect(titulos).toEqual(['Resumen', 'Terminadas (1)', 'En revisión (1)', 'En curso (1)', 'Canceladas (1)', 'Equipo', 'Nota']);
    expect(cuerpo).toContain('- AN-0010 · Revisar cámaras (Raúl Pérez · cerrada 5 dic');
    expect(cuerpo).toContain('a pedido de Adam, con lo que su perfil permite ver');
  });

  it('a la IA solo le llegan cifras y títulos: sin nombres', () => {
    const e = entradaParaIA('IPADE', 'este mes', filas, AHORA);
    expect(e).not.toContain('Raúl');
    expect(e).toContain('Total 4');
  });

  it('nombre bonito, archivo y destinos', () => {
    expect(nombreBonito('ipade', filas)).toBe('IPADE Santa Fe');
    expect(nombreBonito('obra norte', [fila({ proyecto: null })])).toBe('Obra Norte');
    expect(nombreArchivo('IPADE Santa Fé', AHORA)).toBe('Informe-IPADE-Santa-Fe-2026-12-19.pdf');
    expect(destinosEfectivos([{ tipo: 'aqui' }], { modo: 'privado', canalId: null })).toEqual([{ tipo: 'privado' }]);
    expect(destinosEfectivos([{ tipo: 'aqui' }], { modo: 'grupo', canalId: 9 })).toEqual([{ tipo: 'aqui' }]);
  });
});
