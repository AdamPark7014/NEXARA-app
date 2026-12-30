/**
 * Las funciones de Nexara Piloto que se pueden subir o bajar desde el Centro de control, con las palabras que ve la gente.
 *
 * Es un CATÁLOGO DE TEXTOS, no una regla: cada función sigue leyendo su propio interruptor donde siempre
 * (`leerModoPiloto(prisma, clave, deFabrica)`). Aquí solo se dice cómo se llama, qué hace y qué cambia al moverla.
 * `funciones-piloto.spec.ts` comprueba contra el código que cada clave existe y que `deFabrica` es el valor con que la
 * lee su dueño: si alguien cambia un valor de fábrica y no este renglón, la prueba falla.
 *
 * Quien agregue un interruptor de Piloto agrega su renglón aquí y en `docs/PILOTO.md` (sección 2.1), en el mismo commit.
 */
import { interpretarModoPiloto } from '../piloto/interruptor-piloto.js';

export type PosicionFuncion = 'apagado' | 'observar' | 'activo';

export type FuncionPiloto = {
  clave: string;
  titulo: string;
  /** Qué hace, en una frase. */
  descripcion: string;
  /** La posición con que corre cuando no hay fila en `system_settings`. */
  deFabrica: PosicionFuncion;
  /** Qué cambia para la gente al pasarla a «activo». */
  alSubir?: string;
  /** Qué se pierde al bajarla de donde está. */
  alBajar?: string;
  /** Moverla a «activo» pide antes un paso que escribe en producción o el visto bueno de Adam: la pantalla lo avisa. */
  aviso?: string;
};

