import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LLAVE_PORTAL_SERVICIO, entrarComoCliente } from "./entrada-cliente";
import { readBranchSession, readClientSession } from "./portal-session";

const json = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status });
const api = (respuestas: Record<string, () => Response>) => {
  const f = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    const ruta = Object.keys(respuestas).find((r) => String(url).endsWith(r));
    return ruta ? respuestas[ruta]() : json({ message: "Credenciales inválidas" }, 401);
  });
  vi.stubGlobal("fetch", f);
  return f;
};

describe("entrarComoCliente · el cliente entra por el login de app.", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("cliente de servicio: guarda su sesión y va a /servicio, sin probar el otro portal", async () => {
    const f = api({ "servicios/portal/entrar": () => json({ token: "t1" }) });
    expect(await entrarComoCliente("a@b.mx", "x")).toBe("/servicio");
    expect(window.localStorage.getItem(LLAVE_PORTAL_SERVICIO)).toBe("t1");
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("cliente con proyectos: va a /tickets", async () => {
    api({ "portal/login": () => json({ access_token: "t2", client: { id: 4, name: "Tienda" } }) });
    expect(await entrarComoCliente("a@b.mx", "x")).toBe("/tickets");
    expect(readClientSession()?.client.id).toBe(4);
  });

  it("sucursal: va directo a la suya", async () => {
    api({ "portal/login": () => json({ access_token: "t3", branch: { id: 9, name: "Centro", branchNumber: "S 1", clientId: 4 } }) });
    expect(await entrarComoCliente("a@b.mx", "x")).toBe("/tickets/S%201");
    expect(readBranchSession()?.branch.id).toBe(9);
  });

  it("si no es cliente no guarda nada ni deja marca de sesión del ERP", async () => {
    api({});
    expect(await entrarComoCliente("a@b.mx", "x")).toBeNull();
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
    expect(document.cookie).not.toContain("nx_session");
  });
});
