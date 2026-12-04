import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ExecutivePage from "./page";

let consulta = "";
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(consulta) }));
vi.mock("@/components/inicio/InicioDirector", () => ({ default: () => <div>INICIO DEL DIRECTOR</div> }));
vi.mock("./vista-ejecutiva", () => ({ default: () => <div>VISTA EJECUTIVA DE SIEMPRE</div> }));

afterEach(cleanup);

describe("/erp/executive", () => {
  it("abre el Inicio del director por omisión", () => {
    consulta = "";
    render(<ExecutivePage />);
    expect(screen.getByText("INICIO DEL DIRECTOR")).toBeTruthy();
    expect(screen.queryByText("VISTA EJECUTIVA DE SIEMPRE")).toBeNull();
  });

  it("con ?vista=ejecutiva sigue mostrando la Vista ejecutiva intacta", () => {
    consulta = "vista=ejecutiva";
    render(<ExecutivePage />);
    expect(screen.getByText("VISTA EJECUTIVA DE SIEMPRE")).toBeTruthy();
    expect(screen.queryByText("INICIO DEL DIRECTOR")).toBeNull();
  });

  it("cualquier otro valor cae en el Inicio", () => {
    consulta = "vista=otra";
    render(<ExecutivePage />);
    expect(screen.getByText("INICIO DEL DIRECTOR")).toBeTruthy();
  });
});
