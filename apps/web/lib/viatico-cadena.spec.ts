import { describe, expect, it } from "vitest";
import { cadenaDeViatico } from "./viatico-cadena";

const base = { usuario: { id: 5, nombre: "Iván Camargo" } };
const estados = (v: Parameters<typeof cadenaDeViatico>[0]) => cadenaDeViatico(v).map((p) => `${p.etiqueta}:${p.estado}`);

describe("cadenaDeViatico", () => {
  it("recién pedido: lo pidió la persona y le toca a coordinación", () => {
    expect(estados({ ...base, estatus: "Pendiente" })).toEqual([
      "Lo pidió Iván:hecho",
      "Coordinación:actual",
      "Dirección:pendiente",
      "Depósito:pendiente",
      "Comprobación:pendiente",
    ]);
  });

  it("usa los nombres de quien aprobó cuando vienen en el rastro", () => {
    const c = cadenaDeViatico({
      ...base,
      estatus: "Aprobado_Coordinador",
      approvalTrail: [{ action: "approve", userName: "Lizeth Antonio Herrera", at: "2026-12-16T18:00:00Z" }],
    });
    expect(c.map((p) => `${p.etiqueta}:${p.estado}`)).toEqual([
      "Lo pidió Iván:hecho",
      "Lizeth:hecho",
      "Dirección:actual",
      "Depósito:pendiente",
      "Comprobación:pendiente",
    ]);
  });

  it("pagado sin ticket espera la comprobación; con ticket todo queda hecho", () => {
    expect(estados({ ...base, estatus: "Pagado" }).slice(3)).toEqual(["Depósito:hecho", "Comprobación:actual"]);
    expect(estados({ ...base, estatus: "Pagado", comprobante: "/x.jpg" }).every((e) => e.endsWith(":hecho"))).toBe(true);
  });

  it("rechazado marca el paso donde se detuvo", () => {
    expect(estados({ ...base, estatus: "Rechazado", approvalStep: 0 })[1]).toBe("Coordinación:rechazado");
    expect(estados({ ...base, estatus: "Rechazado", approvalStep: 1 })[2]).toBe("Dirección:rechazado");
  });
});
