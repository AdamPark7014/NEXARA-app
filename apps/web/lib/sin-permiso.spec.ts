import { describe, expect, it } from "vitest";
import { esSinPermiso, vaciaSinPermiso } from "./sin-permiso";

const nest = (statusCode: number, message: string) => new Error(JSON.stringify({ statusCode, message }));

describe("sin permiso", () => {
  it("reconoce el 403 venga como venga y no lo confunde con una falla", () => {
    expect(esSinPermiso(nest(403, "Tu rol no puede"))).toBe(true);
    expect(esSinPermiso(new Error("HTTP 403"))).toBe(true);
    expect(esSinPermiso(Object.assign(new Error("x"), { status: 403 }))).toBe(true);
    expect(esSinPermiso(nest(500, "Internal server error"))).toBe(false);
    expect(esSinPermiso(new TypeError("Failed to fetch"))).toBe(false);
  });

  it("una lista sin permiso llega vacía; una que falló sigue fallando", async () => {
    await expect(vaciaSinPermiso(Promise.reject(nest(403, "Forbidden")))).resolves.toEqual([]);
    await expect(vaciaSinPermiso(Promise.reject(new TypeError("Failed to fetch")))).rejects.toThrow("Failed to fetch");
    await expect(vaciaSinPermiso(Promise.resolve([1]))).resolves.toEqual([1]);
  });
});
