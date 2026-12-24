/**
 * «Deshacer un cambio desde el Historial» (interruptor `piloto.historial_deshacer`): las reglas, sin Nest ni base.
 *
 * Qué es: tomar UNA entrada de clase «cambio» del Historial de un registro y devolver sus campos al valor «antes»,
 * por el mismo camino de edición que usa la pantalla (el servicio de cada tipo), nunca con un `update` directo.
 *
 * Las reglas de abajo son las del encargo de Adam:
 *   (a) solo tipos y campos de la LISTA BLANCA de este archivo, y solo campos que el catálogo sigue; nunca lista roja.
 *   (b) solo si el valor ACTUAL de cada campo sigue siendo el «después» de esa entrada.
 *   (c) quien hoy puede editar ese registro, con la regla del «Deshacer» de 5 s (`deshacer-reglas.ts`): el propio autor
 *       dentro de su plazo; su superior o dirección, después.
 *   (d) una entrada ya deshecha no se deshace dos veces (la segunda vez contesta lo mismo y no escribe).
 *   (e) deshacer un «deshacer» sí se puede (es un cambio más).
 *   (f) las notas (y las altas y los avisos del sistema) no se deshacen.
 */
import { LEGACY_TO_V2, ROLES, type RoleKey } from '../common/rbac/roles.v2.js';
import { checkUrlAccess } from '../common/rbac/url-matrix.js';
import { PERMISSIONS } from '../common/permissions.js';
import { TIPOS_REGISTRO, type ClaveTipo } from '../common/registros/tipos-registro.js';
import { MAX_TEXTO_SEGUIDO, valorSeguido, type EntradaExpediente, type ValorSeguido } from '../common/expediente/expediente.js';
import { deshechasPor } from '../common/expediente/deshacer-vinculos.js';
import { CODIGOS_UN_SOLO_DIA, validarUnSoloDia } from '../activities/actividad-un-solo-dia.js';

/** Interruptor (`PUT /api/settings`, categoría `piloto`). Sin fila: `apagado`. `observar` revisa todo y no escribe. */
export const CLAVE_HISTORIAL_DESHACER = 'piloto.historial_deshacer';

/**
 * LISTA BLANCA: qué campos de qué tipo se pueden devolver desde el Historial. Todo lo que no esté aquí se niega.
 * Cada campo tiene que estar en `camposSeguidos` del catálogo (la prueba lo exige) y ningún tipo puede ser de la lista roja.
 *
 * Qué se dejó FUERA a propósito, y por qué:
 *  - Actividad: `estatus` (cancelar, finalizar, empezar mueven minutos, evidencias y avisos), `responsableId` (reasignar
 *    lleva su propia revisión de alcance en el controlador y avisos), `tiempoEstimadoMin` y `complejidad` (el tiempo lo
 *    fija el sistema y solo un superior lo ajusta con motivo: son minutos).
 *  - Proyecto: `status` (otra ruta), `clientId` (no se edita aquí), `budgetAmount` (dinero).
 *  - Vehículo: `estatus` (lo mueven la salida y la devolución).
 *  - Cotización, cliente, viático, gasto, pago de nómina y persona: tipos completos fuera (dinero, nómina, datos fiscales o
 *    personas).
 *
 * Las fechas de la actividad, con una limitación que NO se arregla desde aquí: la edición real exige que el inicio
 * (`fechaInicio`) y la entrega caigan el MISMO día, y `fechaInicio` no es un campo que el catálogo siga, así que el
 * Historial no guarda de dónde venía. Por eso:
 *  - un cambio de HORA dentro del mismo día (la entrega de las 17:00 a las 15:00) sí se devuelve;
 *  - un cambio de PERIODO sí se devuelve: se manda solo el periodo y el servicio acomoda inicio y entrega, igual que cuando
 *    alguien lo mueve a mano (`valoresParaEditarActividad`);
 *  - un cambio de DÍA sin periodo NO se puede devolver: se rechaza antes de escribir, con un mensaje claro
 *    (`obstaculoDeCambioDeDia`, código `DESHACER_CAMBIO_DE_DIA`), en lugar de dejar pasar el «los dos en el mismo día» de
 *    la edición, que la persona no podría arreglar desde el Historial. Cuando el catálogo siga `fechaInicio` y se agregue
 *    aquí, ese caso también se podrá devolver.
 */
