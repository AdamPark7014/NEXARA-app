import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import Composer from "./Composer";

const nada = vi.fn();

describe("Redactor del Chat", () => {
  it("«Más» abre y cierra las opciones que en el teléfono no están a la vista", () => {
    render(
      <Composer
        variant="main" textareaRef={createRef()} value="" onChange={nada} placeholder="Mensaje" ariaLabel="Mensaje"
        attachment={null} uploading={false} onRemoveAttachment={nada} onPickFile={nada} onSend={nada} onSticker={nada}
        sendDisabled sendLabel="Enviar" emojiOpen={false} onToggleEmoji={nada} onCloseEmoji={nada}
        onOpenEntityPicker={nada} onMencionar={nada} hint=""
      />,
    );
    const mas = screen.getByRole("button", { name: /^Más opciones/ });
    expect(mas.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(mas);
    expect(screen.getByRole("button", { name: "Menos opciones" }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("button", { name: "Mencionar a alguien" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Enviar" })).toBeTruthy();
  });

  it("«Adjuntar o ligar» junta archivos, actividades, cotizaciones y evidencias, sin personas", () => {
    const abrir = vi.fn();
    render(
      <Composer
        variant="main" textareaRef={createRef()} value="" onChange={nada} placeholder="Mensaje" ariaLabel="Mensaje"
        attachment={null} uploading={false} onRemoveAttachment={nada} onPickFile={nada} onSend={nada} onSticker={nada}
        sendDisabled sendLabel="Enviar" emojiOpen={false} onToggleEmoji={nada} onCloseEmoji={nada}
        onOpenEntityPicker={abrir} hint=""
      />,
    );
    // En un directo no hay botón de @.
    expect(screen.queryByRole("button", { name: "Mencionar a alguien" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Adjuntar o ligar" }));
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Foto o archivo", "Actividad", "Cotización", "Evidencia", "Cliente, proyecto y más"]);
    fireEvent.click(screen.getByRole("menuitem", { name: "Cotización" }));
    expect(abrir).toHaveBeenCalledWith("QUOTE");
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
