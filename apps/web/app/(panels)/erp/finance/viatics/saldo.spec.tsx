import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import ViaticosPage from "./page";

/**
 * El personal ve su saldo en «Mis viáticos» (punto 7.3). Adam, 13-12-2026: «Pueden solicitar viáticos, pueden ver los
 * viáticos que tienen asignados, ir comprobando gastos… ahí les aparece cuánto tienen para gastar». Quien administra
 * los viáticos del equipo conserva sus cifras de siempre.
 */

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/erp/finance/viatics",
  useSearchParams: () => new URLSearchParams(""),
}));

const sesion = vi.hoisted(() => {
  const tecnico = { id: 9, nombre: "Joan Sánchez", email: "joan.sanchez@nexara.com.mx", token: "jwt", roleKey: "ing_campo" };
  const admin = { id: 1, nombre: "Adam Pozos", email: "adam@nexara.mx", token: "jwt", isSuperAdmin: true };
  return { tecnico, admin, actual: { user: tecnico as Record<string, unknown>, token: "jwt", isContextReady: true } };
});
vi.mock("@/components/UserContext", () => ({ useUser: () => sesion.actual }));

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const MIO = {
  id: 7,
  motivo: "Comidas IPADE",
  montoSolicitado: 500,
  estatus: "Pagado",
  fechaSolicitud: "2026-12-15T12:00:00.000Z",
  usuario: { id: 9, nombre: "Joan Sánchez", email: "joan.sanchez@nexara.com.mx" },
};

const SALDO = { paraGastar: 500, porComprobar: 1, porRecibir: 300, porRecibirCuantos: 1, porAprobar: 0, porAprobarCuantos: 0 };

function servidor(opts: { saldoFalla?: boolean } = {}) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      urls.push(url);
      if (url.includes("viatics/panel/mio")) {
        return opts.saldoFalla ? json({ message: "Se cayó" }, 500) : json({ porComprobar: 500, saldo: SALDO, filas: [], vehiculo: null });
      }
      if (url.includes("users/assignable") || url.includes("activities") || url.includes("vehicles/inventory")) return json([]);
      if (url.includes("ventas/proyectos")) return json([]);
      if (url.includes("viatics")) return json([MIO]);
      return json({ message: `no esperado: ${url}` }, 500);
    }),
  );
  return urls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  sesion.actual.user = sesion.tecnico;
});

describe("Mis viáticos · saldo del personal", () => {
  it("le enseña cuánto trae para gastar, lo que viene en camino y lo que pidió", async () => {
    servidor();
    render(<ViaticosPage />);

    const tira = await screen.findByLabelText("Tu saldo de viáticos");
    expect(within(tira).getByText("Tienes para gastar")).toBeInTheDocument();
    expect(within(tira).getByText("$500.00")).toBeInTheDocument();
    expect(within(tira).getByText("1 viático por comprobar con ticket")).toBeInTheDocument();
    expect(within(tira).getByText("$300.00")).toBeInTheDocument();
    expect(within(tira).getByText("Sin solicitudes en espera")).toBeInTheDocument();
    // Y los mismos cinco pasos que ve quien administra.
    expect(screen.getByLabelText("Pasos de un viático")).toBeInTheDocument();
  });

  it("si el saldo no se pudo leer, quedan los pasos, sin inventar ceros", async () => {
    const urls = servidor({ saldoFalla: true });
    render(<ViaticosPage />);

    expect(await screen.findByLabelText("Pasos de un viático")).toBeInTheDocument();
    await waitFor(() => expect(urls.some((u) => u.includes("viatics/panel/mio"))).toBe(true));
    expect(screen.queryByLabelText("Tu saldo de viáticos")).not.toBeInTheDocument();
  });

  it("quien administra los viáticos del equipo no pide saldo propio y ve los pasos", async () => {
    sesion.actual.user = sesion.admin;
    const urls = servidor();
    render(<ViaticosPage />);

    expect(await screen.findByLabelText("Pasos de un viático")).toBeInTheDocument();
    expect(urls.some((u) => u.includes("viatics/panel/mio"))).toBe(false);
  });
});