export const CAMPOS_DESHACIBLES = {
  Activity: ['titulo', 'prioridad', 'fechaMaxima', 'fechaEntregaEsperada', 'periodoInicio', 'periodoFin', 'projectId', 'clientId'],
  OperationalProject: ['title', 'startDate', 'endDate', 'actualEndDate', 'responsableId', 'siteCount'],
  VehicleAsset: ['nombre', 'placas', 'activo', 'assignedToId'],
} as const satisfies Partial<Record<ClaveTipo, readonly string[]>>;

export type TipoDeshacible = keyof typeof CAMPOS_DESHACIBLES;

export function esTipoDeshacible(tipo: unknown): tipo is TipoDeshacible {
  return typeof tipo === 'string' && Object.prototype.hasOwnProperty.call(CAMPOS_DESHACIBLES, tipo);
}

// Textos para la gente, en español sencillo.
export const MENSAJE_NO_DISPONIBLE = 'Deshacer desde el historial todavía no está disponible.';
export const MENSAJE_EN_OBSERVAR = 'Deshacer desde el historial está en prueba: todavía no cambia nada.';
export const MENSAJE_TIPO = 'Este tipo de registro no se puede deshacer desde el historial.';
export const MENSAJE_CLASE = 'Solo se pueden deshacer cambios. Las notas y las altas se quedan como están.';
export const MENSAJE_HISTORIAL_APAGADO = 'El historial no está guardando cambios, y un cambio deshecho sin dejar rastro no se permite.';
export const MENSAJE_SIN_PERMISO_EDITAR = 'No puedes cambiar este registro, así que tampoco puedes deshacer un cambio suyo.';
export const MENSAJE_SIN_CAMPOS = 'Ese cambio no tiene datos que devolver.';
export const MENSAJE_VALOR_CORTADO = 'El valor anterior quedó cortado en el historial y no se puede devolver completo.';

/** «Ya cambió después: …». `quien` es el nombre de la persona (o «Nexara», o «otra persona» si no hay rastro). */
export const mensajeYaCambio = (quien: string): string =>
  `Ya cambió después: no se puede deshacer este cambio sin pisar el de ${quien}.`;

/** El cambio movió la actividad a otro día y el inicio de antes no está en el Historial: no se puede devolver desde aquí. */
export const CODIGO_CAMBIO_DE_DIA = 'DESHACER_CAMBIO_DE_DIA';
export const MENSAJE_CAMBIO_DE_DIA =
  'Ese cambio movió la actividad a otro día y el historial no guarda la hora de inicio de antes, así que no se puede devolver desde aquí. Cámbialo a mano.';

export const mensajeCampoNoDeshacible = (etiquetas: readonly string[]): string =>
  `Este cambio toca ${etiquetas.join(', ')} y eso no se puede deshacer desde el historial.`;

export const mensajeIncompleto = (etiquetas: readonly string[]): string =>
  `No se pudo devolver por completo: ${etiquetas.join(', ')} no se pudo dejar como estaba.`;

export type CampoADevolver = { campo: string; antes: ValorSeguido; despues: ValorSeguido };

export type EvaluacionDeCampos =
  | { ok: true; campos: CampoADevolver[] }
  | { ok: false; codigo: 'SIN_CAMPOS' | 'CAMPO_NO_DESHACIBLE' | 'VALOR_CORTADO'; mensaje: string };

const etiquetaDe = (tipo: ClaveTipo, campo: string): string => TIPOS_REGISTRO[tipo].campos[campo]?.etiqueta ?? campo;

