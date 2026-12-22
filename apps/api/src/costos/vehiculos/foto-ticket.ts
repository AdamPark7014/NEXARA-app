import { PDFDocument } from 'pdf-lib';

/**
 * La foto de un ticket, lista para la IA con el menor número de pixeles que todavía se lee bien
 * (Adam, 18-12-2026: «que casi no gaste tokens… que aunque esté un poco arrugado sepa interpretarlo»).
 *
 * Todo lo que se puede hacer con código se hace aquí, antes de pagar a la IA:
 * 1. Se endereza con la orientación de la cámara (EXIF).
 * 2. Se recorta al papel: el ticket es lo más claro de la foto (umbral de Otsu sobre una copia de 160 px), y se
 *    descartan la mesa, la mano o el tablero. Si el papel no se distingue, la foto se queda entera.
 * 3. Gris y contraste estirado (`normalise`): el papel térmico deslavado o arrugado se lee mejor y pesa menos.
 * 4. Lado largo a 1800 px y corto a 800 como mínimo, sin agrandar nunca. Eran 1000 y 420: el total, que va en grande, se
 *    leía; el folio, la fecha y la hora van en la letra más chica del ticket (Adam, 22-12-2026: «que en serio lo lea muy
 *    bien»). La IA cobra un token por cuadro de 28×28: 900×1800 son ~2,150, dos centésimas de centavo de dólar.
 */

/** Lado largo final. */
export const LADO_LARGO_TICKET = 1800;
/** Lado corto mínimo: en un ticket largo y angosto la letra depende del ancho, no del largo. */
const LADO_CORTO_MIN = 800;
/** Lo más que ve la IA: con más pixeles los achica ella, sin avisar. */
const LADO_MAXIMO = 2576;
const TOKENS_MAXIMO = 4784;
const tokensDe = (ancho: number, alto: number) => Math.ceil(ancho / 28) * Math.ceil(alto / 28);

/** Medidas finales: se achica lo justo, nunca se agranda, y nunca más de lo que la IA ve. */
export function medidasTicket(w: number, h: number, ladoLargo = LADO_LARGO_TICKET): { ancho: number; alto: number } {
  const largo = Math.max(w, h);
  let escala = Math.min(1, Math.max(ladoLargo / largo, LADO_CORTO_MIN / Math.min(w, h)), LADO_MAXIMO / largo);
  const en = (e: number) => ({ ancho: Math.max(1, Math.round(w * e)), alto: Math.max(1, Math.round(h * e)) });
  while (tokensDe(en(escala).ancho, en(escala).alto) > TOKENS_MAXIMO) escala *= 0.98;
  return en(escala);
}
const ANALISIS = 160;

export type Caja = { x: number; y: number; ancho: number; alto: number };

/** Umbral de Otsu de un histograma de 256 tonos: separa el papel (claro) del fondo. */
export function umbralOtsu(hist: ArrayLike<number>): number {
  let total = 0;
  let suma = 0;
  for (let i = 0; i < 256; i++) {
    total += hist[i];
    suma += i * hist[i];
  }
  let sumaFondo = 0;
  let pesoFondo = 0;
  let mejor = 0;
  let umbral = 127;
  for (let t = 0; t < 256; t++) {
    pesoFondo += hist[t];
    if (!pesoFondo) continue;
    const pesoPapel = total - pesoFondo;
    if (!pesoPapel) break;
    sumaFondo += t * hist[t];
    const mFondo = sumaFondo / pesoFondo;
    const mPapel = (suma - sumaFondo) / pesoPapel;
    const entre = pesoFondo * pesoPapel * (mFondo - mPapel) ** 2;
    if (entre > mejor) {
      mejor = entre;
      umbral = t;
    }
  }
  return umbral;
}

/** El tramo seguido más largo donde la fracción de papel pasa del mínimo (tolera huecos de 2 % del largo). */
function tramoMasLargo(fracciones: number[], minimo: number): [number, number] | null {
  const hueco = Math.max(1, Math.round(fracciones.length * 0.02));
  let mejor: [number, number] | null = null;
  let inicio = -1;
  let ultimo = -1;
  for (let i = 0; i <= fracciones.length; i++) {
    const dentro = i < fracciones.length && fracciones[i] >= minimo;
    if (dentro) {
      if (inicio < 0 || i - ultimo > hueco) {
        if (inicio >= 0 && (!mejor || ultimo - inicio > mejor[1] - mejor[0])) mejor = [inicio, ultimo];
        inicio = i;
      }
      ultimo = i;
    }
  }
  if (inicio >= 0 && (!mejor || ultimo - inicio > mejor[1] - mejor[0])) mejor = [inicio, ultimo];
  return mejor;
}

/**
 * Caja del papel en una imagen gris chica (`ancho × alto`, un byte por pixel). Nula si no hay contraste
 * suficiente o si el «papel» ocupa casi toda la foto (ya viene recortada) o casi nada (no se distinguió).
 */
