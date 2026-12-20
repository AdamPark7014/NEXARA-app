/**
 * El contrato del Historial: lo que devuelven `GET /api/expediente/:tipo/:id` y `POST …/notas`.
 *
 * Las filas guardadas traen ids y valores crudos; aquí se arman las entradas tal como las pintan la web y las dos
 * apps: título ya escrito (sin el nombre), campos con etiqueta y textos listos, y nada de lo que la persona no puede
 * ver. Todo es puro; los nombres de personas, proyectos y clientes llegan ya consultados en `Nombres`.
 */
import { TIPOS_REGISTRO, type CampoDeRegistro, type ClaveTipo } from '../registros/tipos-registro.js';
import { esClaveDeDinero } from '../visibilidad/montos.js';
import {
  CLASES_CON_NOMBRE,
  esClaseConNombre,
  formatearValor,
  idDeValor,
  type ClaseConNombre,
  type Nombres,
} from './formato-valores.js';
import {
  esCampoSensible,
  type ClaseExpediente,
  type EntradaExpediente,
  type OrigenExpediente,
  type ValorSeguido,
} from './expediente.js';

export type CampoContrato = { campo: string; etiqueta: string; antes: string | null; despues: string | null };

export type EntradaContrato = {
  id: number;
  /** ISO 8601 en UTC. */
  at: string;
  clase: ClaseExpediente;
  origen: OrigenExpediente;
  /** `null` = lo hizo el sistema («Nexara»). */
  autor: { id: number; nombre: string } | null;
  /** La frase sin el nombre: «cambió la entrega», «cambió dos datos», «comentó», «la reasignó sola», «la creó». */
  titulo: string;
  campos: CampoContrato[];
  nota: string | null;
  motor: string | null;
};

export type HistorialContrato = {
  /** Clave canónica del tipo: `Activity`, `Cotizacion`, `OperationalProject`, `VehicleAsset`… */
  tipo: ClaveTipo;
  registroId: number;
  puedeComentar: boolean;
  /** De la más reciente a la más vieja. */
  entradas: EntradaContrato[];
};

export type ContextoArmado = {
  tipo: ClaveTipo;
  nombres: Nombres;
  /** Falso: los campos de dinero no salen. */
  verMontos: boolean;
  /**
   * Campos que quien consulta no ve por la puerta por la que entró (`acceso.ocultarCampos`), aunque no sean dinero.
   * Ni salen ni delatan el cambio: una entrada que solo cambió estos campos no se arma.
   */
  ocultar?: readonly string[] | undefined;
  ahora?: Date;
};

/** Los ids que hay que cambiar por un nombre, por clase, sin repetir y sin los campos que la persona no ve. */
export function idsPorResolver(
  tipo: ClaveTipo,
  entradas: readonly EntradaExpediente[],
  ocultar: readonly string[] = [],
): Record<ClaseConNombre, number[]> {
  const conjuntos = Object.fromEntries(CLASES_CON_NOMBRE.map((c) => [c, new Set<number>()])) as Record<ClaseConNombre, Set<number>>;
  const defs = TIPOS_REGISTRO[tipo].campos;
  for (const entrada of entradas) {
    for (const c of entrada.campos) {
      const def = defs[c.campo];
      if (!def || !esClaseConNombre(def.clase) || esCampoSensible(c.campo) || ocultar.includes(c.campo)) continue;
      for (const valor of [c.antes, c.despues]) {
        const id = idDeValor(valor);
        if (id !== null) conjuntos[def.clase].add(id);
      }
    }
  }
  return Object.fromEntries(CLASES_CON_NOMBRE.map((c) => [c, [...conjuntos[c]]])) as Record<ClaseConNombre, number[]>;
}

/** «cambió dos datos»: del 2 al 10 con letra; de ahí en adelante, el número. */
const NUMEROS: Record<number, string> = { 2: 'dos', 3: 'tres', 4: 'cuatro', 5: 'cinco', 6: 'seis', 7: 'siete', 8: 'ocho', 9: 'nueve', 10: 'diez' };

/** Verbo de un cambio de estado a un valor conocido, por tipo. Las claves van sin acentos, en minúsculas y sin símbolos. */
const VERBOS_DE_ESTADO: Partial<Record<ClaveTipo, Readonly<Record<string, string>>>> = {
  Activity: {
    enproceso: 'empezó',
    porvalidar: 'mandó a validar',
    finalizada: 'finalizó',
    finalizado: 'finalizó',
    cancelada: 'canceló',
    cancelado: 'canceló',
    rechazada: 'rechazó',
  },
  Cotizacion: { sent: 'envió', approved: 'aprobó', rejected: 'rechazó' },
  OperationalProject: { completed: 'completó', cancelled: 'canceló', onhold: 'pausó' },
  // Lo que pasa con un viático o un gasto: se autoriza, se rechaza o se paga. («Aprobado» llega como «Aprobado».)
  Viatico: { aprobado: 'aprobó', rechazado: 'rechazó', pagado: 'pagó', cancelado: 'canceló' },
  Expense: { aprobado: 'aprobó', rechazado: 'rechazó', pagado: 'pagó', cancelado: 'canceló' },
};

/**
 * Campos que se mueven junto con el estado cuando alguien autoriza un viático: el paso de aprobación avanza y el monto
 * aprobado se sella. No cambian de qué trata la entrada («lo aprobó»), así que el verbo del estado se queda aunque
 * vengan con él. Solo aquí: en el resto de los tipos, un estado con otro dato sigue diciendo «cambió dos datos».
 */
const ACOMPANANTES_DEL_ESTADO: Partial<Record<ClaveTipo, readonly string[]>> = {
  Viatico: ['approvalStep', 'montoAprobado'],
};

