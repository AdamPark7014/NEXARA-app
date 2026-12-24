/**
 * Lo demás que Nexara hace sola (o exige) fuera de Piloto, para que la lista «Cuánto hace Nexara sola» esté completa: las
 * reglas de la empresa que se prenden y se apagan (`parametros`), los dos interruptores generales de la plataforma y lo
 * que está fijo en el código. Es un catálogo de textos: cada regla la sigue leyendo su dueño donde siempre.
 *
 * Solo tienen dos posiciones; ninguna se puede dejar «aprendiendo».
 */
import type { PosicionFuncion } from './funciones-piloto.js';

export type Interruptor = {
  clave: string;
  /** `parametro`: regla de la empresa (0/1). `plataforma`: rige para todas. `fija`: no se apaga desde aquí. */
  tipo: 'parametro' | 'plataforma' | 'fija';
  titulo: string;
  descripcion: string;
  deFabrica: 'apagado' | 'activo';
  alSubir?: string;
  alBajar?: string;
  aviso?: string;
  /** Solo `fija`: el día en que empezó a regir (AAAA-MM-DD). */
  desde?: string;
  /** Dónde se ajusta lo que sí se puede cambiar (cada cuánto avisa, a qué hora). */
  ruta?: string;
};

export const INTERRUPTORES: readonly Interruptor[] = [
  {
    clave: 'actividades.cierre_del_dia',
    tipo: 'fija',
    titulo: 'Cierre de actividades al terminar el día',
    descripcion: 'Lo que sigue abierto se cierra como «No cumplida».',
    deFabrica: 'activo',
    desde: '2026-11-20',
  },
  {
    clave: 'avisos.jornada',
    tipo: 'fija',
    titulo: 'Avisos de asistencia y actividad',
    descripcion: 'A quien no registra su entrada o no tiene una actividad corriendo. Cada cuánto se repite se cambia en las reglas de la empresa.',
    deFabrica: 'activo',
    desde: '2026-12-16',
    ruta: '/erp/settings/reglas',
  },
  {
    clave: 'cotizaciones.exigir_destino',
    tipo: 'parametro',
    titulo: 'Pedir destino al enviar una cotización',
    descripcion: 'Proyecto, servicio o cliente final.',
    deFabrica: 'activo',
    alSubir: 'Una cotización no sale al cliente ni se aprueba sin decir para qué es. El borrador sigue libre.',
    alBajar: 'Se podrán enviar cotizaciones sin decir para qué son, y habrá que acomodarlas después.',
  },
  {
    clave: 'traslados.exigir_destino',
    tipo: 'parametro',
    titulo: 'Pedir de qué proyecto es cada traslado',
    descripcion: 'El título propone uno; si no hay a cuál, se pide.',
    deFabrica: 'activo',
    alSubir: 'Un traslado no se guarda sin su proyecto o servicio, o sin decir que es de oficina.',
    alBajar: 'Los traslados se podrán guardar sin dueño y su costo no llegará a ningún proyecto.',
  },
  {
    clave: 'traslados.pasaje_a_viaticos',
    tipo: 'parametro',
    titulo: 'Mandar el pasaje a Viáticos',
    descripcion: 'Al terminar un trayecto en transporte, su pasaje queda como solicitud por aprobar.',
    deFabrica: 'activo',
    alSubir: 'Cada pasaje queda como solicitud de viáticos de esa persona. Se aprueba como cualquier otra.',
    alBajar: 'El pasaje solo se calcula y se enseña: cada quien tendrá que pedirlo.',
  },
  {
    clave: 'proyectos.exigir_papel_equipo',
    tipo: 'parametro',
    titulo: 'Pedir el papel de cada persona en el proyecto',
    descripcion: 'Sin equipo ni papeles, un proyecto no pasa a En curso.',
    deFabrica: 'activo',
    alSubir: 'Un proyecto no empieza ni termina sin su equipo y lo que hará cada quien.',
    alBajar: 'Los proyectos podrán empezar sin equipo.',
  },
  {
    clave: 'evidencias.prerevision_ia',
    tipo: 'parametro',
    titulo: 'Mirar las evidencias antes que el jefe',
    descripcion: 'La IA señala fotos borrosas o que no corresponden. Aprueba el jefe.',
    deFabrica: 'activo',
    alSubir: 'La IA mira las fotos de cada evidencia enviada. Cuesta menos de un dólar al mes.',
    alBajar: 'Solo se revisa que estén todas las fotos y la hora.',
  },
  {
    clave: 'visibilidad.compartimentada',
    tipo: 'plataforma',
    titulo: 'Cada quien ve solo lo suyo',
    descripcion: 'Cotizaciones, precios y evidencias: las propias, las de su gente y las compartidas.',
    deFabrica: 'apagado',
    alSubir: 'Cada quien deja de ver las cotizaciones, los precios y las evidencias que no son suyos, de su gente o compartidos con él. Dirección sigue viendo todo.',
    alBajar: 'Quien puede abrir Cotizaciones vuelve a ver todas.',
    aviso: 'Cambia lo que ve casi todo el equipo. Avisa antes y revisa un par de perfiles al prenderlo.',
  },
  {
    clave: 'vehiculos.captura_guiada',
    tipo: 'plataforma',
    titulo: 'Captura guiada al sacar un vehículo',
    descripcion: 'Cinco pasos con fotos, y la actividad para la que sale.',
    deFabrica: 'apagado',
    alSubir: 'Una unidad solo sale con sus cinco pasos y su actividad. También se avisa de las que no regresan a tiempo.',
    alBajar: 'Vuelve a aceptarse la lista de fotos de siempre, sin actividad.',
    aviso: 'Quien traiga una versión vieja de la app no podrá sacar unidades hasta actualizarla.',
  },
];

/** Las dos claves de plataforma solo valen prendidas con estos textos exactos (así las leen sus dueños). */
const PRENDIDO = new Set(['true', '1', 'si', 'sí']);

export function posicionDeInterruptor(i: Interruptor, valor: string | null | undefined): PosicionFuncion {
  if (i.tipo === 'fija' || valor == null || valor.trim() === '') return i.deFabrica;
  if (i.tipo === 'plataforma') return PRENDIDO.has(valor) ? 'activo' : 'apagado';
  const n = Number(valor);
  return Number.isFinite(n) ? (n !== 0 ? 'activo' : 'apagado') : i.deFabrica;
}
