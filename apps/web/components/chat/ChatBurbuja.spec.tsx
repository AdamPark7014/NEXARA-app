import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/dynamic", () => ({ default: () => (p: { compacta?: boolean }) => <div data-testid="chat" data-compacta={String(p.compacta)} /> }));
vi.mock("next/link", () => ({ default: ({ children, ...p }: { children: React.ReactNode; href: string }) => <a {...p}>{children}</a> }));

import ChatBurbuja from "./ChatBurbuja";

describe("chat en burbuja", () => {
  it("arranca cerrada, dice cuántos sin leer y no baja el chat hasta abrir", () => {
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={3} />);
    expect(screen.queryByTestId("chat")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Abrir el chat, 3 sin leer" }));
    expect(screen.getByTestId("chat").getAttribute("data-compacta")).toBe("true");
    expect(screen.getByRole("link", { name: "Abrir el chat en grande" }).getAttribute("href")).toBe("/erp/chat");
  });

  it("se cierra con el botón y con Escape, y vuelve la burbuja", () => {
    render(<ChatBurbuja token="t" userId={1} nombre="Ana" sinLeer={0} />);
    fireEvent.click(screen.getByRole("button", { name: "Abrir el chat" }));
    fireEvent.click(screen.getByRole("button", { name: "Cerrar el chat" }));
    expect(screen.getByRole("button", { name: "Abrir el chat" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Abrir el chat" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: "Abrir el chat" })).toBeTruthy();
  });
});
