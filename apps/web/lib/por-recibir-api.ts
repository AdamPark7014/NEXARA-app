import { erpFetch } from "@/lib/erp-api";

/**
 * «Por recibir» en Almacén: órdenes de compra aprobadas que esperan mercancía, sin precios. Quién puede lo dice la API
 * (`GET/POST stock/por-recibir`). Mismas reglas que `PorRecibirRules.kt` y `PorRecibirReglas.swift`.
 */
export type PartidaPorRecibir = {
  id: number;
  descripcion: string;
  sku: string | null;
  unidad: string | null;
  /** Sin producto del catálogo se da por recibida, pero no suma existencias. */
  enCatalogo: boolean;
  pedido: number;
  recibido: number;
  falta: number;
};

export type OrdenPorRecibir = {
  id: number;
  folio: string;
  proveedor: string | null;
  esperada: string | null;
  atrasada: boolean;
  enParte: boolean;
  partidas: PartidaPorRecibir[];
};

/** Lo que se recibió hace poco: de aquí se deshace una recepción equivocada. */
export type RecepcionReciente = {
  id: number;
  folio: string;
  orden: string;
  proveedor: string | null;
  /** `AAAA-MM-DD`. */
  dia: string;
  quien: string | null;
  articulos: Array<{ descripcion: string; cantidad: number }>;
};

export type PorRecibir = {
  puedeRecibir: boolean;
  ordenes: OrdenPorRecibir[];
  almacenes: Array<{ id: number; nombre: string }>;
  recibidas?: RecepcionReciente[];
};
export type Captura = Record<number, string>;

const redondo = (n: number) => Math.round(n * 10_000) / 10_000;

/** Empieza en lo que falta: lo normal es que llegue completo. */
export function capturaInicial(o: OrdenPorRecibir): Captura {
  return Object.fromEntries(o.partidas.map((p) => [p.id, String(redondo(p.falta))]));
}

/** Vacío es cero (no llegó); `null` si no es una cantidad. */
export function cantidadRecibida(escrito: string | undefined): number | null {
  const n = Number((escrito ?? "").trim().replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Lo que impide registrarlo; `null` si ya está. */
export function problemaAlRecibir(o: OrdenPorRecibir, captura: Captura): string | null {
  let llego = false;
  for (const p of o.partidas) {
    const n = cantidadRecibida(captura[p.id]);
    if (n === null) return `Revisa la cantidad de «${p.descripcion}»`;
    if (n > p.falta) return `De «${p.descripcion}» solo faltan ${redondo(p.falta)}. Si llegó de más, regístralo como entrada.`;
    if (n > 0) llego = true;
  }
  return llego ? null : "Indica al menos una cantidad que haya llegado";
}

/** Lo que se confirma antes de registrar: qué sigue faltando. */
export function loQueFaltara(o: OrdenPorRecibir, captura: Captura): string {
  const faltan = o.partidas
    .map((p) => ({ p, resto: redondo(p.falta - (cantidadRecibida(captura[p.id]) ?? 0)) }))
    .filter(({ resto }) => resto > 0)
    .map(({ p, resto }) => `${resto} × ${p.descripcion}`);
  return faltan.length ? `Quedan por llegar: ${faltan.join(", ")}.` : "Con esto la orden queda completa.";
}

export function cuerpoDeRecepcion(o: OrdenPorRecibir, captura: Captura, almacenId: number | null, nota: string) {
  return {
    partidas: o.partidas.map((p) => ({ id: p.id, cantidad: cantidadRecibida(captura[p.id]) ?? 0 })).filter((p) => p.cantidad > 0),
    ...(almacenId ? { almacenId } : {}),
    ...(nota.trim() ? { nota: nota.trim() } : {}),
  };
}

export const listarPorRecibir = (token: string) => erpFetch<PorRecibir>("stock/por-recibir", token);

export const recibirOrden = (token: string, id: number, cuerpo: ReturnType<typeof cuerpoDeRecepcion>) =>
  erpFetch<{ id: number; folio: string; orden: string | null; completa: boolean }>(`stock/por-recibir/${id}`, token, {
    method: "POST",
    body: JSON.stringify(cuerpo),
  });
