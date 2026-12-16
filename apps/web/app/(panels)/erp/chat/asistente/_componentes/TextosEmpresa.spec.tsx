import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { TextoAsistente } from "@/lib/asistente-chat-api";

const api = vi.hoisted(() => ({ guardarTextoAsistente: vi.fn(), borrarTextoAsistente: vi.fn() }));
vi.mock("@/lib/asistente-chat-api", () => api);
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() }));
vi.mock("@/components/Toast", () => ({ toast }));

import TextosEmpresa from "./TextosEmpresa";

const TEXTOS: TextoAsistente[] = [
  { id: 1, ambito: "PERSONAL", titulo: "Vacaciones y permisos", contenido: "Las vacaciones se piden con 15 días de anticipación a Recursos Humanos.", audiencia: "TODOS", activo: true, updatedAt: "2026-12-10T18:00:00.000Z" },
  { id: 2, ambito: "PERSONAL", titulo: "Bonos de jefes", contenido: "Los jefes con equipo reciben el bono trimestral según el desempeño de su área.", audiencia: "JEFES", activo: false, updatedAt: "2026-12-11T18:00:00.000Z" },
  { id: 3, ambito: "CLIENTES", titulo: "Zonas donde trabajamos", contenido: "Atendemos Puebla y Ciudad de México, y proyectos en todo el país.", audiencia: "TODOS", activo: true, updatedAt: "2026-12-12T18:00:00.000Z" },
];

const pintar = (over: Partial<React.ComponentProps<typeof TextosEmpresa>> = {}) =>
  render(<TextosEmpresa token="t" ambitos={["PERSONAL", "CLIENTES"]} tope={60} textosIniciales={TEXTOS} {...over} />);
const cajon = () => screen.getByRole("dialog");
const titulo = () => within(cajon()).getByRole("textbox", { name: /^Título/ });
const texto = () => within(cajon()).getByRole("textbox", { name: /^Texto/ });
const escribir = (campo: HTMLElement, valor: string) => fireEvent.change(campo, { target: { value: valor } });

beforeEach(() => {
  api.guardarTextoAsistente.mockReset();
  api.borrarTextoAsistente.mockReset();
  Object.values(toast).forEach((f) => f.mockReset());
  api.guardarTextoAsistente.mockImplementation(async (_t: string, x: Partial<TextoAsistente>) => ({ id: x.id ?? 50, updatedAt: "2026-12-16T15:00:00.000Z", ...x }));
  api.borrarTextoAsistente.mockResolvedValue({ ok: true });
});

