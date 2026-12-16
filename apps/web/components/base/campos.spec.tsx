import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { Field, FormFooter, Input } from "./campos";

describe("Field", () => {
  it("no vuelve a montar el campo cuando aparece o se va un error (no se pierde el foco)", () => {
    const { rerender } = render(
      <Field label="RFC">
        <Input defaultValue="" />
      </Field>,
    );
    const antes = screen.getByRole("textbox");
    antes.focus();
    expect(document.activeElement).toBe(antes);

    rerender(
      <Field label="RFC" error="RFC inválido">
        <Input defaultValue="" />
      </Field>,
    );
    const conError = screen.getByRole("textbox");
    expect(conError).toBe(antes);
    expect(document.activeElement).toBe(antes);
    expect(conError.getAttribute("aria-invalid")).toBe("true");

    rerender(
      <Field label="RFC" hint="13 caracteres">
        <Input defaultValue="" />
      </Field>,
    );
    expect(screen.getByRole("textbox")).toBe(antes);
    expect(document.activeElement).toBe(antes);
  });
});

describe("FormFooter", () => {
  const alto = () => document.documentElement.style.getPropertyValue("--nx-barra-acciones-alto");

  it("mientras está en pantalla publica su alto, para que lo flotante (chat, asistente) suba y no tape sus botones", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 64 });
    try {
      const { unmount } = render(
        <FormFooter>
          <button type="button">Siguiente</button>
        </FormFooter>,
      );
      expect(alto()).toBe("64px");

      unmount();
      expect(alto()).toBe("");
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, "offsetHeight", original);
    }
  });

  it("con dos pies en pantalla manda el más alto, y al irse uno queda el del otro", () => {
    const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetHeight");
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        return this.textContent?.includes("Guardar") ? 120 : 64;
      },
    });
    try {
      const uno = render(
        <FormFooter>
          <button type="button">Siguiente</button>
        </FormFooter>,
      );
      const dos = render(
        <FormFooter>
          <button type="button">Guardar</button>
        </FormFooter>,
      );
      expect(alto()).toBe("120px");

      dos.unmount();
      expect(alto()).toBe("64px");
      uno.unmount();
      expect(alto()).toBe("");
    } finally {
      if (original) Object.defineProperty(HTMLElement.prototype, "offsetHeight", original);
    }
  });
});
