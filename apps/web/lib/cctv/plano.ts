/**
 * Modelo del plano del Diseñador de videovigilancia.
 *
 * La geometría se guarda en píxeles del croquis (el dibujo que subió el arquitecto o el
 * encargado) y una escala la pasa a metros. Así, recalibrar con otra cota mueve todo junto
 * y los muros siguen encima de sus trazos. Sin croquis, el lienzo en blanco usa 50 px por
 * metro.
 *
 * Ejes del plano: x a la derecha, y hacia abajo (como el SVG). El rumbo de una cámara se
 * mide en grados en el sentido del reloj desde «arriba» del dibujo; el norte real del
 * terreno se guarda aparte (`norteDeg`) y solo se pinta.
 */
import type { DatosEquipo, TipoEquipo } from "./catalogo";
import type { Optica } from "./optica";

export type Punto = { x: number; y: number };

/** Muro: un trazo recto con altura y grosor. `vidrio` y `reja` no tapan la vista. */
export type Muro = {
  id: string;
  a: Punto;
  b: Punto;
  alturaM: number;
  grosorM: number;
  tipo: "muro" | "vidrio" | "reja";
  /** Los tramos de un muro circular comparten este id: se mueven, se miden y se borran juntos. */
  circuloId?: string | null;
};

/**
 * Cómo se abre una puerta. Sin dato es abatible, como en los diseños de antes.
 * - vaiven: abre a los dos lados. - corrediza: se recorre junto al muro. - plegable: se dobla.
 * - enrollable: cortina que sube; abierta no deja hoja.
 */
export type AperturaPuerta = "abatible" | "vaiven" | "corrediza" | "plegable" | "enrollable";
export type MaterialPuerta = "madera" | "metal" | "vidrio";

/**
 * Hueco en un muro, como fracción de su largo (`desde`/`hasta` de 0 a 1 desde `a`).
 * - puerta: hoja que gira 90° si está abierta (de `bisagra`, hacia el lado `sentido`).
 * - ventana: tapa si no es transparente; arriba y abajo sigue el muro.
 * - acceso: hueco libre (portón abierto, cortina, paso).
 */
export type Abertura = {
  id: string;
  muroId: string;
  tipo: "puerta" | "ventana" | "acceso";
  desde: number;
  hasta: number;
  /** Altura del antepecho (0 en puertas y accesos). */
  baseM: number;
  alturaM: number;
  abierta: boolean;
  transparente: boolean;
  hojas: 1 | 2;
  bisagra: "inicio" | "fin";
  sentido: 1 | -1;
  apertura?: AperturaPuerta | null;
  /** Una hoja de vidrio no tapa la vista aunque esté cerrada. Sin dato es de madera. */
  material?: MaterialPuerta | null;
  /**
   * Cancelería fija (vidrio) a los lados de la puerta, como fracción del hueco: `fijoInicio` del lado de
   * `desde` y `fijoFin` del lado de `hasta`. Lo que queda en medio es la puerta.
   */
  fijoInicio?: number | null;
  fijoFin?: number | null;
  /** Fijo de vidrio arriba de la hoja, en metros. Va dentro de `alturaM`. */
  fijoArribaM?: number | null;
};

/** Volumen que tapa: columna, anaquel, rack, contenedor. Polígono en planta + altura. */
export type Obstaculo = {
  id: string;
  nombre?: string;
  puntos: Punto[];
  alturaM: number;
  /** Dibujado como círculo: se mide por su diámetro. */
  forma?: "circulo" | null;
};

/** Texto del plano: nombre de un área («Área almacenamiento»). */
export type Etiqueta = { id: string; texto: string; pos: Punto; tamano?: number };

/** Material del piso de un área en la maqueta. */
export type MaterialPiso = "concreto" | "madera" | "piedra" | "tecnico" | "asfalto" | "pasto";

/** Zona del sitio con su piso: da el material en la maqueta y el nombre con m² en el plano técnico. */
export type Area = { id: string; nombre?: string | null; piso: MaterialPiso; puntos: Punto[]; forma?: "circulo" | null };

/**
 * Escalera o vacío (doble altura, cubo, tragaluz). Se señalan en planta y en la maqueta; no tapan la vista.
 * En una escalera, `haciaLado` es el lado al que sube: 0 entre los puntos 0 y 1, 1 entre 1 y 2, etcétera.
 */
