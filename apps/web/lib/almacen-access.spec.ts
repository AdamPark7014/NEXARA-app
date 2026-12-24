import { describe, expect, it } from "vitest";
import { permisosDeAlmacen } from "@/lib/almacen-access";
import { PERMISSIONS } from "@/lib/permissions";

describe("permisosDeAlmacen: los botones salen del permiso que revisa la API", () => {
  it("cada permiso abre lo suyo y nada más", () => {
    expect(permisosDeAlmacen({ permissions: [PERMISSIONS.STOCK_MANAGE] })).toEqual({ mover: true, almacenes: false, catalogo: false });
    expect(permisosDeAlmacen({ permissions: [PERMISSIONS.WAREHOUSE_MANAGE] })).toEqual({ mover: false, almacenes: true, catalogo: false });
    expect(permisosDeAlmacen({ permissions: [PERMISSIONS.CATALOG_MANAGE] })).toEqual({ mover: false, almacenes: false, catalogo: true });
  });

  it("quien solo consulta, o no tiene sesión, no ve ninguno", () => {
    const nada = { mover: false, almacenes: false, catalogo: false };
    expect(permisosDeAlmacen({ permissions: [] })).toEqual(nada);
    expect(permisosDeAlmacen(null)).toEqual(nada);
  });
});
