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

  it("coordinación administrativa las lleva completas", () => {
    expect(con("coord_admin")).toMatchObject({ canCreate: true, canApprove: true });
  });
});
