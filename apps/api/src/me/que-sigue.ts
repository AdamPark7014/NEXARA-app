/**
 * «¿Qué sigue?» (Velocidad Core, Ola 6). Adam: «que si no están haciendo nada, los freguen, les den
 * sugerencias de actividades dependiendo su estatus». Sin IA: primero lo que ya es suyo, luego lo que el
 * sistema sabe de su área, y al final una lista fija.
 *
 * Puro, con pruebas. Las consultas están en `que-sigue.service.ts`.
 */
import { esDeObra } from './direccion.js';

/** Con `false`, el aviso de «sin actividad» sigue diciendo lo de siempre. */
export const QUE_SIGUE_EN_AVISOS = true;

export const MAX_SUGERENCIAS = 5;
/** Minutos con los que nacen las actividades que salen de un dato del sistema. */
export const MINUTOS_SEGUIR_COTIZACION = 30;
export const MINUTOS_LLAMAR_CONTACTO = 20;
/** Cuántos días atrás cuenta «tu última actividad» para sugerir seguir con ella. */
export const DIAS_PARA_SEGUIR = 5;
/** Desde cuántos minutos una actividad es un trabajo largo que se puede seguir otro día. */
export const MINUTOS_TRABAJO_LARGO = 120;

export type AreaDeTrabajo = 'comercial' | 'contabilidad' | 'soporte' | 'instalacion' | 'encargado' | 'oficina';

/** A qué área le toca qué. Dirección no: no le llega el aviso ni le aplica esta lista. */
export function areaDeTrabajo(p: { roleKey?: string | null; puesto?: string | null }): AreaDeTrabajo | null {
  const puesto = String(p.puesto ?? '');
  switch (p.roleKey) {
    case 'administrativo':
      if (/conta[db]|finanz/i.test(puesto)) return 'contabilidad';
      if (/auxiliar/i.test(puesto)) return 'oficina';
      return 'comercial';
    case 'vendedor':
    case 'coord_ventas':
      return 'comercial';
    case 'contabilidad':
      return 'contabilidad';
    case 'ing_soporte':
      return 'soporte';
    case 'ing_campo':
      return 'instalacion';
    case 'coord_operaciones':
    case 'enc_soporte':
    case 'arquitecto':
      return 'encargado';
    case 'coord_admin':
    case 'rh':
    case 'disenador':
    case 'lider_diseno':
      return 'oficina';
    default:
      return null;
  }
}

type Fija = { clave: string; titulo: string; minutos: number };

const ESCRITORIO: Fija = { clave: 'escritorio', titulo: 'Limpiar y ordenar el escritorio', minutos: 15 };
const CURSO: Fija = { clave: 'curso', titulo: 'Avanzar mi curso', minutos: 60 };

/** La lista que Adam corrige: lo que se puede hacer cuando no hay nada más. */
export const LISTA_FIJA: Record<AreaDeTrabajo, Fija[]> = {
  comercial: [
    { clave: 'prospectos', titulo: 'Buscar 5 prospectos nuevos', minutos: 60 },
    { clave: 'clientes', titulo: 'Llamar a clientes sin contacto en 60 días', minutos: 60 },
    ESCRITORIO,
  ],
  contabilidad: [
    { clave: 'comprobantes', titulo: 'Archivar comprobantes del mes', minutos: 60 },
    { clave: 'gastos', titulo: 'Revisar gastos sin comprobante', minutos: 45 },
    ESCRITORIO,
  ],
  soporte: [
    CURSO,
    { clave: 'documentar', titulo: 'Documentar el último servicio', minutos: 30 },
    { clave: 'equipo', titulo: 'Ordenar el equipo de soporte', minutos: 20 },
  ],
  instalacion: [
    { clave: 'camioneta', titulo: 'Limpiar y ordenar la camioneta', minutos: 30 },
    { clave: 'material', titulo: 'Inventariar el material que traigo', minutos: 30 },
    { clave: 'herramienta', titulo: 'Preparar la herramienta de mañana', minutos: 20 },
  ],
  encargado: [{ clave: 'tiempos', titulo: 'Revisar los tiempos de la semana de mi equipo', minutos: 30 }, CURSO],
  oficina: [{ clave: 'archivo', titulo: 'Ordenar y archivar papeles', minutos: 30 }, ESCRITORIO],
};

