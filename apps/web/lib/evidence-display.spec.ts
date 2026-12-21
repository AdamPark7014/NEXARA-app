import { describe, expect, it } from "vitest";
import { evidenceStepStatuses, pasoDeFotoHecho } from "./evidence-display";

describe("entrada y salida del trabajo de escritorio, sin foto", () => {
  it("el paso cuenta como hecho con la foto o con su hora", () => {
    expect(pasoDeFotoHecho("/uploads/a.jpg", null)).toBe(true);
    expect(pasoDeFotoHecho(null, "2026-12-21T18:14:00.000Z")).toBe(true);
    expect(pasoDeFotoHecho(null, null)).toBe(false);
    expect(pasoDeFotoHecho("", "")).toBe(false);
  });

  it("empezada con el botón: la entrada sale hecha y la salida pendiente", () => {
    const pasos = evidenceStepStatuses({ entryPhotoUrl: null, entryPhotoUploadedAt: "2026-12-21T18:14:00.000Z" });
    expect(pasos.find((p) => p.step === "ENTRY_PHOTO")?.done).toBe(true);
    expect(pasos.find((p) => p.step === "EXIT_PHOTO")?.done).toBe(false);
  });
});
