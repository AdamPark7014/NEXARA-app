import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import PerfilUnicoResumen from "./PerfilUnicoResumen";
import type { PerfilUnico } from "@/lib/perfil-unico";

/**
 * Perfil único de instaladores y soporte (punto 6.6). Adam, 13-12-2026: «todos los que son instaladores y de soporte
 * pues ven todos de un perfil único… Como si fuera una escuela y ellos son estudiantes». Una sola tarjeta con lo suyo:
 * actividades, viáticos, vehículo, herramienta, kit y rendimiento; cada cifra abre el módulo donde se resuelve.
 */

const perfil = (cambios: Partial<PerfilUnico> = {}): PerfilUnico => ({
  persona: { id: 9, nombre: "Joan Sánchez", puesto: "Instalador", avatarUrl: null },
  campo: true,
  actividades: {
    abiertas: 3,
    vencidas: 1,
    enCurso: { id: 1, folio: "AN-001", titulo: "Instalar cámaras", estatus: "En Proceso", entrega: null, vencida: false, lugar: "Proyecto IPADE" },
    proximas: [],
  },
  viaticos: { porComprobar: 750.5, porComprobarCuantos: 2, enTramite: 1 },
  vehiculo: { nombre: "Nissan NP300", placas: "TXY-12-34", estado: "ASIGNADO", hasta: null },
  herramienta: { enMiPoder: 0, vencidas: 0, piezas: [] },
  kit: { piezas: 2, nombres: ["Pinzas de corte", "Multímetro"], proximaInspeccion: null, inspeccionVencida: false },
  rendimiento: { desde: "2026-12-14", hasta: "2026-12-20", nivel: "EN_TIEMPO", indice: 96, medidas: 6, noCumplidas: 0 },
  sinLeer: [],
  ...cambios,
});

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