export const FUNCIONES_PILOTO: readonly FuncionPiloto[] = [
  {
    clave: 'piloto.expediente',
    titulo: 'Historial de cada registro',
    descripcion: 'Guarda quién cambió qué, con su antes y su después.',
    deFabrica: 'activo',
    alBajar: 'Con «Apagado» u «Observar», nadie puede escribir notas en el Historial: la nota da error.',
  },
  {
    clave: 'piloto.historial_tabla',
    titulo: 'Historial que no se borra',
    descripcion: 'Guarda el Historial en su propia tabla, sin el borrado a los 90 días.',
    deFabrica: 'apagado',
    alSubir: 'El Historial se escribe y se lee de su tabla y deja de borrarse a los 90 días.',
    aviso: 'Antes de «Activo» hay que copiar lo ya guardado, y antes de bajarlo de «Activo», devolverlo. Lo hace desarrollo.',
  },
  {
    clave: 'piloto.historial_deshacer',
    titulo: 'Deshacer un cambio desde el Historial',
    descripcion: 'Devuelve un cambio a como estaba, solo en actividades, proyectos y vehículos.',
    deFabrica: 'apagado',
    alSubir: 'Quien puede editar el registro podrá deshacer un cambio del Historial. Nunca toca dinero, nómina ni minutos.',
  },
  {
    clave: 'piloto.expediente.acceso_dinero',
    titulo: 'Historial de viáticos y gastos',
    descripcion: 'Hoy solo lo ven los administradores de la consola.',
    deFabrica: 'apagado',
    alSubir: 'El historial de viáticos y gastos lo verá quien puede abrir el detalle de cada uno. Los montos, solo quien ve precios.',
  },
  {
    clave: 'piloto.vigilante_reglas',
    titulo: 'Vigilante de datos',
    descripcion: 'Revisa las reglas de los datos cada mañana a las 7:40. Solo lee.',
    deFabrica: 'observar',
    alSubir: 'Hoy hace lo mismo que en «Observar»: solo lee y nunca corrige.',
    alBajar: 'En «Apagado» deja de revisar los datos y esta pantalla se queda sin hallazgos.',
  },
  {
    clave: 'piloto.vigilante_hallazgos',
    titulo: 'Memoria del vigilante',
    descripcion: 'Guarda cada cosa rota con desde cuándo lo está.',
    deFabrica: 'apagado',
    alSubir: 'Cada revisión guarda lo roto: se sabe qué es nuevo, qué lleva días y qué se descartó.',
    alBajar: 'Lo guardado se queda, pero deja de actualizarse.',
  },
  {
    clave: 'piloto.reglas_conteos',
    titulo: 'Memoria de las reglas en aprendizaje',
    descripcion: 'Guarda cuántas veces habría actuado cada regla, día por día.',
    deFabrica: 'apagado',
    alSubir: 'Los días de aprendizaje ya no se pierden en cada despliegue.',
    alBajar: 'Los conteos vuelven a vivir solo en memoria y se reinician con cada despliegue.',
  },
  {
    clave: 'piloto.caja_negra',
    titulo: 'Caja negra de errores',
    descripcion: 'Cuenta los errores que ve la gente, sin saber quién.',
    deFabrica: 'observar',
    alSubir: 'Guarda un renglón por cada error distinto cada 10 minutos en la bitácora. La gente no nota nada.',
  },
  {
    clave: 'piloto.idempotencia',
    titulo: 'Envíos repetidos',
    descripcion: 'Detecta el mismo envío dos veces: doble toque o cola sin señal.',
    deFabrica: 'observar',
    alSubir: 'Responde lo ya guardado cuando llega la misma petición dos veces.',
    aviso: 'Antes de «Activo»: leer un día hábil de conteos. Las apps solo mandan su clave al reenviar desde la cola.',
  },
  {
    clave: 'piloto.escalacion',
    titulo: 'Escalación de aprobaciones',
    descripcion: 'Avisa a quien decide cuando algo lleva horas de jornada esperando.',
    deFabrica: 'observar',
    alSubir: 'Además de calcular, manda UN aviso por persona, por cosa y por nivel: a quien decide y después a su superior. Nunca aprueba ni rechaza.',
  },
  {
    clave: 'piloto.ia.reporte_uso',
    titulo: 'Reporte diario de la IA',
    descripcion: 'Avisa a dirección si ayer el uso de la IA se salió de lo normal.',
    deFabrica: 'activo',
    alBajar: 'Dirección deja de enterarse del uso raro de la IA.',
  },
  {
    clave: 'ia.compuerta.modo',
    titulo: 'Pausa automática de la IA cuando falla',
    descripcion: 'Cuenta fallos seguidos y deja una tarjeta a desarrollo.',
    deFabrica: 'observar',
    alSubir: 'Cuando la IA está caída, niega las llamadas con un mensaje claro en vez de insistir.',
  },
  {
    clave: 'ia.aviso_direccion.modo',
    titulo: 'Aviso a dirección si la IA cae',
    descripcion: 'Hoy el aviso solo llega a la cuenta de desarrollo.',
    deFabrica: 'apagado',
    alSubir: 'La tarjeta «la IA cayó / volvió» también llegará a CEO y directores.',
  },
  {
    clave: 'ia.relleno_complejidad.modo',
    titulo: 'Completar la complejidad que falta',
    descripcion: 'Llena la complejidad sugerida de las actividades que no la tienen.',
    deFabrica: 'observar',
    alSubir: 'Permite llenar la complejidad sugerida donde está vacía. Usa la IA: cuesta centavos.',
  },
  {
    clave: 'ia.registro.modo',
    titulo: 'Registro de lo dicho y lo interpretado',
    descripcion: 'Guarda lo que cada quien le dice a la IA junto a lo que la IA entendió, para corregir sus fallas.',
    deFabrica: 'activo',
    alBajar: 'En «Apagado» deja de guardar lo nuevo. Lo guardado se queda hasta que se cumpla su plazo.',
  },
  {
    clave: 'pulso.vigilante',
    titulo: 'Vigilante de tareas programadas',
    descripcion: 'Revisa cada 5 minutos que las tareas sigan corriendo.',
    deFabrica: 'apagado',
    alSubir: 'Hoy hace lo mismo que en «Observar». Está reservado para cuando el aviso llegue a personas.',
  },
];

/**
 * La posición en que corre una función, dada la fila guardada (o `undefined` si no hay). La lee la misma función que usa
 * su dueño (`interpretarModoPiloto`): «prendido» o «1» también valen activo, y lo que no se entiende corre apagado.
 */
export function posicionDe(funcion: Pick<FuncionPiloto, 'deFabrica'>, guardado: string | null | undefined): { posicion: PosicionFuncion; conFila: boolean; ilegible: boolean } {
  if (guardado == null) return { posicion: funcion.deFabrica, conFila: false, ilegible: false };
  const v = interpretarModoPiloto(guardado);
  return v ? { posicion: v, conFila: true, ilegible: false } : { posicion: 'apagado', conFila: true, ilegible: true };
}
