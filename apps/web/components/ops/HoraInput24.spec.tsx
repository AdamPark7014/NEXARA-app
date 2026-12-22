import React, { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import HoraInput24 from "./HoraInput24";

function Campo({ inicial = "10:00", porOmision, alCambiar }: { inicial?: string; porOmision?: string; alCambiar?: (h: string) => void }) {
  const [hora, setHora] = useState(inicial);
  return (
    <HoraInput24
      aria-label="Hora"
      value={hora}
      porOmision={porOmision}
      onChange={(h) => {
        alCambiar?.(h);
        setHora(h);
      }}
    />
  );
}

describe("HoraInput24", () => {
  it("a medio borrar, al salir se queda la hora que se ve", async () => {
    const user = userEvent.setup();
    render(<Campo />);
    await user.click(screen.getByLabelText("Hora"));
    await user.keyboard("{Backspace}");
    await user.tab();
    expect(screen.getByLabelText("Hora")).toHaveValue("10:00");
  });

  it("vacío, al salir pone la hora por omisión", async () => {
    const user = userEvent.setup();
    render(<Campo porOmision="08:00" />);
    await user.clear(screen.getByLabelText("Hora"));
    expect(screen.getByLabelText("Hora")).toHaveValue("");
    await user.tab();
    expect(screen.getByLabelText("Hora")).toHaveValue("08:00");
  });

  it("Enter completa la hora antes de guardar", async () => {
    const user = userEvent.setup();
    render(<Campo inicial="" />);
    await user.type(screen.getByLabelText("Hora"), "9{Enter}");
    expect(screen.getByLabelText("Hora")).toHaveValue("09:00");
  });

  it("entrar y salir sin tocarla no cuenta como cambio", async () => {
    const user = userEvent.setup();
    const alCambiar = vi.fn();
    render(<Campo alCambiar={alCambiar} />);
    await user.click(screen.getByLabelText("Hora"));
    await user.tab();
    expect(alCambiar).not.toHaveBeenCalled();
  });
});
