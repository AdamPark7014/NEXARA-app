import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ExpensesPage from "./page";

/**
 * «Marcar pagado» de un gasto aprobado (20-12-2026): una hoja con el comprobante de la transferencia, opcional, que
 * va como multipart a `PATCH expenses/:id/pagado`. Cuando el gasto ya trae `comprobantePagoUrl` aparece «Ver
 * comprobante del pago».
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/finance/expenses",
  useSearchParams: () => new URLSearchParams(""),
}));

const sesion = vi.hoisted(() => {
  const user = { id: 1, nombre: "Adam Pozos", email: "adam@nexara.mx", token: "jwt", isSuperAdmin: true };
  return { actual: { user, token: "jwt", isContextReady: true } };
});
vi.mock("@/components/UserContext", () => ({ useUser: () => sesion.actual }));
vi.mock("@/components/Toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }));

import { toast } from "@/components/Toast";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const APROBADO = {
  id: 3,
  concepto: "Renta oficina",
  montoSolicitado: 12000,
  estatusPago: "Aprobado",
  categoria: "Servicios",
  fechaGasto: "2026-11-20",
  usuario: { id: 1, nombre: "Adam Pozos" },
};

type Llamada = { url: string; init?: RequestInit };

function servidor(pagado: (init?: RequestInit) => Response | Promise<Response>) {
  const llamadas: Llamada[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      llamadas.push({ url, init });
      if (/\/expenses\/3\/pagado$/.test(url)) return pagado(init);
      if (/\/expenses(\?|$)/.test(url)) return json([APROBADO]);
      return json({ message: `no esperado: ${url}` }, 500);
    }),
  );
  return {
    get pagos() {
      return llamadas.filter((l) => /\/expenses\/3\/pagado$/.test(l.url));
    },
  };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/erp/finance/expenses");
});

async function abrirHoja(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "Marcar pagado: Renta oficina" }));
  return screen.findByRole("dialog", { name: "Marcar como pagado" });
}

const conQue = (user: ReturnType<typeof userEvent.setup>, hoja: HTMLElement) =>
  user.selectOptions(within(hoja).getByLabelText(/Con qué se pagó/), "TRANSFERENCIA");

const pdf = (nombre = "spei.pdf", bytes = 2048) => new File([new Uint8Array(bytes)], nombre, { type: "application/pdf" });

describe("gastos · Marcar pagado con comprobante", () => {
  it("la hoja pide «Adjuntar comprobante (PDF o imagen)» como opcional", async () => {
    servidor(() => json({}));
    const user = userEvent.setup();
    render(<ExpensesPage />);
    const hoja = await abrirHoja(user);
    expect(within(hoja).getByText(/Adjuntar comprobante \(PDF o imagen\)/)).toBeInTheDocument();
    expect(within(hoja).getByText(/Opcional/)).toBeInTheDocument();
    expect(within(hoja).getByText("Renta oficina")).toBeInTheDocument();
  });

  it("sin decir con qué se pagó no se manda nada", async () => {
    const api = servidor(() => json({}));
    const user = userEvent.setup();
    render(<ExpensesPage />);
    const hoja = await abrirHoja(user);
    await user.click(within(hoja).getByRole("button", { name: "Marcar pagado" }));
    expect(await within(hoja).findByText("Elige con qué se pagó.")).toBeInTheDocument();
    expect(api.pagos).toHaveLength(0);
  });

  it("sin comprobante manda el día, la forma y la referencia como JSON", async () => {
    const api = servidor(() => json({ ...APROBADO, estatusPago: "Pagado" }));
    const user = userEvent.setup();
    render(<ExpensesPage />);
    const hoja = await abrirHoja(user);
    await conQue(user, hoja);
    await user.click(within(hoja).getByRole("button", { name: "Marcar pagado" }));
    await waitFor(() => expect(api.pagos).toHaveLength(1));
    expect(api.pagos[0]!.init?.method).toBe("PATCH");
    expect(JSON.parse(String(api.pagos[0]!.init?.body))).toEqual({
      fechaPago: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
      formaPago: "TRANSFERENCIA",
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Marcado como pagado"));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Marcar como pagado" })).toBeNull());
  });

  it("con comprobante lo manda como multipart y después aparece «Ver comprobante del pago»", async () => {
    const api = servidor(() => json({ ...APROBADO, estatusPago: "Pagado", comprobantePagoUrl: "/uploads/expenses/spei-123.pdf" }));
    const user = userEvent.setup();
    render(<ExpensesPage />);
    const hoja = await abrirHoja(user);
    const entrada = hoja.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    expect(entrada).toBeTruthy();
    await user.upload(entrada, pdf());
    expect((await within(hoja).findAllByText(/spei\.pdf/)).length).toBeGreaterThan(0);
    await conQue(user, hoja);
    await user.click(within(hoja).getByRole("button", { name: "Marcar pagado" }));
    await waitFor(() => expect(api.pagos).toHaveLength(1));
    const cuerpo = api.pagos[0]!.init?.body;
    expect(cuerpo).toBeInstanceOf(FormData);
    expect((cuerpo as FormData).get("comprobante")).toBeInstanceOf(File);
    expect((cuerpo as FormData).get("formaPago")).toBe("TRANSFERENCIA");
    expect(((cuerpo as FormData).get("comprobante") as File).name).toBe("spei.pdf");
    const liga = await screen.findByRole("link", { name: "Ver comprobante del pago de Renta oficina" });
    expect(liga.getAttribute("href")).toContain("/uploads/expenses/spei-123.pdf");
  });

  it("un comprobante de más de 10 MB no se manda y se explica", async () => {
    const api = servidor(() => json({}));
    const user = userEvent.setup();
    render(<ExpensesPage />);
    const hoja = await abrirHoja(user);
    const entrada = hoja.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    await user.upload(entrada, pdf("enorme.pdf", 10 * 1024 * 1024 + 1));
    await conQue(user, hoja);
    await user.click(within(hoja).getByRole("button", { name: "Marcar pagado" }));
    expect(await within(hoja).findByText(/más de 10 MB/)).toBeInTheDocument();
    expect(api.pagos).toHaveLength(0);
  });

  it("si el servidor lo rechaza, la hoja sigue abierta con el mensaje y el archivo elegido", async () => {
    const api = servidor(() => json({ message: "El comprobante debe ser PDF o imagen" }, 400));
    const user = userEvent.setup();
    render(<ExpensesPage />);
    const hoja = await abrirHoja(user);
    const entrada = hoja.querySelector('input[type="file"]:not([capture])') as HTMLInputElement;
    await user.upload(entrada, pdf());
    await conQue(user, hoja);
    await user.click(within(hoja).getByRole("button", { name: "Marcar pagado" }));
    expect(await within(hoja).findByText(/El comprobante debe ser PDF o imagen/)).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Marcar como pagado" })).toBeInTheDocument();
    expect(within(hoja).getAllByText(/spei\.pdf/).length).toBeGreaterThan(0);
    expect(api.pagos).toHaveLength(1);
  });

  it("Cancelar cierra la hoja sin mandar nada", async () => {
    const api = servidor(() => json({}));
    const user = userEvent.setup();
    render(<ExpensesPage />);
    const hoja = await abrirHoja(user);
    await user.click(within(hoja).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Marcar como pagado" })).toBeNull());
    expect(api.pagos).toHaveLength(0);
  });
});