export type Marca = {
  id: string;
  tipo: "escalera" | "vacio";
  nombre?: string | null;
  puntos: Punto[];
  forma?: "circulo" | null;
  haciaLado?: 0 | 1 | 2 | 3;
  sentido?: "sube" | "baja";
  /** Escalones dibujados. Sin dato salen del largo, a 28 cm de huella. */
  escalones?: number | null;
};

export type TipoMueble = "escritorio" | "mesa-juntas" | "mostrador" | "sofa" | "planta" | "arbol" | "camion" | "auto";

/** Ambientación de la maqueta. No tapa la vista: lo que sí tape se dibuja como obstáculo. */
export type Mueble = { id: string; tipo: TipoMueble; pos: Punto; rumboDeg: number };

/** Cota: distancia acotada entre dos puntos (las amarillas del croquis). */
export type Cota = { id: string; a: Punto; b: Punto; texto?: string };

export type Lente = { optica: Optica; desfaseRumboDeg: number };

export type CamaraPlano = {
  id: string;
  /** Número en el plano y en la propuesta (1, 2, 3…). */
  numero: number;
  nombre: string;
  /** Producto del catálogo (clave SYSCOM o modelo Hikvision) y su etiqueta. */
  productoId?: string | null;
  modelo: string;
  pos: Punto;
  rumboDeg: number;
  /** Largo del cono: hasta dónde se dibuja la cobertura. */
  distanciaM: number;
  alturaM: number;
  inclinacionDeg: number;
  lentes: Lente[];
  esPtz?: boolean;
  /** Lugar de montaje para la cuadrilla: «muro», «poste», «techo». */
  montaje?: "muro" | "poste" | "techo";
};

/**
 * Equipo que no es cámara: grabador, gabinete, terminal de acceso, sirena… `tipo` decide su modelo
 * y su comportamiento. Lo que viene del catálogo se copia aquí (`modelo`, `datos`), para que el
 * diseño siga igual aunque el catálogo cambie.
 */
export type EquipoPlano = {
  id: string;
  /** Con el prefijo del tipo da la clave: `AC-01`. Sigue entre niveles. */
  numero: number;
  tipo: TipoEquipo;
  nombre: string;
  productoId?: string | null;
  modelo: string;
  pos: Punto;
  rumboDeg: number;
  /** Altura a la que se instala (al centro, en los de muro). */
  alturaM: number;
  datos: DatosEquipo;
  /** Dentro de qué gabinete va, y en qué unidad (la 1 es la de abajo). */
  gabineteId?: string | null;
  unidad?: number | null;
  /** Terminal: la puerta que controla. */
  puertaId?: string | null;
};

/** Humanoide de referencia: se arrastra para ver cómo lo capta cada cámara. */
export type Persona = { id: string; pos: Punto; rumboDeg: number };

export type Escala = {
  /** Metros por píxel del croquis. */
  metrosPorPx: number;
  /** Cota que se usó para calibrar (para poder revisarla). */
  calibracion?: { a: Punto; b: Punto; metros: number } | null;
};

/** Piso del edificio: planta baja, mezzanine, azotea… */
export type Nivel = { id: string; nombre: string; elevacionM: number; alturaLibreM?: number | null };

export type Plano = {
  version: 1;
  /**
   * Niveles (artboard 5, aprobado 29-10-2026). El plano raíz es la planta baja (`nivel`, si no
   * viene, «Planta baja» a ±0.00 m); los demás pisos van en `niveles`, cada uno con su plano
   * completo (croquis, escala, muros, cámaras). Los diseños de un solo nivel no traen ninguno de
   * los dos campos. Ver `niveles.ts`.
   */
  nivel?: Nivel | null;
  niveles?: Array<{ nivel: Nivel; plano: Plano }> | null;
  /** `invertido`: croquis de fondo oscuro (AutoCAD) pintado en negativo para que se lea en el tema claro. */
  croquis?: { url: string; anchoPx: number; altoPx: number; opacidad: number; invertido?: boolean } | null;
  escala: Escala;
  norteDeg: number;
  muros: Muro[];
  aberturas: Abertura[];
  obstaculos: Obstaculo[];
  etiquetas: Etiqueta[];
  cotas: Cota[];
  camaras: CamaraPlano[];
  personas: Persona[];
  /** Pisos y ambientación de la maqueta. Los diseños anteriores no los traen. */
  areas?: Area[] | null;
  muebles?: Mueble[] | null;
  /** Escaleras y vacíos. Los diseños anteriores no los traen. */
  marcas?: Marca[] | null;
  /** Lo que no es cámara. Los diseños anteriores no lo traen. */
  equipos?: EquipoPlano[] | null;
  /** Expediente del proyecto (Ola 5): datos y documentos. Solo en el plano raíz. */
  expediente?: import("./expediente").Expediente | null;
};