/** Campos que, si cambian solos por una regla o por la IA, hacen que el título diga «reasignó». */
const CAMPOS_DE_RESPONSABLE: readonly string[] = ['responsableId', 'assignedToId'];

function claveDeValor(valor: ValorSeguido): string {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
}

type FilaDeCampo = CampoContrato & { crudoDespues: ValorSeguido; def: CampoDeRegistro | undefined };

/** El verbo de un campo de estado que pasó a un estado conocido («aprobó», «pagó»); `undefined` si no es de estado o no lo conoce. */
function verboDeEstado(tipo: ClaveTipo, c: { campo: string; def?: CampoDeRegistro; crudoDespues?: ValorSeguido }): string | undefined {
  if (c.def?.clase !== 'estado' || !/^(estatus|status|estatusPago)$/.test(c.campo)) return undefined;
  return VERBOS_DE_ESTADO[tipo]?.[claveDeValor(c.crudoDespues ?? null)];
}

/**
 * La frase del título, sin el nombre de quien lo hizo. Con una regla o la IA y sin autor, el cambio es «sola» o
 * «solo» (según el género del registro); con un solo campo, «cambió» + artículo + etiqueta; con varios, «cambió
 * dos datos». Un cambio de estado a un estado conocido usa su propio verbo («la empezó»).
 */
export function tituloDeEntrada(
  tipo: ClaveTipo,
  entrada: { clase: ClaseExpediente; origen: OrigenExpediente; autor: unknown },
  campos: ReadonlyArray<{ campo: string; def?: CampoDeRegistro; crudoDespues?: ValorSeguido }>,
): string {
  const genero = TIPOS_REGISTRO[tipo].genero;
  const lo = genero === 'f' ? 'la' : 'lo';
  const solo = genero === 'f' ? 'sola' : 'solo';
  const automatico = !entrada.autor && (entrada.origen === 'regla' || entrada.origen === 'ia');

  if (entrada.clase === 'comentario') return 'comentó';
  if (entrada.clase === 'alta') return automatico ? `${lo} creó ${solo}` : `${lo} creó`;
  if (campos.length === 0) return entrada.clase === 'sistema' ? 'dejó un aviso' : 'hizo un cambio';
  if (automatico) {
    return campos.some((c) => CAMPOS_DE_RESPONSABLE.includes(c.campo)) ? `${lo} reasignó ${solo}` : `${lo} cambió ${solo}`;
  }
  if (campos.length > 1) {
    // Un estado conocido con solo sus acompañantes («lo aprobó» con el paso y el monto aprobado) conserva su verbo, y
    // así el título no depende de si quien lo lee ve los montos.
    const acompanantes = ACOMPANANTES_DEL_ESTADO[tipo];
    const estado = acompanantes ? campos.find((c) => verboDeEstado(tipo, c)) : undefined;
    if (estado && campos.every((c) => c === estado || acompanantes!.includes(c.campo))) {
      return `${lo} ${verboDeEstado(tipo, estado)}`;
    }
    return `cambió ${NUMEROS[campos.length] ?? campos.length} datos`;
  }

  const [unico] = campos;
  const verbo = verboDeEstado(tipo, unico!);
  if (verbo) return `${lo} ${verbo}`;
  const def = unico!.def;
  if (!def) return 'cambió un dato';
  return `cambió ${def.frase ?? `${def.articulo} ${def.etiqueta.toLowerCase()}`}`;
}

/**
 * Una fila del expediente → una entrada del contrato. Devuelve `null` cuando todos los campos que cambió la fila son
 * de dinero y quien consulta no ve montos: ni el cambio ni el título deben delatar que hubo uno.
 */
export function armarEntrada(entrada: EntradaExpediente, contexto: ContextoArmado): EntradaContrato | null {
  const defs = TIPOS_REGISTRO[contexto.tipo].campos;
  const formato = { nombres: contexto.nombres, ...(contexto.ahora ? { ahora: contexto.ahora } : {}) };
  const filas: FilaDeCampo[] = [];
  const vistos = new Set<string>();
  let ocultos = 0;

  for (const c of entrada.campos) {
    if (esCampoSensible(c.campo)) continue;
    const def = defs[c.campo];
    const esDinero = def ? def.clase === 'dinero' : esClaveDeDinero(c.campo);
    if ((esDinero && !contexto.verMontos) || contexto.ocultar?.includes(c.campo)) {
      ocultos += 1;
      continue;
    }
    const fila: FilaDeCampo = {
      campo: c.campo,
      etiqueta: def?.etiqueta ?? c.campo,
      antes: formatearValor(c.antes, def, formato),
      despues: formatearValor(c.despues, def, formato),
      crudoDespues: c.despues,
      def,
    };
    // Dos campos que se mueven juntos y dicen lo mismo (inicio y fin del mismo día) salen en un solo renglón.
    const huella = `${fila.etiqueta}\u0000${fila.antes}\u0000${fila.despues}`;
    if (vistos.has(huella)) continue;
    vistos.add(huella);
    filas.push(fila);
  }

  if (filas.length === 0 && ocultos > 0) return null;

  return {
    id: entrada.id,
    at: entrada.at,
    clase: entrada.clase,
    origen: entrada.origen,
    autor: entrada.autor,
    titulo: tituloDeEntrada(contexto.tipo, entrada, filas),
    campos: filas.map(({ campo, etiqueta, antes, despues }) => ({ campo, etiqueta, antes, despues })),
    nota: entrada.nota,
    motor: entrada.motor,
  };
}

export function armarEntradas(entradas: readonly EntradaExpediente[], contexto: ContextoArmado): EntradaContrato[] {
  const armadas: EntradaContrato[] = [];
  for (const e of entradas) {
    const armada = armarEntrada(e, contexto);
    if (armada) armadas.push(armada);
  }
  return armadas;
}
