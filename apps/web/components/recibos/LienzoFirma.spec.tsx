import React, { createRef } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LienzoFirma, { type LienzoFirmaHandle } from "./LienzoFirma";
import { instalarPointerEvent } from "./test-puntero";

instalarPointerEvent();

const ctx = {
  clearRect: vi.fn(),
  beginPath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  quadraticCurveTo: vi.fn(),
  stroke: vi.fn(),
  arc: vi.fn(),
  fill: vi.fn(),
};

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb: BlobCallback) => cb(new Blob([new Uint8Array(900)], { type: "image/png" })));
});
afterEach(() => vi.restoreAllMocks());

/** Un trazo largo de izquierda a derecha, con el mouse. */
function firmar(canvas: HTMLElement, hasta = 400) {
  fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: "mouse", button: 0, clientX: 10, clientY: 40 });
  for (let x = 40; x <= hasta; x += 40) fireEvent.pointerMove(canvas, { pointerId: 1, pointerType: "mouse", clientX: x, clientY: 40 + (x % 80) });
  fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: "mouse", clientX: hasta, clientY: 40 });
}

describe("LienzoFirma", () => {
  it("el bitmap mide 1200 × 480 y trae su pista «Firma aquí»", () => {
    render(<LienzoFirma />);
    const canvas = screen.getByRole("img", { name: /Recuadro para firmar/ }) as HTMLCanvasElement;
    expect(canvas.width).toBe(1200);
    expect(canvas.height).toBe(480);
    expect(screen.getByText("Firma aquí")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Borrar" })).toBeDisabled();
  });

  it("sin trazo no exporta nada", async () => {
    const ref = createRef<LienzoFirmaHandle>();
    render(<LienzoFirma ref={ref} />);
    expect(await ref.current!.exportar()).toBeNull();
  });

  it("un trazo largo cuenta como firma, quita la pista y se exporta como PNG", async () => {
    const ref = createRef<LienzoFirmaHandle>();
    const onCambio = vi.fn();
    render(<LienzoFirma ref={ref} onCambio={onCambio} />);
    const canvas = screen.getByRole("img", { name: /Recuadro para firmar/ });
    firmar(canvas);
    expect(onCambio).toHaveBeenLastCalledWith(true);
    expect(screen.queryByText("Firma aquí")).toBeNull();
    expect(ref.current!.trazos().length).toBe(1);
    const png = await ref.current!.exportar();
    expect(png).toBeInstanceOf(Blob);
    expect(png!.type).toBe("image/png");
    expect(ctx.stroke).toHaveBeenCalled();
  });

  it("un toque suelto no alcanza como firma", () => {
    const onCambio = vi.fn();
    render(<LienzoFirma onCambio={onCambio} />);
    const canvas = screen.getByRole("img", { name: /Recuadro para firmar/ });
    fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: "touch", clientX: 30, clientY: 30 });
    fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: "touch", clientX: 30, clientY: 30 });
    expect(onCambio).toHaveBeenLastCalledWith(false);
  });

  it("«Borrar» limpia el recuadro y vuelve a avisar que no hay firma", async () => {
    const ref = createRef<LienzoFirmaHandle>();
    const onCambio = vi.fn();
    render(<LienzoFirma ref={ref} onCambio={onCambio} />);
    firmar(screen.getByRole("img", { name: /Recuadro para firmar/ }));
    const borrar = screen.getByRole("button", { name: "Borrar" });
    expect(borrar).toBeEnabled();
    fireEvent.click(borrar);
    expect(onCambio).toHaveBeenLastCalledWith(false);
    expect(ref.current!.trazos()).toEqual([]);
    expect(await ref.current!.exportar()).toBeNull();
    expect(screen.getByText("Firma aquí")).toBeInTheDocument();
  });

  it("el botón derecho del mouse no firma", () => {
    const ref = createRef<LienzoFirmaHandle>();
    render(<LienzoFirma ref={ref} />);
    fireEvent.pointerDown(screen.getByRole("img", { name: /Recuadro para firmar/ }), { pointerId: 1, pointerType: "mouse", button: 2, clientX: 5, clientY: 5 });
    expect(ref.current!.trazos()).toEqual([]);
  });

  it("deshabilitado ignora el dedo y el mouse", async () => {
    const ref = createRef<LienzoFirmaHandle>();
    render(<LienzoFirma ref={ref} disabled />);
    firmar(screen.getByRole("img", { name: /Recuadro para firmar/ }));
    await waitFor(() => expect(ref.current!.trazos()).toEqual([]));
  });
});
