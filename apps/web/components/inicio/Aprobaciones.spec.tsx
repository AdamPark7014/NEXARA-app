import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Espera } from "@/lib/inicio-reglas";
import Aprobaciones from "./Aprobaciones";
import AvisoAprobar from "./AvisoAprobar";
import { useAprobaciones } from "./useAprobaciones";
import type { Carga } from "./useCarga";

const aprobarEspera = vi.fn();
vi.mock("@/lib/inicio-api", async (original) => ({ ...(await original<typeof import("@/lib/inicio-api")>()), aprobarEspera: (...a: unknown[]) => aprobarEspera(...a) }));

const AHORA = new Date("2026-12-04T15:41:00.000Z");

const espera = (id: number, titulo: string, importe: number | null, o: Partial<Espera> = {}): Espera => ({
  clave: `aprobacion-${id}`,
  origen: "workflow",
  aprobacionId: id,
  clase: "gasto",
  titulo,
  detalle: null,
  solicita: "Fernanda Cruz",
  creadaAt: "2026-12-04T15:14:00.000Z",
  importe,
  moneda: "MXN",
  href: `/erp/approvals?highlight=${id}`,
  ...o,
});

const LISTA = [
  espera(1, "Pago a proveedor · Factura CT-88213", 182_450, { creadaAt: "2026-12-03T15:00:00.000Z" }),
  espera(2, "Orden de compra 1187 · Almacén", 48_720.5, { clase: "compra" }),
  espera(3, "Horas extra · 3 técnicos", 2_980, { clase: "horas" }),
  espera(4, "Viáticos · Tehuacán, 1 día", 1_840, { clase: "viatico" }),
  espera(5, "Cierre AN-0012", null, { clase: "actividad", solicita: null }),
];

function carga(datos: Espera[] | null, o: Partial<Carga<Espera[]>> = {}): Carga<Espera[]> {
  return { datos, cargando: false, actualizando: false, error: null, sinPermiso: false, recargar: vi.fn(async () => undefined), ...o };
}

