import React from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AltaUsuarioPanel from "./AltaUsuarioPanel";

const useUser = vi.hoisted(() => vi.fn());
vi.mock("@/components/UserContext", () => ({ useUser }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/DictadoBoton", () => ({
  default: ({ onTexto }: { onTexto: (t: string) => void }) => (
    <button type="button" onClick={() => onTexto("necesito un arquitecto pero sin diseño de cámaras")}>
      Dictar por voz
    </button>
  ),
}));

const CONTEXTO = {
  formulario: "completo",
  tipos: [
    { roleKey: "arquitecto", etiqueta: "Arquitecto (encargado de obra)", partes: ["erp-proyectos", "erp-videovigilancia"] },
    { roleKey: "ing_campo", etiqueta: "Instalador", partes: ["erp-vehiculos"] },
  ],
  rolAutomatico: false,
  jefeAutomatico: false,
  telefonoObligatorio: false,
  puede: true,
  departamentos: [{ id: 30, nombre: "Obra" }],
  jefes: [{ id: 3, nombre: "Jefe Prueba" }],
  equipo: [{ id: 57, nombre: "Persona Prueba", avatarUrl: null, telefono: null, roleKey: "arquitecto", departmentId: 30, managerId: 3, employeeNumber: null, ocultas: ["erp-videovigilancia"] }],
  partes: [
    { id: "erp-proyectos", etiqueta: "Proyectos", ayuda: "Fechas" },
    { id: "erp-videovigilancia", etiqueta: "Diseños de cámaras", ayuda: "Cámaras sobre el plano" },
    { id: "erp-vehiculos", etiqueta: "Vehículos", ayuda: "Pedir un vehículo" },
  ],
};
const PERFIL = {
  origen: "ia", roleKey: "arquitecto", puesto: "Arquitecto", departmentId: 30, managerId: null, nombre: null, email: null, telefono: null,
  ocultas: ["erp-videovigilancia"], resumen: "Ve todo lo de Arquitecto (encargado de obra), menos Diseños de cámaras.", avisos: [] as string[],
};

let propuesta: () => { ok: boolean; cuerpo: unknown };
let llamadas: Array<[string, RequestInit]>;
let usuario: ReturnType<typeof userEvent.setup>;

beforeEach(() => {
  usuario = userEvent.setup();
  useUser.mockReturnValue({ token: "tok", user: { id: 1 } });
  propuesta = () => ({ ok: true, cuerpo: PERFIL });
  llamadas = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    llamadas.push([String(url), init]);
    if (String(url).includes("users/bajas")) return { ok: true, json: async () => [] };
    if (String(url).includes("contexto")) return { ok: true, status: 200, json: async () => CONTEXTO };
    if (String(url).includes("perfil/proponer")) {
      const r = propuesta();
      return { ok: r.ok, json: async () => r.cuerpo };
    }
    return { ok: true, json: async () => ({ id: 9, nombre: "Ana Prueba", email: "ana@ejemplo.com", roleKey: "arquitecto" }) };
  }));
});
afterEach(() => vi.unstubAllGlobals());

async function abrir() {
  render(<AltaUsuarioPanel />);
  await usuario.click(await screen.findByRole("button", { name: "Dar de alta a alguien" }));
  return screen.findByRole("dialog");
}
const valor = (en: HTMLElement, etiqueta: string) => (within(en).getByLabelText(etiqueta) as HTMLInputElement).value;

