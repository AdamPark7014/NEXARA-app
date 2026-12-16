import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { middleware } from "../middleware";

/**
 * 9.1 (Adam, 13-12-2026): «su subdominio de ventas, como ventas.nexara.com.mx». La plataforma vive en un
 * solo host (app.), así que ventas. es la puerta: lleva directo a Ventas y la sesión es la misma de siempre.
 */
const pedir = (url: string) => middleware(new NextRequest(url, { headers: { host: new URL(url).host } })) as Response;

describe("middleware · ventas.nexara.com.mx es la puerta de Ventas", () => {
  it("la raíz lleva a Ventas dentro de la plataforma", () => {
    const res = pedir("https://ventas.nexara.com.mx/");
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://app.nexara.com.mx/erp/ventas");
  });

  it("una ruta de la plataforma se conserva", () => {
    const res = pedir("https://ventas.nexara.com.mx/erp/ventas?vista=equipo");
    expect(res.status).toBe(308);
    expect(res.headers.get("location")).toBe("https://app.nexara.com.mx/erp/ventas?vista=equipo");
  });

  it("dentro de app., /ventas también lleva a Ventas", () => {
    const res = pedir("https://app.nexara.com.mx/ventas");
    expect([307, 308]).toContain(res.status);
    expect(res.headers.get("location")).toBe("https://app.nexara.com.mx/erp/ventas");
  });
});
