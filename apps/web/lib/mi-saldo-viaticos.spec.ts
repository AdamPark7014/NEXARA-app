import { describe, expect, it } from "vitest";

import { cifrasDeMiSaldo, leerSaldo, type SaldoViaticos } from "./mi-saldo-viaticos";

/**
 * Saldo de viáticos del personal (punto 7.3). Adam, 13-12-2026: «ahí les aparece cuánto tienen para gastar. Si no
 * tienen para gastar, pues van y lo ponen y se les aprueba». La API suma (`viatics/panel/mio` → `saldo`); aquí solo se
 * decide qué dice cada cifra.
 */

const saldo = (c: Partial<SaldoViaticos> = {}): SaldoViaticos => ({
  paraGastar: 0,
  porComprobar: 0,
  porRecibir: 0,
  porRecibirCuantos: 0,
  porAprobar: 0,
  porAprobarCuantos: 0,
  ...c,
});

describe("cifrasDeMiSaldo", () => {
  it("son tres, en el orden en que se mueve el dinero: lo que trae, lo que viene y lo que pidió", () => {
    expect(cifrasDeMiSaldo(saldo()).map((c) => c.label)).toEqual(["Tienes para gastar", "Por recibir", "Por aprobar"]);
  });

  it("lo que trae dice cuántos le falta comprobar", () => {
    const [trae] = cifrasDeMiSaldo(saldo({ paraGastar: 1300.5, porComprobar: 2 }));
    expect(trae).toMatchObject({ value: "$1,300.50", hint: "2 viáticos por comprobar con ticket", tone: "brand" });
    expect(cifrasDeMiSaldo(saldo({ paraGastar: 500, porComprobar: 1 }))[0].hint).toBe("1 viático por comprobar con ticket");
  });

  it("sin dinero entregado, invita a pedir", () => {
    const [trae] = cifrasDeMiSaldo(saldo());
    expect(trae).toMatchObject({ value: "$0.00", hint: "Si necesitas, solicita un viático", tone: "default" });
  });

  it("lo aprobado sin entregar y lo pedido sin aprobar dicen qué les falta", () => {
    const [, viene, pidio] = cifrasDeMiSaldo(saldo({ porRecibir: 300, porRecibirCuantos: 1, porAprobar: 450, porAprobarCuantos: 2 }));
    expect(viene).toMatchObject({ value: "$300.00", hint: "1 aprobado, falta que te lo entreguen" });
    expect(pidio).toMatchObject({ value: "$450.00", hint: "2 solicitudes esperando respuesta", tone: "warning" });
  });

  it("sin nada en trámite, lo dice en vez de dejar la pista vacía", () => {
    const [, viene, pidio] = cifrasDeMiSaldo(saldo());
    expect(viene.hint).toBe("Nada aprobado en espera");
    expect(pidio).toMatchObject({ hint: "Sin solicitudes en espera", tone: "default" });
  });
});

describe("leerSaldo", () => {
  it("toma el saldo de la respuesta y limpia lo que no sea número", () => {
    expect(leerSaldo({ saldo: { paraGastar: "500", porComprobar: 1, porRecibir: null, porRecibirCuantos: 0, porAprobar: 120, porAprobarCuantos: 1 } })).toEqual(
      saldo({ paraGastar: 500, porComprobar: 1, porAprobar: 120, porAprobarCuantos: 1 }),
    );
  });

  it("una API vieja que aún no manda saldo no inventa ceros", () => {
    expect(leerSaldo({ porComprobar: 500, filas: [] })).toBeNull();
    expect(leerSaldo(null)).toBeNull();
  });
});
