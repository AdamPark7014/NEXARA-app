import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { api, saveBlob, ocultos } = vi.hoisted(() => ({
  api: { cargarReportes: vi.fn(), pedirReporte: vi.fn() },
  saveBlob: vi.fn(),
  ocultos: { hidden: new Set<string>(), listo: true },
}));
vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { token: "t", roleKey: "ceo", email: "" }, token: "t", isContextReady: true }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), usePathname: () => "/erp/exports" }));
vi.mock("@/components/finance/download", () => ({ saveBlob }));
vi.mock("@/lib/use-hidden-modules", () => ({ useHiddenModuleIds: () => ocultos }));
vi.mock("@/lib/reportes", async (real) => ({ ...(await real<typeof import("@/lib/reportes")>()), ...api }));

import EntradaAReportes from "@/components/reportes/EntradaAReportes";
import ReportesPage from "./page";

const ficha = (clave: string, titulo: string, d: object = {}) => ({ clave, titulo, descripcion: `Lo de ${titulo}.`, formatos: ["xlsx"], conPeriodo: true, ...d });
const TODOS = [
  ficha("actividades", "Actividades", { formatos: ["xlsx", "pdf"] }),
  ficha("asistencia", "Asistencia"),
  ficha("evidencias", "Evidencias", { formatos: ["pdf", "xlsx"], topeDias: 93 }),
  ficha("viaticos", "Viáticos"),
  ficha("usuarios", "Usuarios", { conPeriodo: false }),
];
const pantalla = (d: object = {}) => ({ reportes: TODOS, recientes: [], hoy: "2026-12-24", ...d });
const MES = { desde: "2026-12-01", hasta: "2026-12-24" };

const abrir = (q = "") => {
  window.history.replaceState(null, "", `/erp/exports${q}`);
  return render(<ReportesPage />);
};

