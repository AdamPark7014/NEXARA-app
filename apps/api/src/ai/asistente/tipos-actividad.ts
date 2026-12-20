/**
 * Tipos de actividad que entiende el asistente y a quién se le puede asignar cada uno.
 *
 * Archivo hoja (solo importa los correos de las cuentas, que no importan nada): lo comparten `asistente-actividades.ts` y
 * `complejidad/tiempos-tipicos.ts` sin dependencia circular.
 */
import { isCeoEquivalentEmail, isDeveloperSuperAdminEmail } from '../../common/platform-accounts.js';

export const TIPOS_ACTIVIDAD = ['tarea', 'proyecto', 'obra', 'servicio', 'comercial', 'administrativa'] as const;
export type TipoActividad = (typeof TIPOS_ACTIVIDAD)[number];

/**
 * Subtipos de Tarea: el catálogo cerrado del 28-10 (mismos textos que `TAREA_TIPOS` en la web;
 * viajan en ticketTypeCustom). «Otro» ya no se ofrece al modelo: queda solo de respaldo si no
 * elige ninguno.
 */
export const SUBTIPOS_TAREA = [
  'Instalación',
  'Cableado y canalización',
  'Mantenimiento preventivo',
  'Correctivo y diagnóstico',
  'Levantamiento',
  'Recolección',
  'Entrega',
  'Preparación de equipo',
  'Diseño, CAD y memoria técnica',
  'Configuración y soporte remoto',
  'Trámite',
  'Compra de material',
  'Facturación y contabilidad',
  'Reporte / documentación',
  'Capacitación',
  'Junta',
  'Evento o guardia',
] as const;

export const TIPOS_SERVICIO = ['PREVENTIVO', 'CORRECTIVO', 'EMERGENCIA', 'INSTALACION'] as const;

/**
 * Qué recibe cada persona: espejo de `RECEIVE_BY_EMAIL` en `apps/web/lib/activity-kinds.ts`, que es
 * lo que la tarjeta exige al confirmar. Quien no está aquí recibe tarea y administrativa.
 * Sin esto el asistente proponía un servicio a quien no lo puede recibir y la tarjeta
 * quedaba bloqueada.
 */
const RECIBE_POR_CORREO: Record<string, readonly TipoActividad[]> = {
  'operaciones@nexara.com.mx': ['tarea', 'proyecto', 'obra', 'comercial', 'administrativa'],
  'direccion.operaciones@nexara.com.mx': ['tarea', 'proyecto', 'servicio', 'comercial', 'administrativa'],
  'jose.ramirez@nexara.com.mx': ['tarea', 'proyecto', 'servicio', 'comercial', 'administrativa'],
  'joan.sanchez@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  'israel.ramos@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  'juan.gonzalez@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  'salvador.hernandez@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  'erick.juarez@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  'ricardo.flores@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  'genaro.salazar@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  // Adam 20-12-2026: Oscar también recibe obra y proyecto, como el resto de la cuadrilla de David.
  'oscar.munoz@nexara.com.mx': ['tarea', 'proyecto', 'obra'],
  'soporte@nexara.com.mx': ['tarea', 'proyecto', 'servicio'],
  'alejandro.gonzalez@nexara.com.mx': ['tarea', 'proyecto', 'servicio'],
  'roberto.vivanco@nexara.com.mx': ['tarea', 'proyecto', 'servicio'],
  'daniela.hernandez@nexara.com.mx': ['tarea', 'comercial', 'administrativa'],
  'soluciones@nexara.com.mx': ['tarea', 'comercial', 'administrativa'],
  'finanzas@nexara.com.mx': ['tarea', 'comercial', 'administrativa'],
  'infraestructura@nexara.com.mx': ['tarea', 'proyecto', 'obra', 'comercial', 'administrativa'],
};

export function tiposQueRecibe(email: string | null | undefined, rolDeQuienAsigna?: string | null): TipoActividad[] {
  const recibe = [...(RECIBE_POR_CORREO[(email ?? '').trim().toLowerCase()] ?? ['tarea', 'administrativa'])];
  // A quien llega el arquitecto (las cuadrillas de David y José Antonio) le puede dejar obra (10-11).
  if ((rolDeQuienAsigna || '').trim() === 'arquitecto' && !recibe.includes('obra')) recibe.push('obra');
  return recibe;
}

/**
 * Lo que asigna cada quien: espejo de `CREATE_BY_EMAIL` en `apps/web/lib/activity-kinds.ts`. Quién
 * entra a «Asignar con IA» no se decide aquí, sino en `quien-asigna.ts`, por su gente a cargo.
 */
