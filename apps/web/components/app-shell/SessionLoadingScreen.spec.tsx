import { act, render, screen } from "@testing-library/react";
import SessionLoadingScreen, { SESSION_SLOW_MS, sessionLoadingCaption } from "./SessionLoadingScreen";

describe("sessionLoadingCaption", () => {
  it("no repite NEXARA cuando el panel ya lo dice", () => {
    expect(sessionLoadingCaption("NEXARA Core")).toBe("NEXARA Core");
  });

  it("antepone NEXARA a un panel sin marca", () => {
    expect(sessionLoadingCaption("Finanzas")).toBe("NEXARA · Finanzas");
  });

  it("vacío cae en NEXARA", () => {
    expect(sessionLoadingCaption("  ")).toBe("NEXARA");
  });
});

describe("SessionLoadingScreen", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("anuncia la carga y ofrece reintentar solo si tarda", () => {
    render(<SessionLoadingScreen title="Cargando tu sesión…" panelName="NEXARA Core" />);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando tu sesión…");
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();

    act(() => {
      vi.advanceTimersByTime(SESSION_SLOW_MS);
    });

    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});
