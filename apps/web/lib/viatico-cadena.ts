/**
 * La cadena de un viático como la enseña la maqueta (tanda 4): lo pidió la persona → project
 * manager → dirección → depósito → comprobación (21-12-2026). Se lee del estatus que manda la API y del
 * rastro `approvalTrail`: con una firma ya va en dirección, y donde alguien firmó se pone su nombre.
 */
import { comprobacionDe, type ViaticoBandeja } from "./viaticos-bandeja";

export type EstadoPaso = "hecho" | "actual" | "pendiente" | "rechazado";
export type PasoViatico = { id: string; etiqueta: string; estado: EstadoPaso };

/** A quién se espera según la API: «Project manager», «Dirección» o el nombre del arquitecto que lleva el proyecto. */
type Espera = { espera?: string } | null;

type EntradaRastro = { action?: string; userName?: string };

export type ViaticoCadena = {
  estatus?: string;
  approvalStep?: number | null;
  approvalTrail?: unknown;
  comprobante?: string | null;
  ticketEvidenciaUrl?: string | null;
  usuario?: { nombre?: string } | null;
  liquidacion?: ViaticoBandeja["liquidacion"];
  puedeDecidir?: Espera;
};

const primerNombre = (n?: string | null) => (n ?? "").trim().split(/\s+/)[0] || "";

function aprobaciones(raw: unknown): EntradaRastro[] {
  if (!Array.isArray(raw)) return [];
  // Una decisión regresada empieza de cero: lo firmado antes ya no cuenta.
  const desde = raw.reduce<number>((n, e, i) => ((e as EntradaRastro | null)?.action === "revert" ? i + 1 : n), 0);
  return raw.slice(desde).filter((e): e is EntradaRastro => Boolean(e) && typeof e === "object" && /aprob|approve/i.test(String((e as EntradaRastro).action ?? "")));
}

/** Un viático abierto que ya trae la firma del project manager: falta la de dirección. */
export function conPrimeraFirma(v: ViaticoCadena): boolean {
  return v.estatus === "Pendiente" && aprobaciones(v.approvalTrail).length > 0;
}

/** El arquitecto al que se espera, por su nombre; vacío si le toca al project manager o a dirección. */
function arquitectoQueFalta(v: ViaticoCadena): string {
  const espera = v.puedeDecidir?.espera ?? "";
  return v.estatus === "Pendiente" && !["", "Project manager", "Dirección"].includes(espera) ? primerNombre(espera) : "";
}

/** Con quién está un viático por autorizar, para decir «Con …» y «Está con …». */
export function conQuienEsta(v: ViaticoCadena): string {
  if (conPrimeraFirma(v) || v.estatus === "Aprobado_Coordinador" || v.puedeDecidir?.espera === "Dirección") return "Dirección";
  return arquitectoQueFalta(v) || "encargado de proyectos";
}

export function cadenaDeViatico(v: ViaticoCadena): PasoViatico[] {
  const st = v.estatus ?? "Pendiente";
  const firmas = aprobaciones(v.approvalTrail);
  const nivel = st === "Pendiente" ? (firmas.length ? 2 : 1) : st === "Aprobado_Coordinador" ? 2 : st === "Aprobado" ? 3 : st === "Pagado" ? 4 : 0;
  const quien = primerNombre(v.usuario?.nombre);

  const pasos: Array<{ id: string; etiqueta: string }> = [
    { id: "pidio", etiqueta: quien ? `Lo pidió ${quien}` : "Solicitud" },
    { id: "coordinacion", etiqueta: primerNombre(firmas[0]?.userName) || arquitectoQueFalta(v) || "Encargado de proyectos" },
    { id: "direccion", etiqueta: primerNombre(firmas[1]?.userName) || "Dirección" },
    { id: "deposito", etiqueta: "Depósito" },
    { id: "comprobacion", etiqueta: "Comprobación" },
  ];

  if (st === "Rechazado") {
    const donde = Math.min(Math.max(Number(v.approvalStep ?? 0), 0), 1) + 1;
    return pasos.map((p, i) => ({ ...p, estado: i < donde ? "hecho" : i === donde ? "rechazado" : "pendiente" }));
  }
  const actual = nivel === 4 && comprobacionDe(v) === "COMPLETA" ? 5 : nivel;
  return pasos.map((p, i) => ({ ...p, estado: i < actual ? "hecho" : i === actual ? "actual" : "pendiente" }));
}
