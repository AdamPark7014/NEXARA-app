import { BadRequestException } from '@nestjs/common';
import { JORNADA_OFICINA } from '../activities/tiempo-entrega.js';
import { completarTiempos } from '../activities/tiempo-entrega.js';
import { SUBTIPOS_TAREA } from '../ai/asistente/tipos-actividad.js';
import { tipoPorClave } from '../activities/tipos-actividad.js';
import { SISTEMAS } from '../activities/sistemas-actividad.js';
import {
  OLD_SEEDS,
  esSemillaVieja,
  formatosIniciales,
  minutosDeRenglon,
  normalizarReceta,
  normalizarRenglon,
  planearRenglones,
  recetaDesdeActividad,
} from './receta-formato.js';

// Martes 10-11-2026, 10:00 de México.
const INICIO = new Date('2026-11-10T16:00:00Z');

describe('normalizarReceta', () => {
  it('sin renglones no hay formato', () => {
    expect(() => normalizarReceta({ renglones: [] })).toThrow(BadRequestException);
    expect(() => normalizarReceta({ renglones: [{ titulo: '   ' }] })).toThrow('al menos una actividad');
  });

  it('limpia: tipo desconocido, fotos fuera de rango y herramientas repetidas', () => {
    const r = normalizarRenglon({
      titulo: ' Montaje ',
      coreKind: 'inventado',
      fotos: 20,
      minutosBase: -5,
      herramientas: [{ descripcion: 'Taladro', cantidad: 2 }, { descripcion: 'taladro' }, { descripcion: '' }],
    })!;
    expect(r).toMatchObject({ titulo: 'Montaje', coreKind: 'tarea', fotos: 8, minutosBase: 0 });
    expect(r.herramientas).toEqual([{ descripcion: 'Taladro', cantidad: 2 }]);
  });

  it('solo la tarea lleva subtipo', () => {
    expect(normalizarRenglon({ titulo: 'x', coreKind: 'tarea', tipo: 'Instalación' })!.tipo).toBe('Instalación');
    expect(normalizarRenglon({ titulo: 'x', coreKind: 'servicio', tipo: 'Instalación' })!.tipo).toBeNull();
  });

  it('los puntos de evidencia siguen la regla de siempre: sin momentos no cuentan', () => {
    const r = normalizarRenglon({
      titulo: 'x',
      puntos: [{ nombre: 'Rack', momentos: ['DESPUES'] }, { nombre: 'Sin momentos', momentos: [] }],
    })!;
    expect(r.puntos).toEqual([{ nombre: 'Rack', momentos: ['DESPUES'] }]);
  });
});

describe('minutosDeRenglon', () => {
  it('base más lo que suma cada unidad', () => {
    expect(minutosDeRenglon({ minutosBase: 30, minutosPorUnidad: 45 }, 4)).toBe(210);
    expect(minutosDeRenglon({ minutosBase: 60, minutosPorUnidad: 0 }, 99)).toBe(60);
  });
  it('nunca menos de 5', () => {
    expect(minutosDeRenglon({ minutosBase: 0, minutosPorUnidad: 45 }, 0)).toBe(5);
  });
});

describe('planearRenglones', () => {
  const horas = (d: Date) => d.toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: false });

  it('una detrás de otra, y la comida no cuenta', () => {
    const p = planearRenglones([60, 300, 60], INICIO, JORNADA_OFICINA);
    expect(p.map((x) => horas(x.fechaInicio))).toEqual(['10:00', '11:00', '17:00']);
    expect(horas(p[1].fechaEntrega)).toBe('17:00');
    expect(p.every((x) => x.periodo === null)).toBe(true);
  });

  it('lo que no cabe hoy pasa a mañana a la hora de entrada', () => {
    const p = planearRenglones([420, 60], INICIO, JORNADA_OFICINA);
    expect(horas(p[0].fechaEntrega)).toBe('18:00');
    expect(p[1].fechaInicio.toISOString()).toBe('2026-11-11T16:00:00.000Z');
  });

  it('una larga se reparte en días, con su periodo', () => {
    const [una] = planearRenglones([1000], INICIO, JORNADA_OFICINA);
    expect(una.periodo).toEqual({ inicio: '2026-11-10', fin: '2026-11-12' });
  });

  it('se salta el fin de semana', () => {
    // Viernes 13-11 a las 17:50.
    const viernes = new Date('2026-11-13T23:50:00Z');
    const [una] = planearRenglones([60], viernes, JORNADA_OFICINA);
    expect(una.fechaInicio.toISOString()).toBe('2026-11-16T16:00:00.000Z');
  });
});