export const PX_POR_METRO_LIENZO = 50;

export function planoVacio(): Plano {
  return {
    version: 1,
    croquis: null,
    escala: { metrosPorPx: 1 / PX_POR_METRO_LIENZO, calibracion: null },
    norteDeg: 0,
    muros: [],
    aberturas: [],
    obstaculos: [],
    etiquetas: [],
    cotas: [],
    camaras: [],
    personas: [],
  };
}

/* ── Escala ─────────────────────────────────────────────────────────────────────── */

export const distancia = (a: Punto, b: Punto) => Math.hypot(b.x - a.x, b.y - a.y);

/**
 * Calibra con una cota: dos puntos del croquis y la medida real entre ellos. Devuelve
 * null si los puntos están encimados o la medida no sirve.
 */
export function calibrar(a: Punto, b: Punto, metros: number): Escala | null {
  const px = distancia(a, b);
  if (px < 2 || !(metros > 0) || !Number.isFinite(metros)) return null;
  return { metrosPorPx: metros / px, calibracion: { a, b, metros } };
}

/* ── Rumbo ──────────────────────────────────────────────────────────────────────── */

/** Vector unitario del rumbo (0° = arriba, 90° = derecha). */
export function dirRumbo(rumboDeg: number): Punto {
  const r = (rumboDeg * Math.PI) / 180;
  return { x: Math.sin(r), y: -Math.cos(r) };
}

/** Rumbo de `a` hacia `b`, de 0 a 360. */
export function rumboEntre(a: Punto, b: Punto): number {
  const g = (Math.atan2(b.x - a.x, -(b.y - a.y)) * 180) / Math.PI;
  return (g + 360) % 360;
}

/** Diferencia de rumbos en (-180, 180]. */
export function difRumbo(a: number, b: number): number {
  return ((((a - b) % 360) + 540) % 360) - 180;
}

/* ── Plano en metros: lo que tapa la vista ──────────────────────────────────────── */

/**
 * Tramo vertical que tapa la vista: un segmento en planta (metros) que ocupa de `baseM`
 * a `topeM`. Es lo único que necesita la oclusión.
 */
export type Tapa = { a: Punto; b: Punto; baseM: number; topeM: number; origen: string };

/** Pasa un punto del croquis a metros. */
export function aMetros(p: Punto, escala: Escala): Punto {
  return { x: p.x * escala.metrosPorPx, y: p.y * escala.metrosPorPx };
}

/** El hueco de una puerta repartido: por dónde se pasa y sus fijos de vidrio a los lados. */
export function partesPuerta(ab: Pick<Abertura, "fijoInicio" | "fijoFin">, a: Punto, b: Punto): { a: Punto; b: Punto; fijos: Array<{ a: Punto; b: Punto }> } {
  const inicio = Math.min(Math.max(ab.fijoInicio ?? 0, 0), 0.95);
  const fin = Math.min(Math.max(ab.fijoFin ?? 0, 0), 0.95 - inicio);
  if (!inicio && !fin) return { a, b, fijos: [] };
  const en = (t: number): Punto => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  const pa = inicio ? en(inicio) : a;
  const pb = fin ? en(1 - fin) : b;
  return { a: pa, b: pb, fijos: [...(inicio ? [{ a, b: pa }] : []), ...(fin ? [{ a: pb, b }] : [])] };
}

type GiroHoja = { eje: Punto; punta: Punto; giro: number };

/** Las hojas que giran: su bisagra, su punta cerrada y hacia dónde dan vuelta. */
function girosDePuerta(ab: Abertura, a: Punto, b: Punto): GiroHoja[] {
  const medio = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return ab.hojas === 2
    ? [
        { eje: a, punta: medio, giro: ab.sentido },
        { eje: b, punta: medio, giro: -ab.sentido },
      ]
    : ab.bisagra === "fin"
      ? [{ eje: b, punta: a, giro: -ab.sentido }]
      : [{ eje: a, punta: b, giro: ab.sentido }];
}