describe("Pedir el perfil por voz o texto", () => {
  it("lo dictado llena el formulario y solo faltan nombre y correo", async () => {
    const d = await abrir();
    await usuario.click(within(d).getByRole("button", { name: "Dictar por voz" }));
    expect(valor(d, "Qué perfil necesitas")).toContain("arquitecto");
    await usuario.click(within(d).getByRole("button", { name: "Llenar formulario" }));

    await within(d).findByText(PERFIL.resumen);
    expect(valor(d, "Tipo de usuario")).toBe("arquitecto");
    expect(valor(d, "Puesto")).toBe("Arquitecto");
    expect(valor(d, "Departamento")).toBe("30");
    expect(within(d).getByText("No verá: Diseños de cámaras")).toBeTruthy();
    expect(document.activeElement).toBe(within(d).getByLabelText("Nombre completo"));

    await usuario.type(within(d).getByLabelText("Nombre completo"), "Ana Prueba");
    await usuario.type(within(d).getByLabelText("Correo"), "ana@ejemplo.com");
    await usuario.click(within(d).getByRole("button", { name: "Crear usuario" }));
    await screen.findByText(/ya puede entrar/);
    const cuerpo = llamadas.find(([u, i]) => u.endsWith("users/delegated") && i.method === "POST")![1].body as FormData;
    expect(cuerpo.get("roleKey")).toBe("arquitecto");
    expect(cuerpo.get("puesto")).toBe("Arquitecto");
    expect(cuerpo.get("ocultas")).toBe("erp-videovigilancia");
  });

  it("otra frase corrige sobre lo que ya está, sin borrar el nombre escrito", async () => {
    const d = await abrir();
    await usuario.type(within(d).getByLabelText("Nombre completo"), "Ana Prueba");
    await usuario.type(within(d).getByLabelText("Qué perfil necesitas"), "un arquitecto{Enter}");
    await within(d).findByText(PERFIL.resumen);
    propuesta = () => ({ ok: true, cuerpo: { ...PERFIL, ocultas: [], resumen: "Ve todo." } });
    await usuario.type(within(d).getByLabelText("Qué perfil necesitas"), "sí que vea cámaras{Enter}");
    await within(d).findByText("Ve todo.");
    const pedidos = llamadas.filter(([u]) => u.includes("perfil/proponer")).map(([, i]) => JSON.parse(String(i.body)));
    expect(pedidos[0].actual).toBeUndefined();
    expect(pedidos[1].actual).toMatchObject({ roleKey: "arquitecto", ocultas: ["erp-videovigilancia"] });
    expect(valor(d, "Nombre completo")).toBe("Ana Prueba");
    expect(within(d).queryByText(/No verá/)).toBeNull();
  });

  it("si no se entendió o falla, lo dice y no toca el formulario ni lo escrito", async () => {
    const d = await abrir();
    propuesta = () => ({ ok: true, cuerpo: { ...PERFIL, roleKey: null, ocultas: [], resumen: "No quedó claro qué perfil necesitas." } });
    await usuario.type(within(d).getByLabelText("Qué perfil necesitas"), "a alguien{Enter}");
    await within(d).findByText(/No quedó claro/);
    expect(valor(d, "Tipo de usuario")).toBe("");
    expect(valor(d, "Qué perfil necesitas")).toBe("a alguien");
    propuesta = () => ({ ok: false, cuerpo: { message: "Se cayó la conexión." } });
    await usuario.click(within(d).getByRole("button", { name: "Llenar formulario" }));
    expect((await within(d).findByRole("alert")).textContent).toContain("Se cayó la conexión.");
  });

  it("cambiar el tipo a mano olvida lo que el nuevo no trae", async () => {
    const d = await abrir();
    await usuario.type(within(d).getByLabelText("Qué perfil necesitas"), "un arquitecto{Enter}");
    await within(d).findByText("No verá: Diseños de cámaras");
    await usuario.selectOptions(within(d).getByLabelText("Tipo de usuario"), "ing_campo");
    expect(within(d).queryByText(/No verá/)).toBeNull();
    expect(within(d).getByRole("switch", { name: /Vehículos/ })).toBeTruthy();
  });

  it("al editar se le regresa una parte; si no se tocó, no viaja", async () => {
    render(<AltaUsuarioPanel />);
    await usuario.click(await screen.findByRole("button", { name: "Editar" }));
    let d = await screen.findByRole("dialog");
    await usuario.click(within(d).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await usuario.click(await screen.findByRole("button", { name: "Editar" }));
    d = await screen.findByRole("dialog");
    await usuario.click(within(d).getByRole("switch", { name: /Diseños de cámaras/ }));
    await usuario.click(within(d).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(llamadas.filter(([, i]) => i.method === "PATCH")).toHaveLength(2));
    const [uno, dos] = llamadas.filter(([, i]) => i.method === "PATCH").map(([, i]) => i.body as FormData);
    expect(uno.get("ocultas")).toBeNull();
    expect(dos.get("ocultas")).toBe("ninguna");
  });
});
