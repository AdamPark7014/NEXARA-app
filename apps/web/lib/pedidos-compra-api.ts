import { erpFetch } from "@/lib/erp-api";

/**
 * «Pedir compra» en Almacén (Adam, 24-12-2026: Iván, Luis y David). Quién puede y qué ve lo decide la API
 * (`GET/POST me/pedidos-compra`): solo lo propio, sin costos ni proveedores.
 */
export type PedidoCompra = {
  id: number;
  folio: string;
  titulo: string;
  detalle: string | null;
  urgente: boolean;
  estado: string;
  estadoTexto: string;
  paraCuando: string | null;
  pedidoAt: string;
  decididoAt: string | null;
  decidio: string | null;
  motivoRechazo: string | null;
  puedeCancelar: boolean;
  materiales: Array<{ id: number; descripcion: string; cantidad: number; notas: string | null }>;
};

export type MisPedidosCompra = { puedePedir: boolean; pedidos: PedidoCompra[] };

export type RenglonCompra = { clave: number; material: string; cantidad: string };
export type FormPedidoCompra = { para: string; renglones: RenglonCompra[]; paraCuando: string; urgente: boolean; detalle: string };

export function formPedidoVacio(): FormPedidoCompra {
  return { para: "", renglones: [{ clave: 1, material: "", cantidad: "1" }], paraCuando: "", urgente: false, detalle: "" };
}

const cantidadDe = (texto: string): number => Number(texto.replace(",", ".").trim());

/** Lo que falta para poder mandarlo, en palabras; `null` si ya está. Los renglones en blanco no cuentan. */
export function faltaEnPedido(f: FormPedidoCompra): string | null {
  if (f.para.trim().length < 3) return "Escribe para qué es la compra";
  const escritos = f.renglones.filter((r) => r.material.trim());
  if (!escritos.length) return "Agrega al menos un material";
  const malo = escritos.find((r) => !(cantidadDe(r.cantidad) > 0));
  return malo ? `Revisa la cantidad de «${malo.material.trim()}»` : null;
}

export function cuerpoDePedido(f: FormPedidoCompra) {
  return {
    title: f.para.trim(),
    priority: f.urgente ? "URGENTE" : "NORMAL",
    ...(f.detalle.trim() ? { description: f.detalle.trim() } : {}),
    ...(f.paraCuando ? { requiredDate: f.paraCuando } : {}),
    items: f.renglones
      .filter((r) => r.material.trim())
      .map((r) => ({ description: r.material.trim(), quantity: cantidadDe(r.cantidad) })),
  };
}

export const listarMisPedidos = (token: string) => erpFetch<MisPedidosCompra>("me/pedidos-compra", token);

export const pedirCompra = (token: string, f: FormPedidoCompra) =>
  erpFetch<PedidoCompra>("me/pedidos-compra", token, { method: "POST", body: JSON.stringify(cuerpoDePedido(f)) });

export const cancelarPedido = (token: string, id: number) =>
  erpFetch<PedidoCompra>(`me/pedidos-compra/${id}/cancelar`, token, { method: "POST", body: "{}" });
