import { describe, expect, it } from "vitest";
import { presentSidebarGroups } from "./sidebar-presentation";

describe("Por estrenar ya no aparta módulos (Adam, 11-12-2026)", () => {
  it("almacén y herramientas sin registros van en Recursos, no al final", () => {
    const grupos = presentSidebarGroups(
      [{ title: "Operación", items: [{ id: "pizarra" }, { id: "erp-almacen" }, { id: "erp-herramientas" }] }],
      "erp",
      new Set(["erp-almacen", "erp-herramientas"]),
    );
    expect(grupos.map((g) => g.title)).toEqual(["Trabajo", "Recursos"]);
    expect(grupos[1]!.items.map((i) => i.id)).toEqual(["erp-herramientas", "erp-almacen"]);
  });
});
