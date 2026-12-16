/**
 * Juego de planos del diseño de cámaras (14-12-2026, pedido de Adam: «que en cuanto se genere un
 * diseño sea como más tema de planos y que sea muy profesional», y que se mande a los planos del
 * proyecto). Aquí vive lo que no se dibuja: qué láminas lleva el juego, su clave, la cédula de cámaras,
 * el unifilar del sistema y las notas generales. Todo sale del diseño real; lo que no está colocado se
 * marca «por colocar», nunca se inventa.
 */
import { ETIQUETA_TIPO_CAMARA, modeloPorId } from "./catalogo";
import type { Grabacion } from "./infraestructura";
import { canalesNvr, mbpsCamara } from "./infraestructura";
import { claveCamara, claveEquipo } from "./medidas";
import { listaNiveles } from "./niveles";
import { hfovDeg } from "./optica";
import type { CamaraPlano, Nivel, Plano } from "./plano";
import { conexionesDelSistema, wattsCamara } from "./sistema";

export type TipoLamina = "planta" | "unifilar" | "cedula";

export type Lamina = {
  /** CCTV-01, CCTV-02… en el orden del juego. */
  clave: string;
  tipo: TipoLamina;
  titulo: string;
  /** Solo en las plantas: el nivel que dibuja. */
  nivelId?: string;
  /** Solo en la cédula: qué renglones lleva (con muchas cámaras ocupa varias hojas). */
  desde?: number;
  hasta?: number;
};

/** Renglones de cámara que caben en una hoja de cédula. */
export const RENGLONES_POR_CEDULA = 34;

const clave = (n: number) => `CCTV-${String(n).padStart(2, "0")}`;

/**
 * Una planta por nivel (aunque esté vacío, así el juego conserva su numeración), luego el unifilar y la
 * cédula, que solo van cuando hay cámaras: sin cámaras no hay sistema que conectar ni que enlistar.
 */
export function laminasDelJuego(raiz: Plano): Lamina[] {
  const niveles = listaNiveles(raiz);
  const salida: Lamina[] = niveles.map((n, i) => ({ clave: clave(i + 1), tipo: "planta", titulo: `${n.nivel.nombre} · cámaras y cobertura`, nivelId: n.nivel.id }));
  const camaras = niveles.reduce((s, n) => s + n.plano.camaras.length, 0);
  if (camaras) {
    salida.push({ clave: clave(salida.length + 1), tipo: "unifilar", titulo: "Diagrama unifilar del sistema" });
    const hojas = Math.ceil(camaras / RENGLONES_POR_CEDULA);
    for (let i = 0; i < hojas; i++) {
      const desde = i * RENGLONES_POR_CEDULA;
      const hasta = Math.min(camaras, desde + RENGLONES_POR_CEDULA);
      salida.push({ clave: clave(salida.length + 1), tipo: "cedula", titulo: hojas > 1 ? `Cédula de cámaras ${desde + 1} a ${hasta} y notas generales` : "Cédula de cámaras y notas generales", desde, hasta });
    }
  }
  return salida;
}

const RUMBOS = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"] as const;

/** Rumbo de la cámara en el plano, corregido por el norte del dibujo, como punto cardinal. */
export function rumboCardinal(rumboDeg: number, norteDeg: number): string {
  // En el plano 0° apunta hacia arriba y crece en sentido horario (`dirRumbo`); la flecha del norte
  // está girada `norteDeg` desde arriba, igual.
  const respectoAlNorte = (((rumboDeg - norteDeg) % 360) + 360) % 360;
  return RUMBOS[Math.round(respectoAlNorte / 45) % 8];
}

export type FilaCamara = {
  clave: string;
  nivel: string;
  tipo: string;
  modelo: string;
  montaje: string;
  alturaM: number;
  orientacion: string;
  inclinacionDeg: number;
  /** «2.8 mm · 103°» o «—» si la ficha no trae la óptica. */
  lente: string;
  mp: number;
  watts: number;
  mbps: number;
  /** Metros de cable al gabinete; null mientras no haya gabinete colocado. */
  cableM: number | null;
};

