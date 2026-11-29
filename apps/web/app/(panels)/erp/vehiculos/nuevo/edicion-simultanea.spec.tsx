import React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Pagina from "./page";
import { VEHICULOS_PATH } from "@/lib/recursos-core";

/**
 * Edición simultánea (ola 4, motor 3), en la ficha del vehículo: al corregir uno que ya existe, la web manda
 * la versión que cargó (`updatedAt`); si la API contesta 409 `EDICION_SIMULTANEA`, lo escrito se queda y sale
 * el aviso con «Ver lo nuevo» (confirma antes) y «Guardar de todos modos» (manda la versión nueva).
 * El alta de un vehículo nuevo nunca manda versión.
 */

const empujar = vi.fn();
let parametros = "vehiculo=3";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: empujar, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(parametros),
}));

vi.mock("@/components/UserContext", () => ({
  useUser: () => ({ user: { id: 1, nombre: "Ada Lovelace" }, token: "jwt" }),
}));

/** Quién ve los costos. Por omisión nadie; las pruebas del costo lo cambian. */
let acceso = { veTodo: false, puedeLigar: false };

vi.mock("@/components/costos/piezas", async (importarOriginal) => ({
  ...(await importarOriginal<typeof import("@/components/costos/piezas")>()),
  useAccesoCostos: () => acceso,
}));

/** El estándar de costo de la empresa: con él arranca el panel «Para calcular el costo». */
const ESTANDAR = {
  valorLlantas: 18000,
  rescatePct: 0.3,
  vidaKm: 300000,
  kmAnio: 30000,
  tasaInteres: 0.1,
  primaSeguro: 0.04,
  ko: 1,
  precioCombustible: 24,
  costoAceite: 1500,
  aceiteCadaKm: 10000,
  vidaLlantasKm: 50000,
  otrosAnuales: 4000,
};

const VERSION_CARGADA = "2026-11-29T20:00:00.000Z";
const VERSION_AJENA = "2026-11-29T21:05:00.000Z";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function ficha(cambios: Record<string, unknown> = {}, vehiculo: Record<string, unknown> = {}) {
  return {
    vehiculo: { id: 3, nombre: "Nissan Frontier 2024", placas: "TXA-12-34", estatus: "DISPONIBLE", activo: true, updatedAt: VERSION_CARGADA, ...vehiculo },
    tieneFicha: true,
    especificacion: {
      marca: "Nissan",
      modelo: "Frontier",
      anio: 2024,
      version: null,
      numeroSerie: null,
      motor: null,
      potenciaHp: null,
      transmision: null,
      combustible: null,
      tanqueLitros: null,
      aceiteTipo: null,
      aceiteLitros: null,
      llantaMedida: null,
      llantaPsi: null,
      cargaKg: null,
      rendimientoOficial: 9.5,
      fechaCompra: null,
      odometroCompra: null,
      odometroAlta: 12480,
      fuentes: {},
    },
    odometro: { km: 12480, fecha: "2026-11-20" },
    programa: [],
    documentos: [],
    costos: null,
    ...cambios,
  };
}

/** El 409 que prepara la API: el código del contrato y quién lo cambió. */
const CONFLICTO = {
  statusCode: 409,
  message: "Otra persona cambió este registro.",
  codigo: "EDICION_SIMULTANEA",
  actual: { updatedAt: VERSION_AJENA, cambiadoPor: { id: 9, nombre: "Beto Ruiz" } },
};

type Llamada = { url: string; method: string; body: Record<string, unknown> | null };

function servidor(opciones: { lecturas?: unknown[]; guardar?: (n: number, l: Llamada) => Response; omisiones?: unknown }) {
  const lecturas = opciones.lecturas ?? [ficha()];
  const llamadas: Llamada[] = [];
  let gets = 0;
  let guardados = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const llamada: Llamada = {
        url: String(input),
        method: (init?.method ?? "GET").toUpperCase(),
        body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
      };
      llamadas.push(llamada);
      if (llamada.url.endsWith("vehicles/ficha/3") && llamada.method === "GET") return json(lecturas[Math.min(gets++, lecturas.length - 1)]);
      if (llamada.url.endsWith("vehicles/ficha/omisiones")) return json(opciones.omisiones ?? {});
      if (llamada.url.endsWith("vehicles/ficha/rendimiento-oficial")) return json({ rendimiento: null });
      if (llamada.method === "PUT" || (llamada.method === "POST" && llamada.url.endsWith("vehicles/ficha"))) {
        return (opciones.guardar ?? (() => json(ficha())))(guardados++, llamada);
      }
      return json({ message: `Sin respuesta de prueba para ${llamada.method} ${llamada.url}` }, 500);
    }),
  );
  return {
    llamadas,
    guardados: () => llamadas.filter((l) => l.method === "PUT" || (l.method === "POST" && l.url.endsWith("vehicles/ficha"))),
    lecturas: () => llamadas.filter((l) => l.method === "GET" && l.url.endsWith("vehicles/ficha/3")),
  };
}

