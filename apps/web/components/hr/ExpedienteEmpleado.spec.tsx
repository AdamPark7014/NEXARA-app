import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import ExpedienteEmpleado from "./ExpedienteEmpleado";

vi.mock("@/lib/hr-expediente-api", () => ({
  obtenerExpediente: vi.fn(),
  solicitarCambioRh: vi.fn(),
  cancelarCambioRh: vi.fn(),
  quitarDocumentoRh: vi.fn(),
  guardarSensibles: vi.fn(),
  guardarPerfilLaboral: vi.fn(),
  agregarDocumentoRh: vi.fn(),
  listarPersonalRh: vi.fn(),
}));

import { cancelarCambioRh, guardarSensibles, obtenerExpediente, solicitarCambioRh } from "@/lib/hr-expediente-api";

describe("ExpedienteEmpleado", () => {
  beforeEach(() => {
    vi.mocked(obtenerExpediente).mockReset();
  });

  it("muestra vacío de documentos y oculta sensibles al jefe", async () => {
    vi.mocked(obtenerExpediente).mockResolvedValue({
      laborales: {
        employeeNumber: "NEX-001",
        puesto: "Técnico",
        area: "Campo",
        manager: { nombre: "Luis" },
        tipoContrato: "Planta",
        estadoRRHH: "Activo",
      },
      sensibles: null,
      documentos: [],
      incidencias: [],
      permisos: [],
      timeline: [],
      permisosVista: { sensibles: false, puedeEditar: false, puedeSubirDocs: false, esJefe: true, esPropio: false },
    });
    render(<ExpedienteEmpleado token="t" userId={50} />);
    await waitFor(() => expect(screen.getByText("Datos laborales")).toBeInTheDocument());
    expect(screen.getByText(/datos personales sensibles solo los ven RH/i)).toBeInTheDocument();
    expect(screen.getByText(/^Ninguno todavía/)).toBeInTheDocument();
  });

  it("muestra error y permite reintentar", async () => {
    vi.mocked(obtenerExpediente).mockRejectedValue(new Error("Sin permiso"));
    render(<ExpedienteEmpleado token="t" userId={50} />);
    await waitFor(() => expect(screen.getByText(/No se pudo cargar el expediente/i)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Reintentar/i })).toBeInTheDocument();
    vi.mocked(obtenerExpediente).mockResolvedValue(null);
    fireEvent.click(screen.getByRole("button", { name: /Reintentar/i }));
    await waitFor(() => expect(screen.getByText("Sin expediente")).toBeInTheDocument());
  });

  it("sin sesión no queda cargando ni consulta la API", () => {
    render(<ExpedienteEmpleado token="" userId={50} />);
    // El título de un vacío es un <p> (no abre sección): EmptyState, capataz 03-12-2026.
    expect(screen.getByText("Inicia sesión")).toBeInTheDocument();
    expect(obtenerExpediente).not.toHaveBeenCalled();
  });

  it("ignora la respuesta anterior al cambiar de persona", async () => {
    let primera!: (value: unknown) => void;
    vi.mocked(obtenerExpediente).mockImplementationOnce(() => new Promise((resolve) => { primera = resolve; }));
    vi.mocked(obtenerExpediente).mockResolvedValueOnce({
      laborales: { puesto: "Puesto actual" }, sensibles: null,
      documentos: [], incidencias: [], permisos: [], timeline: [], permisosVista: {},
    });
    const view = render(<ExpedienteEmpleado token="t" userId={50} />);
    expect(screen.getByRole("status", { name: "Cargando expediente" })).toBeInTheDocument();
    view.rerender(<ExpedienteEmpleado token="t" userId={51} />);
    await waitFor(() => expect(screen.getByText("Puesto actual")).toBeInTheDocument());
    await act(async () => primera({ laborales: { puesto: "Puesto de otra persona" } }));
    expect(screen.queryByText("Puesto de otra persona")).not.toBeInTheDocument();
    expect(screen.getByText("Puesto actual")).toBeInTheDocument();
  });

  it("traduce permisos y eventos a español", async () => {
    vi.mocked(obtenerExpediente).mockResolvedValue({
      laborales: {}, sensibles: null, documentos: [], incidencias: [], permisosVista: {},
      permisos: [{ id: 1, type: "VACATION", status: "PENDING", startDate: "2026-11-17", endDate: "2026-11-18" }],
      timeline: [{ id: 1, tipo: "CAMBIO_JEFE", createdAt: "2026-11-16T12:00:00Z" }],
    });
    render(<ExpedienteEmpleado token="t" userId={50} />);
    await waitFor(() => expect(screen.getByText(/Vacaciones · Pendiente/)).toBeInTheDocument());
    expect(screen.getByText(/Jefe directo: cambió/)).toBeInTheDocument();
  });

  it("las fechas de calendario salen con el día que se capturó, no el anterior", async () => {
    vi.mocked(obtenerExpediente).mockResolvedValue({
      laborales: { fechaIngreso: "2026-12-01T00:00:00.000Z", contratoVenceAt: "2027-06-01T00:00:00.000Z" },
      sensibles: null, permisosVista: {}, timeline: [],
      documentos: [{ id: 1, tipo: "INE", archivoUrl: "/uploads/demo.pdf", expiresAt: "2028-03-01T00:00:00.000Z" }],
      incidencias: [{ id: 1, fecha: "2026-12-02T00:00:00.000Z", tipo: "Retardo", concepto: "Llegó tarde" }],
      permisos: [{ id: 1, type: "VACATION", status: "APPROVED", startDate: "2026-12-01T00:00:00.000Z", endDate: "2026-12-05T00:00:00.000Z" }],
    });
    render(<ExpedienteEmpleado token="t" userId={50} />);
    expect(await screen.findByText("1 dic 2026")).toBeInTheDocument();
    expect(screen.getByText("1 jun 2027")).toBeInTheDocument();
    expect(screen.getByText(/vence 1 mar 2028/)).toBeInTheDocument();
    expect(screen.getByText(/^2 dic 2026 · Retardo/)).toBeInTheDocument();
    expect(screen.getByText(/1 dic 2026 → 5 dic 2026/)).toBeInTheDocument();
    expect(screen.queryByText(/30 nov 2026|30\/11\/2026/)).not.toBeInTheDocument();
  });

  const deRh = {
    laborales: { puesto: "Técnico" }, sensibles: { rfc: "XAXX010101000", sueldoSemanal: "1000" },
    documentos: [], incidencias: [], permisos: [], timeline: [],
    solicitudesPendientes: [{ id: 7, tipo: "AJUSTE_SUELDO", payload: { sueldoAnterior: 1000, sueldoNuevo: 40000 } }],
    permisosVista: { sensibles: true, puedeEditar: true, puedeSubirDocs: true },
  };

  it("RH corrige un dato y manda solo ese", async () => {
    vi.mocked(obtenerExpediente).mockResolvedValue(deRh);
    vi.mocked(guardarSensibles).mockResolvedValue({});
    render(<ExpedienteEmpleado token="t" userId={50} />);
    fireEvent.click(await screen.findByRole("button", { name: "Editar datos" }));
    fireEvent.change(screen.getByLabelText("CURP"), { target: { value: "AAAA900101HPLXXX01" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(guardarSensibles).toHaveBeenCalledWith("t", 50, { curp: "AAAA900101HPLXXX01" }));
  });

  it("RH pide un ajuste de sueldo y puede cancelar uno mal capturado", async () => {
    vi.mocked(obtenerExpediente).mockResolvedValue(deRh);
    vi.mocked(solicitarCambioRh).mockResolvedValue({ estado: "PENDIENTE" });
    vi.mocked(cancelarCambioRh).mockResolvedValue({ ok: true });
    render(<ExpedienteEmpleado token="t" userId={50} />);
    expect(await screen.findByText("Sueldo semanal: de $1,000.00 a $40,000.00")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar el cambio" }));
    await waitFor(() => expect(cancelarCambioRh).toHaveBeenCalledWith("t", 7));
    fireEvent.click(await screen.findByRole("button", { name: "Cambiar sueldo, puesto o jefe" }));
    fireEvent.change(screen.getByLabelText("Sueldo semanal nuevo"), { target: { value: "$4,000" } });
    fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
    await waitFor(() => expect(solicitarCambioRh).toHaveBeenCalledWith("t", { userId: 50, tipo: "AJUSTE_SUELDO", valor: "4000", comentario: undefined }));
  });
});
