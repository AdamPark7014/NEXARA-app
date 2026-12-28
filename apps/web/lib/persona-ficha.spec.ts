import { describe, expect, it } from "vitest";
import type { OrgChartNode } from "./orgchart-layout";
import { enlacesDePersona, esDeSuEquipo, personaDelOrganigrama } from "./persona-ficha";

const nodo = (id: number, nombre: string, managerId: number | null, children: OrgChartNode[] = []): OrgChartNode => ({
  id, nombre, managerId, puesto: `Puesto ${id}`, department: { id: 1, nombre: "Operaciones" }, children,
});
const raices = [nodo(1, "Dirección", null, [nodo(2, "Jefatura", 1, [nodo(3, "Técnico", 2)]), nodo(4, "Otra área", 1)])];
const claves = (quien: Parameters<typeof enlacesDePersona>[0], id: number) => enlacesDePersona(quien, id, raices).map((e) => e.clave);

describe("ficha de persona", () => {
  it("arma la persona con su jefe y su gente directa", () => {
    const p = personaDelOrganigrama(raices, 2);
    expect(p).toMatchObject({ nombre: "Jefatura", puesto: "Puesto 2", area: "Operaciones", jefe: { id: 1 } });
    expect(p?.equipo?.map((x) => x.id)).toEqual([3]);
    expect(personaDelOrganigrama(raices, 99)).toBeNull();
  });

  it("el equipo de alguien incluye a la gente de su gente, nunca a sí mismo ni a su jefe", () => {
    expect(esDeSuEquipo(raices, 1, 3)).toBe(true);
    expect(esDeSuEquipo(raices, 2, 1)).toBe(false);
    expect(esDeSuEquipo(raices, 2, 2)).toBe(false);
    expect(esDeSuEquipo(raices, 2, 4)).toBe(false);
  });

  it("un técnico solo ve la ficha de los demás, sin puertas cerradas", () => {
    expect(claves({ id: 3, roleKey: "ing_campo", email: "t@x.mx" }, 2)).toEqual([]);
  });

  it("de uno mismo ofrece lo propio, nunca el expediente", () => {
    const mias = claves({ id: 3, roleKey: "ing_campo", email: "t@x.mx" }, 3);
    expect(mias).toContain("perfil");
    expect(mias).not.toContain("expediente");
  });

  it("dirección ve actividades, asistencia, desempeño y expediente de cualquiera", () => {
    expect(claves({ id: 1, roleKey: "ceo", email: "c@x.mx" }, 3)).toEqual(["actividades", "asistencia", "desempeno", "expediente"]);
  });

  it("un jefe abre lo de su gente y nada de quien no es suyo, ni expedientes", () => {
    const jefe = { id: 2, roleKey: "coord_operaciones", email: "j@x.mx" };
    expect(claves(jefe, 3)).toContain("actividades");
    expect(claves(jefe, 3)).not.toContain("expediente");
    expect(claves(jefe, 4)).toEqual([]);
  });

  it("sin sesión no ofrece nada", () => {
    expect(claves(null, 3)).toEqual([]);
  });
});