const girada = ({ eje, punta, giro }: GiroHoja): Punto => ({ x: eje.x - (punta.y - eje.y) * giro, y: eje.y + (punta.x - eje.x) * giro });

/**
 * Hojas de una puerta entre los extremos de su hueco: una (o dos, al centro). Cerradas tapan el paso;
 * abiertas giran 90° sobre la bisagra, se recorren junto al muro, se doblan o suben, según su apertura.
 * `separacion` aparta del eje del muro las corredizas, para que en el dibujo no se pierdan en él.
 */
export function hojasPuerta(ab: Abertura, desde: Punto, hasta: Punto, separacion = 0): Array<{ a: Punto; b: Punto }> {
  const { a, b } = partesPuerta(ab, desde, hasta);
  const apertura = ab.apertura ?? "abatible";
  const giros = girosDePuerta(ab, a, b);
  if (apertura === "enrollable") return ab.abierta ? [] : [{ a, b }];
  if (!ab.abierta) return giros.map(({ eje, punta }) => ({ a: eje, b: punta }));
  if (apertura === "corrediza") {
    const largo = distancia(a, b) || 1;
    const n = { x: (-(b.y - a.y) / largo) * ab.sentido * separacion, y: ((b.x - a.x) / largo) * ab.sentido * separacion };
    return giros.map(({ eje, punta }) => ({
      a: { x: eje.x + n.x, y: eje.y + n.y },
      b: { x: 2 * eje.x - punta.x + n.x, y: 2 * eje.y - punta.y + n.y },
    }));
  }
  if (apertura === "plegable") {
    // Dos paños por hoja, doblados contra la jamba: cada uno mide la mitad de la hoja.
    return giros.flatMap((h) => {
      const g = girada(h);
      const doblez = {
        x: h.eje.x + (h.punta.x - h.eje.x) * 0.1 + (g.x - h.eje.x) * 0.49,
        y: h.eje.y + (h.punta.y - h.eje.y) * 0.1 + (g.y - h.eje.y) * 0.49,
      };
      return [
        { a: h.eje, b: doblez },
        { a: doblez, b: { x: h.eje.x + (h.punta.x - h.eje.x) * 0.2, y: h.eje.y + (h.punta.y - h.eje.y) * 0.2 } },
      ];
    });
  }
  return giros.map((h) => ({ a: h.eje, b: girada(h) }));
}

/** El barrido de las hojas que giran, como arco de SVG (`giro` es su «sweep-flag»). Cerrada o si no gira, ninguno. */
export function arcosPuerta(ab: Abertura, desde: Punto, hasta: Punto): Array<{ desde: Punto; hasta: Punto; radio: number; giro: 0 | 1 }> {
  const apertura = ab.apertura ?? "abatible";
  if (!ab.abierta || (apertura !== "abatible" && apertura !== "vaiven")) return [];
  const { a, b } = partesPuerta(ab, desde, hasta);
  const giros = girosDePuerta(ab, a, b);
  const todos = apertura === "vaiven" ? [...giros, ...giros.map((h) => ({ ...h, giro: -h.giro }))] : giros;
  return todos.map((h) => ({ desde: h.punta, hasta: girada(h), radio: distancia(h.eje, h.punta), giro: h.giro > 0 ? 1 : 0 }));
}

/** ¿La hoja, donde está, tapa la vista? El vidrio no, y la corrediza abierta queda contra el muro. */
const hojaTapa = (ab: Abertura) => ab.material !== "vidrio" && !(ab.abierta && ab.apertura === "corrediza");

/**
 * Todo lo que tapa, en metros: cada muro partido por sus aberturas (el antepecho y el
 * dintel siguen tapando), las hojas de las puertas que no son de vidrio, las ventanas opacas y
 * los costados de cada obstáculo. La cancelería fija es de vidrio: no tapa.
 */