describe("textos de la empresa para el asistente", () => {
  it("dirección ve primero los del personal, con para quién es cada uno y cuál está apagado", () => {
    pintar();
    expect(screen.getByRole("button", { name: /Para el personal/ })).toHaveAttribute("aria-pressed", "true");
    const fila = screen.getByRole("button", { name: /Bonos de jefes/ });
    expect(within(fila).getByText("Jefes con equipo")).toBeInTheDocument();
    expect(within(fila).getByText("Apagado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Vacaciones y permisos/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Zonas donde trabajamos/ })).toBeNull();
  });

  it("los de clientes van aparte y no llevan «para quién»", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /Para clientes/ }));
    fireEvent.click(screen.getByRole("button", { name: /Zonas donde trabajamos/ }));
    expect(within(cajon()).queryByRole("combobox", { name: /Para quién/ })).toBeNull();
    // La ayuda del editor habla de clientes, no de políticas del personal.
    expect(within(cajon()).getByText(/nunca da precios/i)).toBeInTheDocument();
    expect(within(cajon()).queryByText(/Vacaciones y permisos/)).toBeNull();
    expect(within(cajon()).getByText(/«Garantías»/)).toBeInTheDocument();
  });

  it("Recursos Humanos solo escribe lo del personal: no hay selector de clientes", () => {
    pintar({ ambitos: ["PERSONAL"], textosIniciales: TEXTOS.filter((t) => t.ambito === "PERSONAL") });
    expect(screen.queryByRole("button", { name: /Para clientes/ })).toBeNull();
  });

  it("sin textos propone por dónde empezar y abre el editor con ese título", () => {
    pintar({ textosIniciales: [] });
    expect(screen.getByText("Aún no hay textos para el personal")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Viáticos y caja chica" }));
    expect(titulo()).toHaveValue("Viáticos y caja chica");
  });

  it("no manda nada si falta el título o el texto es muy corto, y dice qué corregir", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo texto" }));
    escribir(texto(), "corto");
    fireEvent.click(within(cajon()).getByRole("button", { name: "Guardar" }));
    expect(await within(cajon()).findByText("El título va de 3 a 160 caracteres.")).toBeInTheDocument();
    expect(within(cajon()).getByText("El texto es muy corto: escribe la regla completa.")).toBeInTheDocument();
    expect(api.guardarTextoAsistente).not.toHaveBeenCalled();
  });

  it("guardar uno nuevo lo manda encendido y para todo el personal, y aparece en la lista", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo texto" }));
    escribir(titulo(), "Horario y retardos");
    escribir(texto(), "La entrada es a las 9:00. Después de las 9:10 cuenta como retardo.");
    fireEvent.click(within(cajon()).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(api.guardarTextoAsistente).toHaveBeenCalledWith("t", {
      ambito: "PERSONAL",
      titulo: "Horario y retardos",
      contenido: "La entrada es a las 9:00. Después de las 9:10 cuenta como retardo.",
      audiencia: "TODOS",
      activo: true,
    });
    expect(screen.getByRole("button", { name: /Horario y retardos/ })).toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith(expect.stringMatching(/ya contesta con «Horario y retardos»/));
  });

  it("editar abre el texto con lo que tenía y guarda con su id", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /Bonos de jefes/ }));
    expect(titulo()).toHaveValue("Bonos de jefes");
    expect(within(cajon()).getByRole("combobox", { name: /Para quién/ })).toHaveValue("JEFES");
    const encendido = within(cajon()).getByRole("switch", { name: /Encendido/ });
    expect(encendido).not.toBeChecked();
    fireEvent.click(encendido);
    fireEvent.click(within(cajon()).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(api.guardarTextoAsistente).toHaveBeenCalledWith("t", expect.objectContaining({ id: 2, activo: true, audiencia: "JEFES" })));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(within(screen.getByRole("button", { name: /Bonos de jefes/ })).queryByText("Apagado")).toBeNull();
  });

  it("si el servidor no lo acepta, el editor se queda abierto con el motivo y lo escrito", async () => {
    api.guardarTextoAsistente.mockRejectedValue(new Error("Ya hay 60 textos: junta o borra alguno antes de agregar otro."));
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo texto" }));
    escribir(titulo(), "Uso de vehículos");
    escribir(texto(), "Los vehículos se piden con Lizeth un día antes.");
    fireEvent.click(within(cajon()).getByRole("button", { name: "Guardar" }));
    expect(await within(cajon()).findByText(/Ya hay 60 textos/)).toBeInTheDocument();
    expect(titulo()).toHaveValue("Uso de vehículos");
  });

  it("cerrar con cambios sin guardar pregunta antes de perderlos", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /Vacaciones y permisos/ }));
    escribir(titulo(), "Vacaciones, permisos y faltas");
    fireEvent.click(within(cajon()).getByRole("button", { name: "Cancelar" }));
    const aviso = screen.getByRole("alertdialog");
    expect(aviso).toHaveTextContent(/Se pierde lo que cambiaste/);
    fireEvent.click(within(aviso).getByRole("button", { name: "Cancelar" }));
    expect(titulo()).toHaveValue("Vacaciones, permisos y faltas");
    fireEvent.click(within(cajon()).getByRole("button", { name: "Cancelar" }));
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Salir sin guardar" }));
    return waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("cerrar sin haber cambiado nada no pregunta", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /Vacaciones y permisos/ }));
    fireEvent.click(within(cajon()).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("borrar pide confirmación y dice qué deja de contestar", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /Vacaciones y permisos/ }));
    fireEvent.click(within(cajon()).getByRole("button", { name: "Borrar" }));
    const aviso = screen.getByRole("alertdialog");
    expect(aviso).toHaveTextContent(/dejará de contestar con este texto/);
    expect(api.borrarTextoAsistente).not.toHaveBeenCalled();
    fireEvent.click(within(aviso).getByRole("button", { name: "Borrar texto" }));
    await waitFor(() => expect(api.borrarTextoAsistente).toHaveBeenCalledWith("t", 1));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Vacaciones y permisos/ })).toBeNull());
  });

  it("borrar nombra el texto como está guardado, no lo que se estaba escribiendo", () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: /Vacaciones y permisos/ }));
    escribir(titulo(), "Va");
    fireEvent.click(within(cajon()).getByRole("button", { name: "Borrar" }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("¿Borrar «Vacaciones y permisos»?");
  });

  it("al llegar al tope no deja agregar otro y dice por qué", () => {
    pintar({ tope: 2 });
    expect(screen.getByRole("button", { name: "Nuevo texto" })).toBeDisabled();
    expect(screen.getByText(/Ya hay 2 textos para el personal/)).toBeInTheDocument();
  });

  it("cuenta lo escrito contra el máximo y no deja guardar si se pasa", async () => {
    pintar();
    fireEvent.click(screen.getByRole("button", { name: "Nuevo texto" }));
    escribir(titulo(), "Reglamento interno");
    escribir(texto(), "a".repeat(8001));
    expect(within(cajon()).getByText("8,001 de 8,000")).toBeInTheDocument();
    fireEvent.click(within(cajon()).getByRole("button", { name: "Guardar" }));
    expect(await within(cajon()).findByText("El texto pasa de 8,000 caracteres: divídelo en dos temas.")).toBeInTheDocument();
    expect(api.guardarTextoAsistente).not.toHaveBeenCalled();
  });
});
