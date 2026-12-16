/**
 * Soporte del Asistente NEXARA, parte 2: el dictamen. Con lo que el servidor guardó ese día (registros, intentos y
 * rechazos de esa persona, y errores de la plataforma con los demás) decide qué pasó y cómo decirlo.
 *
 * Adam (16-12-2026): «que detecte cuando están… diciendo que les falló la plataforma solo porque no hicieron algo, y
 * cuando sí sea algún tema real». Tono que pidió: «acabo de revisar los logs de la plataforma y no me aparece que
 * haya registrado nada. Por favor, verifica haber registrado… Todo lo que registras se guarda».
 *
 * Regla de trato: se dice lo que muestran los registros y se pide el dato que falta; nunca se acusa. Que el servidor
 * no tenga rastro no prueba que la persona no lo hizo: la app pudo fallar antes de enviar.
 * Puro: sin Nest ni Prisma.
 */
import type { ReporteDetectado, TemaSoporte } from './soporte-intencion.js';

export type Veredicto = 'registrado' | 'rechazado' | 'falla-servidor' | 'sin-rastro';

/** Algo que sí quedó guardado. */
export type Registro = { at: Date; texto: string; nota?: string | null; liga?: string | null };
/** Una petición de esa persona que el servidor recibió (de la bitácora de mutaciones). */
export type Intento = { at: Date; ruta: string; metodo?: string; ok: boolean; httpStatus: number | null; codigo: string | null; mensaje: string | null; /** Nota interna del servidor: va al caso, nunca a la respuesta. */ interno?: string | null };
/** Un rechazo con nombre propio (hoy solo asistencia). */
export type Rechazo = { at: Date; motivo: string; detalle: string | null };

export type Rastro = {
  registros: Registro[];
  intentos: Intento[];
  rechazos: Rechazo[];
  /** Errores del servidor ese día en esa parte de la plataforma, con cualquier persona de la empresa. */
  general: { errores: number; personas: number };
  /** Otras personas que reportaron lo mismo en las últimas 24 horas. */
  otrosReportes: number;
};

export type Dictamen = {
  veredicto: Veredicto;
  /** Lo que se le contesta a la persona (Markdown del chat). */
  texto: string;
  /** Es o puede ser una falla real: se avisa a quien administra la plataforma. */
  avisar: boolean;
  /** Una línea para la bandeja. */
  resumen: string;
};

/** Varias personas con error del servidor en la misma parte: ya no es de un teléfono. */
const ERRORES_PARA_FALLA_GENERAL = 3;
const PERSONAS_PARA_FALLA_GENERAL = 2;
/** Otras personas reportando lo mismo sin rastro: se avisa aunque el servidor no muestre error. */
const REPORTES_PARA_AVISAR = 2;
const MINUTOS_DE_DIFERENCIA = 20;

const DIA = ['hoy', 'ayer', 'antier'] as const;

/** «tu entrada», «tus evidencias»… lo que la persona dice que hizo. */
function cosa(r: ReporteDetectado): { tu: string; ninguna: string; registrar: string } {
  switch (r.tema) {
    case 'asistencia':
      if (r.marca === 'salida') return { tu: 'tu salida', ninguna: 'ninguna salida tuya', registrar: 'regístrala ahora' };
      if (r.marca === 'entrada') return { tu: 'tu entrada', ninguna: 'ninguna entrada tuya', registrar: 'regístrala ahora' };
      return { tu: 'tu asistencia', ninguna: 'ninguna entrada ni salida tuya', registrar: 'regístrala ahora' };
    case 'evidencia':
      return { tu: 'tu evidencia', ninguna: 'ninguna evidencia tuya', registrar: 'súbela de nuevo desde la actividad' };
    case 'actividad':
      return { tu: 'tu movimiento en la actividad', ninguna: 'ningún movimiento tuyo en actividades', registrar: 'hazlo de nuevo desde la actividad' };
    case 'viaticos':
      return { tu: 'tu solicitud de viáticos o gasto', ninguna: 'ninguna solicitud de viáticos ni gasto tuyo', registrar: 'captúrala de nuevo' };
    case 'cotizacion':
      return { tu: 'tu cotización', ninguna: 'ningún guardado tuyo en cotizaciones', registrar: 'guárdala de nuevo' };
    default:
      return { tu: 'lo que hiciste', ninguna: 'ningún movimiento tuyo', registrar: 'inténtalo de nuevo' };
  }
}