export type TipoSugerencia = 'abierta' | 'viatico' | 'vehiculo' | 'pendiente' | 'cotizacion' | 'contacto' | 'revisar' | 'obra' | 'banco' | 'seguir' | 'fija' | 'puesto';

export type Sugerencia = {
  /** Con ella «Empezar» vuelve a buscar la sugerencia: el navegador no decide qué se crea. */
  clave: string;
  tipo: TipoSugerencia;
  titulo: string;
  detalle: string | null;
  accion: 'abrir' | 'empezar';
  href: string | null;
  aviso: { title: string; message: string };
};

/** Lo que crea «Empezar». Sin `minutos`, el tiempo sale del título, como en cualquier actividad propia. */
export type PlanDeActividad = {
  titulo: string;
  indicaciones?: string;
  minutos?: number;
  copiaDe?: number;
  pendienteId?: number;
  contactoId?: number;
};

export type DatosQueSigue = {
  area: AreaDeTrabajo;
  abiertas: Array<{ id: number; anNumber: string | null; titulo: string | null; empezada?: boolean }>;
  /** Viáticos ya depositados a los que les faltan tickets, del más reciente al más viejo. */
  viaticosPorComprobar?: Array<{ id: number; motivo: string | null }>;
  /** El vehículo que ya le aprobaron y está por recoger. */
  /** `debiaSalir`: la hora («06:40» o «30 dic, 06:40») si ya pasó y nadie ha registrado la salida. */
  vehiculoPorRecoger?: { id: number; unidad: string; debiaSalir?: string | null } | null;
  pendientes: Array<{ id: number; texto: string }>;
  cotizaciones: Array<{ id: number; folio: string; cliente: string | null; proyecto: string | null; validUntil: Date; total: number }>;
  contactos: Array<{
    id: number;
    nombre: string;
    email: string | null;
    phone: string | null;
    notas: string | null;
    createdAt: Date;
    /** Ya está a tu nombre (de campaña, por ejemplo). Sin esto: pidió contacto por la página y no es de nadie. */
    esTuyo?: boolean;
  }>;
  porRevisar: number;
  /** `false`: nadie le reporta, y no se le pide revisar a su equipo. */
  tieneEquipo?: boolean;
  obraSinLigar: number;
  bancoSinConciliar: number;
  ultima: { id: number; titulo: string | null; coreKind?: string | null; ticketTypeCustom?: string | null; tiempoEstandarMin?: number | null } | null;
  /** Títulos normalizados de lo que ya creó hoy y en los últimos 7 días, para no repetirle lo mismo. */
  hechasHoy: Set<string>;
  hechasSemana: Set<string>;
  ahora: Date;
};