function Pantalla({ c }: { c: Carga<Espera[]> }) {
  const a = useAprobaciones(c, "tok");
  return (
    <>
      <Aprobaciones carga={c} visibles={a.visibles} ahora={AHORA} error={a.error} onCerrarError={a.cerrarError} onAprobar={a.aprobar} />
      <AvisoAprobar pendiente={a.pendiente} onDeshacer={a.deshacer} onVencer={a.vencer} />
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers();
  aprobarEspera.mockReset();
  aprobarEspera.mockResolvedValue({ decided: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Esperan tu aprobación", () => {
  it("separa «Para revisar» y «Rutinarias» y pone el total solo si todas traen importe", () => {
    render(<Pantalla c={carga(LISTA)} />);
    expect(screen.getByText("Para revisar · 3")).toBeTruthy();
    expect(screen.getByText("Rutinarias · 2")).toBeTruthy();
    const revisar = within(screen.getByRole("list", { name: "Para revisar" }));
    expect(revisar.getAllByRole("listitem")).toHaveLength(3);
    // hay una fila sin importe: no se inventa un total
    expect(screen.queryByText(/^Total/)).toBeNull();
    expect(screen.getByText("Sin importe")).toBeTruthy();
    // la que lleva desde ayer, en ámbar
    expect(screen.getByText("espera desde ayer").className).toContain("ambar");
    expect(screen.getByRole("link", { name: "Revisar Pago a proveedor · Factura CT-88213" }).getAttribute("href")).toBe("/erp/approvals?highlight=1");
  });

  it("suma el total cuando todas traen importe", () => {
    render(<Pantalla c={carga(LISTA.slice(0, 4))} />);
    expect(screen.getByText("$235,990.50")).toBeTruthy();
  });

  it("aprobar una rutinaria la quita de la lista, ofrece Deshacer y NO manda nada hasta los 5 s", async () => {
    render(<Pantalla c={carga(LISTA)} />);
    fireEvent.click(screen.getByRole("button", { name: "Aprobar Horas extra · 3 técnicos" }));
    expect(screen.queryByText("Horas extra · 3 técnicos")).toBeNull();
    expect(screen.getByText("Aprobaste Horas extra · 3 técnicos")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Deshacer \(quedan 5 segundos\)/ })).toBeTruthy();
    act(() => vi.advanceTimersByTime(4_000));
    expect(aprobarEspera).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(1_300);
    });
    expect(aprobarEspera).toHaveBeenCalledTimes(1);
    expect(aprobarEspera).toHaveBeenCalledWith("tok", 3);
    expect(screen.queryByText(/Aprobaste/)).toBeNull();
  });

  it("Deshacer regresa la fila y no manda nada nunca", async () => {
    render(<Pantalla c={carga(LISTA)} />);
    fireEvent.click(screen.getByRole("button", { name: "Aprobar Viáticos · Tehuacán, 1 día" }));
    expect(screen.queryByText("Viáticos · Tehuacán, 1 día")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Deshacer/ }));
    expect(screen.getByText("Viáticos · Tehuacán, 1 día")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(10_000);
    });
    expect(aprobarEspera).not.toHaveBeenCalled();
  });

  it("«Aprobar las 2» las manda una por una al vencer el plazo", async () => {
    render(<Pantalla c={carga(LISTA)} />);
    fireEvent.click(screen.getByRole("button", { name: "Aprobar las 2" }));
    expect(screen.getByText("Aprobaste 2 rutinarias")).toBeTruthy();
    expect(screen.getByText("$4,820.00")).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(5_300);
    });
    expect(aprobarEspera.mock.calls.map((c) => c[1])).toEqual([3, 4]);
  });

  it("lo de dinero grande o sin importe nunca se aprueba desde aquí", () => {
    render(<Pantalla c={carga(LISTA)} />);
    expect(screen.queryByRole("button", { name: /^Aprobar Pago a proveedor/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Aprobar Cierre/ })).toBeNull();
    expect(screen.getByRole("link", { name: "Revisar Cierre AN-0012" })).toBeTruthy();
  });

  it("si el servidor rechaza, la fila vuelve con el mensaje de la API", async () => {
    aprobarEspera.mockRejectedValueOnce(new Error(JSON.stringify({ message: "Esta aprobación ya fue decidida" })));
    render(<Pantalla c={carga(LISTA)} />);
    fireEvent.click(screen.getByRole("button", { name: "Aprobar Horas extra · 3 técnicos" }));
    await act(async () => {
      vi.advanceTimersByTime(5_300);
    });
    expect(screen.getByRole("alert").textContent).toContain("Esta aprobación ya fue decidida");
    expect(screen.getByText("Horas extra · 3 técnicos")).toBeTruthy();
  });

  it("una aprobación nueva confirma la anterior en ese momento", async () => {
    render(<Pantalla c={carga(LISTA)} />);
    fireEvent.click(screen.getByRole("button", { name: "Aprobar Horas extra · 3 técnicos" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Aprobar Viáticos · Tehuacán, 1 día" }));
    });
    expect(aprobarEspera).toHaveBeenCalledTimes(1);
    expect(aprobarEspera).toHaveBeenCalledWith("tok", 3);
  });

  it("al salir de la pantalla con una aprobación sin deshacer, se manda", async () => {
    const { unmount } = render(<Pantalla c={carga(LISTA)} />);
    fireEvent.click(screen.getByRole("button", { name: "Aprobar Horas extra · 3 técnicos" }));
    expect(aprobarEspera).not.toHaveBeenCalled();
    await act(async () => unmount());
    expect(aprobarEspera).toHaveBeenCalledWith("tok", 3);
  });
});

describe("estados de Esperan tu aprobación", () => {
  it("cargando: esqueleto con su forma, sin texto de error ni de vacío", () => {
    render(<Pantalla c={carga(null, { cargando: true })} />);
    expect(screen.getByLabelText("Cargando lo que espera tu aprobación")).toBeTruthy();
    expect(screen.queryByText("Nada espera tu aprobación")).toBeNull();
  });

  it("vacío: lo dice y ofrece ir a Aprobaciones", () => {
    render(<Pantalla c={carga([])} />);
    expect(screen.getByText("Nada espera tu aprobación")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Ir a Aprobaciones" }).getAttribute("href")).toBe("/erp/approvals");
  });

  it("error: el mensaje de la API y «Reintentar»", async () => {
    vi.useRealTimers();
    const recargar = vi.fn(async () => undefined);
    render(<Pantalla c={carga(null, { error: "El servidor tuvo un problema. Vuelve a intentarlo en un momento.", recargar })} />);
    expect(screen.getByRole("alert").textContent).toContain("El servidor tuvo un problema");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(recargar).toHaveBeenCalled());
  });

  it("sin permiso: lo dice y no ofrece reintentar", () => {
    render(<Pantalla c={carga(null, { sinPermiso: true })} />);
    expect(screen.getByText("Tu rol no tiene bandeja de aprobaciones.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });
});