const PARTE: Record<TemaSoporte, string> = {
  asistencia: 'asistencia',
  evidencia: 'evidencias',
  actividad: 'actividades',
  viaticos: 'viáticos y gastos',
  cotizacion: 'cotizaciones',
  app: 'la plataforma',
  otro: 'la plataforma',
};

const esErrorDelServidor = (i: Intento) => !i.ok && (i.httpStatus ?? 0) >= 500;
const esRechazo = (i: Intento) => !i.ok && (i.httpStatus ?? 0) >= 400 && (i.httpStatus ?? 0) < 500;

const REPORTADO = 'Ya quedó reportado a quien administra la plataforma, con la hora y el detalle.';

/**
 * @param hora cómo se escribe una hora para la persona («08:57»), en la zona de la empresa.
 * @param minutoDelDia minutos del día de un instante en esa misma zona (para comparar con la hora que dijo).
 */
export function dictaminar(
  reporte: ReporteDetectado,
  rastro: Rastro,
  hora: (d: Date) => string,
  minutoDelDia: (d: Date) => number = (d) => d.getHours() * 60 + d.getMinutes(),
): Dictamen {
  const dia = DIA[reporte.diasAtras];
  const c = cosa(reporte);
  const parte = PARTE[reporte.tema];
  const fallos = rastro.intentos.filter(esErrorDelServidor);
  const listaRegistros = rastro.registros.map((r) => `• ${hora(r.at)} · ${r.texto}${r.nota ? ` ${r.nota}` : ''}`).join('\n');
  const liga = rastro.registros.find((r) => r.liga)?.liga;
  const pieLiga = liga ? `\n[Abrir ${parte === 'la plataforma' ? 'el registro' : parte}](${liga})` : '';

  // 1. El servidor recibió su intento y falló por su cuenta: es falla real.
  if (fallos.length) {
    const cuando = hora(fallos[0].at);
    const quedo = rastro.registros.length
      ? `\n\nTu siguiente intento sí quedó:\n${listaRegistros}${pieLiga}`
      : `\n\nMientras se corrige, ${c.registrar}. Si vuelve a fallar, no lo repitas más de dos veces y avísale a tu jefe para que no te afecte.`;
    return {
      veredicto: 'falla-servidor',
      avisar: true,
      resumen: `El servidor falló (${fallos[0].httpStatus}) en ${fallos[0].ruta} a las ${cuando}${fallos.length > 1 ? `, ${fallos.length} veces` : ''}.`,
      texto: `Tienes razón: la plataforma falló. ${dia === 'hoy' ? 'Hoy' : dia === 'ayer' ? 'Ayer' : 'Antier'} a las ${cuando} el servidor recibió ${c.tu} y respondió con un error suyo, no tuyo. ${REPORTADO}${quedo}`,
    };
  }

  // 2. Sí quedó guardado: se enseña y se dice por qué pudo no verse.
  if (rastro.registros.length) {
    const primero = rastro.registros[0];
    const otraHora =
      reporte.minutoDicho != null && Math.abs(minutoDelDia(primero.at) - reporte.minutoDicho) > MINUTOS_DE_DIFERENCIA
        ? ` Quedó a las ${hora(primero.at)}, no a las ${aHora(reporte.minutoDicho)}: la hora es la del momento en que llegó al servidor.`
        : '';
    const avisar = rastro.otrosReportes >= REPORTES_PARA_AVISAR;
    return {
      veredicto: 'registrado',
      avisar,
      resumen: `Sí está registrado (${rastro.registros.length}). La persona dice que no lo ve${avisar ? `; otras ${rastro.otrosReportes} personas reportaron lo mismo` : ''}.`,
      texto: `Sí quedó. Revisé los registros de la plataforma y ${dia} está guardado:\n${listaRegistros}${otraHora}\n\nSi en tu pantalla no aparece, actualiza la página o cierra y abre la app.${
        avisar ? ` Otras ${rastro.otrosReportes} personas dijeron lo mismo, así que lo dejé reportado para que revisen por qué no se ve.` : ' Si después de eso sigue sin verse, dímelo y lo reporto.'
      }${pieLiga}`,
    };
  }

  // 3. El servidor lo recibió y lo rechazó por una regla: no es falla, se explica la regla.
  const rechazos = rastro.intentos.filter(esRechazo);
  if (rechazos.length || rastro.rechazos.length) {
    const ultimo = rechazos[rechazos.length - 1];
    const propio = rastro.rechazos[rastro.rechazos.length - 1];
    const cuando = hora((ultimo ?? propio).at);
    const motivo = ultimo?.mensaje?.trim() || propio?.detalle?.trim() || null;
    const veces = rechazos.length + (ultimo ? 0 : rastro.rechazos.length);
    return {
      veredicto: 'rechazado',
      avisar: false,
      resumen: `El servidor lo rechazó por regla${ultimo?.codigo ? ` (${ultimo.codigo})` : propio ? ` (${propio.motivo})` : ''} a las ${cuando}${veces > 1 ? `, ${veces} veces` : ''}.`,
      texto: `Revisé los registros de la plataforma: ${dia} a las ${cuando} el servidor sí recibió ${c.tu} y no lo aceptó${
        motivo ? `. El motivo que te mostró fue: «${motivo}»` : ' porque no cumplía una regla'
      }${veces > 1 ? ` (pasó ${veces} veces)` : ''}.\n\nNo es una falla de la plataforma: es una regla que protege el registro. Corrige eso y ${c.registrar}. Si crees que la regla se aplicó mal en tu caso, dime qué pasó exactamente y lo reporto.`,
    };
  }

  // 4. No hay rastro suyo, pero esa parte falló hoy con varias personas: muy probablemente le tocó.
  if (rastro.general.errores >= ERRORES_PARA_FALLA_GENERAL && rastro.general.personas >= PERSONAS_PARA_FALLA_GENERAL) {
    return {
      veredicto: 'falla-servidor',
      avisar: true,
      resumen: `Sin rastro de la persona, pero ${parte} tuvo ${rastro.general.errores} errores del servidor con ${rastro.general.personas} personas ese día.`,
      texto: `No encontré ${c.tu} en los registros, pero ${dia} ${parte === 'la plataforma' ? 'la plataforma' : `la parte de ${parte}`} sí tuvo errores del servidor con ${rastro.general.personas} personas, así que es muy probable que te haya tocado. ${REPORTADO}\n\nMientras se corrige, ${c.registrar} y avísale a tu jefe para que no te afecte.`,
    };
  }

  // 5. Nada llegó al servidor: se dice lo que muestran los registros y se pide el dato.
  const avisar = rastro.otrosReportes >= REPORTES_PARA_AVISAR;
  const nada =
    reporte.tema === 'app' || reporte.tema === 'otro'
      ? `${dia} al servidor no llegó ningún intento tuyo que haya fallado`
      : `${dia} no hay ${c.ninguna}, y al servidor tampoco llegó ningún intento`;
  const varios = avisar
    ? `\n\nOtras ${rastro.otrosReportes} personas reportaron lo mismo en las últimas horas, así que lo dejé reportado para que lo revisen.`
    : '';
  return {
    veredicto: 'sin-rastro',
    avisar,
    resumen: `Sin registro ni intento en el servidor${avisar ? `; otras ${rastro.otrosReportes} personas reportaron lo mismo` : ''}.`,
    texto: `Revisé los registros de la plataforma: ${nada}. Todo lo que registras queda guardado con su hora, así que si no aparece es porque no llegó.\n\nPuede pasar cuando la app se queda sin señal o se cierra antes de enviar. Ábrela con datos o WiFi y revisa si sigue pendiente de enviarse. Si sí lo hiciste, dime a qué hora y desde qué teléfono y lo dejo reportado con ese dato. Si no, ${c.registrar}${
      reporte.tema === 'asistencia' ? ' o pide a tu jefe la corrección de asistencia' : ''
    }.${varios}`,
  };
}

/** 530 → «8:50». */
export function aHora(minuto: number): string {
  return `${Math.floor(minuto / 60)}:${String(minuto % 60).padStart(2, '0')}`;
}
