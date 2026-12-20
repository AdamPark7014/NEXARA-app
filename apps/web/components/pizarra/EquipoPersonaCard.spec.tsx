import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/evidence-display", () => ({ resolveAssetUrl: (u: string) => `https://nx.test${u}` }));

import { AvatarAro } from "./EquipoPersonaCard";

describe("AvatarAro: la foto que no carga cae a iniciales", () => {
  it("con foto la enseña", () => {
    const { container } = render(<AvatarAro nombre="Joel Hernández Ruiz" avatarUrl="/uploads/r6/avatar-1.jpg" />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://nx.test/uploads/r6/avatar-1.jpg");
  });

  it("si la foto falla (archivo faltante) deja las iniciales, no un cuadro roto", () => {
    const { container } = render(<AvatarAro nombre="Joel Hernández Ruiz" avatarUrl="/uploads/r6/avatar-1.jpg" />);
    fireEvent.error(container.querySelector("img") as HTMLImageElement);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("JH")).toBeTruthy();
  });

  it("sin foto, iniciales de entrada", () => {
    const { container } = render(<AvatarAro nombre="Brenda Sol" />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("BS")).toBeTruthy();
  });
});