/**
 * (a) ¿Todos los campos de la entrada se pueden devolver? Todo o nada: una entrada que cambió un campo permitido y uno
 * que no, no se deshace a medias (dejaría el registro en un estado que nadie escribió).
 */
export function evaluarCamposDeEntrada(tipo: TipoDeshacible, entrada: Pick<EntradaExpediente, 'campos'>): EvaluacionDeCampos {
  if (entrada.campos.length === 0) return { ok: false, codigo: 'SIN_CAMPOS', mensaje: MENSAJE_SIN_CAMPOS };
  const permitidos = CAMPOS_DESHACIBLES[tipo] as readonly string[];
  const seguidos = TIPOS_REGISTRO[tipo].camposSeguidos as readonly string[];
  const no = entrada.campos.filter((c) => !permitidos.includes(c.campo) || !seguidos.includes(c.campo));
  if (no.length > 0) {
    return { ok: false, codigo: 'CAMPO_NO_DESHACIBLE', mensaje: mensajeCampoNoDeshacible([...new Set(no.map((c) => etiquetaDe(tipo, c.campo)))]) };
  }
  // `valorSeguido` corta los textos largos con «…»: ese valor ya no es el original y no se puede devolver.
  const cortado = entrada.campos.some((c) => typeof c.antes === 'string' && c.antes.length > MAX_TEXTO_SEGUIDO);
  if (cortado) return { ok: false, codigo: 'VALOR_CORTADO', mensaje: MENSAJE_VALOR_CORTADO };
  return { ok: true, campos: entrada.campos.map((c) => ({ campo: c.campo, antes: c.antes, despues: c.despues })) };
}

/** (b) Los campos de la entrada cuyo valor actual YA NO es el «después» de la entrada. Vacío = se puede deshacer. */
export function camposQueYaCambiaron(actual: Record<string, unknown>, campos: readonly CampoADevolver[]): string[] {
  return campos.filter((c) => valorSeguido(actual[c.campo]) !== c.despues).map((c) => c.campo);
}

/**
 * Los campos que, tras la edición, NO quedaron en el valor «antes». Vacío = quedó todo como estaba. El servicio de
 * edición puede guardar el mismo valor con otras mayúsculas (la prioridad «Media» se guarda «MEDIA»): eso cuenta como
 * devuelto. Visto en local el 04-12-2026: sin esto, deshacer una prioridad respondía 409 aunque sí la devolvía.
 */
export function camposSinDevolver(actual: Record<string, unknown>, campos: readonly CampoADevolver[]): string[] {
  return campos.filter((c) => !mismoValorDevuelto(valorSeguido(actual[c.campo]), c.antes)).map((c) => c.campo);
}

function mismoValorDevuelto(hoy: ValorSeguido, antes: ValorSeguido): boolean {
  if (hoy === antes) return true;
  return typeof hoy === 'string' && typeof antes === 'string' && hoy.trim().toLocaleLowerCase('es-MX') === antes.trim().toLocaleLowerCase('es-MX');
}

/**
 * Quién cambió `campo` después de `entrada`: el autor de la entrada de cambio más reciente que lo toca. `entradas` viene
 * de la más reciente a la más vieja. Sin autor (regla, IA, sistema): «Nexara». Sin rastro en el Historial: «otra persona».
 */
export function quienCambioDespues(entradas: readonly EntradaExpediente[], entrada: EntradaExpediente, campo: string): string {
  const posicion = entradas.findIndex((e) => e.id === entrada.id);
  const nuevas = posicion < 0 ? [] : entradas.slice(0, posicion);
  const culpable = nuevas.find((e) => e.clase === 'cambio' && e.campos.some((c) => c.campo === campo));
  if (!culpable) return 'otra persona';
  return culpable.autor?.nombre?.trim() || 'Nexara';
}

