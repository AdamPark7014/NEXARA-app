import { describe, expect, it } from "vitest";
import { puedeBorrarDefinitivo } from "./borrado-definitivo";

describe("puedeBorrarDefinitivo (espejo de la API)", () => {
  it("solo Christian, Getzemani y Adam", () => {
    expect(puedeBorrarDefinitivo({ email: "gerencia@nexara.com.mx" })).toBe(true);
    expect(puedeBorrarDefinitivo({ email: "Getzemani.DelValle@nexara.com.mx" })).toBe(true);
    expect(puedeBorrarDefinitivo({ email: "developer@nexara.com.mx" })).toBe(true);
    expect(puedeBorrarDefinitivo({ id: 1 })).toBe(true);
  });

  it("Iván, la cuenta de pruebas y los demás no", () => {
    expect(puedeBorrarDefinitivo({ id: 7, email: "administracion.ventas@nexara.com.mx" })).toBe(false);
    expect(puedeBorrarDefinitivo({ id: 9, email: "claudia.bernal@nexara.com.mx" })).toBe(false);
    expect(puedeBorrarDefinitivo(null)).toBe(false);
  });
});