/** Sirve una respuesta por llamada, en orden; la última se repite. */
function servidor(...respuestas: Array<PerfilUnico | "falla">) {
  const urls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      urls.push(String(input));
      const r = respuestas[Math.min(urls.length, respuestas.length) - 1];
      return r === "falla" ? json({ message: "Se cayó" }, 500) : json(r);
    }),
  );
  return urls;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("PerfilUnicoResumen", () => {
  it("enseña lo suyo en seis cifras, y cada una abre su módulo", async () => {
    const urls = servidor(perfil());
    render(<PerfilUnicoResumen token="jwt" />);

    const tarjeta = await screen.findByRole("region", { name: "Lo tuyo hoy" });
    const enlaces = within(tarjeta).getAllByRole("link");
    expect(enlaces.map((a) => a.getAttribute("href"))).toEqual([
      "/erp/mis-actividades",
      "/erp/finance/viatics",
      "/erp/vehiculos",
      "/erp/almacen/herramientas",
      "/erp/almacen/herramientas",
      "/erp/desempeno",
    ]);
    expect(enlaces[0]).toHaveTextContent("Actividades");
    expect(enlaces[0]).toHaveTextContent("3");
    expect(enlaces[0]).toHaveTextContent("En curso: Instalar cámaras · Proyecto IPADE");
    expect(enlaces[0]).toHaveTextContent("1 vencida");
    expect(enlaces[1]).toHaveTextContent("$750.50");
    expect(enlaces[2]).toHaveTextContent("Nissan NP300");
    expect(urls).toHaveLength(1);
    expect(urls[0]).toMatch(/\/me\/perfil$/);
  });

  it("un técnico abre todo lo suyo desde aquí, también Viáticos (24-12-2026)", async () => {
    servidor(perfil());
    render(<PerfilUnicoResumen token="jwt" usuario={{ role: "Ingeniero de campo", roleKey: "ing_campo", email: "tecnico@demo.invalid" }} />);

    const tarjeta = await screen.findByRole("region", { name: "Lo tuyo hoy" });
    const enlaces = within(tarjeta).getAllByRole("link");
    expect(enlaces.map((a) => a.getAttribute("href"))).toEqual([
      "/erp/mis-actividades",
      "/erp/finance/viatics",
      "/erp/vehiculos",
      "/erp/almacen/herramientas",
      "/erp/almacen/herramientas",
      "/erp/desempeno",
    ]);
  });

  it("la cifra de un módulo que la persona no puede abrir se enseña sin enlace", async () => {
    servidor(perfil());
    render(<PerfilUnicoResumen token="jwt" usuario={{ role: "Cliente", roleKey: "cliente", email: "cliente@demo.invalid" }} />);

    const tarjeta = await screen.findByRole("region", { name: "Lo tuyo hoy" });
    const destinos = within(tarjeta).queryAllByRole("link").map((a) => a.getAttribute("href"));
    expect(destinos).not.toContain("/erp/finance/viatics");
    expect(within(tarjeta).getByText("$750.50")).toBeInTheDocument();
  });

  it("a quien sí puede abrir Viáticos (administración) la cifra lo lleva ahí", async () => {
    servidor(perfil());
    render(<PerfilUnicoResumen token="jwt" usuario={{ role: "Administrativo", roleKey: "administrativo", email: "admin@demo.invalid" }} />);

    const tarjeta = await screen.findByRole("region", { name: "Lo tuyo hoy" });
    const destinos = within(tarjeta).getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(destinos).toContain("/erp/finance/viatics");
  });

  it("con `soloCampo`, a quien no es instalador ni soporte no le enseña nada", async () => {
    const urls = servidor(perfil({ campo: false }));
    const { container } = render(<PerfilUnicoResumen token="jwt" soloCampo />);

    await waitFor(() => expect(urls).toHaveLength(1));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("si no se pudo leer, lo dice y deja reintentar", async () => {
    const urls = servidor("falla", perfil());
    render(<PerfilUnicoResumen token="jwt" />);

    const aviso = await screen.findByRole("alert");
    expect(aviso).toHaveTextContent("No se pudo leer tu resumen de hoy.");
    await userEvent.click(within(aviso).getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByRole("region", { name: "Lo tuyo hoy" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(urls).toHaveLength(2);
  });

  it("nombra las partes que el servidor no pudo leer, en vez de enseñar un cero", async () => {
    servidor(perfil({ viaticos: null, kit: null, sinLeer: ["viaticos", "kit"] }));
    render(<PerfilUnicoResumen token="jwt" />);

    const tarjeta = await screen.findByRole("region", { name: "Lo tuyo hoy" });
    expect(within(tarjeta).getByRole("status")).toHaveTextContent("No se pudo leer: viáticos y kit.");
    expect(within(tarjeta).getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
    expect(within(tarjeta).getAllByRole("link")[1]).toHaveTextContent("—");
  });

  it("de otra persona: pide el suyo y lo titula con su nombre", async () => {
    const urls = servidor(perfil());
    render(<PerfilUnicoResumen token="jwt" userId={9} />);

    const tarjeta = await screen.findByRole("region", { name: "Lo que trae Joan Sánchez" });
    expect(urls[0]).toMatch(/\/me\/perfil\/de\/9$/);
    // Sus actividades, no las de quien mira.
    expect(within(tarjeta).getAllByRole("link")[0]).toHaveAttribute("href", "/erp/pizarra/9");
  });

  it("de otra persona, si el servidor no lo da (no es de su gente), no estorba", async () => {
    const urls = servidor("falla");
    const { container } = render(<PerfilUnicoResumen token="jwt" userId={9} />);

    await waitFor(() => expect(urls).toHaveLength(1));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("sin sesión no llama al servidor", () => {
    const urls = servidor(perfil());
    const { container } = render(<PerfilUnicoResumen token="" />);

    expect(urls).toHaveLength(0);
    expect(container).toBeEmptyDOMElement();
  });
});