const MONTAJE: Readonly<Record<NonNullable<CamaraPlano["montaje"]>, string>> = { muro: "Muro", poste: "Poste", techo: "Techo" };

function megapixeles(c: CamaraPlano): number {
  const o = c.lentes[0]?.optica;
  if (!o) return 2;
  return Math.round(((o.pxHoriz * o.pxVert) / 1_000_000) * 10) / 10;
}

function textoLente(c: CamaraPlano): string {
  const o = c.lentes[0]?.optica;
  if (!o) return "—";
  const h = hfovDeg(o);
  const focal = o.focalMinMm && o.focalMaxMm && o.focalMaxMm > o.focalMinMm ? `${o.focalMinMm}–${o.focalMaxMm} mm` : `${o.focalMm} mm`;
  return h ? `${focal} · ${Math.round(h)}°` : focal;
}

/** Una fila por cámara, en orden de clave, con lo que la cuadrilla necesita para instalarla. */
export function cedulaDeCamaras(raiz: Plano, grabacion: Grabacion): FilaCamara[] {
  const cables = new Map(conexionesDelSistema(raiz).map((c) => [c.id, c.largoM]));
  const filas: Array<FilaCamara & { numero: number }> = [];
  for (const { nivel, plano } of listaNiveles(raiz)) {
    for (const c of plano.camaras) {
      const m = modeloPorId(c.productoId);
      const tipo = c.esPtz ? "ptz" : (m?.tipo ?? "domo");
      const mp = megapixeles(c);
      filas.push({
        numero: c.numero,
        clave: claveCamara(c.numero),
        nivel: nivel.nombre,
        tipo: ETIQUETA_TIPO_CAMARA[tipo],
        modelo: (m?.modelo ?? c.modelo ?? "").replace(/^HIKVISION\s+/i, "") || "Por definir",
        montaje: c.montaje ? MONTAJE[c.montaje] : "Muro",
        alturaM: c.alturaM,
        orientacion: rumboCardinal(c.rumboDeg, plano.norteDeg),
        inclinacionDeg: Math.round(c.inclinacionDeg),
        lente: textoLente(c),
        mp,
        watts: wattsCamara(c),
        mbps: mbpsCamara(mp, grabacion.codec, grabacion.fps),
        cableM: cables.has(c.id) ? Math.ceil(cables.get(c.id) as number) : null,
      });
    }
  }
  return filas.sort((a, b) => a.numero - b.numero).map(({ numero: _n, ...f }) => f);
}

/* ── Unifilar ─────────────────────────────────────────────────────────────────────── */

export type NodoUnifilar = {
  /** Clave en el plano (SW-01, NVR-01) o null si se propone y no está colocado. */
  clave: string | null;
  titulo: string;
  detalle: string;
  /** true: no está en el plano; se dibuja punteado y con «por colocar». */
  porColocar: boolean;
};

export type RamaUnifilar = { nivel: string; camaras: Array<{ clave: string; detalle: string; cableM: number | null }> };

export type Unifilar = {
  ramas: RamaUnifilar[];
  switchPoe: NodoUnifilar;
  grabador: NodoUnifilar;
  /** Lo que sale del grabador. */
  salidas: NodoUnifilar[];
};

/** Une el modelo con sus datos sin decir dos veces lo mismo: «Switch PoE 24 puertos» ya trae los puertos. */
function sinRepetir(partes: Array<string | null>): string {
  const [modelo, ...datos] = partes.filter((x): x is string => Boolean(x));
  if (!modelo) return "";
  const dicho = modelo.toLowerCase();
  return [modelo, ...datos.filter((d) => !dicho.includes(d.toLowerCase()))].join(" · ");
}

/**
 * Cámaras por nivel → switch PoE → grabador → monitor, red y acceso remoto. El switch y el grabador
 * son los colocados en el plano; si falta alguno se propone con lo mínimo que pide el diseño (puertos,
 * watts y canales) y se marca por colocar.
 */