const CREA_POR_CORREO: Record<string, readonly TipoActividad[]> = {
  'operaciones@nexara.com.mx': ['tarea', 'proyecto', 'obra', 'comercial', 'administrativa'],
  'direccion.operaciones@nexara.com.mx': ['tarea', 'proyecto', 'servicio', 'comercial', 'administrativa'],
  'jose.ramirez@nexara.com.mx': ['tarea', 'proyecto', 'servicio', 'comercial', 'administrativa'],
  'daniela.hernandez@nexara.com.mx': ['tarea', 'comercial', 'administrativa'],
  'soluciones@nexara.com.mx': ['tarea', 'comercial', 'administrativa'],
  'finanzas@nexara.com.mx': ['tarea', 'comercial', 'administrativa'],
  'infraestructura@nexara.com.mx': ['tarea', 'proyecto', 'obra', 'comercial', 'administrativa'],
};

/** Lo que puede asignar quien escribe. Dirección, todo; un mando sin renglón aquí, tareas, como en la web. */
export function tiposQueCrea(email: string | null | undefined, roleKey?: string | null): TipoActividad[] {
  if (isCeoEquivalentEmail(email) || isDeveloperSuperAdminEmail(email)) return [...TIPOS_ACTIVIDAD];
  // Cualquier arquitecto asigna obra aunque su correo no esté en la tabla (Jorge, 10-11). Sin comercial, como en la web.
  const propio = CREA_POR_CORREO[(email ?? '').trim().toLowerCase()];
  if (propio) return [...propio];
  if ((roleKey || '').trim() === 'arquitecto') return ['tarea', 'proyecto', 'obra'];
  return ['tarea'];
}

const TAREA_DE_SERVICIO: Record<string, (typeof SUBTIPOS_TAREA)[number]> = {
  CORRECTIVO: 'Correctivo y diagnóstico',
  EMERGENCIA: 'Correctivo y diagnóstico',
  PREVENTIVO: 'Mantenimiento preventivo',
  INSTALACION: 'Instalación',
};

/** Lo que dice el verbo del título cuando el tipo que llegó no sirve («Capacitar…» no es un correctivo). */
const TAREA_POR_TITULO: Array<[RegExp, (typeof SUBTIPOS_TAREA)[number]]> = [
  [/^capacit/, 'Capacitación'],
  [/^configur/, 'Configuración y soporte remoto'],
  [/^(llevar|entregar)/, 'Entrega'],
  [/^(recoger|recolectar|ir por)/, 'Recolección'],
  [/^preparar/, 'Preparación de equipo'],
  [/^levant/, 'Levantamiento'],
];

/** La tarea que equivale a un trabajo cuando su tipo no se puede usar (mismo mapeo que la web). */
export function subtipoEquivalente(tipo: TipoActividad, subtipo: string | null | undefined, titulo?: string | null): (typeof SUBTIPOS_TAREA)[number] {
  const inicio = (titulo ?? '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  const delTitulo = TAREA_POR_TITULO.find(([verbo]) => verbo.test(inicio))?.[1];
  if (delTitulo) return delTitulo;
  if (tipo === 'servicio') return TAREA_DE_SERVICIO[subtipo ?? ''] ?? 'Correctivo y diagnóstico';
  if (tipo === 'obra') return 'Instalación';
  return 'Reporte / documentación';
}

const plano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase().replace(/\s+/g, ' ');

/** Sinónimos que la gente escribe a mano en el subtipo (medido el 13-12-2026 en 120 días de producción). */
const SINONIMOS_SUBTIPO: Array<[RegExp, (typeof SUBTIPOS_TAREA)[number]]> = [
  [/^(toma de |continuacion de )?curso$/, 'Capacitación'],
  [/^(cableado|(instalacion|montaje) de tuberia)$/, 'Cableado y canalización'],
  [/^configuracion$/, 'Configuración y soporte remoto'],
  [/^dibujo autocad$/, 'Diseño, CAD y memoria técnica'],
  [/^recoger acuses$|^recojer acuses$/, 'Recolección'],
  [/^entrega de documentos\b/, 'Entrega'],
  [/^elaboracion de facturas\b/, 'Facturación y contabilidad'],
];

/**
 * El subtipo de una tarea escrito a mano, en su forma oficial cuando es la misma cosa: «instalación» o «Instalacion» →
 * «Instalación», «curso» → «Capacitación». Lo que no se reconoce queda tal cual (no se pierde el detalle de «Otro: …»).
 * Así la tabla de tiempos y los reportes cuentan junto lo que es igual.
 */
export function subtipoCanonico(texto: string | null | undefined): string | null | undefined {
  if (texto == null) return texto;
  const p = plano(texto);
  if (!p) return texto;
  const oficial = SUBTIPOS_TAREA.find((s) => plano(s) === p);
  if (oficial) return oficial;
  return SINONIMOS_SUBTIPO.find(([re]) => re.test(p))?.[1] ?? texto;
}