describe('recetaDesdeActividad', () => {
  it('guarda lo que se repite y no al cliente, las personas ni las fechas', () => {
    const r = recetaDesdeActividad({
      titulo: 'Cableado sucursal Centro',
      coreKind: 'tarea',
      ticketTypeCustom: 'Cableado y canalización',
      tiempoEstimadoMin: 180,
      evidencePhotoRequired: 6,
      indicaciones: 'Llevar escalera',
      evidenceFields: [{ nombre: 'Rack', momentos: ['ANTES', 'DESPUES'] }],
      toolRequirements: [{ descripcion: 'Escalera', cantidad: 1 }],
    });
    expect(r).toEqual({
      unidad: null,
      cantidadPorOmision: 1,
      renglones: [
        {
          titulo: 'Cableado sucursal Centro',
          coreKind: 'tarea',
          tipo: 'Cableado y canalización',
          tipoClave: null,
          sistema: null,
          minutosBase: 180,
          minutosPorUnidad: 0,
          fotos: 6,
          indicaciones: 'Llevar escalera',
          puntos: [{ nombre: 'Rack', momentos: ['ANTES', 'DESPUES'] }],
          herramientas: [{ descripcion: 'Escalera', cantidad: 1 }],
        },
      ],
    });
  });
});

describe('formatosIniciales (Adam, 20-12-2026: «los atajos tienen que estar mucho mejor hechos»)', () => {
  it('son cinco, con sus nombres', () => {
    expect(formatosIniciales().map((f) => f.nombre)).toEqual([
      'Instalación de cámaras completa',
      'Levantamiento y cotización',
      'Preventivo de póliza',
      'Correctivo urgente',
      'Entrega e instalación de suministro',
    ]);
  });

  it('son válidos y pasan la limpieza sin cambiar', () => {
    for (const f of formatosIniciales()) expect(normalizarReceta(f.receta)).toEqual(f.receta);
  });

  it('cada renglón trae un tipo del catálogo y un subtipo que el catálogo conoce', () => {
    for (const f of formatosIniciales()) {
      for (const r of f.receta.renglones) {
        expect(tipoPorClave(r.tipoClave)).not.toBeNull();
        if (r.coreKind === 'tarea') {
          const conocido = (SUBTIPOS_TAREA as readonly string[]).includes(r.tipo ?? '') || /^Otro: .{3,60}$/.test(r.tipo ?? '');
          expect({ f: f.nombre, r: r.titulo, tipo: r.tipo, conocido }).toMatchObject({ conocido: true });
        }
        if (r.sistema) expect(SISTEMAS).toContain(r.sistema);
      }
    }
  });

  it('la instalación de cámaras va de levantamiento a entrega, en ese orden y con su sistema', () => {
    const [cctv] = formatosIniciales();
    expect(cctv.receta.renglones.map((r) => r.tipoClave)).toEqual([
      'proyectos.levantamiento',
      'proyectos.cableado',
      'proyectos.instalacion',
      'proyectos.configuracion',
      'proyectos.pruebas',
      'proyectos.cierre',
    ]);
    expect(new Set(cctv.receta.renglones.map((r) => r.sistema))).toEqual(new Set(['Cámaras (CCTV)']));
    expect(cctv.receta.unidad).toBe('Cámaras');
  });

  it('sus minutos son los de la tabla aprobada', () => {
    const [cctv, levantamiento, preventivo, correctivo, suministro] = formatosIniciales();
    const min = (f: typeof cctv, titulo: string, n: number) => minutosDeRenglon(f.receta.renglones.find((r) => r.titulo === titulo)!, n);
    // Instalación 30 + 45 por dispositivo; cableado 45 por nodo; configuración 15 + 10 por equipo.
    expect(min(cctv, 'Instalación de cámaras', 4)).toBe(30 + 45 * 4);
    expect(min(cctv, 'Canalización y cableado', 4)).toBe(45 * 4);
    expect(min(cctv, 'Configuración de NVR y aplicación', 4)).toBe(15 + 10 * 4);
    // Levantamiento: 30 por área.
    expect(min(levantamiento, 'Levantamiento en sitio', 3)).toBe(30 * 3);
    // Preventivo: 20 + 15 por equipo. Reporte: 20.
    expect(min(preventivo, 'Mantenimiento preventivo de equipos', 6)).toBe(20 + 15 * 6);
    expect(min(preventivo, 'Reporte de la visita al cliente', 6)).toBe(20);
    // Correctivo de complejidad estándar: 120.
    expect(min(correctivo, 'Diagnóstico y reparación', 1)).toBe(120);
    // Entrega: 15 en el lugar; instalación 30 + 45 por equipo.
    expect(min(suministro, 'Entrega al cliente', 4)).toBe(15);
    expect(min(suministro, 'Instalación del equipo', 4)).toBe(30 + 45 * 4);
  });

  it('el correctivo urgente es una emergencia de servicio y el preventivo, un preventivo', () => {
    const [, , preventivo, correctivo] = formatosIniciales();
    expect(correctivo.receta.renglones[0]).toMatchObject({ coreKind: 'servicio', tipoClave: 'servicios.emergencia' });
    expect(preventivo.receta.renglones[0]).toMatchObject({ coreKind: 'servicio', tipoClave: 'servicios.preventivo' });
  });
});

