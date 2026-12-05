import { describe, expect, it } from "vitest";
import type { DineroResumen } from "./dinero-api";
import { puedeVerDinero } from "./dinero-api";
import { cifrasDeDinero, pieDePorPagar, statsDeDinero } from "./dinero-reglas";

const base: DineroResumen = {
  hoy: "2026-12-04",
  caja: { total: 120000.5, cuentas: [{ id: 1, nombre: "BBVA", saldo: 120000.5, moneda: "MXN" }] },
  porCobrar: 80000,
  porPagar: { proveedores: 30000, nomina: 25000, gastos: 0, viaticos: 1840, total: 56840 },
  capitalDeTrabajo: 143160.5,
  flujo13: [],
  alerta: null,
};

describe("cifrasDeDinero", () => {
  it("caja, por cobrar y por pagar con lo que dice la API, sin recalcular", () => {
    const [caja, cobrar, pagar] = cifrasDeDinero(base);
    expect(caja).toMatchObject({ clave: "caja", etiqueta: "Caja", valor: "$120,000.50", aviso: false });
    expect(caja!.pie).toBe("1 cuenta de banco · capital de trabajo $143,160.50");
    expect(cobrar).toMatchObject({ clave: "porCobrar", valor: "$80,000.00", pie: "Facturas emitidas abiertas" });
    expect(pagar).toMatchObject({ clave: "porPagar", valor: "$56,840.00" });
  });

  it("la alerta de la API sustituye al pie de la caja y la marca", () => {
    const [caja] = cifrasDeDinero({ ...base, alerta: "La caja no alcanza la semana del 2026-12-14" });
    expect(caja).toMatchObject({ aviso: true, pie: "La caja no alcanza la semana del 2026-12-14" });
  });

  it("sin nada por cobrar dice que la cobranza está al día; sin cuentas, solo el capital de trabajo", () => {
    const [caja, cobrar] = cifrasDeDinero({ ...base, porCobrar: 0, caja: { total: 0, cuentas: [] } });
    expect(cobrar!.pie).toBe("Cobranza al día");
    expect(caja!.pie).toBe("Capital de trabajo $143,160.50");
  });
});

describe("pieDePorPagar", () => {
  it("lista solo las partes con importe", () => {
    expect(pieDePorPagar(base.porPagar)).toBe("Proveedores $30,000.00 · Nómina $25,000.00 · Viáticos $1,840.00");
    expect(pieDePorPagar({ proveedores: 0, nomina: 0, gastos: 0, viaticos: 0, total: 0 })).toBe("Nada por pagar");
  });
});

describe("puedeVerDinero: los permisos de la API", () => {
  it("contabilidad.view, contabilidad.manage o accounting.view; el resto no", () => {
    expect(puedeVerDinero({ permissions: ["contabilidad.view"] })).toBe(true);
    expect(puedeVerDinero({ permissions: ["contabilidad.manage"] })).toBe(true);
    expect(puedeVerDinero({ permissions: ["accounting.view"] })).toBe(true);
    expect(puedeVerDinero({ permissions: ["clientes.view"] })).toBe(false);
    expect(puedeVerDinero(null)).toBe(false);
    expect(puedeVerDinero({ isSuperAdmin: true })).toBe(true);
  });
});

describe("statsDeDinero (vista ejecutiva y Hoy)", () => {
  const formato = (n: number) => `$${Math.round(n / 1000)} mil`;

  it("trae el importe de la API y la frase de abajo con el formato corto del tablero", () => {
    const [caja, cobrar, pagar] = statsDeDinero(base, { vencidas: null, formato });
    expect(caja).toMatchObject({ monto: 120000.5, sub: "Capital de trabajo $143 mil", aviso: false });
    expect(cobrar).toMatchObject({ monto: 80000, sub: "Facturas emitidas abiertas", aviso: false });
    expect(pagar).toMatchObject({ monto: 56840, aviso: false });
    // Cada cifra abre su lista (una cifra clave sin enlace no deja actuar sobre ella).
    expect([caja!.href, cobrar!.href, pagar!.href]).toEqual(["/erp/banking", "/erp/invoicing", "/erp/contabilidad"]);
  });

  it("las facturas vencidas del tablero pasan a ámbar y la alerta de caja manda sobre el capital de trabajo", () => {
    const [caja, cobrar] = statsDeDinero({ ...base, alerta: "La caja no alcanza la semana del 2026-12-14" }, { vencidas: 2, formato });
    expect(caja).toMatchObject({ sub: "La caja no alcanza la semana del 2026-12-14", aviso: true });
    expect(cobrar).toMatchObject({ sub: "2 facturas vencidas", aviso: true });
    expect(statsDeDinero(base, { vencidas: 1, formato })[1]!.sub).toBe("1 factura vencida");
  });
});
