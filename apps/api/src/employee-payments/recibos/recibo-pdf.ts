/**
 * PDF del recibo de nómina de NEXARA (docs/RECIBOS-NOMINA.md). Una sola hoja carta: membrete, partes, detalle del
 * pago, total con letra, pagos realizados, firmas (CEO al emitir; la persona al firmar de conformidad) y constancia
 * de la firma electrónica (fecha y hora, IP, equipo y huella del recibo emitido).
 */
import PDFDocument from 'pdfkit';
import { fuente, loadNexaraLogo, loadPdfAsset, pdfMoney } from '../../common/pdf/nexara-pdf-theme.js';
import { FORMA_PAGO, fechaHoraMx, huellaCorta, periodoLargo, textoConformidad, tipoDePago, tituloPeriodo, type DatosRecibo } from './recibo-reglas.js';

export type ReciboPdfEntrada = {
  folio: string;
  estado: 'PENDIENTE_FIRMA' | 'FIRMADO' | 'ANULADO' | string;
  total: number;
  datos: DatosRecibo;
  emitidoAt: Date;
  /** Firma del CEO (PNG). Sin ella, línea en blanco con su nombre. */
  firmaEmisor?: Buffer | null;
  /** Firma de la persona (PNG), cuando ya firmó. */
  firmaEmpleado?: Buffer | null;
  firmadoAt?: Date | null;
  firmadoIp?: string | null;
  firmadoEquipo?: string | null;
  /** Huella del PDF emitido; solo se imprime en la versión firmada. */
  huellaEmitido?: string | null;
  anuladoAt?: Date | null;
  motivoAnulacion?: string | null;
};

const C = {
  tinta: '#0B1F3A',
  texto: '#1F2A37',
  tenue: '#5B6B7A',
  linea: '#D9E2EC',
  fondo: '#F5F7FB',
  acento: '#0B7285',
  acentoSuave: '#E6F4F1',
  ambar: '#B7791F',
  ambarSuave: '#FDF3E1',
  verde: '#2F855A',
  verdeSuave: '#E8F5EE',
  rojo: '#C53030',
  blanco: '#FFFFFF',
};

const dia = (iso: string) => {
  const [a, m, d] = iso.split('-');
  return `${d}/${m}/${a}`;
};

/** Firma del CEO del asset de cotizaciones (la misma que va en las propuestas). */
export function firmaCeo(): Buffer | null {
  return loadPdfAsset('cotizacion-nexara/firma_christian.png');
}

