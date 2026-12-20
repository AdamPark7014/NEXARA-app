import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/recibos-nomina";

vi.mock("@/components/UserContext", () => ({ useUser: () => ({ user: { id: 5, token: "tok", nombre: "Efraín Pérez" } }) }));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "4" }) }));
vi.mock("@/components/Toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));
// pdf.js no corre en jsdom: se prueba aparte; aquí basta saber qué recibo se le pide.
vi.mock("@/components/recibos/ReciboPdf", () => ({
  default: ({ reciboId, folio }: { reciboId: number; folio: string }) => <div data-testid="pdf">PDF de {folio} (#{reciboId})</div>,
}));
// El lienzo se prueba en su propio spec; aquí un botón hace de «firma lista».
vi.mock("@/components/recibos/FirmaDeConformidad", () => ({
  default: ({ recibo, empresa, onFirmado, onConflicto }: { recibo: api.ReciboNomina; empresa: string; onFirmado: (r: api.ReciboNomina) => void; onConflicto: () => void }) => (
    <section aria-label="Firma de conformidad">
      <span>Empresa: {empresa}</span>
      <button type="button" onClick={() => onFirmado({ ...recibo, estado: "FIRMADO", puedeFirmar: false, firmadoAt: "2026-12-20T16:00:00Z", correos: [] })}>
        firmar de mentiras
      </button>
      <button type="button" onClick={onConflicto}>
        conflicto de mentiras
      </button>
    </section>
  ),
}));
vi.mock("@/lib/recibos-nomina", async () => {
  const real = await vi.importActual<typeof api>("@/lib/recibos-nomina");
  return { ...real, verRecibo: vi.fn(), nombreEmpresaActiva: vi.fn(), htmlDeCorreo: vi.fn(), reenviarRecibo: vi.fn(), anularRecibo: vi.fn(), misRecibos: vi.fn() };
});

import { toast } from "@/components/Toast";
import ReciboNominaPage from "./page";

const m = vi.mocked(api);

const correo = (extra: Partial<api.CorreoDeRecibo> = {}): api.CorreoDeRecibo => ({
  id: 9,
  tipo: "EMITIDO",
  para: "efrain@example.com",
  asunto: "Tu recibo de nómina RN-2026-00004",
  modo: "real",
  estado: "ENTREGADO",
  enviadoAt: "2026-12-20T15:00:00Z",
  entregadoAt: "2026-12-20T15:01:00Z",
  abiertoAt: null,
  error: null,
  ...extra,
});

const recibo = (extra: Partial<api.ReciboNomina> = {}): api.ReciboNomina => ({
  id: 4,
  folio: "RN-2026-00004",
  estado: "PENDIENTE_FIRMA",
  userId: 5,
  nombre: "Efraín Pérez",
  puesto: "Instalador",
  semana: "2026-12-14",
  fin: "2026-12-20",
  total: 2790,
  totalLetra: "(dos mil setecientos noventa pesos 00/100 M.N.)",
  moneda: "MXN",
  pagos: [],
  emitidoAt: "2026-12-20T15:00:00Z",
  emitidoPor: "Christian",
  firmadoAt: null,
  firmaEmpleadoUrl: null,
  anuladoAt: null,
  motivoAnulacion: null,
  huella: "ABCD1234",
  correos: [correo()],
  puedeFirmar: true,
  puedeAnular: false,
  puedeReenviar: false,
  ...extra,
});

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  m.verRecibo.mockResolvedValue(recibo());
  m.nombreEmpresaActiva.mockResolvedValue("NEXARA Sistemas");
  m.htmlDeCorreo.mockResolvedValue("<p>Hola Efraín, tu recibo</p>");
  m.misRecibos.mockResolvedValue({ items: [], pendientes: 0 });
});
afterEach(() => vi.clearAllMocks());