/** (d) La entrada viva que ya deshizo a `entradaId`, o `null`. Una entrada que deshizo a otra y fue deshecha no cuenta (e). */
export function entradaQueLaDeshizo(entradas: readonly EntradaExpediente[], entradaId: number): number | null {
  return deshechasPor(entradas).get(entradaId) ?? null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Actividad: las fechas pasan por la regla de «un solo día» de la edición real
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Lo que se le manda a la edición de la actividad para devolver `valores`. Si el «antes» trae un periodo, el periodo manda:
 * la fecha máxima y la entrega son el fin de su último día y el servicio las acomoda solo (y las ignora si se las mandan),
 * así que se mandan solo las fechas del periodo; el servicio recalcula también el inicio, como cuando alguien lo mueve a
 * mano. Sin periodo, se mandan tal cual.
 */
export function valoresParaEditarActividad(valores: Record<string, ValorSeguido>): Record<string, ValorSeguido> {
  const conPeriodo = (valores['periodoInicio'] ?? null) !== null || (valores['periodoFin'] ?? null) !== null;
  if (!conPeriodo) return { ...valores };
  const { fechaMaxima: _maxima, fechaEntregaEsperada: _entrega, ...resto } = valores;
  return resto;
}

export type ObstaculoDeEdicion = { codigo: string; mensaje: string };

/**
 * ¿Devolver estas fechas chocaría con la regla de «un solo día» de la edición real? La regla compara el inicio de HOY
 * (`fechaInicio`, que el Historial no guarda) con las fechas que se devuelven: si ese cambio movió la actividad a otro día,
 * el inicio de hoy cae en un día y las fechas de antes en otro, y la edición lo rechaza con un texto que la persona no
 * puede atender desde el Historial. Se avisa ANTES de escribir (y también en `observar`).
 *
 * Es una revisión previa con la misma función que usa la edición (`validarUnSoloDia`): lo que decide es el servicio real,
 * y si él rechaza igual, `esChoqueDeDia` convierte su error en este mismo mensaje.
 */
export function obstaculoDeCambioDeDia(valores: Record<string, ValorSeguido>, hoy: Record<string, unknown>): ObstaculoDeEdicion | null {
  const dto = valoresParaEditarActividad(valores);
  const tocaPeriodo = 'periodoInicio' in dto || 'periodoFin' in dto;
  if (!tocaPeriodo && !('fechaMaxima' in dto) && !('fechaEntregaEsperada' in dto)) return null;
  const veredicto = validarUnSoloDia({
    periodoInicio: tocaPeriodo ? (dto['periodoInicio'] ?? null) : null,
    periodoFin: tocaPeriodo ? (dto['periodoFin'] ?? null) : null,
    fechaInicio: hoy['fechaInicio'],
    fechaMaxima: dto['fechaMaxima'] ?? hoy['fechaMaxima'],
    fechaEntregaEsperada: dto['fechaEntregaEsperada'] ?? hoy['fechaEntregaEsperada'],
  });
  if (!veredicto.ok && veredicto.codigo === CODIGOS_UN_SOLO_DIA.ACTIVIDAD_DIAS_DISTINTOS) {
    return { codigo: CODIGO_CAMBIO_DE_DIA, mensaje: MENSAJE_CAMBIO_DE_DIA };
  }
  return null;
}

/** ¿Es el rechazo «el inicio y la entrega caen en días distintos» de la edición de la actividad? Una excepción de Nest o su cuerpo. */
export function esChoqueDeDia(error: unknown): boolean {
  const fuente = error as { getResponse?: () => unknown; response?: unknown } | null | undefined;
  const cuerpo = typeof fuente?.getResponse === 'function' ? fuente.getResponse() : fuente?.response;
  return typeof cuerpo === 'object' && cuerpo !== null && (cuerpo as { code?: unknown }).code === CODIGOS_UN_SOLO_DIA.ACTIVIDAD_DIAS_DISTINTOS;
}

// ---------------------------------------------------------------------------------------------------------------------
// (c) quien hoy puede editar ese registro
// ---------------------------------------------------------------------------------------------------------------------

/** Lo que exige hoy la ruta de edición del registro (la misma que usa la pantalla). */
export type GuardasDeEdicion = {
  /** La ruta de edición de ese registro. La matriz de URL del rol tiene que dejarla pasar con `metodo`. */
  ruta: (id: number) => string;
  metodo: 'PATCH' | 'PUT';
  /** Lo que declara `@RBAC({ permissions })` en el controlador: todos. */
  permissions: readonly string[];
  /** Otro permiso que por sí solo también abre la ruta (`anyPermissions` del controlador). */
  oBasta?: readonly string[];
  /** También entra quien lleva el registro, sin `permissions` (proyectos: `EditaElProyectoGuard`). Lo revisa el servicio. */
  oLoLleva?: true;
};

/** Quien edita: el `req.user` de la sesión, con lo que miran las guardas de rol. */
export type QuienEdita = {
  id?: number;
  superadmin?: boolean | null;
  isSuperAdmin?: boolean | null;
  role?: string | null;
  roleKey?: string | null;
  orgRoleKey?: string | null;
  admin?: boolean | null;
  ingeniero?: boolean | null;
  vendedor?: boolean | null;
  permissions?: readonly string[] | null;
};

/** El rol de la matriz de URL, igual que lo resuelven `RbacGuard` y `UrlAccessGuard`. */
export function rolDeMatriz(user: QuienEdita): RoleKey | null {
  const validas = Object.values(ROLES) as string[];
  if (user.roleKey && validas.includes(user.roleKey)) return user.roleKey as RoleKey;
  if (user.orgRoleKey && LEGACY_TO_V2[user.orgRoleKey]) return LEGACY_TO_V2[user.orgRoleKey]!;
  if (user.admin) return LEGACY_TO_V2['admin'] ?? null;
  if (user.ingeniero) return LEGACY_TO_V2['ingeniero'] ?? null;
  if (user.vendedor) return LEGACY_TO_V2['vendedor'] ?? null;
  return null;
}

/**
 * ¿Las guardas de la ruta de edición lo dejarían pasar? La matriz de URL del rol para esa ruta y método, y los permisos
 * que declara el controlador. Lo que decide el propio servicio de edición (por ejemplo «solo un superior cambia la
 * entrega») lo vuelve a decidir ese servicio al deshacer: aquí no se repite. Ante la duda, cerrado.
 */
export function puedeEditarPorGuardas(user: QuienEdita | null | undefined, guardas: GuardasDeEdicion, id: number): boolean {
  if (!user?.id) return false;
  if (user.superadmin || user.isSuperAdmin || user.role === ROLES.SUPER_ADMIN) return true;
  const rol = rolDeMatriz(user);
  if (rol && !checkUrlAccess(rol, guardas.ruta(id), guardas.metodo).allowed) return false;
  const permisos = user.permissions ?? [];
  if (guardas.oBasta?.some((p) => permisos.includes(p))) return true;
  return guardas.permissions.every((p) => permisos.includes(p));
}

/** Las guardas de edición de cada tipo de la lista blanca: las de la ruta que usa la pantalla. La prueba las compara con los decoradores. */
export const GUARDAS_DE_EDICION: Record<TipoDeshacible, GuardasDeEdicion> = {
  Activity: { ruta: (id) => `/api/activities/${id}`, metodo: 'PATCH', permissions: [PERMISSIONS.ACTIVITIES_MANAGE], oBasta: [PERMISSIONS.HR_MANAGE] },
  OperationalProject: { ruta: (id) => `/api/proyectos/${id}`, metodo: 'PATCH', permissions: [PERMISSIONS.ACTIVITIES_MANAGE], oLoLleva: true },
  VehicleAsset: { ruta: (id) => `/api/vehicles/inventory/${id}`, metodo: 'PATCH', permissions: [PERMISSIONS.VEHICLES_INVENTORY] },
};
