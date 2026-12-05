/**
 * Dinero · reglas puras de presentación (Inicio del director, Hoy y vista ejecutiva).
 * Todo sale de `GET accounting/dinero`: aquí solo se arma el texto de cada cifra. No se calcula nada nuevo.
 */
import { pesos } from "./inicio-reglas";
import type { DineroResumen } from "./dinero-api";

export type CifraDeDinero = {
  clave: "caja" | "porCobrar" | "porPagar";
  etiqueta: string;
  valor: string;
  pie: string;
  /** Rojo/ámbar: la API avisó que la caja no alcanza (solo en «Caja»). */
  aviso: boolean;
  href: string;
};

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Lo que más pesa en «Por pagar», dicho en una línea: «Proveedores $x · nómina $y». Sin partes en cero. */
export function pieDePorPagar(p: DineroResumen["porPagar"]): string {
  const partes = [
    p.proveedores > 0 ? `Proveedores ${pesos(p.proveedores)}` : null,
    p.nomina > 0 ? `Nómina ${pesos(p.nomina)}` : null,
    p.gastos > 0 ? `Gastos ${pesos(p.gastos)}` : null,
    p.viaticos > 0 ? `Viáticos ${pesos(p.viaticos)}` : null,
  ].filter(Boolean) as string[];
  return partes.length ? partes.join(" · ") : "Nada por pagar";
}

/** Las tres cifras en el orden de lectura: lo que hay, lo que entra y lo que sale. */
export function cifrasDeDinero(d: DineroResumen): CifraDeDinero[] {
  const cuentas = d.caja.cuentas.length;
  return [
    {
      clave: "caja",
      etiqueta: "Caja",
      valor: pesos(d.caja.total),
      pie: d.alerta ?? (cuentas ? `${plural(cuentas, "cuenta de banco", "cuentas de banco")} · capital de trabajo ${pesos(d.capitalDeTrabajo)}` : `Capital de trabajo ${pesos(d.capitalDeTrabajo)}`),
      aviso: Boolean(d.alerta),
      href: "/erp/banking",
    },
    {
      clave: "porCobrar",
      etiqueta: "Por cobrar",
      valor: pesos(d.porCobrar),
      pie: d.porCobrar > 0 ? "Facturas emitidas abiertas" : "Cobranza al día",
      aviso: false,
      href: "/erp/invoicing",
    },
    {
      clave: "porPagar",
      etiqueta: "Por pagar",
      valor: pesos(d.porPagar.total),
      pie: pieDePorPagar(d.porPagar),
      aviso: false,
      href: "/erp/contabilidad",
    },
  ];
}

export type StatDeDinero = { clave: "caja" | "porCobrar" | "porPagar"; etiqueta: string; monto: number; sub: string; aviso: boolean; href: string };

/**
 * Los mismos tres cuadros para los tableros de DashKit (vista ejecutiva y Hoy): el importe lo pinta el tablero con su
 * propio formato; aquí va la frase de abajo. `vencidas` es el conteo de facturas vencidas que ya trae el tablero
 * (`null` si no lo tiene); `formato` es el formato corto de ese tablero.
 */
export function statsDeDinero(d: DineroResumen, opciones: { vencidas: number | null; formato: (n: number) => string }): StatDeDinero[] {
  const { vencidas, formato } = opciones;
  return [
    {
      clave: "caja",
      etiqueta: "Caja",
      monto: d.caja.total,
      sub: d.alerta ?? `Capital de trabajo ${formato(d.capitalDeTrabajo)}`,
      aviso: Boolean(d.alerta),
      href: "/erp/banking",
    },
    {
      clave: "porCobrar",
      etiqueta: "Por cobrar",
      monto: d.porCobrar,
      sub: vencidas && vencidas > 0 ? plural(vencidas, "factura vencida", "facturas vencidas") : d.porCobrar > 0 ? "Facturas emitidas abiertas" : "Cobranza al día",
      aviso: Boolean(vencidas && vencidas > 0),
      href: "/erp/invoicing",
    },
    { clave: "porPagar", etiqueta: "Por pagar", monto: d.porPagar.total, sub: pieDePorPagar(d.porPagar), aviso: false, href: "/erp/contabilidad" },
  ];
}
