import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ImagenPortal, traerArchivo } from "./ArchivoPortal";

const pedir = vi.fn();
beforeEach(() => {
  pedir.mockReset();
  vi.stubGlobal("fetch", pedir);
  URL.createObjectURL = vi.fn(() => "blob:local");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.unstubAllGlobals());

describe("archivos del portal", () => {
  it("pide el archivo con la sesión del portal", async () => {
    pedir.mockResolvedValue({ ok: true, blob: async () => new Blob(["x"]) });
    await traerArchivo("tkn", "/uploads/chat/a.jpg");
    const [url, init] = pedir.mock.calls[0]!;
    expect(new URL(url).pathname).toMatch(/\/uploads\/chat\/a\.jpg$/);
    expect(init.headers.Authorization).toBe("Bearer tkn");
  });

  it("nunca manda la sesión a otro sitio", async () => {
    await expect(traerArchivo("tkn", "https://otro.example/foto.jpg")).rejects.toThrow();
    await expect(traerArchivo("tkn", "//otro.example/uploads/foto.jpg")).rejects.toThrow();
    expect(pedir).not.toHaveBeenCalled();
  });

  it("si falla lo dice y deja reintentar", async () => {
    pedir.mockResolvedValueOnce({ ok: false, status: 404 }).mockResolvedValueOnce({ ok: true, blob: async () => new Blob(["x"]) });
    render(<ImagenPortal token="t" url="/uploads/chat/a.jpg" alt="a.jpg" />);
    fireEvent.click(await screen.findByRole("button", { name: /ya no está disponible/ }));
    expect((await screen.findByRole("img", { name: "a.jpg" })).getAttribute("src")).toBe("blob:local");
  });
});
