import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VistaAlmacen } from "./VistaAlmacen";

/**
 * La lista de conteos no trae sus artículos: solo cuántos son. El panel de captura se abría con
 * esa fila y salía vacío, así que no se podía contar nada desde la web.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/almacen",
}));

const USUARIO = { id: 1, nombre: "Persona Demo", token: "jwt", permissions: [] as string[] };
vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: USUARIO, token: "jwt" }),
}));

const CONTEO = {
  id: 15,
  countNumber: "CC-D001",
  status: "SCHEDULED",
  scheduledFor: "2026-12-25T00:00:00.000Z",
  warehouse: { id: 1, name: "Oficina Puebla" },
  _count: { items: 2 },
  contados: 1,
};
const RENGLONES = [
  { id: 1, productId: 2, expectedQty: "3", countedQty: "3", varianceQty: "0", product: { id: 2, name: "Cámara bala", sku: "CAM" } },
  { id: 2, productId: 3, expectedQty: "140", countedQty: null, varianceQty: null, product: { id: 3, name: "Conector RJ45", sku: "CON" } },
];

function servidor(detalle: () => Response) {
  const estado = { detalle };
  const fetchMock = vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
    const url = String(entrada);
    if (/cycle-counts\/15\/items/.test(url) && init?.method === "POST") return new Response(JSON.stringify({ ...CONTEO, items: RENGLONES }));
    if (/cycle-counts\/15$/.test(url)) return estado.detalle();
    if (/cycle-counts(\?|$)/.test(url)) return new Response(JSON.stringify([CONTEO]));
    return new Response("[]", { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, estado };
}

const VISTA = { views: ["conteos"] as const, vista: "conteos" as const };
const montar = () =>
  render(<VistaAlmacen embedded={VISTA} />);

describe("VistaAlmacen · capturar un conteo", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("la lista dice cuántos van contados", async () => {
    USUARIO.permissions = ["stock.view", "stock.manage"];
    servidor(() => new Response(JSON.stringify({ ...CONTEO, items: RENGLONES })));
    montar();
    expect(await screen.findByText("1 de 2")).toBeInTheDocument();
  });

  it("al abrirlo trae sus artículos, y lo contado viaja al guardar", async () => {
    USUARIO.permissions = ["stock.view", "stock.manage"];
    const { fetchMock } = servidor(() => new Response(JSON.stringify({ ...CONTEO, items: RENGLONES })));
    montar();
    await userEvent.click(await screen.findByRole("button", { name: "Capturar" }));
    expect(await screen.findByLabelText("Cantidad contada de Cámara bala")).toHaveValue(3);
    await userEvent.type(screen.getByLabelText("Cantidad contada de Conector RJ45"), "138");
    expect(screen.getByText("-2")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Guardar captura" }));
    const envio = fetchMock.mock.calls.find(([u, i]) => String(u).includes("/items") && i?.method === "POST");
    expect(JSON.parse(String(envio?.[1]?.body)).items).toEqual([
      { productId: 2, countedQty: 3 },
      { productId: 3, countedQty: 138 },
    ]);
  });

  it("al cerrar avisa cuántos faltan por contar", async () => {
    USUARIO.permissions = ["stock.view", "stock.manage"];
    servidor(() => new Response(JSON.stringify({ ...CONTEO, items: RENGLONES })));
    montar();
    await userEvent.click(await screen.findByRole("button", { name: "Capturar" }));
    await screen.findByLabelText("Cantidad contada de Cámara bala");
    await userEvent.click(screen.getByRole("button", { name: "Cerrar y ajustar stock" }));
    expect(within(await screen.findByRole("alertdialog")).getByText(/Falta 1 artículo por contar/)).toBeInTheDocument();
  });

  it("si el detalle falla lo dice y deja reintentar", async () => {
    USUARIO.permissions = ["stock.view", "stock.manage"];
    const { estado } = servidor(() => new Response(JSON.stringify({ message: "No disponible" }), { status: 500 }));
    montar();
    await userEvent.click(await screen.findByRole("button", { name: "Capturar" }));
    const reintentar = await screen.findByRole("button", { name: "Reintentar" });
    estado.detalle = () => new Response(JSON.stringify({ ...CONTEO, items: RENGLONES }));
    await userEvent.click(reintentar);
    expect(await screen.findByLabelText("Cantidad contada de Cámara bala")).toBeInTheDocument();
  });

  it("quien solo consulta ve el avance sin poder escribir", async () => {
    USUARIO.permissions = ["stock.view"];
    servidor(() => new Response(JSON.stringify({ ...CONTEO, items: RENGLONES })));
    montar();
    await userEvent.click(await screen.findByRole("button", { name: "Ver avance" }));
    expect(await screen.findByLabelText("Cantidad contada de Cámara bala")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Guardar captura" })).not.toBeInTheDocument();
  });
});