describe("Reportes", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    saveBlob.mockReset();
    ocultos.hidden = new Set();
    ocultos.listo = true;
    api.cargarReportes.mockReset().mockResolvedValue(pantalla());
    api.pedirReporte.mockReset().mockResolvedValue({ archivo: new Blob(["x"]), nombre: "asistencia.xlsx" });
  });

  it("enseña solo los que el servidor dice que puede descargar", async () => {
    api.cargarReportes.mockResolvedValue(pantalla({ reportes: [TODOS[1]] }));
    abrir();
    const lista = await screen.findByRole("list", { name: "Tus reportes" });
    expect(within(lista).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.queryByRole("searchbox", { name: "Buscar reporte" })).toBeNull();
  });

  it("descarga con el mes en curso y vuelve a leer las recientes", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Descargar Asistencia en Excel" }));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledWith(expect.any(Blob), "asistencia.xlsx"));
    expect(api.pedirReporte).toHaveBeenCalledWith("t", "asistencia", "xlsx", MES);
    await waitFor(() => expect(api.cargarReportes).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("status")).toHaveTextContent("Asistencia se descargó en Excel.");
  });

  it("dos toques seguidos piden un solo archivo", async () => {
    let soltar: (v: unknown) => void = () => undefined;
    api.pedirReporte.mockReturnValue(new Promise((r) => (soltar = r)));
    abrir();
    const boton = await screen.findByRole("button", { name: "Descargar Asistencia en Excel" });
    fireEvent.click(boton);
    fireEvent.click(boton);
    expect(api.pedirReporte).toHaveBeenCalledTimes(1);
    soltar({ archivo: new Blob(["x"]), nombre: "a.xlsx" });
    await waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(1));
  });

  it("deja elegir PDF donde hay dos formatos", async () => {
    abrir();
    fireEvent.click(within(await screen.findByRole("group", { name: "Formato de Actividades" })).getByRole("button", { name: "PDF" }));
    fireEvent.click(screen.getByRole("button", { name: "Descargar Actividades en PDF" }));
    await waitFor(() => expect(api.pedirReporte).toHaveBeenCalledWith("t", "actividades", "pdf", MES));
  });

  it("lo que sale como está hoy se pide sin fechas", async () => {
    abrir("?periodo=anio");
    fireEvent.click(await screen.findByRole("button", { name: "Descargar Usuarios en Excel" }));
    await waitFor(() => expect(api.pedirReporte).toHaveBeenCalledWith("t", "usuarios", "xlsx", null));
  });

  it("si no hay nada en esas fechas lo dice en su tarjeta, y se quita al cambiar el periodo", async () => {
    api.pedirReporte.mockRejectedValue(new Error('{"message":"No hay nada en ese periodo. Prueba con otras fechas."}'));
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Descargar Viáticos en Excel" }));
    expect(await screen.findByText("No hay nada en ese periodo. Prueba con otras fechas.")).toBeInTheDocument();
    expect(saveBlob).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Mes anterior" }));
    expect(screen.queryByText(/No hay nada en ese periodo/)).toBeNull();
  });

  it("si el servidor falla ofrece reintentar ahí mismo", async () => {
    api.pedirReporte.mockRejectedValueOnce(new Error("HTTP 502"));
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Descargar Viáticos en Excel" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("El servidor tuvo un problema");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar Viáticos en Excel" }));
    await waitFor(() => expect(saveBlob).toHaveBeenCalledTimes(1));
  });

  it("un año de fotos no cabe en un archivo: lo explica y no deja pedirlo", async () => {
    abrir("?periodo=anio");
    expect(await screen.findByText("Lleva fotos: elige hasta tres meses.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Descargar Evidencias en PDF" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Descargar Asistencia en Excel" })).toBeEnabled();
  });

  it("otras fechas: corrige lo mal escrito y luego descarga con ellas", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: /Elegir otras fechas/ }));
    fireEvent.change(screen.getByLabelText("Desde"), { target: { value: "2026-11-10" } });
    fireEvent.change(screen.getByLabelText("Hasta"), { target: { value: "2026-11-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Usar esas fechas" }));
    expect(screen.getByText(/La fecha final va antes que la inicial/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Hasta/), { target: { value: "2026-11-20" } });
    fireEvent.click(screen.getByRole("button", { name: "Usar esas fechas" }));
    fireEvent.click(await screen.findByRole("button", { name: "Descargar Asistencia en Excel" }));
    await waitFor(() => expect(api.pedirReporte).toHaveBeenCalledWith("t", "asistencia", "xlsx", { desde: "2026-11-10", hasta: "2026-11-20" }));
    await waitFor(() => expect(window.location.search).toContain("desde=2026-11-10"));
  });

  it("una descarga reciente se repite con sus mismas fechas y formato", async () => {
    api.cargarReportes.mockResolvedValue(
      pantalla({ recientes: [{ clave: "viaticos", titulo: "Viáticos", desde: "2026-11-01", hasta: "2026-11-30", formato: "xlsx", at: "2026-12-23T18:00:00Z" }] }),
    );
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Volver a descargar Viáticos · noviembre, en Excel" }));
    await waitFor(() => expect(api.pedirReporte).toHaveBeenCalledWith("t", "viaticos", "xlsx", { desde: "2026-11-01", hasta: "2026-11-30" }));
  });

  it("sin ninguno lo explica en vez de dejar la pantalla vacía", async () => {
    api.cargarReportes.mockResolvedValue(pantalla({ reportes: [] }));
    abrir();
    expect(await screen.findByText("Por ahora no tienes reportes")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Periodo de los reportes" })).toBeNull();
  });

  it("si no carga, deja reintentar", async () => {
    api.cargarReportes.mockRejectedValueOnce(new Error("HTTP 500"));
    abrir();
    fireEvent.click(within(await screen.findByRole("alert")).getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByRole("list", { name: "Tus reportes" })).toBeInTheDocument();
  });
});

describe("la entrada desde los módulos", () => {
  it("sale solo a quien puede descargar alguno, y no parpadea mientras se sabe", () => {
    ocultos.listo = false;
    const { rerender } = render(<EntradaAReportes />);
    expect(screen.queryByRole("link", { name: "Reportes" })).toBeNull();
    ocultos.listo = true;
    ocultos.hidden = new Set();
    rerender(<EntradaAReportes />);
    expect(screen.getByRole("link", { name: "Reportes" })).toHaveAttribute("href", "/erp/exports");
    ocultos.hidden = new Set(["exports"]);
    rerender(<EntradaAReportes />);
    expect(screen.queryByRole("link", { name: "Reportes" })).toBeNull();
  });
});
