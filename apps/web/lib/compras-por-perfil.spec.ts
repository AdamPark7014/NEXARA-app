import { describe, expect, it } from "vitest";
import { getErpInventorySectionConfig } from "./section-views";

const con = (roleKey: string) => getErpInventorySectionConfig({ roleKey, email: "alguien@ejemplo.test" } as never, "procurement");

describe("Compras: los botones son los que la API acepta", () => {
  it("el supervisor general consulta, sin crear ni aprobar", () => {
    expect(con("dir_operaciones")).toMatchObject({ viewMode: "manage", canCreate: false, canEdit: false, canApprove: false });
  });

  it("el personal administrativo pide y arma órdenes, sin aprobar", () => {
    expect(con("administrativo")).toMatchObject({ canCreate: true, canEdit: true, canApprove: false, canDelete: false });
  });

  it("coordinación administrativa ya no aprueba compras: solo viáticos y vehículos (Adam, 28-12-2026)", () => {
    expect(con("coord_admin").canApprove).toBe(false);
  });
});
