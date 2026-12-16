import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { HiloMesa, ListaMesa, MensajeMesa } from "@/lib/mesa-clientes";

const api = vi.hoisted(() => ({
  listaMesa: vi.fn(),
  mensajesMesa: vi.fn(),
  escribirMesa: vi.fn(),
  personalMesa: vi.fn(),
  agregarPersonaMesa: vi.fn(),
  quitarPersonaMesa: vi.fn(),
}));
vi.mock("@/lib/mesa-clientes", async (original) => ({ ...(await original<typeof import("@/lib/mesa-clientes")>()), ...api }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock("@/components/Toast", () => ({ toast }));

import MesaClientes from "./MesaClientes";

const CHRISTIAN = { id: 1, nombre: "Christian Ruiz", puesto: "Director General", gerencia: true };
const MARIANA = { id: 18, nombre: "Mariana Estrada Robles", puesto: "Encargada de Operaciones", gerencia: false };

const ANA: HiloMesa = {
  leadId: 41,
  audienciaId: 500,
  nombre: "Ana López Herrera",
  telefono: "222 123 4567",
  correo: null,
  whatsapp: "https://wa.me/522221234567?text=Hola%2C%20Ana.",
  estado: "NEW",
  creado: "2026-12-16T14:00:00.000Z",
  personas: [CHRISTIAN, MARIANA],
  ultimo: { texto: "Ya le escribí por WhatsApp. Quedó de mandar fotos.", cuando: "2026-12-16T15:00:00.000Z", de: "Mariana Estrada Robles" },
};
const LUIS: HiloMesa = {
  leadId: 42,
  audienciaId: 501,
  nombre: "Luis Pérez",
  telefono: null,
  correo: "luis@empresa.mx",
  whatsapp: null,
  estado: "NEW",
  creado: "2026-12-16T13:00:00.000Z",
  personas: [CHRISTIAN],
  ultimo: { texto: "Prospecto nuevo desde el sitio: Luis Pérez\nCorreo: luis@empresa.mx", cuando: "2026-12-16T13:00:00.000Z", de: "Asistente NEXARA" },
};
const LISTA: ListaMesa = { canalId: 70, lleva: true, hilos: [ANA, LUIS] };

const FICHA: MensajeMesa = {
  id: 901,
  texto: "Prospecto nuevo desde el sitio: Ana López Herrera\nWhatsApp: 222 123 4567\nLlegó desde: /servicios\n\nLo que preguntó en el asistente del sitio:\n• ¿Qué alcance tienen en Tlaxcala?",
  cuando: "2026-12-16T14:00:00.000Z",
  asistente: true,
  autor: { id: null, nombre: "Asistente NEXARA", avatarUrl: null },
};
const NOTA: MensajeMesa = {
  id: 902,
  texto: "Ya le escribí por WhatsApp. Quedó de mandar fotos.",
  cuando: "2026-12-16T15:00:00.000Z",
  asistente: false,
  autor: { id: 18, nombre: "Mariana Estrada Robles", avatarUrl: null },
};

const pintar = (over: Partial<React.ComponentProps<typeof MesaClientes>> = {}) => render(<MesaClientes token="t" yoId={1} {...over} />);
const raiz = () => document.querySelector("[data-mesa-clientes]") as HTMLElement;
const fila = (nombre: RegExp) => within(screen.getByRole("navigation", { name: "Prospectos" })).getByRole("button", { name: nombre });
const hilo = () => screen.getByRole("region", { name: /^Hilo de/ });
const caja = () => screen.getByRole("textbox", { name: /^Nota interna/ });

beforeEach(() => {
  Object.values(api).forEach((f) => f.mockReset());
  Object.values(toast).forEach((f) => f.mockReset());
  api.listaMesa.mockResolvedValue(LISTA);
  api.mensajesMesa.mockImplementation(async (_t: string, leadId: number) => ({ mensajes: leadId === 41 ? [FICHA, NOTA] : [{ ...FICHA, id: 903, texto: "Prospecto nuevo desde el sitio: Luis Pérez" }] }));
  api.escribirMesa.mockImplementation(async (_t: string, _l: number, texto: string) => ({ id: 950, texto, cuando: "2026-12-16T16:00:00.000Z", asistente: false, autor: { id: 1, nombre: "Christian Ruiz", avatarUrl: null } }));
  api.personalMesa.mockResolvedValue([
    { id: 1, nombre: "Christian Ruiz", puesto: "Director General" },
    { id: 18, nombre: "Mariana Estrada Robles", puesto: "Encargada de Operaciones" },
    { id: 19, nombre: "Rubén Ayala Sandoval", puesto: "Técnico de Campo" },
  ]);
  api.agregarPersonaMesa.mockResolvedValue({ ok: true });
  api.quitarPersonaMesa.mockResolvedValue({ ok: true });
});

describe("mesa de clientes dentro del chat", () => {
  it("lista los prospectos con quién los atiende y lo último que se dijo, y abre el más reciente", async () => {
    pintar();
    const ana = await waitFor(() => fila(/Ana López Herrera/));
    expect(ana).toHaveTextContent("Atiende Mariana");
    expect(ana).toHaveTextContent("Mariana: Ya le escribí por WhatsApp.");
    expect(fila(/Luis Pérez/)).toHaveTextContent("Sin asignar");
    // La ficha del asistente se resume en la fila: no se cuela el salto de línea ni el correo.
    expect(fila(/Luis Pérez/)).toHaveTextContent("Nuevo, llegó del sitio");

    await waitFor(() => expect(within(hilo()).getByText(/¿Qué alcance tienen en Tlaxcala\?/)).toBeInTheDocument());
    expect(api.mensajesMesa).toHaveBeenCalledWith("t", 41);
    expect(ana).toHaveAttribute("aria-current", "true");
    // Nadie eligió todavía: en teléfono se queda en la lista.
    expect(raiz()).toHaveAttribute("data-abierto", "false");
  });

  it("al elegir un prospecto abre su hilo; la flecha regresa a la lista", async () => {
    pintar();
    fireEvent.click(await waitFor(() => fila(/Luis Pérez/)));
    await waitFor(() => expect(api.mensajesMesa).toHaveBeenCalledWith("t", 42));
    expect(raiz()).toHaveAttribute("data-abierto", "true");
    expect(screen.getByRole("region", { name: "Hilo de Luis Pérez" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Volver a los prospectos" }));
    expect(raiz()).toHaveAttribute("data-abierto", "false");
  });

  it("al prospecto se le contesta por WhatsApp con un toque; si solo dejó correo, por correo", async () => {
    pintar();
    const wa = await waitFor(() => within(hilo()).getByRole("link", { name: /Abrir WhatsApp/ }));
    expect(wa).toHaveAttribute("href", ANA.whatsapp);
    expect(wa).toHaveAttribute("target", "_blank");
    expect(wa.getAttribute("rel")).toMatch(/noopener/);
    expect(within(hilo()).getByText(/Ana no lee este hilo/)).toBeInTheDocument();

    fireEvent.click(fila(/Luis Pérez/));
    const correo = await waitFor(() => within(hilo()).getByRole("link", { name: /Escribir correo/ }));
    expect(correo).toHaveAttribute("href", "mailto:luis@empresa.mx");
    expect(within(hilo()).queryByRole("link", { name: /Abrir WhatsApp/ })).toBeNull();
  });

  it("la ficha del asistente se lee tal cual: el correo no se pinta como mención y lo que preguntó va en lista", async () => {
    api.mensajesMesa.mockResolvedValue({
      mensajes: [{ ...FICHA, texto: "Prospecto nuevo desde el sitio: Luis Pérez\nCorreo: luis@empresa.mx\nLlegó desde: Inicio\n\nLo que preguntó en el asistente del sitio:\n• ¿Dan mantenimiento?\n• ¿Atienden en Tlaxcala?" }],
    });
    pintar();
    const ficha = await waitFor(() => screen.getByTestId("mesa-ficha"));
    expect(within(ficha).getByText("Correo: luis@empresa.mx")).toBeInTheDocument();
    expect(within(ficha).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["¿Dan mantenimiento?", "¿Atienden en Tlaxcala?"]);
    expect(within(ficha).getByText("Lo que preguntó en el asistente del sitio:")).toBeInTheDocument();
  });

  it("una nota se manda con Enter, aparece en el hilo y limpia la caja", async () => {
    pintar();
    await waitFor(() => within(hilo()).getByText(/Quedó de mandar fotos/));
    fireEvent.change(caja(), { target: { value: "Le marco mañana a las 10." } });
    fireEvent.keyDown(caja(), { key: "Enter" });
    await waitFor(() => expect(api.escribirMesa).toHaveBeenCalledWith("t", 41, "Le marco mañana a las 10."));
    await waitFor(() => expect(within(hilo()).getByText("Le marco mañana a las 10.")).toBeInTheDocument());
    expect(caja()).toHaveValue("");
  });

  it("si la nota no sale, el texto se queda en la caja con el porqué", async () => {
    api.escribirMesa.mockRejectedValue(new Error("Sin conexión"));
    pintar();
    await waitFor(() => within(hilo()).getByText(/Quedó de mandar fotos/));
    fireEvent.change(caja(), { target: { value: "Le marco mañana." } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar nota" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("No se guardó tu nota. Sin conexión"));
    expect(caja()).toHaveValue("Le marco mañana.");
  });

  it("gerencia ve quién está en el hilo, agrega a quien va a atender y puede sacarlo; a gerencia no se le saca", async () => {
    pintar();
    await waitFor(() => within(hilo()).getByText(/Quedó de mandar fotos/));
    fireEvent.click(within(hilo()).getByRole("button", { name: /Personas/ }));
    const cajon = await waitFor(() => screen.getByRole("dialog"));
    expect(within(cajon).getByText("Christian Ruiz")).toBeInTheDocument();
    expect(within(cajon).queryByRole("button", { name: "Quitar a Christian Ruiz" })).toBeNull();
    expect(within(cajon).getByRole("button", { name: "Quitar a Mariana Estrada Robles" })).toBeInTheDocument();

    // Solo se ofrece a quien todavía no está en el hilo.
    const elegir = await waitFor(() => within(cajon).getByRole("combobox", { name: /Agregar a alguien/ }));
    await waitFor(() => expect(within(elegir).getByRole("option", { name: /Rubén Ayala Sandoval/ })).toBeInTheDocument());
    expect(within(elegir).queryByRole("option", { name: /Mariana Estrada Robles/ })).toBeNull();
    const agregar = within(cajon).getByRole("button", { name: "Agregar al hilo" });
    expect(agregar).toBeDisabled();
    fireEvent.change(elegir, { target: { value: "19" } });
    api.listaMesa.mockResolvedValue({ ...LISTA, hilos: [{ ...ANA, personas: [CHRISTIAN, MARIANA, { id: 19, nombre: "Rubén Ayala Sandoval", puesto: "Técnico de Campo", gerencia: false }] }, LUIS] });
    fireEvent.click(agregar);
    await waitFor(() => expect(api.agregarPersonaMesa).toHaveBeenCalledWith("t", 41, 19));
    await waitFor(() => expect(within(cajon).getByRole("button", { name: "Quitar a Rubén Ayala Sandoval" })).toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Rubén ya ve este hilo.");

    fireEvent.click(within(cajon).getByRole("button", { name: "Quitar a Mariana Estrada Robles" }));
    const aviso = await waitFor(() => screen.getByRole("alertdialog"));
    expect(aviso).toHaveTextContent("Mariana dejará de ver este hilo");
    expect(api.quitarPersonaMesa).not.toHaveBeenCalled();
    fireEvent.click(within(aviso).getByRole("button", { name: "Quitar del hilo" }));
    await waitFor(() => expect(api.quitarPersonaMesa).toHaveBeenCalledWith("t", 41, 18));
  });

  it("quien solo atiende ve quién está en el hilo, sin poder meter ni sacar a nadie", async () => {
    api.listaMesa.mockResolvedValue({ ...LISTA, lleva: false, hilos: [ANA] });
    pintar({ yoId: 18 });
    await waitFor(() => within(hilo()).getByText(/Quedó de mandar fotos/));
    fireEvent.click(within(hilo()).getByRole("button", { name: /Personas/ }));
    const cajon = await waitFor(() => screen.getByRole("dialog"));
    expect(within(cajon).getByText("Mariana Estrada Robles")).toBeInTheDocument();
    expect(within(cajon).queryByRole("combobox")).toBeNull();
    expect(within(cajon).queryByRole("button", { name: /^Quitar a/ })).toBeNull();
    expect(within(cajon).getByText(/Gerencia decide quién entra/)).toBeInTheDocument();
    expect(api.personalMesa).not.toHaveBeenCalled();
  });

  it("si llega un prospecto nuevo mientras se lee otro, el hilo a la vista no cambia solo ni se pierde la nota a medias", async () => {
    const { rerender } = pintar({ pulso: 1 });
    await waitFor(() => within(hilo()).getByText(/Quedó de mandar fotos/));
    fireEvent.change(caja(), { target: { value: "Le marco mañana" } });
    const NUEVA: HiloMesa = { ...LUIS, leadId: 43, audienciaId: 502, nombre: "Marisol Cano", ultimo: null, creado: "2026-12-16T17:00:00.000Z" };
    api.listaMesa.mockResolvedValue({ ...LISTA, hilos: [NUEVA, ANA, LUIS] });
    rerender(<MesaClientes token="t" yoId={1} pulso={2} />);
    await waitFor(() => fila(/Marisol Cano/));
    expect(screen.getByRole("region", { name: "Hilo de Ana López Herrera" })).toBeInTheDocument();
    expect(caja()).toHaveValue("Le marco mañana");
  });

  it("sin prospectos lo dice y explica de dónde llegan", async () => {
    api.listaMesa.mockResolvedValue({ canalId: null, lleva: true, hilos: [] });
    pintar();
    await waitFor(() => expect(screen.getByText("Aún no hay prospectos")).toBeInTheDocument());
    expect(screen.getByText(/deje sus datos en el asistente del sitio/)).toBeInTheDocument();
    expect(api.mensajesMesa).not.toHaveBeenCalled();
  });

  it("si la lista no carga, lo dice y deja reintentar", async () => {
    api.listaMesa.mockRejectedValueOnce(new Error("Sin conexión"));
    pintar();
    const alerta = await waitFor(() => screen.getByRole("alert"));
    expect(alerta).toHaveTextContent("No se pudieron cargar los prospectos. Sin conexión");
    fireEvent.click(within(alerta).getByRole("button", { name: "Reintentar" }));
    await waitFor(() => fila(/Ana López Herrera/));
  });

  it("cuando llega algo nuevo al canal vuelve a pedir la lista y el hilo abierto", async () => {
    const { rerender } = pintar({ pulso: 1 });
    await waitFor(() => within(hilo()).getByText(/Quedó de mandar fotos/));
    expect(api.listaMesa).toHaveBeenCalledTimes(1);
    const antes = api.mensajesMesa.mock.calls.length;
    rerender(<MesaClientes token="t" yoId={1} pulso={2} />);
    await waitFor(() => expect(api.listaMesa).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(api.mensajesMesa.mock.calls.length).toBeGreaterThan(antes));
  });
});