export function generarReciboPdf(e: ReciboPdfEntrada): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'LETTER',
      margin: 44,
      info: {
        Title: `Recibo de nómina ${e.folio}`,
        Author: e.datos.empresa.nombre,
        Subject: `Pago de nómina de ${e.datos.nombre}`,
        Creator: 'NEXARA Core',
      },
    });
    const partes: Buffer[] = [];
    doc.on('data', (c: Buffer) => partes.push(c));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);
    try {
      pintar(doc, e);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

function pintar(doc: PDFKit.PDFDocument, e: ReciboPdfEntrada) {
  const d = e.datos;
  const M = doc.page.margins.left;
  const W = doc.page.width - M * 2;
  const derecha = M + W;

  // ── Membrete ─────────────────────────────────────────────────────────────
  doc.rect(0, 0, doc.page.width, 5).fill(C.acento);
  const logo = loadPdfAsset('cotizacion-nexara/logo_membrete.png') ?? loadNexaraLogo();
  let yLogo = 30;
  if (logo) {
    try {
      doc.image(logo, M, yLogo, { fit: [150, 46] });
    } catch {
      doc.font(fuente(doc, 'tituloFuerte')).fontSize(22).fillColor(C.tinta).text('NEXARA', M, yLogo + 8);
    }
  } else {
    doc.font(fuente(doc, 'tituloFuerte')).fontSize(22).fillColor(C.tinta).text('NEXARA', M, yLogo + 8);
  }
  doc
    .font(fuente(doc, 'texto'))
    .fontSize(8)
    .fillColor(C.tenue)
    .text([d.empresa.nombre, d.empresa.rfc ? `RFC ${d.empresa.rfc}` : null].filter(Boolean).join(' · '), M, yLogo + 50, { width: 300 });
  if (d.empresa.domicilio) doc.text(d.empresa.domicilio, M, doc.y + 1, { width: 300 });

  // Bloque del folio, a la derecha.
  const anchoFolio = 190;
  const xFolio = derecha - anchoFolio;
  doc.font(fuente(doc, 'semi')).fontSize(8).fillColor(C.acento).text('RECIBO DE PAGO DE NÓMINA', xFolio, 32, { width: anchoFolio, align: 'right', characterSpacing: 0.6 });
  doc.font(fuente(doc, 'tituloFuerte')).fontSize(18).fillColor(C.tinta).text(e.folio, xFolio, 44, { width: anchoFolio, align: 'right' });
  doc.font(fuente(doc, 'texto')).fontSize(8.5).fillColor(C.tenue).text(`Emitido el ${fechaHoraMx(e.emitidoAt)}`, xFolio, 68, { width: anchoFolio, align: 'right' });
  pastillaEstado(doc, e.estado, derecha, 84);

  let y = 112;
  doc.moveTo(M, y).lineTo(derecha, y).lineWidth(0.8).strokeColor(C.linea).stroke();
  y += 16;

  // ── Partes ───────────────────────────────────────────────────────────────
  const col = (W - 16) / 2;
  const altoTitulo = doc.font(fuente(doc, 'titulo')).fontSize(12.5).heightOfString(tituloPeriodo(d.semana, d.fin), { width: col - 28 });
  const alto = d.numeroEmpleado || altoTitulo > 20 ? 68 : 60;
  tarjeta(doc, M, y, col, alto);
  tarjeta(doc, M + col + 16, y, col, alto);
  rotulo(doc, 'COLABORADOR', M + 14, y + 12);
  doc.font(fuente(doc, 'titulo')).fontSize(12.5).fillColor(C.tinta).text(d.nombre, M + 14, y + 25, { width: col - 28, height: 16, ellipsis: true });
  doc
    .font(fuente(doc, 'texto'))
    .fontSize(8.5)
    .fillColor(C.tenue)
    .text([d.puesto, d.area].filter(Boolean).join(' · ') || 'Personal de NEXARA', M + 14, y + 44, { width: col - 28, height: 12, ellipsis: true })
    .text(d.numeroEmpleado ? `No. de empleado ${d.numeroEmpleado}` : ' ', M + 14, y + 57, { width: col - 28 });

  const x2 = M + col + 16;
  rotulo(doc, 'PERIODO PAGADO', x2 + 14, y + 12);
  doc.font(fuente(doc, 'titulo')).fontSize(12.5).fillColor(C.tinta).text(tituloPeriodo(d.semana, d.fin), x2 + 14, y + 25, { width: col - 28, height: 32 });
  // Debajo del título, tome uno o dos renglones.
  const yTipo = Math.min(doc.y + 3, y + 56);
  doc.font(fuente(doc, 'texto')).fontSize(8.5).fillColor(C.tenue).text(`${dia(d.semana)} al ${dia(d.fin)} · ${tipoDePago(d.semana, d.fin)}`, x2 + 14, yTipo, { width: col - 28 });
  y += alto + 13;

  if (d.asistencia) y = asistencia(doc, d.asistencia, M, y, W);

  // ── Detalle ──────────────────────────────────────────────────────────────
  rotulo(doc, 'DETALLE DEL PAGO', M, y);
  y += 14;
  doc.rect(M, y, W, 22).fill(C.fondo);
  doc.font(fuente(doc, 'semi')).fontSize(8).fillColor(C.tenue);
  doc.text('CONCEPTO', M + 12, y + 7, { width: W * 0.65 });
  doc.text('IMPORTE', M + W - 132, y + 7, { width: 120, align: 'right' });
  y += 22;
  const fondo = doc.page.height - doc.page.margins.bottom;
  for (const r of d.renglones) {
    if (y + 36 > fondo - 60) y = hojaNueva(doc);
    // Un detalle corto («Un día de sueldo») va en el mismo renglón: varias faltas no deben mandar las firmas a otra hoja.
    const anchoConcepto = doc.font(fuente(doc, 'medio')).fontSize(9.5).widthOfString(r.concepto);
    const junto = !!r.detalle && r.importe < 0 && anchoConcepto + 8 + doc.font(fuente(doc, 'texto')).fontSize(7.5).widthOfString(r.detalle) <= W * 0.65;
    const altoDetalle = r.detalle && !junto ? doc.font(fuente(doc, 'texto')).fontSize(7.5).heightOfString(r.detalle, { width: W * 0.65 }) : 0;
    const altoFila = altoDetalle ? 20 + Math.min(altoDetalle, 20) + 6 : 20;
    doc.font(fuente(doc, 'medio')).fontSize(9.5).fillColor(C.texto).text(r.concepto, M + 12, y + (altoDetalle ? 6 : 4.5), { width: W * 0.65 });
    if (r.detalle) {
      doc.font(fuente(doc, 'texto')).fontSize(7.5).fillColor(C.tenue);
      if (junto) doc.text(r.detalle, M + 12 + anchoConcepto + 8, y + 6.5, { lineBreak: false });
      else doc.text(r.detalle, M + 12, y + 19, { width: W * 0.65, height: 20, ellipsis: true });
    }
    doc
      .font(fuente(doc, r.importe < 0 ? 'medio' : 'semi'))
      .fontSize(9.5)
      .fillColor(r.importe < 0 ? C.rojo : C.texto)
      .text(r.importe < 0 ? `− ${pdfMoney(Math.abs(r.importe))}` : pdfMoney(r.importe), M + W - 132, y + (altoDetalle ? 6 : 4.5), { width: 120, align: 'right' });
    y += altoFila;
    doc.moveTo(M, y).lineTo(derecha, y).lineWidth(0.5).strokeColor(C.linea).stroke();
  }

  // Total.
  if (y + 80 > fondo - 60) y = hojaNueva(doc);
  y += 10;
  doc.roundedRect(M, y, W, 50, 8).fill(C.tinta);
  doc.font(fuente(doc, 'semi')).fontSize(8).fillColor('#9FB3C8').text('TOTAL PAGADO', M + 16, y + 11, { characterSpacing: 0.6 });
  doc.font(fuente(doc, 'texto')).fontSize(8.5).fillColor('#D9E2EC').text(d.totalLetra, M + 16, y + 26, { width: W - 210, height: 22, ellipsis: true });
  doc.font(fuente(doc, 'tituloFuerte')).fontSize(20).fillColor(C.blanco).text(pdfMoney(e.total), M + W - 200, y + 14, { width: 184, align: 'right' });
  y += 50 + 14;

  // ── Pagos realizados ─────────────────────────────────────────────────────
  if (d.pagos.length) {
    rotulo(doc, 'CÓMO SE PAGÓ', M, y);
    y += 14;
    for (const p of d.pagos.slice(0, 6)) {
      doc.font(fuente(doc, 'medio')).fontSize(9).fillColor(C.texto).text(`${dia(p.fecha)} · ${FORMA_PAGO[p.forma] ?? p.forma}`, M + 12, y, { width: W * 0.5 });
      doc
        .font(fuente(doc, 'texto'))
        .fontSize(8)
        .fillColor(p.conComprobante ? C.verde : C.tenue)
        .text(p.conComprobante ? 'Con comprobante' : p.forma === 'efectivo' ? 'Entregado en mano' : 'Sin comprobante adjunto', M + W * 0.45, y + 1, { width: W * 0.3 });
      doc.font(fuente(doc, 'semi')).fontSize(9).fillColor(C.texto).text(pdfMoney(p.monto), M + W - 132, y, { width: 120, align: 'right' });
      y += 17;
    }
    if (d.pagos.length > 6) {
      doc.font(fuente(doc, 'texto')).fontSize(8).fillColor(C.tenue).text(`y ${d.pagos.length - 6} pagos más`, M + 12, y);
      y += 14;
    }
    y += 6;
  }

  // ── Conformidad y firmas ─────────────────────────────────────────────────
  const conformidad = textoConformidad({
    nombre: d.nombre,
    total: pdfMoney(e.total),
    totalLetra: d.totalLetra,
    periodo: periodoLargo(d.semana, d.fin),
    empresa: d.empresa.nombre,
  });
  doc.font(fuente(doc, 'texto')).fontSize(8.5);
  const altoConf = doc.heightOfString(conformidad, { width: W - 28, lineGap: 1.5 });
  // La conformidad y las firmas van juntas: si no caben, las dos a otra hoja, sin encimarse con el pie.
  const altoFirmas = 98;
  if (y + altoConf + 32 + altoFirmas > fondo - 46) y = hojaNueva(doc);
  doc.font(fuente(doc, 'texto')).fontSize(8.5);
  doc.roundedRect(M, y, W, altoConf + 20, 6).fill(C.acentoSuave);
  doc.fillColor(C.texto).text(conformidad, M + 14, y + 10, { width: W - 28, lineGap: 1.5 });
  y += altoConf + 20 + 12;

  const anchoFirma = (W - 40) / 2;
  bloqueFirma(doc, {
    x: M,
    y,
    ancho: anchoFirma,
    firma: e.firmaEmisor ?? null,
    nombre: d.emisor.nombre,
    cargo: d.emisor.puesto,
    rotuloArriba: 'EMITE Y PAGA',
    nota: `Firmado al emitir · ${fechaHoraMx(e.emitidoAt)}`,
  });
  bloqueFirma(doc, {
    x: M + anchoFirma + 40,
    y,
    ancho: anchoFirma,
    firma: e.firmaEmpleado ?? null,
    nombre: d.nombre,
    cargo: 'Recibí de conformidad',
    rotuloArriba: 'COLABORADOR',
    nota: e.firmadoAt ? `Firmado el ${fechaHoraMx(e.firmadoAt)}` : 'Pendiente de firma',
    pendiente: !e.firmaEmpleado,
  });
  y += altoFirmas;

  // ── Constancia y pie ─────────────────────────────────────────────────────
  const pieY = doc.page.height - doc.page.margins.bottom - 40;
  doc.moveTo(M, pieY).lineTo(derecha, pieY).lineWidth(0.5).strokeColor(C.linea).stroke();
  const constancia = e.firmadoAt
    ? [
        `Firma electrónica simple en NEXARA Core el ${fechaHoraMx(e.firmadoAt)} (hora de la Ciudad de México)`,
        e.firmadoIp ? `IP ${e.firmadoIp}` : null,
        e.firmadoEquipo ? `Equipo: ${e.firmadoEquipo.slice(0, 90)}` : null,
        e.huellaEmitido ? `Huella del recibo emitido (SHA-256): ${huellaCorta(e.huellaEmitido)}…` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : 'La persona firma este recibo desde NEXARA Core (web o app) con su sesión. Al firmar queda la fecha, la hora, la IP, el equipo y la huella del recibo.';
  doc.font(fuente(doc, 'texto')).fontSize(7).fillColor(C.tenue).text(constancia, M, pieY + 8, { width: W, lineGap: 1 });
  doc.text(
    'Comprobante interno de pago de NEXARA. El CFDI de nómina, cuando corresponda, lo emite contabilidad por separado.',
    M,
    pieY + 30,
    { width: W },
  );

  if (e.estado === 'ANULADO') sello(doc, e);
}

function hojaNueva(doc: PDFKit.PDFDocument): number {
  doc.addPage();
  return doc.page.margins.top;
}

const horas = (min: number) => (min > 0 && min < 60 ? `${Math.round(min)} min` : min % 60 ? `${Math.floor(min / 60)} h ${Math.round(min % 60)} min` : `${Math.floor(min / 60)} h`);

/** Días, faltas y horas del periodo en dos renglones de cuatro datos. Devuelve dónde sigue la hoja. */
function asistencia(doc: PDFKit.PDFDocument, a: NonNullable<DatosRecibo['asistencia']>, x: number, y: number, w: number): number {
  rotulo(doc, 'ASISTENCIA DEL PERIODO', x, y);
  const fuera = [a.vacaciones ? `${a.vacaciones} de vacaciones` : null, a.permisos ? `${a.permisos} de permiso` : null].filter(Boolean).join(', ');
  const datos: Array<[string, string]> = [
    ['Días trabajados', `${a.diasTrabajados} de ${a.diasEsperados}`],
    ['Faltas sin justificar', String(a.faltasInjustificadas)],
    ['Faltas justificadas', String(a.faltasJustificadas)],
    ['Vacaciones y permisos', fuera || '0'],
    ['Horas trabajadas', a.minutosTrabajados || a.minutosEsperados ? `${horas(a.minutosTrabajados)} de ${horas(a.minutosEsperados)}` : 'Ninguna'],
    ['Horas extra pagadas', a.minutosExtraAprobados ? horas(a.minutosExtraAprobados) : 'Ninguna'],
    ['Llegó tarde', a.retardos ? `${a.retardos} ${a.retardos === 1 ? 'vez' : 'veces'}, ${horas(a.minutosTarde)}` : 'Nunca'],
    ['Salió antes sin permiso', a.salidasAntes ? `${a.salidasAntes} ${a.salidasAntes === 1 ? 'vez' : 'veces'}, ${horas(a.minutosAntes)}` : 'Nunca'],
  ];
  const col = w / 4;
  datos.forEach(([nombre, valor], i) => {
    const cx = x + (i % 4) * col;
    const cy = y + 15 + Math.floor(i / 4) * 28;
    doc.font(fuente(doc, 'texto')).fontSize(7.5).fillColor(C.tenue).text(nombre, cx, cy, { width: col - 8, height: 10, ellipsis: true });
    doc.font(fuente(doc, 'semi')).fontSize(9.5).fillColor(C.texto).text(valor, cx, cy + 10, { width: col - 8, height: 13, ellipsis: true });
  });
  return y + 15 + 56 + 6;
}

function pastillaEstado(doc: PDFKit.PDFDocument, estado: string, derecha: number, y: number) {
  const conf =
    estado === 'FIRMADO'
      ? { t: 'FIRMADO DE CONFORMIDAD', f: C.verdeSuave, c: C.verde }
      : estado === 'ANULADO'
        ? { t: 'ANULADO', f: '#FDECEC', c: C.rojo }
        : { t: 'PENDIENTE DE FIRMA', f: C.ambarSuave, c: C.ambar };
  doc.font(fuente(doc, 'semi')).fontSize(7.5);
  const ancho = doc.widthOfString(conf.t, { characterSpacing: 0.5 }) + 20;
  doc.roundedRect(derecha - ancho, y, ancho, 18, 9).fill(conf.f);
  doc.fillColor(conf.c).text(conf.t, derecha - ancho, y + 5.2, { width: ancho, align: 'center', characterSpacing: 0.5 });
}

function tarjeta(doc: PDFKit.PDFDocument, x: number, y: number, w: number, h: number) {
  doc.roundedRect(x, y, w, h, 8).lineWidth(0.8).fillAndStroke(C.fondo, C.linea);
}

function rotulo(doc: PDFKit.PDFDocument, texto: string, x: number, y: number) {
  doc.font(fuente(doc, 'semi')).fontSize(7.5).fillColor(C.tenue).text(texto, x, y, { characterSpacing: 0.6 });
}

function bloqueFirma(
  doc: PDFKit.PDFDocument,
  p: { x: number; y: number; ancho: number; firma: Buffer | null; nombre: string; cargo: string; rotuloArriba: string; nota: string; pendiente?: boolean },
) {
  rotulo(doc, p.rotuloArriba, p.x, p.y);
  const zona = { x: p.x, y: p.y + 12, w: p.ancho, h: 44 };
  if (p.firma) {
    try {
      doc.image(p.firma, zona.x + 10, zona.y, { fit: [zona.w - 20, zona.h], align: 'center', valign: 'bottom' });
    } catch {
      // firma ilegible: queda la línea con el nombre
    }
  } else if (p.pendiente) {
    doc.roundedRect(zona.x, zona.y + 6, zona.w, zona.h - 6, 6).dash(3, { space: 3 }).lineWidth(0.8).strokeColor('#E3C58F').stroke().undash();
    doc.font(fuente(doc, 'medio')).fontSize(8.5).fillColor(C.ambar).text('Firma pendiente', zona.x, zona.y + 20, { width: zona.w, align: 'center' });
  }
  const lineaY = zona.y + zona.h + 4;
  doc.moveTo(p.x, lineaY).lineTo(p.x + p.ancho, lineaY).lineWidth(0.8).strokeColor(C.tinta).stroke();
  doc.font(fuente(doc, 'semi')).fontSize(9.5).fillColor(C.tinta).text(p.nombre, p.x, lineaY + 6, { width: p.ancho, align: 'center', height: 13, ellipsis: true });
  doc.font(fuente(doc, 'texto')).fontSize(8).fillColor(C.tenue).text(p.cargo, p.x, lineaY + 20, { width: p.ancho, align: 'center' });
  doc.fontSize(7).text(p.nota, p.x, lineaY + 32, { width: p.ancho, align: 'center' });
}

function sello(doc: PDFKit.PDFDocument, e: ReciboPdfEntrada) {
  doc.save();
  doc.rotate(-24, { origin: [doc.page.width / 2, doc.page.height / 2] });
  doc.font(fuente(doc, 'tituloFuerte')).fontSize(88).fillColor(C.rojo).opacity(0.12).text('ANULADO', 0, doc.page.height / 2 - 60, { width: doc.page.width, align: 'center' });
  doc.restore();
  if (e.motivoAnulacion) {
    doc
      .opacity(1)
      .font(fuente(doc, 'semi'))
      .fontSize(8)
      .fillColor(C.rojo)
      .text(`Anulado${e.anuladoAt ? ` el ${fechaHoraMx(e.anuladoAt)}` : ''}: ${e.motivoAnulacion}`, doc.page.margins.left, 104, {
        width: doc.page.width - doc.page.margins.left * 2,
      });
  }
}