export function normalizarTitulo(titulo: string | null | undefined): string {
  return String(titulo ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** `validUntil` es un día guardado a medianoche UTC: no se pasa por la zona de México. */
function diaMes(fecha: Date): string {
  const [, m, d] = fecha.toISOString().slice(0, 10).split('-');
  return `${d}-${m}`;
}

export function dinero(n: number): string {
  return `$${Math.round(n).toLocaleString('es-MX')}`;
}

function duracion(minutos: number): string {
  if (minutos < 60) return `${minutos} minutos`;
  return minutos === 60 ? '1 hora' : `${Math.round((minutos / 60) * 10) / 10} horas`;
}

const nombreDeCotizacion = (c: DatosQueSigue['cotizaciones'][number]) => c.cliente?.trim() || c.proyecto?.trim() || c.folio;
const tituloDeCotizacion = (c: DatosQueSigue['cotizaciones'][number]) => `Seguir cotización de ${nombreDeCotizacion(c)}`;
const tituloDeContacto = (c: DatosQueSigue['contactos'][number]) =>
  !c.phone && c.email ? `Escribirle a ${c.nombre}` : `Llamar a ${c.nombre}`;

function porQueContacto(c: DatosQueSigue['contactos'][number]) {
  return c.esTuyo
    ? 'Está a tu nombre y nadie le ha hablado'
    : `Pidió contacto por la página el ${diaMes(c.createdAt)} y nadie le ha respondido`;
}
const tituloDeUltima = (u: NonNullable<DatosQueSigue['ultima']>) => String(u.titulo ?? '').trim();

function cotizacionesVigentes(d: DatosQueSigue) {
  return d.cotizaciones.filter((c) => !d.hechasSemana.has(normalizarTitulo(tituloDeCotizacion(c))));
}

function contactosLibres(d: DatosQueSigue) {
  return d.contactos.filter((c) => !d.hechasSemana.has(normalizarTitulo(tituloDeContacto(c))));
}

function ultimaParaSeguir(d: DatosQueSigue) {
  const u = d.ultima;
  if (!u || !tituloDeUltima(u)) return null;
  if (d.hechasHoy.has(normalizarTitulo(u.titulo))) return null;
  return esDeObra({ coreKind: u.coreKind, ticketTypeCustom: u.ticketTypeCustom, titulo: u.titulo }) || (u.tiempoEstandarMin ?? 0) >= MINUTOS_TRABAJO_LARGO ? u : null;
}

/** En orden: lo abierto, lo que debe (vehículo por recoger, viáticos por comprobar), sus pendientes, lo que sabe el sistema, seguir con lo último y, sin nada abierto, la lista fija. */
export function armarSugerencias(d: DatosQueSigue): { sugerencias: Sugerencia[]; resumen: string | null } {
  const lista: Sugerencia[] = [];

  for (const a of d.abiertas.slice(0, 2)) {
    const nombre = a.anNumber ? `${a.anNumber}` : 'tu actividad';
    lista.push({
      clave: `abierta:${a.id}`,
      tipo: 'abierta',
      titulo: a.empezada ? `Retomar ${nombre}` : `Empezar ${nombre}`,
      detalle: a.titulo ?? null,
      accion: 'abrir',
      href: `/erp/actividades/${a.id}`,
      // El nombre va primero y solo: con «Empieza:» delante el teléfono lo cortaba y quedaba «Empieza:… AN-0005. Sigue abierta».
      aviso: { title: a.titulo ?? (a.empezada ? `Retoma ${nombre}` : `Empieza ${nombre}`), message: `${a.empezada ? 'La dejaste a medias: retómala.' : 'Sigue sin empezar.'}${a.titulo && a.anNumber ? ` ${a.anNumber}.` : ''}` },
    });
  }

  if (d.vehiculoPorRecoger) {
    const { id, unidad, debiaSalir } = d.vehiculoPorRecoger;
    lista.push({
      clave: `vehiculo:${id}`,
      tipo: 'vehiculo',
      titulo: `Recoger ${unidad}`,
      detalle: debiaSalir ? `Debía salir ${debiaSalir}. Registra la salida o avisa que ya no lo ocupas.` : 'Ya te lo aprobaron. Falta registrar la salida.',
      accion: 'abrir',
      href: '/erp/vehiculos',
      aviso: { title: `Recoge ${unidad}`, message: 'Ya te lo aprobaron. Registra la salida con sus fotos.' },
    });
  }

  const [viatico, ...masViaticos] = d.viaticosPorComprobar ?? [];
  if (viatico) {
    const titulo = masViaticos.length ? `Comprobar ${masViaticos.length + 1} viáticos` : 'Comprobar tu viático';
    const motivo = viatico.motivo?.trim();
    lista.push({
      clave: `viatico:${viatico.id}`,
      tipo: 'viatico',
      titulo,
      detalle: !masViaticos.length && motivo ? `${motivo}. Faltan tickets.` : 'Faltan tickets.',
      accion: 'abrir',
      href: '/erp/finance/viatics',
      aviso: { title: titulo, message: 'Ya te lo depositaron. Sube los tickets que faltan.' },
    });
  }

  for (const p of d.pendientes.slice(0, 2)) {
    lista.push({
      clave: `pendiente:${p.id}`,
      tipo: 'pendiente',
      titulo: p.texto,
      detalle: 'De tu lista de pendientes',
      accion: 'empezar',
      href: null,
      aviso: { title: `Tu pendiente: ${p.texto}`, message: 'Toca para arrancarlo.' },
    });
  }

  const [cotizacion] = cotizacionesVigentes(d);
  if (cotizacion) {
    const vence = diaMes(cotizacion.validUntil);
    lista.push({
      clave: `cotizacion:${cotizacion.id}`,
      tipo: 'cotizacion',
      titulo: tituloDeCotizacion(cotizacion),
      detalle: `${dinero(cotizacion.total)} · vence el ${vence} · sin marcar como enviada`,
      accion: 'empezar',
      href: null,
      aviso: {
        title: `${nombreDeCotizacion(cotizacion)} vence el ${vence}`,
        message: `Cotización de ${dinero(cotizacion.total)} sin marcar como enviada. Toca para seguirla.`,
      },
    });
  }

  const [contacto] = contactosLibres(d);
  if (contacto) {
    lista.push({
      clave: `contacto:${contacto.id}`,
      tipo: 'contacto',
      titulo: tituloDeContacto(contacto),
      detalle: porQueContacto(contacto),
      accion: 'empezar',
      href: null,
      aviso: { title: tituloDeContacto(contacto), message: `${porQueContacto(contacto)}.` },
    });
  }

  if (d.porRevisar > 0) {
    const titulo = d.porRevisar === 1 ? '1 evidencia de tu equipo espera' : `${d.porRevisar} evidencias de tu equipo esperan`;
    lista.push({
      clave: 'revisar',
      tipo: 'revisar',
      titulo,
      detalle: 'A las 24 horas pasa a tu jefe.',
      accion: 'abrir',
      href: '/erp/pizarra?vista=revision',
      aviso: { title: titulo, message: 'Revísala hoy: a las 24 horas pasa a tu jefe.' },
    });
  }

  if (d.obraSinLigar > 0) {
    const titulo = d.obraSinLigar === 1 ? 'Ligar 1 actividad de obra a su proyecto' : `Ligar ${d.obraSinLigar} actividades de obra a su proyecto`;
    lista.push({
      clave: 'obra',
      tipo: 'obra',
      titulo,
      detalle: 'Así se ve lo real contra lo calculado en cada proyecto.',
      accion: 'abrir',
      href: '/erp/proyectos/obra',
      aviso: { title: titulo, message: 'Así se ve lo real contra lo calculado en cada proyecto.' },
    });
  }

  if (d.bancoSinConciliar > 0) {
    const titulo = d.bancoSinConciliar === 1 ? '1 movimiento de banco sin conciliar' : `${d.bancoSinConciliar} movimientos de banco sin conciliar`;
    lista.push({
      clave: 'banco',
      tipo: 'banco',
      titulo,
      detalle: 'En Contabilidad.',
      accion: 'abrir',
      href: '/erp/contabilidad',
      aviso: { title: titulo, message: 'Están en Contabilidad.' },
    });
  }

  const ultima = ultimaParaSeguir(d);
  if (ultima) {
    const titulo = tituloDeUltima(ultima);
    lista.push({
      clave: `seguir:${ultima.id}`,
      tipo: 'seguir',
      titulo: `Seguir con ${titulo}`,
      detalle: 'Fue tu última actividad',
      accion: 'empezar',
      href: null,
      aviso: { title: `¿Sigues con ${titulo}?`, message: 'Fue tu última actividad. Toca para arrancarla hoy.' },
    });
  }

  // Limpiar la camioneta no compite con una actividad que ya le espera: la lista es para cuando no trae nada.
  for (const f of d.abiertas.length ? [] : LISTA_FIJA[d.area]) {
    if (d.hechasHoy.has(normalizarTitulo(f.titulo))) continue;
    if (f.clave === 'tiempos' && d.tieneEquipo === false) continue;
    lista.push({
      clave: `fija:${f.clave}`,
      tipo: 'fija',
      titulo: f.titulo,
      detalle: duracion(f.minutos),
      accion: 'empezar',
      href: null,
      aviso: { title: f.titulo, message: `${duracion(f.minutos)}. Toca para arrancarla.` },
    });
  }

  const hasta = new Date(d.ahora.getTime() + 7 * 86_400_000);
  const estaSemana = d.cotizaciones.filter((c) => c.validUntil.getTime() < hasta.getTime());
  const resumen =
    estaSemana.length > 1
      ? `También tienes ${estaSemana.length} cotizaciones que vencen esta semana, por ${dinero(estaSemana.reduce((s, c) => s + c.total, 0))}.`
      : null;

  return { sugerencias: lista.slice(0, MAX_SUGERENCIAS), resumen };
}

/** A quien deposita los viáticos de los demás (coordinación administrativa): lo ya autorizado que espera su dinero. */
export function sugerenciaDeDeposito(porPagar: Array<{ id: number; persona: string | null; monto: number }>): Sugerencia | null {
  const [uno, ...mas] = porPagar;
  if (!uno) return null;
  const titulo = mas.length ? `Depositar ${mas.length + 1} viáticos` : 'Depositar un viático';
  const suman = dinero(porPagar.reduce((s, v) => s + v.monto, 0));
  const detalle = mas.length ? `Ya autorizados · suman ${suman}` : [uno.persona?.trim(), suman].filter(Boolean).join(' · ');
  return {
    clave: `depositar:${uno.id}`,
    // El mismo tipo que «Comprobar tu viático»: las apps instaladas ya saben que es trabajo suyo y abren Viáticos.
    tipo: 'viatico',
    titulo,
    detalle,
    accion: 'abrir',
    href: '/erp/finance/viatics',
    aviso: { title: titulo, message: `${detalle}. Ya están autorizados.` },
  };
}

/** Igual que en las apps: quince minutos de gracia antes de decir que una salida va tarde. */
const GRACIA_SALIDA_MS = 15 * 60_000;

/** «06:40» si era hoy, «30 dic, 06:40» si fue otro día. `null` si todavía está a tiempo. */
export function debiaSalir(inicio: Date | null | undefined, ahora: Date): string | null {
  if (!inicio || inicio.getTime() + GRACIA_SALIDA_MS >= ahora.getTime()) return null;
  const zona = { timeZone: 'America/Mexico_City' } as const;
  const hora = inicio.toLocaleTimeString('es-MX', { ...zona, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const dia = (f: Date) => f.toLocaleDateString('es-MX', { ...zona, day: 'numeric', month: 'short' });
  return dia(inicio) === dia(ahora) ? hora : `${dia(inicio)}, ${hora}`;
}

/** Lo que espera a quien lleva vehículos y viáticos (coordinación administrativa): lo que sale, lo que no ha vuelto y lo que falta comprobar. */
export function sugerenciasDeCoordinacion(d: { salen: number; sinSalir?: number; fuera: number; tarde: number; cual?: string | null; sinComprobar: Array<{ persona: string | null; falta: number }> }): Sugerencia[] {
  const lista: Sugerencia[] = [];
  if (d.salen + d.fuera > 0) {
    const titulo = d.tarde > 0
      ? d.tarde === 1 ? '1 vehículo no ha regresado' : `${d.tarde} vehículos no han regresado`
      : d.sinSalir
        ? d.sinSalir === 1 ? '1 vehículo no ha salido' : `${d.sinSalir} vehículos no han salido`
      : d.salen > 0
        ? d.salen === 1 ? '1 vehículo por entregar hoy' : `${d.salen} vehículos por entregar hoy`
        : d.fuera === 1 ? '1 vehículo anda fuera' : `${d.fuera} vehículos andan fuera`;
    const enTiempo = d.fuera - d.tarde;
    // Cuál y quién lo trae: sin eso había que abrir Vehículos solo para saber a quién buscar.
    const detalle = [
      d.cual,
      (d.tarde > 0 || !!d.sinSalir) && 'Ya pasó su hora',
      d.tarde > 0 && d.salen > 0 && `${d.salen} por entregar hoy`,
      d.tarde === 0 && !!d.sinSalir && d.salen > d.sinSalir && `${d.salen - d.sinSalir} por entregar hoy`,
      enTiempo > 0 && (d.tarde > 0 || d.salen > 0) && (enTiempo === 1 ? '1 anda fuera' : `${enTiempo} andan fuera`),
    ].filter(Boolean).join(' · ') || null;
    lista.push({ clave: 'puesto:vehiculos', tipo: 'vehiculo', titulo, detalle, accion: 'abrir', href: '/erp/vehiculos', aviso: { title: titulo, message: detalle ?? 'Míralo en Vehículos.' } });
  }
  if (d.sinComprobar.length > 0) {
    // Con nombre: «1 viático por comprobar» se leía como propio y es de otra persona.
    const nombres = [...new Set(d.sinComprobar.map((v) => v.persona?.trim()).filter(Boolean))] as string[];
    const falta = dinero(d.sinComprobar.reduce((s, v) => s + v.falta, 0));
    const titulo = nombres.length === 1 ? `${nombres[0]} debe tickets` : d.sinComprobar.length === 1 ? 'Un viático sin tickets' : `${d.sinComprobar.length} viáticos sin tickets`;
    const detalle = nombres.length > 1
      ? `${nombres.slice(0, 2).join(nombres.length === 2 ? ' y ' : ', ')}${nombres.length > 2 ? ` y ${nombres.length - 2} más` : ''} · faltan ${falta}`
      : `Ya se depositó · faltan ${falta}`;
    lista.push({ clave: 'puesto:comprobar', tipo: 'viatico', titulo, detalle, accion: 'abrir', href: '/erp/finance/viatics', aviso: { title: titulo, message: detalle } });
  }
  return lista;
}

/** A quien opera el almacén: lo ya aprobado que nadie ha entregado. Su Inicio decía «Sin actividades» con gente esperando. */
export function sugerenciasDeAlmacen(d: { herramientas: Array<{ nombre: string | null; persona: string | null }>; material: Array<{ persona: string | null }> }): Sugerencia[] {
  const quienes = (filas: Array<{ persona: string | null }>) => {
    const nombres = [...new Set(filas.map((f) => f.persona?.trim()).filter(Boolean))] as string[];
    return nombres.length > 2 ? `${nombres.slice(0, 2).join(', ')} y ${nombres.length - 2} más` : nombres.join(' y ');
  };
  const lista: Sugerencia[] = [];
  const agrega = (clave: string, titulo: string, detalle: string, href: string) =>
    lista.push({ clave, tipo: 'puesto', titulo, detalle: detalle || null, accion: 'abrir', href, aviso: { title: titulo, message: detalle || 'Ya está aprobado: falta entregarlo.' } });
  const h = d.herramientas;
  if (h.length) {
    agrega('puesto:herramienta', h.length === 1 ? '1 herramienta por entregar' : `${h.length} herramientas por entregar`,
      [h.length === 1 ? h[0]!.nombre?.trim() : null, quienes(h)].filter(Boolean).join(' · '), '/erp/almacen/herramientas');
  }
  const m = d.material;
  if (m.length) agrega('puesto:material', m.length === 1 ? '1 pedido de material por entregar' : `${m.length} pedidos de material por entregar`, [quienes(m), 'ya está apartado'].filter(Boolean).join(' · '), '/erp/almacen');
  return lista;
}

/** «le falta RFC, CP fiscal y 4 datos más»: el nombre corto, sin repetir si falta del cliente y de la empresa. */
function queLeFalta(datos: string[]): string {
  const cortos = [...new Set(datos.map((d) => d.split(' (')[0]!.replace(/ del (receptor|emisor)$/, '')))];
  const mas = cortos.length - 2;
  if (mas > 0) return `le falta ${cortos.slice(0, 2).join(', ')} y ${mas} ${mas === 1 ? 'dato' : 'datos'} más`;
  return `le falta ${cortos.join(' y ')}`;
}

/** A la contadora: las facturas hechas que nadie ha timbrado. `faltantes`: cuántos datos le faltan a cada una para poder timbrarse; `datos`: cuáles, cuando es una sola. */
export function sugerenciaDeTimbrar(faltantes: number[], datos: string[] = []): Sugerencia | null {
  const cuantas = faltantes.length;
  if (cuantas <= 0) return null;
  const titulo = cuantas === 1 ? '1 factura por timbrar' : `${cuantas} facturas por timbrar`;
  const incompletas = faltantes.filter((n) => n > 0);
  // «Está hecha» de una a la que le faltaban seis datos mandaba a timbrar algo que el SAT rechaza.
  const detalle = incompletas.length === 0
    ? `${cuantas === 1 ? 'Está completa y no tiene' : 'Están completas y no tienen'} folio fiscal.`
    : cuantas === 1
      ? datos.length
        ? `Antes hay que completarla: ${queLeFalta(datos)}.`
        : 'Antes hay que completarla: le faltan datos para timbrarla.'
      : incompletas.length === cuantas
        ? 'Antes hay que completarlas: a todas les faltan datos.'
        : `A ${incompletas.length} ${incompletas.length === 1 ? 'le faltan' : 'les faltan'} datos.`;
  return { clave: 'puesto:timbrar', tipo: 'puesto', titulo, detalle, accion: 'abrir', href: '/erp/invoicing', aviso: { title: titulo, message: 'Míralas en Facturación.' } };
}

/** Desde qué hora de México se recuerda el plan de mañana. Hasta cuál se espera es un parámetro (`avisos.plan_hora`), el mismo que dice Supervisión. */
export const HORA_RECORDAR_PLAN = 12;

/** A quien manda su plan: el del siguiente día hábil, si no lo ha mandado. Por la mañana y en fin de semana no estorba. */
export function sugerenciaDePlan(dia: string, reloj: { hour: number; minute: number; weekday: number }, limite: string): Sugerencia | null {
  if ([0, 6].includes(reloj.weekday) || reloj.hour < HORA_RECORDAR_PLAN) return null;
  const titulo = `Manda tu plan para el ${dia}`;
  const [h, m] = limite.split(':').map(Number);
  const aTiempo = reloj.hour * 60 + reloj.minute < h * 60 + (m || 0);
  const detalle = aTiempo ? `Antes de las ${limite}` : `Era para antes de las ${limite}: mándalo ya`;
  return { clave: 'puesto:plan', tipo: 'puesto', titulo, detalle, accion: 'abrir', href: '/erp/supervision', aviso: { title: titulo, message: detalle } };
}

/** A la contadora: los tickets que ya le aprobaron y le toca facturar, con el que se vence primero. */
export function sugerenciaDeTickets(tickets: Array<{ monto: number; limite: Date | null }>, hoy: string): Sugerencia | null {
  if (!tickets.length) return null;
  const titulo = tickets.length === 1 ? '1 ticket por facturar' : `${tickets.length} tickets por facturar`;
  const primero = tickets.map((t) => t.limite).filter((l): l is Date => l !== null).sort((a, b) => a.getTime() - b.getTime())[0];
  const dia = primero?.toISOString().slice(0, 10);
  // El límite es de un ticket; con varios no se dice «vence» como si fueran todos.
  const vence = tickets.length === 1 ? 'vence' : 'el primero vence';
  const plazo = !primero || !dia ? null : dia < hoy ? (tickets.length === 1 ? 'ya venció su plazo' : 'hay plazos vencidos') : dia === hoy ? `${vence} hoy` : `${vence} el ${diaMes(primero)}`;
  const detalle = [dinero(tickets.reduce((s, t) => s + t.monto, 0)), plazo].filter(Boolean).join(' · ');
  return { clave: 'puesto:tickets', tipo: 'puesto', titulo, detalle, accion: 'abrir', href: '/erp/finance/viatics', aviso: { title: titulo, message: detalle } };
}

/** A la contadora: lo facturado cuyo plazo ya pasó y sigue sin cobrarse. La suma solo sale en pesos: no se mezclan monedas. */
export function sugerenciaDeCobrar(vencidas: Array<{ cliente: string | null; falta: number; moneda: string }>): Sugerencia | null {
  const debe = vencidas.filter((f) => f.falta > 0);
  if (!debe.length) return null;
  const titulo = debe.length === 1 ? '1 factura vencida sin cobrar' : `${debe.length} facturas vencidas sin cobrar`;
  const enPesos = debe.every((f) => f.moneda === 'MXN');
  const clientes = [...new Set(debe.map((f) => f.cliente?.trim()).filter(Boolean))];
  const detalle = [
    clientes.length === 1 ? clientes[0] : clientes.length > 1 ? `${clientes.length} clientes` : null,
    enPesos && `faltan ${dinero(debe.reduce((s, f) => s + f.falta, 0))}`,
  ].filter(Boolean).join(' · ') || null;
  return { clave: 'puesto:cobrar', tipo: 'puesto', titulo, detalle, accion: 'abrir', href: '/erp/invoicing', aviso: { title: titulo, message: detalle ?? 'Míralas en Facturación.' } };
}

/** Lo que va a crear «Empezar» con esta clave. Sale de los datos del servidor, nunca del navegador. */
export function planDeSugerencia(clave: string, d: DatosQueSigue): PlanDeActividad | null {
  const [tipo, resto] = clave.split(':');
  const id = Number(resto);
  if (tipo === 'pendiente') {
    const p = d.pendientes.find((x) => x.id === id);
    return p ? { titulo: p.texto, pendienteId: p.id } : null;
  }
  if (tipo === 'cotizacion') {
    const c = cotizacionesVigentes(d).find((x) => x.id === id);
    if (!c) return null;
    return {
      titulo: tituloDeCotizacion(c),
      indicaciones: `Cotización ${c.folio}. Si ya salió al cliente, márcala como enviada; si no, dale seguimiento.`,
      minutos: MINUTOS_SEGUIR_COTIZACION,
    };
  }
  if (tipo === 'contacto') {
    const c = contactosLibres(d).find((x) => x.id === id);
    if (!c) return null;
    const datos = [c.phone && `Teléfono: ${c.phone}`, c.email && `Correo: ${c.email}`, c.notas?.trim()].filter(Boolean).join('\n');
    return { titulo: tituloDeContacto(c), indicaciones: datos || undefined, minutos: MINUTOS_LLAMAR_CONTACTO, contactoId: c.id };
  }
  if (tipo === 'seguir') {
    const u = ultimaParaSeguir(d);
    return u && u.id === id ? { titulo: tituloDeUltima(u), copiaDe: u.id } : null;
  }
  if (tipo === 'fija') {
    const f = LISTA_FIJA[d.area].find((x) => x.clave === resto);
    return f && !d.hechasHoy.has(normalizarTitulo(f.titulo)) ? { titulo: f.titulo, minutos: f.minutos } : null;
  }
  return null;
}

/** Cada aviso del día sugiere algo distinto; se da la vuelta si hay más avisos que sugerencias. */
export function sugerenciaParaAviso(sugerencias: Sugerencia[], enviadosHoy: number): Sugerencia | null {
  return sugerencias.length ? sugerencias[enviadosHoy % sugerencias.length] : null;
}

export const MAX_PENDIENTES_ABIERTOS = 50;
export const LARGO_PENDIENTE = 200;

/** Vacío o demasiado largo no se guarda: con este texto puede nacer una actividad. */
export function limpiarPendiente(texto: unknown): string | null {
  const limpio = String(texto ?? '').replace(/\s+/g, ' ').trim();
  return limpio && limpio.length <= LARGO_PENDIENTE ? limpio : null;
}
