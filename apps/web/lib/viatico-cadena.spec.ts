import { describe, expect, it } from "vitest";
import { cadenaDeViatico, conQuienEsta } from "./viatico-cadena";

const base = { usuario: { id: 5, nombre: "Iván Camargo" } };
const estados = (v: Parameters<typeof cadenaDeViatico>[0]) => cadenaDeViatico(v).map((p) => `${p.etiqueta}:${p.estado}`);

describe("cadenaDeViatico", () => {
  it("recién pedido: lo pidió la persona y le toca al project manager", () => {
    expect(estados({ ...base, estatus: "Pendiente" })).toEqual([
      "Lo pidió Iván:hecho",
      "Encargado de proyectos:actual",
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

  it("con la firma del project manager ya está con dirección, aunque el estatus siga en «Pendiente»", () => {
    const firma = { action: "approve", userName: "Eva Soto", at: "2026-12-21T18:00:00Z" };
    expect(estados({ ...base, estatus: "Pendiente", approvalTrail: [firma] }).slice(1, 3)).toEqual(["Eva:hecho", "Dirección:actual"]);
    // Si se regresó la decisión, vuelve a empezar.
    expect(estados({ ...base, estatus: "Pendiente", approvalTrail: [firma, { action: "revert" }] })[1]).toBe("Encargado de proyectos:actual");
  });

  it("en el proyecto de un arquitecto dice su nombre mientras se le espera (24-12-2026)", () => {
    const v = { ...base, estatus: "Pendiente", puedeDecidir: { espera: "Paula Rey" } };
    expect(estados(v)[1]).toBe("Paula:actual");
    expect(conQuienEsta(v)).toBe("Paula");
    expect(conQuienEsta({ ...base, estatus: "Pendiente", puedeDecidir: { espera: "Project manager" } })).toBe("encargado de proyectos");
    expect(conQuienEsta({ ...base, estatus: "Pendiente" })).toBe("encargado de proyectos");
    // Dirección cubre a quien no puede firmar lo suyo.
    expect(conQuienEsta({ ...base, estatus: "Pendiente", puedeDecidir: { espera: "Dirección" } })).toBe("Dirección");
    expect(estados({ ...base, estatus: "Pendiente", puedeDecidir: { espera: "Dirección" } })[1]).toBe("Encargado de proyectos:actual");
    const firmado = { ...v, approvalTrail: [{ action: "approve", userName: "Paula Rey" }], puedeDecidir: { espera: "Dirección" } };
    expect(conQuienEsta(firmado)).toBe("Dirección");
  });

  it("pagado sin ticket espera la comprobación; con ticket todo queda hecho", () => {
    expect(estados({ ...base, estatus: "Pagado" }).slice(3)).toEqual(["Depósito:hecho", "Comprobación:actual"]);
    expect(estados({ ...base, estatus: "Pagado", comprobante: "/x.jpg" }).every((e) => e.endsWith(":hecho"))).toBe(true);
  });

  it("rechazado marca el paso donde se detuvo", () => {
    expect(estados({ ...base, estatus: "Rechazado", approvalStep: 0 })[1]).toBe("Encargado de proyectos:rechazado");
    expect(estados({ ...base, estatus: "Rechazado", approvalStep: 1 })[2]).toBe("Dirección:rechazado");
  });
});