export function unifilarDelSistema(raiz: Plano, grabacion: Grabacion): Unifilar {
  const niveles = listaNiveles(raiz);
  const cables = new Map(conexionesDelSistema(raiz).map((c) => [c.id, c.largoM]));
  const equipos = niveles.flatMap((n) => n.plano.equipos ?? []);
  const camaras = niveles.flatMap((n) => n.plano.camaras);
  const ramas: RamaUnifilar[] = niveles
    .filter((n) => n.plano.camaras.length)
    .map((n: { nivel: Nivel; plano: Plano }) => ({
      nivel: n.nivel.nombre,
      camaras: [...n.plano.camaras]
        .sort((a, b) => a.numero - b.numero)
        .map((c) => ({
          clave: claveCamara(c.numero),
          detalle: `${ETIQUETA_TIPO_CAMARA[c.esPtz ? "ptz" : (modeloPorId(c.productoId)?.tipo ?? "domo")]} ${megapixeles(c)} MP · ${wattsCamara(c).toFixed(1)} W`,
          cableM: cables.has(c.id) ? Math.ceil(cables.get(c.id) as number) : null,
        })),
    }));
  const watts = camaras.reduce((s, c) => s + wattsCamara(c), 0);
  const sw = equipos.find((e) => e.tipo === "switch");
  const nvr = equipos.find((e) => e.tipo === "nvr");
  const puertosMin = camaras.length <= 4 ? 4 : camaras.length <= 8 ? 8 : camaras.length <= 16 ? 16 : 24;
  const switchPoe: NodoUnifilar = sw
    ? { clave: claveEquipo(sw), titulo: "Switch PoE", detalle: sinRepetir([sw.modelo.replace(/^HIKVISION\s+/i, ""), sw.datos.puertos ? `${sw.datos.puertos} puertos` : null, sw.datos.poeTotalW ? `${sw.datos.poeTotalW} W PoE` : null]), porColocar: false }
    : { clave: null, titulo: "Switch PoE", detalle: `Mínimo ${puertosMin} puertos · ${Math.ceil(watts * 1.2)} W PoE`, porColocar: true };
  const mbps = camaras.reduce((s, c) => s + mbpsCamara(megapixeles(c), grabacion.codec, grabacion.fps), 0);
  const grabador: NodoUnifilar = nvr
    ? { clave: claveEquipo(nvr), titulo: "Grabador NVR", detalle: sinRepetir([nvr.modelo.replace(/^HIKVISION\s+/i, ""), nvr.datos.canales ? `${nvr.datos.canales} canales` : null]), porColocar: false }
    : { clave: null, titulo: "Grabador NVR", detalle: `Mínimo ${canalesNvr(camaras.length)} canales · ${Math.ceil(mbps)} Mbps de entrada`, porColocar: true };
  const salidas: NodoUnifilar[] = [
    { clave: null, titulo: "Monitor de guardia", detalle: "Salida HDMI del grabador", porColocar: false },
    { clave: null, titulo: "Red de la empresa", detalle: "Enlace Gigabit al switch del sitio", porColocar: false },
    { clave: null, titulo: "Acceso remoto", detalle: "Internet del sitio: app y avisos", porColocar: false },
  ];
  return { ramas, switchPoe, grabador, salidas };
}

/** Notas generales de la lámina de cédula: las que cualquier plano de CCTV profesional lleva. */
export function notasGenerales(grabacion: Grabacion, hayGabinete: boolean): string[] {
  return [
    "Cotas y alturas en metros; alturas de montaje sobre nivel de piso terminado (NPT).",
    "Cobertura calculada según IEC 62676-4 (identificación 250 PPM, reconocimiento 125, observación 62.5, detección 25).",
    "Cableado de cámaras en UTP Cat6 con PoE; ningún tramo pasa de 90 m del switch, con 6 m de reserva por punto.",
    `Grabación continua de ${grabacion.retencionDias} días en ${grabacion.codec.toUpperCase()} a ${grabacion.fps} cuadros por segundo.`,
    hayGabinete ? "Las rutas de cable van por charola o tubería a la altura de muros, hasta el gabinete indicado." : "Gabinete por colocar: las rutas y metros de cable se trazan al colocarlo en el plano.",
    "Ubicaciones a confirmar en sitio por el instalador antes de perforar; cualquier cambio se marca en el plano y se reporta.",
  ];
}
