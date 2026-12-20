import { describe, expect, it } from "vitest";
import { MENTION_KIND_ICON } from "@/components/chat/ChatDialogs";
import { MOSAICO_TIPO } from "@/components/chat/EntityCards";
import { ETIQUETA_TIPO, LISTA_DE_TIPO, PESTANAS_LIGAR, refsDelMensaje, tipoDeRuta, type TipoLiga } from "./ligas";

describe("ligas del chat: recibo de nómina", () => {
  it("la ruta del recibo es una liga de tipo «recibo»", () => {
    expect(tipoDeRuta("/erp/recibos-nomina/12")).toBe("recibo");
    expect(tipoDeRuta("/erp/recibos-nomina/12/")).toBe("recibo");
    // La lista, un id que no es número y otra ruta parecida no son un recibo concreto.
    expect(tipoDeRuta("/erp/recibos-nomina")).toBeNull();
    expect(tipoDeRuta("/erp/recibos-nomina/abc")).toBeNull();
    expect(tipoDeRuta("/erp/recibos-nomina/12/correos")).toBeNull();
    expect(tipoDeRuta("/crm/recibos-nomina/12")).toBeNull();
  });

  it("dice «Recibo de nómina» y su lista", () => {
    expect(ETIQUETA_TIPO.recibo).toBe("Recibo de nómina");
    expect(LISTA_DE_TIPO.recibo).toBe("/erp/recibos-nomina");
  });

  it("la pastilla del selector trae la ruta y el folio de la etiqueta", () => {
    const refs = refsDelMensaje("Mira [RN-2026-00012 · Semana 14 al 20 dic](/erp/recibos-nomina/4) y confírmame");
    expect(refs).toEqual([{ ref: "/erp/recibos-nomina/4", tipo: "recibo", folio: "RN-2026-00012" }]);
  });

  it("la pastilla gana sobre el mismo folio escrito suelto; el suelto se pide por folio", () => {
    const refs = refsDelMensaje("[RN-2026-00012](/erp/recibos-nomina/4) ya, y falta RN-2026-00013 y de nuevo RN-2026-00012");
    expect(refs.map((r) => r.ref)).toEqual(["/erp/recibos-nomina/4", "folio:RN-2026-00013"]);
    expect(refs[1]).toMatchObject({ tipo: "recibo", folio: "RN-2026-00013" });
  });

  it("aparece en el selector «Ligar» con su kind del API", () => {
    const pestana = PESTANAS_LIGAR.find((p) => p.kind === "PAYROLL_RECEIPT");
    expect(pestana).toMatchObject({ kind: "PAYROLL_RECEIPT", etiqueta: "Recibos" });
    expect(pestana?.buscar).toMatch(/RN-/);
  });

  it("cada pestaña del selector tiene su ícono, y el del recibo no es el de la factura", () => {
    for (const p of PESTANAS_LIGAR) expect(MENTION_KIND_ICON[p.kind]).toBeTruthy();
    expect(MENTION_KIND_ICON.PAYROLL_RECEIPT).not.toBe(MENTION_KIND_ICON.INVOICE);
  });

  it("la tarjeta del recibo tiene mosaico propio (módulo de nómina)", () => {
    expect(MOSAICO_TIPO.recibo).toEqual({ tinta: "nomina", glifo: "receipt" });
    const tipos: TipoLiga[] = ["actividad", "evidencia", "cotizacion", "cliente", "proyecto", "asistencia", "viatico", "factura", "recibo"];
    for (const t of tipos) {
      expect(MOSAICO_TIPO[t]).toBeTruthy();
      expect(ETIQUETA_TIPO[t]).toBeTruthy();
      expect(LISTA_DE_TIPO[t]).toMatch(/^\/erp\//);
    }
  });
});
