/**
 * La cadena de un viático como la enseña la maqueta (tanda 4): lo pidió la persona → coordinación
 * (Liz) → dirección (Christian) → depósito → comprobación. Se lee del estatus que ya manda la API
 * (Pendiente → Aprobado_Coordinador → Aprobado → Pagado, o Rechazado en `approvalStep`) y, si el
 * rastro `approvalTrail` trae quién aprobó, se pone su nombre.
 */
export type EstadoPaso = "hecho" | "actual" | "pendiente" | "rechazado";
export type PasoViatico = { id: string; etiqueta: string; estado: EstadoPaso };

type EntradaRastro = { action?: string; userName?: string };

export type ViaticoCadena = {
  estatus?: string;
  approvalStep?: number | null;
  approvalTrail?: unknown;
  comprobante?: string | null;
  ticketEvidenciaUrl?: string | null;
  usuario?: { nombre?: string } | null;
};

const primerNombre = (n?: string | null) => (n ?? "").trim().split(/\s+/)[0] || "";

function aprobaciones(raw: unknown): EntradaRastro[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((e): e is EntradaRastro => Boolean(e) && typeof e === "object" && /aprob|approve/i.test(String((e as EntradaRastro).action ?? "")));
}

export function cadenaDeViatico(v: ViaticoCadena): PasoViatico[] {
  const st = v.estatus ?? "Pendiente";
  const nivel = st === "Pendiente" ? 1 : st === "Aprobado_Coordinador" ? 2 : st === "Aprobado" ? 3 : st === "Pagado" ? 4 : 0;
  const conTicket = Boolean(v.comprobante || v.ticketEvidenciaUrl);
  const firmas = aprobaciones(v.approvalTrail);
  const quien = primerNombre(v.usuario?.nombre);

  const pasos: Array<{ id: string; etiqueta: string }> = [
    { id: "pidio", etiqueta: quien ? `Lo pidió ${quien}` : "Solicitud" },
    { id: "coordinacion", etiqueta: primerNombre(firmas[0]?.userName) || "Coordinación" },
    { id: "direccion", etiqueta: primerNombre(firmas[1]?.userName) || "Dirección" },
    { id: "deposito", etiqueta: "Depósito" },
    { id: "comprobacion", etiqueta: "Comprobación" },
  ];

  if (st === "Rechazado") {
    const donde = Math.min(Math.max(Number(v.approvalStep ?? 0), 0), 1) + 1;
    return pasos.map((p, i) => ({ ...p, estado: i < donde ? "hecho" : i === donde ? "rechazado" : "pendiente" }));
  }
  const actual = nivel === 4 && conTicket ? 5 : nivel;
  return pasos.map((p, i) => ({ ...p, estado: i < actual ? "hecho" : i === actual ? "actual" : "pendiente" }));
}