export function cajaDelPapel(gris: ArrayLike<number>, ancho: number, alto: number): Caja | null {
  const hist = new Array<number>(256).fill(0);
  for (let i = 0; i < ancho * alto; i++) hist[gris[i]]++;
  const t = umbralOtsu(hist);
  let claros = 0;
  let sumaClaro = 0;
  let sumaOscuro = 0;
  for (let i = 0; i < 256; i++) {
    if (i > t) {
      claros += hist[i];
      sumaClaro += i * hist[i];
    } else sumaOscuro += i * hist[i];
  }
  const oscuros = ancho * alto - claros;
  if (!claros || !oscuros) return null;
  // Poco contraste entre papel y fondo (papel sobre mesa blanca): no se recorta, se manda entera.
  if (sumaClaro / claros - sumaOscuro / oscuros < 40) return null;

  const filas = new Array<number>(alto).fill(0);
  const columnas = new Array<number>(ancho).fill(0);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      if (gris[y * ancho + x] > t) {
        filas[y]++;
        columnas[x]++;
      }
    }
  }
  const tc = tramoMasLargo(columnas.map((c) => c / alto), 0.12);
  const tf = tramoMasLargo(filas.map((f) => f / ancho), 0.08);
  if (!tc || !tf) return null;
  const margenX = Math.round(ancho * 0.03);
  const margenY = Math.round(alto * 0.02);
  const x = Math.max(0, tc[0] - margenX);
  const y = Math.max(0, tf[0] - margenY);
  const caja = {
    x,
    y,
    ancho: Math.min(ancho, tc[1] + 1 + margenX) - x,
    alto: Math.min(alto, tf[1] + 1 + margenY) - y,
  };
  const parte = (caja.ancho * caja.alto) / (ancho * alto);
  if (parte > 0.9 || parte < 0.06) return null;
  return caja;
}

export type FotoTicket = {
  mediaType: 'image/jpeg';
  base64: string;
  ancho: number;
  alto: number;
  /** Tokens de imagen que cobrará la IA: uno por cuadro de 28×28. */
  tokensAprox: number;
  recortada: boolean;
};

/** Prepara la foto. `sharp` se pasa desde fuera: se carga solo al usarse. */
export async function prepararFotoTicket(
  sharp: any,
  buffer: Buffer,
  ladoLargo = LADO_LARGO_TICKET,
): Promise<FotoTicket> {
  const derecha: Buffer = await sharp(buffer).rotate().toBuffer();
  const meta = await sharp(derecha).metadata();
  const W = meta.width ?? 0;
  const H = meta.height ?? 0;
  let caja: Caja | null = null;
  if (W > 0 && H > 0) {
    const chica = await sharp(derecha)
      .greyscale()
      .resize({ width: ANALISIS, height: ANALISIS, fit: 'inside' })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const c = cajaDelPapel(chica.data, chica.info.width, chica.info.height);
    if (c) {
      const fx = W / chica.info.width;
      const fy = H / chica.info.height;
      const x = Math.floor(c.x * fx);
      const y = Math.floor(c.y * fy);
      caja = {
        x,
        y,
        ancho: Math.min(W - x, Math.ceil(c.ancho * fx)),
        alto: Math.min(H - y, Math.ceil(c.alto * fy)),
      };
    }
  }
  let img = sharp(derecha);
  if (caja) img = img.extract({ left: caja.x, top: caja.y, width: caja.ancho, height: caja.alto });
  const w0 = caja?.ancho ?? W;
  const h0 = caja?.alto ?? H;
  const { ancho, alto } = medidasTicket(w0, h0, ladoLargo);
  const salida: Buffer = await img
    .resize({ width: ancho, height: alto, fit: 'fill' })
    .greyscale()
    .normalise()
    .jpeg({ quality: 88 })
    .toBuffer();
  return {
    mediaType: 'image/jpeg',
    base64: salida.toString('base64'),
    ancho,
    alto,
    tokensAprox: tokensDe(ancho, alto),
    recortada: !!caja,
  };
}

/**
 * La misma foto para la segunda lectura: entera, a color y sin tocar el contraste. Si el recorte se comió un pedazo del
 * papel o el contraste borró una cifra deslavada, esta lectura no lo repite.
 */
export async function prepararFotoEntera(sharp: any, buffer: Buffer, ladoLargo = LADO_LARGO_TICKET): Promise<FotoTicket> {
  const derecha: Buffer = await sharp(buffer).rotate().toBuffer();
  const meta = await sharp(derecha).metadata();
  const { ancho, alto } = medidasTicket(meta.width ?? 1, meta.height ?? 1, ladoLargo);
  const salida: Buffer = await sharp(derecha)
    .flatten({ background: '#ffffff' })
    .resize({ width: ancho, height: alto, fit: 'fill' })
    .jpeg({ quality: 88 })
    .toBuffer();
  return { mediaType: 'image/jpeg', base64: salida.toString('base64'), ancho, alto, tokensAprox: tokensDe(ancho, alto), recortada: false };
}

/** ¿Es un PDF? (factura o comprobante del banco). Se mira la firma, no el nombre ni el tipo que dice el teléfono. */
export function esPdf(buffer: Buffer | undefined): boolean {
  return !!buffer && buffer.length > 4 && buffer.subarray(0, 5).toString('latin1') === '%PDF-';
}

/** Páginas que se mandan a la IA: el total de una factura o un comprobante está en la primera o la segunda. */
export const PAGINAS_PDF_TICKET = 2;

/**
 * El PDF recortado a sus primeras páginas, para no pagar las condiciones, anexos y avisos de privacidad
 * (cada página cuesta como una foto más su texto). Si ya es corto, se manda tal cual.
 */
export async function prepararPdfTicket(buffer: Buffer, paginas = PAGINAS_PDF_TICKET): Promise<{ base64: string; paginas: number }> {
  const origen = await PDFDocument.load(buffer, { ignoreEncryption: true });
  const total = origen.getPageCount();
  if (total <= paginas) return { base64: buffer.toString('base64'), paginas: total };
  const corto = await PDFDocument.create();
  const copias = await corto.copyPages(origen, Array.from({ length: paginas }, (_, i) => i));
  copias.forEach((p) => corto.addPage(p));
  return { base64: Buffer.from(await corto.save()).toString('base64'), paginas };
}