describe('las tres semillas de antes (esSemillaVieja)', () => {
  const fila = (i: number, cambios: Record<string, unknown> = {}) => {
    const s = OLD_SEEDS[i];
    // Tal como las dejó `sembrar` antes: la receta cruda, sin los campos nuevos.
    return { nombre: s.nombre, descripcion: s.descripcion, receta: JSON.parse(JSON.stringify(s.receta)), usos: 0, ...cambios };
  };

  it('se llamaban así', () => {
    expect(OLD_SEEDS.map((s) => s.nombre)).toEqual(['Instalación CCTV', 'Sucursal de restaurante', 'Mantenimiento preventivo']);
  });

  it('una copia intacta se reconoce, aunque la receta guardada no traiga tipoClave ni sistema', () => {
    for (let i = 0; i < 3; i++) expect(esSemillaVieja(fila(i))).toBe(true);
    const cruda = fila(0);
    for (const r of cruda.receta.renglones) {
      delete r.tipoClave;
      delete r.sistema;
    }
    expect(esSemillaVieja(cruda)).toBe(true);
  });

  it('una que se usó, se renombró, se describió distinto o se editó no se esconde', () => {
    expect(esSemillaVieja(fila(0, { usos: 1 }))).toBe(false);
    expect(esSemillaVieja(fila(0, { nombre: 'Instalación CCTV Toks' }))).toBe(false);
    expect(esSemillaVieja(fila(0, { descripcion: 'Otra cosa' }))).toBe(false);
    const editada = fila(1);
    editada.receta.renglones[0].minutosBase += 5;
    expect(esSemillaVieja(editada)).toBe(false);
    const sinUnRenglon = fila(2);
    sinUnRenglon.receta.renglones.pop();
    expect(esSemillaVieja(sinUnRenglon)).toBe(false);
  });

  it('una receta rota no tumba el catálogo: no es semilla', () => {
    expect(esSemillaVieja(fila(0, { receta: { renglones: [] } }))).toBe(false);
    expect(esSemillaVieja(fila(0, { receta: null }))).toBe(false);
  });

  it('los formatos nuevos no se confunden con las viejas', () => {
    for (const f of formatosIniciales()) expect(esSemillaVieja({ ...f, usos: 0 })).toBe(false);
  });
});

describe('renglón con tipo y sistema', () => {
  it('se queda con un tipo del catálogo y un sistema válido; lo demás se quita', () => {
    const r = normalizarRenglon({ titulo: 'x', tipoClave: 'proyectos.cableado', sistema: 'camaras (cctv)' })!;
    expect(r).toMatchObject({ tipoClave: 'proyectos.cableado', sistema: 'Cámaras (CCTV)' });
    const raro = normalizarRenglon({ titulo: 'x', tipoClave: 'proyectos.inventado', sistema: 'Otro: ab' })!;
    expect(raro).toMatchObject({ tipoClave: null, sistema: null });
    expect(normalizarRenglon({ titulo: 'x', sistema: 'Otro: Cercas eléctricas' })!.sistema).toBe('Otro: Cercas eléctricas');
  });

  it('guardar una actividad como atajo conserva su tipo y su sistema', () => {
    const r = recetaDesdeActividad({
      titulo: 'Retiro de cámaras',
      coreKind: 'obra',
      ticketTypeCustom: null,
      tipoClave: 'proyectos.retiro',
      sistema: 'Cámaras (CCTV)',
      tiempoEstimadoMin: 120,
      evidencePhotoRequired: 4,
      indicaciones: null,
    });
    expect(r.renglones[0]).toMatchObject({ tipoClave: 'proyectos.retiro', sistema: 'Cámaras (CCTV)' });
  });
});

describe('con los datos que manda el formato, el alta no vuelve a preguntar ni pide motivo', () => {
  it('respeta el tiempo y la entrega y no marca error', () => {
    const { cambios, error } = completarTiempos(
      {
        titulo: 'Montaje de cámaras',
        creadoPorId: 1,
        responsableId: 2,
        tiempoEstimadoMin: 210,
        tiempoEstandarMin: 210,
        estandarDesglose: [{ concepto: 'Formato', minutos: 210 }],
        fechaInicio: INICIO.toISOString(),
        fechaEntregaEsperada: '2026-11-10T19:30:00.000Z',
        fechaMaxima: '2026-11-10T19:30:00.000Z',
      } as never,
      { lectura: {}, ahora: INICIO },
    );
    expect(error).toBeUndefined();
    expect(cambios).toMatchObject({ tiempoEstimadoMin: 210, tiempoEstandarMin: 210 });
    expect(cambios.estandarDesglose).toEqual([{ concepto: 'Formato', minutos: 210 }]);
  });
});