async function abrirYEscribirPlacas(placas: string) {
  const user = userEvent.setup();
  render(<Pagina />);
  const campo = await screen.findByLabelText("Placas");
  await user.clear(campo);
  await user.type(campo, placas);
  return user;
}

describe("edición simultánea: ficha de un vehículo que ya existe", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    empujar.mockReset();
    parametros = "vehiculo=3";
    acceso = { veTodo: false, puedeLigar: false };
  });

  it("carga la ficha y al guardar manda la versión que se cargó junto con la ficha", async () => {
    const api = servidor({ guardar: () => json(ficha()) });
    const user = await abrirYEscribirPlacas("abc-123");
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));

    await waitFor(() => expect(empujar).toHaveBeenCalledWith(`${VEHICULOS_PATH}/3`));
    expect(api.guardados()).toHaveLength(1);
    expect(api.guardados()[0].method).toBe("PUT");
    expect(api.guardados()[0].body).toMatchObject({ placas: "ABC-123", versionEsperada: VERSION_CARGADA });
  });

  it("si el vehículo cargado no trae updatedAt, el guardado queda como hoy: sin versionEsperada", async () => {
    const sinVersion = ficha();
    delete (sinVersion.vehiculo as Record<string, unknown>).updatedAt;
    const api = servidor({ lecturas: [sinVersion] });
    const user = await abrirYEscribirPlacas("abc-123");
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));

    await waitFor(() => expect(empujar).toHaveBeenCalled());
    expect(api.guardados()[0].body).not.toHaveProperty("versionEsperada");
  });

  it("409 de edición simultánea: sale el aviso, el formulario se queda con lo escrito y no se navega", async () => {
    const api = servidor({ guardar: () => json(CONFLICTO, 409) });
    const user = await abrirYEscribirPlacas("abc-123");
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));

    expect(await screen.findByText("Beto Ruiz cambió este registro a las 3:05 p. m. mientras lo editabas.")).toBeInTheDocument();
    expect(screen.getByLabelText("Placas")).toHaveValue("ABC-123");
    expect(screen.queryByText("Otra persona cambió este registro.")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Guardar vehículo" })).toBeEnabled();
    expect(empujar).not.toHaveBeenCalled();
    expect(api.guardados()).toHaveLength(1);
  });

  it("un 409 de otra cosa se trata como siempre: el error de siempre, sin aviso de edición", async () => {
    servidor({ guardar: () => json({ statusCode: 409, message: "Esas placas ya están en otra unidad." }, 409) });
    const user = await abrirYEscribirPlacas("abc-123");
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));

    expect(await screen.findByText("Esas placas ya están en otra unidad.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Guardar de todos modos" })).not.toBeInTheDocument();
  });

  it("«Guardar de todos modos» reenvía lo mismo con la versión nueva y, si sale bien, sigue a la ficha", async () => {
    const api = servidor({ guardar: (n) => (n === 0 ? json(CONFLICTO, 409) : json(ficha())) });
    const user = await abrirYEscribirPlacas("abc-123");
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));
    await user.click(await screen.findByRole("button", { name: "Guardar de todos modos" }));

    await waitFor(() => expect(empujar).toHaveBeenCalledWith(`${VEHICULOS_PATH}/3`));
    expect(api.guardados()).toHaveLength(2);
    expect(api.guardados()[0].body).toMatchObject({ placas: "ABC-123", versionEsperada: VERSION_CARGADA });
    expect(api.guardados()[1].body).toMatchObject({ placas: "ABC-123", versionEsperada: VERSION_AJENA });
  });

  it("«Ver lo nuevo» antes confirma que se pierde lo escrito; si se cancela, no se recarga nada", async () => {
    const api = servidor({ guardar: () => json(CONFLICTO, 409) });
    const user = await abrirYEscribirPlacas("abc-123");
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));

    const dialogo = await screen.findByRole("alertdialog");
    expect(within(dialogo).getByText("Lo que escribiste en este formulario se pierde. ¿Ver lo nuevo?")).toBeInTheDocument();
    await user.click(within(dialogo).getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Placas")).toHaveValue("ABC-123");
    expect(screen.getByText(/mientras lo editabas/)).toBeInTheDocument();
    expect(api.lecturas()).toHaveLength(1);
  });

  it("«Ver lo nuevo» confirmado vuelve a leer la ficha, suelta lo escrito y la siguiente vez parte de la versión nueva", async () => {
    const api = servidor({
      lecturas: [ficha(), ficha({}, { placas: "NUE-99-99", updatedAt: VERSION_AJENA })],
      guardar: (n) => (n === 0 ? json(CONFLICTO, 409) : json(ficha())),
    });
    const user = await abrirYEscribirPlacas("abc-123");
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ver lo nuevo" }));

    await waitFor(() => expect(screen.getByLabelText("Placas")).toHaveValue("NUE-99-99"));
    expect(screen.queryByText(/mientras lo editabas/)).not.toBeInTheDocument();
    expect(api.lecturas()).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));
    await waitFor(() => expect(empujar).toHaveBeenCalled());
    expect(api.guardados()[1].body).toMatchObject({ placas: "NUE-99-99", versionEsperada: VERSION_AJENA });
  });

  it("si «Ver lo nuevo» no puede leer la ficha, lo escrito y el aviso se quedan", async () => {
    let lecturas = 0;
    servidor({ guardar: () => json(CONFLICTO, 409) });
    const base = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).endsWith("vehicles/ficha/3") && (init?.method ?? "GET") === "GET" && ++lecturas > 1) {
          return json({ message: "El servidor tuvo un problema." }, 500);
        }
        return base(input, init);
      }),
    );
    const user = await abrirYEscribirPlacas("abc-123");
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ver lo nuevo" }));

    expect(await screen.findByText("El servidor tuvo un problema.")).toBeInTheDocument();
    expect(screen.getByLabelText("Placas")).toHaveValue("ABC-123");
    expect(screen.getByText(/mientras lo editabas/)).toBeInTheDocument();
  });

  it("«Ver lo nuevo» con una ficha sin especificación ni tarifa suelta también el costo y la fecha de compra escritos", async () => {
    acceso = { veTodo: true, puedeLigar: true };
    const api = servidor({
      omisiones: ESTANDAR,
      // La ficha nueva no trae especificación (ni fecha de compra) ni tarifa de costo guardada.
      lecturas: [ficha(), ficha({ especificacion: null }, { placas: "NUE-99-99", updatedAt: VERSION_AJENA })],
      guardar: (n) => (n === 0 ? json(CONFLICTO, 409) : json(ficha())),
    });
    const user = userEvent.setup();
    render(<Pagina />);

    // Se escriben el precio de compra (panel de costo) y la fecha de compra, y el guardado choca.
    await user.type(await screen.findByLabelText("Precio de compra"), "480000");
    fireEvent.change(screen.getByLabelText("Fecha de compra"), { target: { value: "2026-01-15" } });
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));
    expect(await screen.findByText(/mientras lo editabas/)).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ver lo nuevo" }));

    // Todo lo escrito se suelta: el nombre, la fecha y el precio. El panel de costo vuelve al estándar.
    await waitFor(() => expect(screen.getByLabelText("Placas")).toHaveValue("NUE-99-99"));
    expect(screen.getByLabelText("Fecha de compra")).toHaveValue("");
    expect(screen.getByLabelText("Precio de compra")).toHaveValue("");
    expect(screen.getByLabelText("Km al año")).toHaveValue("30000");

    // Y el siguiente guardado ya no los manda.
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));
    await waitFor(() => expect(empujar).toHaveBeenCalled());
    expect(api.guardados()).toHaveLength(2);
    expect(api.guardados()[0].body).toMatchObject({ fechaCompra: "2026-01-15", costo: expect.objectContaining({ valor: 480000 }) });
    expect(api.guardados()[1].body).toMatchObject({ fechaCompra: null, versionEsperada: VERSION_AJENA });
    expect(api.guardados()[1].body).not.toHaveProperty("costo");
  });

  it("«Ver lo nuevo» con una ficha que sí trae tarifa deja los valores de la tarifa", async () => {
    acceso = { veTodo: true, puedeLigar: true };
    const tarifa = {
      ficha: { ...ESTANDAR, valor: 520000, rescatePct: 0.25, tasaInteres: 0.12, primaSeguro: 0.05 },
      precioLitro: 25.5,
    };
    servidor({
      omisiones: ESTANDAR,
      lecturas: [ficha(), ficha({ costos: tarifa }, { updatedAt: VERSION_AJENA })],
      guardar: () => json(CONFLICTO, 409),
    });
    const user = userEvent.setup();
    render(<Pagina />);

    await user.type(await screen.findByLabelText("Precio de compra"), "480000");
    await user.click(screen.getByRole("button", { name: "Guardar vehículo" }));
    await user.click(await screen.findByRole("button", { name: "Ver lo nuevo" }));
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Ver lo nuevo" }));

    await waitFor(() => expect(screen.getByLabelText("Precio de compra")).toHaveValue("520000"));
    expect(screen.getByLabelText("Gasolina ($/L)")).toHaveValue("25.5");
  });
});

describe("edición simultánea: alta de un vehículo nuevo", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    empujar.mockReset();
    parametros = "";
  });

  it("nunca manda versionEsperada: no hay registro que pisar", async () => {
    const api = servidor({ guardar: () => json(ficha()) });
    const user = userEvent.setup();
    render(<Pagina />);

    await user.type(await screen.findByLabelText("Marca"), "Nissan");
    await user.type(screen.getByLabelText("Modelo"), "Frontier");
    await user.click(screen.getByRole("button", { name: "Continuar" }));
    await user.click(await screen.findByRole("button", { name: "Guardar vehículo" }));

    await waitFor(() => expect(empujar).toHaveBeenCalledWith(`${VEHICULOS_PATH}/3`));
    expect(api.guardados()).toHaveLength(1);
    expect(api.guardados()[0].method).toBe("POST");
    expect(api.guardados()[0].body).not.toHaveProperty("versionEsperada");
  });
});
