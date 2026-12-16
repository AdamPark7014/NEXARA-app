/**
 * Saldo de viáticos del personal (punto 7.3 de la reestructura).
 *
 * Adam, 13-12-2026: «Pueden solicitar viáticos, pueden ver los viáticos que tienen asignados, ir comprobando gastos
 * que van teniendo. Como que, por ejemplo, ahí les aparece cuánto tienen para gastar. Si no tienen para gastar, pues
 * van y lo ponen y se les aprueba». La suma vive en la API (`GET viatics/panel/mio` → `saldo`); aquí solo se decide
 * qué dice cada cifra.
 */
import { erpFetch } from "@/lib/erp-api";
import { pesos2 } from "@/lib/costos";

export type SaldoViaticos = {
  /** Dinero ya entregado que aún no comprueba. */
  paraGastar: number;
  porComprobar: number;
  /** Aprobado, todavía sin entregar. */
  porRecibir: number;
  porRecibirCuantos: number;
  /** Pedido, sin respuesta. */
  porAprobar: number;
  porAprobarCuantos: number;
};

const CAMPOS: Array<keyof SaldoViaticos> = ["paraGastar", "porComprobar", "porRecibir", "porRecibirCuantos", "porAprobar", "porAprobarCuantos"];

/** `null` si la respuesta no trae saldo (API vieja): mejor las cifras de siempre que ceros inventados. */
export function leerSaldo(data: unknown): SaldoViaticos | null {
  const crudo = (data as { saldo?: Record<string, unknown> } | null)?.saldo;
  if (!crudo || typeof crudo !== "object") return null;
  const numero = (v: unknown) => {
    const n = Number(v ?? 0);
    return Number.isFinite(n) ? n : 0;
  };
  return Object.fromEntries(CAMPOS.map((c) => [c, numero(crudo[c])])) as SaldoViaticos;
}

export async function obtenerMiSaldoViaticos(token: string): Promise<SaldoViaticos | null> {
  return leerSaldo(await erpFetch<unknown>("viatics/panel/mio", token));
}

export type CifraSaldo = {
  clave: "paraGastar" | "porRecibir" | "porAprobar";
  label: string;
  value: string;
  hint: string;
  tone: "default" | "brand" | "warning";
};

/** Tres cifras, en el orden en que se mueve el dinero: lo que trae, lo que viene y lo que pidió. */
export function cifrasDeMiSaldo(s: SaldoViaticos): CifraSaldo[] {
  return [
    {
      clave: "paraGastar",
      label: "Tienes para gastar",
      value: pesos2(s.paraGastar),
      hint: s.porComprobar
        ? `${s.porComprobar} ${s.porComprobar === 1 ? "viático" : "viáticos"} por comprobar con ticket`
        : "Si necesitas, solicita un viático",
      tone: s.paraGastar > 0 ? "brand" : "default",
    },
    {
      clave: "porRecibir",
      label: "Por recibir",
      value: pesos2(s.porRecibir),
      hint: s.porRecibirCuantos
        ? `${s.porRecibirCuantos} ${s.porRecibirCuantos === 1 ? "aprobado" : "aprobados"}, falta que te lo entreguen`
        : "Nada aprobado en espera",
      tone: "default",
    },
    {
      clave: "porAprobar",
      label: "Por aprobar",
      value: pesos2(s.porAprobar),
      hint: s.porAprobarCuantos
        ? `${s.porAprobarCuantos} ${s.porAprobarCuantos === 1 ? "solicitud" : "solicitudes"} esperando respuesta`
        : "Sin solicitudes en espera",
      tone: s.porAprobarCuantos ? "warning" : "default",
    },
  ];
}
