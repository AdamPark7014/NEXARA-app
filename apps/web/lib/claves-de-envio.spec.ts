// @vitest-environment jsdom
import { webcrypto } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ClavesDeEnvio, VIDA_CLAVE_MS, huellaDeEnvio, llevaClave, ponerClavesDeEnvio } from "./claves-de-envio";

const claveDe = (llamada: unknown[]) => new Headers((llamada[1] as RequestInit | undefined)?.headers).get("Idempotency-Key");
const gasto = { method: "POST", headers: { Authorization: "Bearer x" }, body: JSON.stringify({ concepto: "Casetas", monto: 120 }) };

describe("claves de envío de la web", () => {
  const deAntes = window.fetch;
  let quitar: () => void;
  let red: ReturnType<typeof vi.fn>;

  beforeAll(() => {
    if (!globalThis.crypto?.subtle) vi.stubGlobal("crypto", webcrypto);
  });
  beforeEach(() => {
    red = vi.fn(async () => new Response("{}", { status: 201 }));
    window.fetch = red as unknown as typeof fetch;
    quitar = ponerClavesDeEnvio();
  });
  afterEach(() => {
    quitar();
    window.fetch = deAntes;
  });

  it("si la respuesta se perdió, el mismo envío repite su clave; con respuesta, el siguiente es otro", async () => {
    red.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await window.fetch("/api/expenses", gasto).catch(() => undefined);
    await window.fetch("/api/expenses", gasto);
    await window.fetch("/api/expenses", gasto);
    const [a, b, c] = red.mock.calls.map(claveDe);
    expect(a).toMatch(/^envio-/);
    expect(b).toBe(a);
    expect(c).not.toBe(a);
    expect(new Headers(red.mock.calls[0][1].headers).get("Authorization")).toBe("Bearer x");
  });

  it("un doble clic sale con la misma clave; otro contenido, con otra", async () => {
    red.mockImplementation(() => new Promise((listo) => setTimeout(() => listo(new Response("{}", { status: 201 })), 30)));
    await Promise.all([window.fetch("/api/expenses", gasto), window.fetch("/api/expenses", gasto), window.fetch("/api/expenses", { ...gasto, body: "{}" })]);
    const claves = red.mock.calls.map(claveDe);
    expect(new Set(claves).size).toBe(2);
  });

  it("un 502 deja la duda; un 400 no", async () => {
    red.mockResolvedValueOnce(new Response("", { status: 502 })).mockResolvedValueOnce(new Response("", { status: 400 }));
    for (let i = 0; i < 3; i++) await window.fetch("/api/expenses", gasto);
    const [a, b, c] = red.mock.calls.map(claveDe);
    expect(b).toBe(a);
    expect(c).not.toBe(b);
  });

  it("no toca lecturas, sesión, otros servicios ni una clave que ya venía", async () => {
    await window.fetch("/api/expenses");
    await window.fetch("/api/auth/session/refresh", { method: "POST" });
    await window.fetch("https://maps.googleapis.com/x", { method: "POST", body: "{}" });
    await window.fetch("/api/expediente/x/1/notas", { method: "POST", headers: { "Idempotency-Key": "nota-propia" }, body: "{}" });
    expect(red.mock.calls.map(claveDe)).toEqual([null, null, null, "nota-propia"]);
  });

  it("un formulario se compara por sus campos y por lo que traen sus archivos", async () => {
    const form = (texto: string) => {
      const f = new FormData();
      f.append("monto", "120");
      f.append("foto", new File([texto], "ticket.jpg", { type: "image/jpeg" }));
      return f;
    };
    // jsdom no trae `arrayBuffer` en sus archivos.
    if (!File.prototype.arrayBuffer) {
      File.prototype.arrayBuffer = function () {
        return new Promise((listo) => {
          const r = new FileReader();
          r.onload = () => listo(new Uint8Array(r.result as ArrayBuffer).buffer);
          r.readAsArrayBuffer(this);
        });
      };
    }
    const [a, b, c] = await Promise.all([form("uno"), form("uno"), form("dos")].map((f) => huellaDeEnvio("POST", "/api/expenses", f)));
    expect(a).toBeTruthy();
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  it("pasado un rato la clave vence", () => {
    let t = 0;
    let n = 0;
    const claves = new ClavesDeEnvio(() => t, () => `envio-${++n}`);
    expect(claves.para("x")).toBe("envio-1");
    t = VIDA_CLAVE_MS - 1;
    expect(claves.para("x")).toBe("envio-1");
    t += VIDA_CLAVE_MS;
    expect(claves.para("x")).toBe("envio-2");
    expect(llevaClave("POST", "/api/voz/x", true)).toBe(false);
  });
});