export function tapasDelPlano(plano: Pick<Plano, "muros" | "aberturas" | "obstaculos" | "escala">): Tapa[] {
  const tapas: Tapa[] = [];
  for (const muro of plano.muros) {
    if (muro.tipo !== "muro") continue;
    const a = aMetros(muro.a, plano.escala);
    const b = aMetros(muro.b, plano.escala);
    const en = (t: number): Punto => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    const tramo = (t0: number, t1: number, baseM: number, topeM: number, origen = muro.id) => {
      if (t1 - t0 > 1e-4 && topeM - baseM > 1e-3) tapas.push({ a: en(t0), b: en(t1), baseM, topeM, origen });
    };
    const huecos = plano.aberturas
      .filter((x) => x.muroId === muro.id)
      .map((x) => ({ ...x, desde: Math.max(0, Math.min(x.desde, x.hasta)), hasta: Math.min(1, Math.max(x.desde, x.hasta)) }))
      .sort((x, y) => x.desde - y.desde);
    let cursor = 0;
    for (const h of huecos) {
      const desde = Math.max(h.desde, cursor);
      if (h.hasta <= desde) continue;
      tramo(cursor, desde, 0, muro.alturaM);
      tramo(desde, h.hasta, 0, Math.min(h.baseM, muro.alturaM));
      tramo(desde, h.hasta, Math.min(h.baseM + h.alturaM, muro.alturaM), muro.alturaM);
      if (h.tipo === "puerta") {
        const topeM = Math.min(h.baseM + h.alturaM - (h.fijoArribaM ?? 0), muro.alturaM);
        for (const hoja of hojaTapa(h) ? hojasPuerta(h, en(desde), en(h.hasta)) : []) {
          tapas.push({ ...hoja, baseM: h.baseM, topeM, origen: h.id });
        }
      } else if (h.tipo === "ventana" && !h.transparente) {
        tramo(desde, h.hasta, h.baseM, Math.min(h.baseM + h.alturaM, muro.alturaM), h.id);
      }
      cursor = h.hasta;
    }
    tramo(cursor, 1, 0, muro.alturaM);
  }
  for (const o of plano.obstaculos) {
    const pts = o.puntos.map((p) => aMetros(p, plano.escala));
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (distancia(a, b) > 1e-4) tapas.push({ a, b, baseM: 0, topeM: o.alturaM, origen: o.id });
    }
  }
  return tapas;
}

/* ── Validación al guardar ──────────────────────────────────────────────────────── */

/** Problemas del plano en palabras para quien lo dibuja. Vacío si está bien. */
export function problemasDelPlano(plano: Plano): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  const muros = new Map(plano.muros.map((m) => [m.id, m]));
  for (const m of plano.muros) {
    if (ids.has(m.id)) out.push(`El muro ${m.id} está repetido.`);
    ids.add(m.id);
    if (distancia(m.a, m.b) * plano.escala.metrosPorPx < 0.05) out.push(`El muro ${m.id} no tiene largo.`);
    if (!(m.alturaM > 0)) out.push(`El muro ${m.id} no tiene altura.`);
  }
  for (const ab of plano.aberturas) {
    const m = muros.get(ab.muroId);
    if (!m) {
      out.push(`La ${ab.tipo} ${ab.id} no está en ningún muro.`);
      continue;
    }
    if (ab.hasta - ab.desde < 0.001) out.push(`La ${ab.tipo} ${ab.id} no tiene ancho.`);
    if (ab.baseM + ab.alturaM > m.alturaM + 1e-6) out.push(`La ${ab.tipo} ${ab.id} es más alta que su muro.`);
    const encimada = plano.aberturas.some(
      (o) => o !== ab && o.muroId === ab.muroId && o.desde < ab.hasta && o.hasta > ab.desde,
    );
    if (encimada) out.push(`La ${ab.tipo} ${ab.id} se encima con otra del mismo muro.`);
  }
  const numeros = new Set<number>();
  for (const c of plano.camaras) {
    if (numeros.has(c.numero)) out.push(`Hay dos cámaras con el número ${c.numero}.`);
    numeros.add(c.numero);
    if (!(c.distanciaM > 0)) out.push(`La cámara ${c.numero} no tiene alcance.`);
    if (!(c.alturaM > 0)) out.push(`La cámara ${c.numero} no tiene altura de montaje.`);
    if (!c.lentes.length) out.push(`La cámara ${c.numero} no tiene lente.`);
  }
  return out;
}

/** Siguiente número libre para una cámara nueva. */
export function siguienteNumero(camaras: Pick<CamaraPlano, "numero">[]): number {
  return camaras.reduce((max, c) => Math.max(max, c.numero), 0) + 1;
}
