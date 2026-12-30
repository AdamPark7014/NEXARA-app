import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import ChannelHeaderV2 from "./ChannelHeaderV2";
import type { Channel } from "./types";

const sala = { id: 5, kind: "PRIVATE", slug: "servicio-5", name: "Clínica Prueba", topic: "Sala del cliente", memberCount: 2 } as Channel;

function pintar(over: Partial<React.ComponentProps<typeof ChannelHeaderV2>> = {}) {
  const f = vi.fn();
  const props: React.ComponentProps<typeof ChannelHeaderV2> = {
    detail: sala, peerEstado: null, infoOpen: false, onToggleInfo: vi.fn(), showPins: false, onTogglePins: f, pinnedCount: 0,
    soundOn: true, onToggleSound: f, notifyOn: false, onToggleNotify: f, onToggleMute: f, canLeave: true, onLeave: f,
    onSaveTopic: vi.fn(), searchOpen: false, onSearchOpen: f, searchQ: "", onSearch: f, searchScope: "channel",
    onSearchScope: f, searchHits: [], onPickHit: f, onMobileBack: f,
    ...over,
  };
  return { props, ...render(<ChannelHeaderV2 {...props} />) };
}

afterEach(() => vi.unstubAllGlobals());
const enTelefono = (ancho = 390) =>
  vi.stubGlobal("matchMedia", (q: string) => ({
    matches: ancho <= Number(/max-width:\s*([\d.]+)px/.exec(q)?.[1] ?? 0),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));

describe("ChannelHeaderV2", () => {
  it("en el teléfono foto, nombre y tema son un solo botón que abre la info", () => {
    enTelefono();
    const { props } = pintar();
    expect(screen.getByRole("heading", { level: 2, name: "Clínica Prueba" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Editar tema/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clínica Prueba.*2 personas · Sala del cliente/ }));
    expect(props.onToggleInfo).toHaveBeenCalledTimes(1);
  });

  it("en un teléfono chico el tema que no cabe entero no sale cortado: queda solo la cuenta", () => {
    enTelefono(360);
    pintar();
    expect(screen.getByText("2 personas")).toBeInTheDocument();
    expect(screen.queryByText(/Sala del cliente/)).not.toBeInTheDocument();
  });

  it("en un teléfono chico el tema corto sí acompaña a la cuenta", () => {
    enTelefono(360);
    pintar({ detail: { ...sala, topic: "Obra" } as Channel });
    expect(screen.getByText("2 personas · Obra")).toBeInTheDocument();
  });

  it("en el teléfono el tema se cambia desde «Más»", () => {
    enTelefono();
    const { props } = pintar();
    fireEvent.click(screen.getByRole("button", { name: "Más opciones del canal" }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Cambiar el tema" }));
    const campo = screen.getByRole("textbox", { name: "Tema del canal" });
    fireEvent.change(campo, { target: { value: "Obra norte" } });
    fireEvent.keyDown(campo, { key: "Enter" });
    expect(props.onSaveTopic).toHaveBeenCalledWith("Obra norte");
  });

  it("en computadora el nombre abre la info y el tema se edita ahí mismo", () => {
    const { props } = pintar();
    fireEvent.click(screen.getByRole("button", { name: "Clínica Prueba" }));
    expect(props.onToggleInfo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Tema: Sala del cliente. Editar tema" })).toBeInTheDocument();
  });
});