describe("Recibo de nómina (detalle)", () => {
  it("quien debe firmar ve el folio, el estado, el total, el PDF y la firma con el nombre de la empresa", async () => {
    render(<ReciboNominaPage />);
    expect(await screen.findByTestId("pdf")).toHaveTextContent("PDF de RN-2026-00004 (#4)");
    expect(screen.getAllByText("RN-2026-00004").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Por firmar").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/\$2,790\.00/).length).toBeGreaterThan(0);
    expect(m.verRecibo).toHaveBeenCalledWith("tok", 4);
    expect(await screen.findByText("Empresa: NEXARA Sistemas")).toBeInTheDocument();
    // La persona no ve lo de dirección.
    expect(screen.queryByRole("button", { name: /Reenviar correo/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Anular" })).toBeNull();
  });

  it("si el recibo ya trae empresa y texto de conformidad no consulta el nombre de la empresa aparte", async () => {
    m.verRecibo.mockResolvedValue(recibo({ empresa: "NEXARA Sistemas S.A.", conformidad: "Texto exacto del PDF." }));
    render(<ReciboNominaPage />);
    await screen.findByTestId("pdf");
    expect(await screen.findByRole("region", { name: "Firma de conformidad" })).toBeInTheDocument();
    expect(m.nombreEmpresaActiva).not.toHaveBeenCalled();
  });

  it("al firmar el recibo pasa a «Firmado», desaparece la firma y se avisa", async () => {
    render(<ReciboNominaPage />);
    fireEvent.click(await screen.findByRole("button", { name: "firmar de mentiras" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Firma de conformidad" })).toBeNull());
    expect(screen.getAllByText("Firmado").length).toBeGreaterThan(0);
    expect(toast.success).toHaveBeenCalledWith(expect.objectContaining({ title: "Recibo firmado" }));
  });

  it("si el API dice que ya cambió (409) vuelve a leer el recibo", async () => {
    render(<ReciboNominaPage />);
    await screen.findByTestId("pdf");
    m.verRecibo.mockResolvedValueOnce(recibo({ estado: "FIRMADO", puedeFirmar: false }));
    fireEvent.click(await screen.findByRole("button", { name: "conflicto de mentiras" }));
    await waitFor(() => expect(m.verRecibo).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Firma de conformidad" })).toBeNull());
  });

  it("un recibo firmado no pide firma y dice que llegó copia por correo", async () => {
    m.verRecibo.mockResolvedValue(recibo({ estado: "FIRMADO", puedeFirmar: false, firmadoAt: "2026-12-20T16:00:00Z" }));
    render(<ReciboNominaPage />);
    await screen.findByTestId("pdf");
    expect(screen.queryByRole("region", { name: "Firma de conformidad" })).toBeNull();
    expect(screen.getByText(/Te mandamos una copia por correo/)).toBeInTheDocument();
    expect(m.nombreEmpresaActiva).not.toHaveBeenCalled();
  });

  it("un recibo anulado enseña el motivo y no se puede firmar", async () => {
    m.verRecibo.mockResolvedValue(recibo({ estado: "ANULADO", puedeFirmar: false, motivoAnulacion: "El importe estaba mal", anuladoAt: "2026-12-20T17:00:00Z" }));
    render(<ReciboNominaPage />);
    await screen.findByTestId("pdf");
    expect(screen.getByText("El importe estaba mal")).toBeInTheDocument();
    expect(screen.getAllByText("Anulado").length).toBeGreaterThan(0);
    expect(screen.queryByRole("region", { name: "Firma de conformidad" })).toBeNull();
  });

  it("los correos dicen para quién, el estado y si fueron de prueba; el rebotado muestra su error", async () => {
    m.verRecibo.mockResolvedValue(
      recibo({
        puedeFirmar: false,
        correos: [
          correo({ id: 1, modo: "prueba", para: "adam@example.com" }),
          correo({ id: 2, tipo: "FIRMADO", estado: "REBOTADO", error: "Buzón lleno", entregadoAt: null }),
          correo({ id: 3, estado: "NO_ENVIADO", modo: "apagado", enviadoAt: null, entregadoAt: null, error: null }),
        ],
      }),
    );
    render(<ReciboNominaPage />);
    const lista = await screen.findByRole("list", { name: "Correos del recibo" });
    const items = within(lista).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(within(items[0]!).getByText("Prueba: no llegó a la persona")).toBeInTheDocument();
    expect(within(items[0]!).getByText("Para adam@example.com")).toBeInTheDocument();
    expect(within(items[0]!).getByText("Entregado")).toBeInTheDocument();
    expect(within(items[1]!).getByText("Recibo firmado")).toBeInTheDocument();
    expect(within(items[1]!).getByText("Rebotado")).toBeInTheDocument();
    expect(within(items[1]!).getByText("Buzón lleno")).toBeInTheDocument();
    expect(within(items[2]!).getByText("No se envió")).toBeInTheDocument();
    expect(within(items[2]!).getByText(/apagados/)).toBeInTheDocument();
  });

  it("con el envío apagado, la persona no ve el registro de correos ni se le promete uno", async () => {
    m.verRecibo.mockResolvedValue(
      recibo({ puedeFirmar: false, estado: "FIRMADO", firmadoAt: "2026-12-20T16:00:00Z", correos: [correo({ estado: "NO_ENVIADO", modo: "apagado", enviadoAt: null, entregadoAt: null })] }),
    );
    render(<ReciboNominaPage />);
    await screen.findByTestId("pdf");
    expect(screen.queryByRole("heading", { name: "Correos" })).toBeNull();
    expect(screen.queryByText(/Te mandamos una copia por correo/)).toBeNull();
    expect(screen.getByText(/Descarga tu copia desde el recibo/)).toBeInTheDocument();
  });

  it("dirección ve los correos apagados en una línea, con los preparados plegados", async () => {
    m.verRecibo.mockResolvedValue(
      recibo({ userId: 77, nombre: "Otra Persona", puedeFirmar: false, puedeReenviar: true, correos: [correo({ id: 1, estado: "NO_ENVIADO", modo: "apagado", enviadoAt: null, entregadoAt: null }), correo({ id: 2, tipo: "FIRMADO", estado: "NO_ENVIADO", modo: "apagado", enviadoAt: null, entregadoAt: null })] }),
    );
    render(<ReciboNominaPage />);
    expect(await screen.findByText(/Los correos de recibos están apagados: este recibo no se mandó por correo/)).toBeInTheDocument();
    expect(screen.getByText("Ver los 2 correos preparados")).toBeInTheDocument();
    // Y como el recibo es de otra persona, la miga vuelve a Nómina, no a «Mis recibos».
    expect(screen.getByRole("link", { name: "Nómina" })).toHaveAttribute("href", "/erp/finance/employee-payments");
    expect(screen.queryByRole("link", { name: "Mis recibos de nómina" })).toBeNull();
  });

  it("al abrir un correo lo pide con la sesión y lo mete en un iframe sin permisos", async () => {
    render(<ReciboNominaPage />);
    const lista = await screen.findByRole("list", { name: "Correos del recibo" });
    fireEvent.click(within(lista).getByRole("button", { name: "Ver el correo" }));
    const marco = (await within(lista).findByTitle(/Correo: Tu recibo de nómina/)) as HTMLIFrameElement;
    expect(m.htmlDeCorreo).toHaveBeenCalledWith("tok", 4, 9);
    expect(marco.getAttribute("sandbox")).toBe("");
    expect(marco.getAttribute("srcdoc")).toBe("<p>Hola Efraín, tu recibo</p>");
    fireEvent.click(within(lista).getByRole("button", { name: "Ocultar el correo" }));
    expect(within(lista).queryByTitle(/Correo:/)).toBeNull();
  });

  it("si el correo no abre, lo dice y deja reintentar", async () => {
    m.htmlDeCorreo.mockRejectedValueOnce(new Error("El correo ya no está disponible"));
    render(<ReciboNominaPage />);
    const lista = await screen.findByRole("list", { name: "Correos del recibo" });
    fireEvent.click(within(lista).getByRole("button", { name: "Ver el correo" }));
    expect(await within(lista).findByText("El correo ya no está disponible")).toBeInTheDocument();
    fireEvent.click(within(lista).getByRole("button", { name: "Reintentar" }));
    expect(await within(lista).findByTitle(/Correo:/)).toBeInTheDocument();
  });

  it("dirección reenvía con confirmación", async () => {
    m.verRecibo.mockResolvedValue(recibo({ puedeFirmar: false, puedeReenviar: true, puedeAnular: true }));
    m.reenviarRecibo.mockResolvedValue(recibo({ puedeFirmar: false, puedeReenviar: true, puedeAnular: true }));
    render(<ReciboNominaPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Reenviar correo" }));
    const dialogo = await screen.findByRole("alertdialog");
    expect(m.reenviarRecibo).not.toHaveBeenCalled();
    fireEvent.click(within(dialogo).getByRole("button", { name: "Reenviar correo" }));
    await waitFor(() => expect(m.reenviarRecibo).toHaveBeenCalledWith("tok", 4));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Correo reenviado"));
  });

  it("dirección anula solo con motivo de al menos 5 letras", async () => {
    m.verRecibo.mockResolvedValue(recibo({ puedeFirmar: false, puedeReenviar: true, puedeAnular: true }));
    m.anularRecibo.mockResolvedValue(recibo({ estado: "ANULADO", puedeFirmar: false, puedeAnular: false, puedeReenviar: false, motivoAnulacion: "Importe equivocado" }));
    render(<ReciboNominaPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Anular" }));
    const dialogo = await screen.findByRole("dialog");
    fireEvent.click(within(dialogo).getByRole("button", { name: "Anular recibo" }));
    expect(await within(dialogo).findByText(/al menos 5 letras/)).toBeInTheDocument();
    expect(m.anularRecibo).not.toHaveBeenCalled();
    fireEvent.change(within(dialogo).getByLabelText(/Motivo de la anulación/), { target: { value: "Importe equivocado" } });
    fireEvent.click(within(dialogo).getByRole("button", { name: "Anular recibo" }));
    await waitFor(() => expect(m.anularRecibo).toHaveBeenCalledWith("tok", 4, "Importe equivocado"));
    expect(await screen.findByText("Importe equivocado")).toBeInTheDocument();
  });

  it("un recibo que no es suyo o no existe muestra el mensaje del servidor y reintenta", async () => {
    m.verRecibo.mockRejectedValueOnce(new api.ErrorDeRecibos("Ese recibo no es tuyo", 403));
    render(<ReciboNominaPage />);
    expect(await screen.findByText("Ese recibo no es tuyo")).toBeInTheDocument();
    expect(screen.queryByTestId("pdf")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByTestId("pdf")).toBeInTheDocument();
  });
});
