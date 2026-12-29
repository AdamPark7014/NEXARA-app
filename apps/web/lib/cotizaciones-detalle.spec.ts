import { describe, expect, it } from "vitest";
import type { CostoDeHoy, CotizacionDetalle, PartidaCotizacion } from "./cotizaciones-api";
import {
  accionDelPanel,
  desgloseDeTotal,
  etapasDe,
  faltasParaEnviar,
  formaDePago,
  indicadoresDe,
  pasosDelPanel,
  planDeAcciones,
  porQueEsaAccion,
  renglonesDe,
  responsableDe,
  tiempoDeEntrega,
} from "./cotizaciones-detalle";
import { cuandoEnPalabras, fechaLarga } from "./cotizaciones-lista";

const etapas = (estado: CotizacionDetalle["estado"], extra: Partial<CotizacionDetalle> = {}) =>
  etapasDe({ estado, sentAt: null, hilo: null, ...extra }).map((e) => `${e.label}:${e.estado}`);

describe("etapasDe: el flujo real en píldoras", () => {
  it("borrador: empieza en la primera", () => {
    expect(etapas("BORRADOR")).toEqual(["Borrador:actual", "Enviada:pendiente", "Ganada:pendiente", "Proyecto:pendiente", "Facturada:pendiente"]);
  });

  it("enviada: lo anterior queda hecho y falta la respuesta del cliente", () => {
    expect(etapas("ENVIADA", { sentAt: "2026-12-01T10:00:00Z" })).toEqual([
      "Borrador:hecha",
      "Enviada:actual",
      "Ganada:pendiente",
      "Proyecto:pendiente",
      "Facturada:pendiente",
    ]);
  });

  it("ganada sin proyecto: lo que sigue es el proyecto; con proyecto en curso, ese es el actual", () => {
    const sinProyecto = etapas("APROBADA", { sentAt: "2026-12-01T10:00:00Z" });
    expect(sinProyecto).toEqual(["Borrador:hecha", "Enviada:hecha", "Ganada:hecha", "Proyecto:actual", "Facturada:pendiente"]);
    const conProyecto = etapas("APROBADA", {
      sentAt: "2026-12-01T10:00:00Z",
      hilo: { proyecto: { id: 3, title: "P", status: "IN_PROGRESS" }, factura: { estado: "SIN_FACTURA", id: null, folio: null }, cobro: { estado: "PENDIENTE" } },
    });
    expect(conProyecto[3]).toBe("Proyecto:actual");
    const facturada = etapas("APROBADA", {
      sentAt: "2026-12-01T10:00:00Z",
      hilo: { proyecto: { id: 3, title: "P", status: "COMPLETED" }, factura: { estado: "FACTURADA", id: 1, folio: "A-1" }, cobro: { estado: "PENDIENTE" } },
    });
    expect(facturada).toEqual(["Borrador:hecha", "Enviada:hecha", "Ganada:hecha", "Proyecto:hecha", "Facturada:hecha"]);
  });

  it("perdida o vencida se quedan en tres y la última se marca; un borrador descartado no pasó por enviada", () => {
    expect(etapas("RECHAZADA", { sentAt: "2026-12-01T10:00:00Z" })).toEqual(["Borrador:hecha", "Enviada:hecha", "Perdida:mala"]);
    expect(etapas("RECHAZADA")).toEqual(["Borrador:hecha", "Enviada:pendiente", "Descartada:mala"]);
    expect(etapas("VENCIDA", { sentAt: "2026-11-01T10:00:00Z" })).toEqual(["Borrador:hecha", "Enviada:hecha", "Vencida:mala"]);
  });
});

describe("planDeAcciones: un solo primario según el estado", () => {
  it("borrador: enviar; el PDF interno solo para quien ve costos", () => {
    const con = planDeAcciones({ estado: "BORRADOR", bloqueada: false }, true);
    expect(con.principal).toBe("enviar");
    expect(con.secundarias).toEqual(["editar", "pdf"]);
    expect(con.menu).toEqual(["pasar", "revisar", "descartar", "pdf-interno"]);
    expect(planDeAcciones({ estado: "BORRADOR", bloqueada: false }, false).menu).not.toContain("pdf-interno");
  });

  it("enviada: lo que falta es la respuesta del cliente (la ganamos / la perdimos); cambiarla es crear una revisión; no se puede pasar ni descartar", () => {
    const plan = planDeAcciones({ estado: "ENVIADA", bloqueada: true }, true);
    expect(plan.principal).toBe("ganada");
    expect(plan.secundarias).toEqual(["pdf", "perdida"]);
    expect(plan.menu).toContain("revision");
    expect([...plan.secundarias, ...plan.menu]).not.toContain("pasar");
    expect([...plan.secundarias, ...plan.menu]).not.toContain("descartar");
  });

  it("ganada: con proyecto lleva al proyecto; sin él, su PDF y crear lo que falte; sin editar ni marcar revisada", () => {
    const sin = planDeAcciones({ estado: "APROBADA", bloqueada: true, hilo: null }, true);
    expect(sin.principal).toBe("pdf");
    expect(sin.secundarias).toEqual(["ganada"]);
    const con = planDeAcciones({ estado: "APROBADA", bloqueada: true, hilo: { proyecto: { id: 3, title: "P", status: "IN_PROGRESS" } } }, true);
    expect(con.principal).toBe("proyecto");
    for (const plan of [sin, con]) {
      expect([...plan.secundarias, ...plan.menu]).not.toContain("revisar");
      expect([...plan.secundarias, ...plan.menu]).not.toContain("editar");
    }
  });

  it("perdida y vencida se retoman como borrador", () => {
    expect(planDeAcciones({ estado: "RECHAZADA", bloqueada: true }, true).principal).toBe("retomar");
    expect(planDeAcciones({ estado: "VENCIDA", bloqueada: true }, true).principal).toBe("retomar");
  });
});

describe("el panel de la lista: en qué paso va y qué sigue", () => {
  type Firma = NonNullable<CotizacionDetalle["autorizacion"]>;
  const borrador = (autorizacion: Partial<Firma> | null = null) => ({
    estado: "BORRADOR" as const,
    bloqueada: false,
    sentAt: null,
    hilo: null,
    margen: null,
    autorizacion: autorizacion as Firma | null,
  });
  const pasos = (d: Parameters<typeof pasosDelPanel>[0]) => pasosDelPanel(d).map((p) => `${p.label}:${p.estado}`);

  it("sin firma de por medio son tres pasos; el proyecto y la factura se siguen en su ficha", () => {
    expect(pasos(borrador())).toEqual(["Borrador:actual", "Enviada:pendiente", "Ganada:pendiente"]);
    expect(pasos({ estado: "APROBADA", sentAt: "2026-12-01T10:00:00Z", hilo: null, autorizacion: null })).toEqual(["Borrador:hecha", "Enviada:hecha", "Ganada:hecha"]);
  });

  it("si la autoriza dirección, «Aprobación» va entre el borrador y el envío", () => {
    expect(pasos(borrador({ motivo: "margen", estado: "por_pedir" }))).toEqual(["Borrador:actual", "Aprobación:pendiente", "Enviada:pendiente", "Ganada:pendiente"]);
    expect(pasos(borrador({ motivo: "margen", estado: "pendiente" }))).toEqual(["Borrador:hecha", "Aprobación:actual", "Enviada:pendiente", "Ganada:pendiente"]);
    expect(pasos(borrador({ motivo: "monto", estado: "autorizada" }))).toEqual(["Borrador:hecha", "Aprobación:hecha", "Enviada:actual", "Ganada:pendiente"]);
  });

  it("el botón grande es el siguiente paso de verdad", () => {
    expect(accionDelPanel(borrador(), [])).toBe("enviar");
    // Primero lo que le falta; pedir la firma de algo incompleto no sirve.
    expect(accionDelPanel(borrador({ motivo: "margen", estado: "por_pedir" }), ["el correo del cliente"])).toBe("editar");
    expect(accionDelPanel(borrador({ motivo: "margen", estado: "por_pedir" }), [])).toBe("pedir-aprobacion");
    expect(accionDelPanel(borrador({ motivo: "margen", estado: "pendiente" }), [])).toBe("esperar");
    expect(accionDelPanel(borrador({ motivo: "margen", estado: "autorizada" }), [])).toBe("enviar");
    expect(accionDelPanel({ estado: "ENVIADA", bloqueada: true, hilo: null, autorizacion: null }, [])).toBe("ganada");
    expect(accionDelPanel({ estado: "APROBADA", bloqueada: true, hilo: null, autorizacion: null }, [])).toBe("ganada");
  });

  it("y debajo dice por qué", () => {
    expect(porQueEsaAccion(borrador(), [])).toBeNull();
    expect(porQueEsaAccion(borrador(), ["el correo del cliente", "una partida"])).toBe("Para enviarla falta el correo del cliente y una partida.");
    expect(porQueEsaAccion(borrador({ motivo: "margen", estado: "por_pedir" }), [])).toMatch(/^Con margen debajo de 10 %, la autoriza dirección/);
    expect(porQueEsaAccion(borrador({ motivo: "monto", estado: "por_pedir" }), [])).toMatch(/^Por su monto, la autoriza dirección/);
    expect(porQueEsaAccion(borrador({ motivo: "monto", estado: "pendiente" }), [])).toMatch(/^Ya la tiene dirección/);
    expect(porQueEsaAccion({ ...borrador({ motivo: "monto", estado: "por_pedir" }), estado: "ENVIADA" }, [])).toBeNull();
  });
});

describe("faltasParaEnviar y responsableDe", () => {
  const item = { id: 1, name: "Cámara", qty: 1, unitPrice: 1, tax: 16 } as PartidaCotizacion;
  it("pide partida, cliente y que el cliente exista en el padrón", () => {
    expect(faltasParaEnviar({ items: [], clientName: "", salesClientId: null })).toEqual(["al menos una partida", "el cliente"]);
    expect(faltasParaEnviar({ items: [item], clientName: "Plaza", salesClientId: null })).toEqual(["elegir o crear el cliente"]);
    expect(faltasParaEnviar({ items: [item], clientName: "Plaza", salesClientId: 4 })).toEqual([]);
  });

  it("el responsable es a quien se la pasaron o, si no, quien la elaboró", () => {
    expect(responsableDe({ asignadoA: null, elaboro: { id: 1, nombre: "Mariana López" } })).toEqual({ nombre: "Mariana López", puesto: null, avatarUrl: null });
    expect(responsableDe({ asignadoA: { id: 2, nombre: "Josué Cervantes", puesto: "Encargado de Obra" }, elaboro: { id: 1, nombre: "Mariana López" } })).toEqual({
      nombre: "Josué Cervantes",
      puesto: "Encargado de Obra",
      avatarUrl: null,
    });
    // La foto viaja con la persona que sale como responsable.
    expect(
      responsableDe({ asignadoA: { id: 2, nombre: "Josué Cervantes", avatarUrl: "/uploads/avatars/2.jpg" }, elaboro: { id: 1, nombre: "Mariana López", avatarUrl: "/uploads/avatars/1.jpg" } })?.avatarUrl,
    ).toBe("/uploads/avatars/2.jpg");
    expect(responsableDe({ asignadoA: null, elaboro: null })).toBeNull();
  });
});

describe("partidas y totales", () => {
  const items: PartidaCotizacion[] = [
    { id: 1, name: "Cámara IP", brand: "Hikvision", model: "DS-2CD", qty: 6, unitPrice: 1450, tax: 16 },
    { id: 2, name: "NVR", qty: 1, unitPrice: 6200, tax: 16, partida: "2.1" },
  ];

  it("cada renglón trae su número, importe y si su costo cambió en CT", () => {
    const costos: Record<number, CostoDeHoy> = { 2: { costo: 5000, diferencia: 0.11, piezas: 4, clave: "X", alDia: true, fecha: null } };
    const r = renglonesDe(items, costos);
    expect(r[0]).toMatchObject({ numero: "1", concepto: "Cámara IP", detalle: "Hikvision · DS-2CD", cantidad: 6, precio: 1450, importe: 8700, costoCambio: null });
    expect(r[1]).toMatchObject({ numero: "2.1", importe: 6200 });
    expect(r[1]!.costoCambio?.diferencia).toBe(0.11);
  });

  it("el desglose usa lo que dice la API y avisa cuando algo más entra al total", () => {
    const base = { items, conIva: true };
    expect(desgloseDeTotal({ ...base, subtotal: 44020, taxTotal: 7043.2, total: 51063.2 })).toMatchObject({ iva: 7043.2, tasaIva: 16, ajuste: null, total: 51063.2 });
    expect(desgloseDeTotal({ ...base, subtotal: 100, taxTotal: 16, total: 139.2 }).ajuste).toBe(23.2);
    expect(desgloseDeTotal({ ...base, items: [{ ...items[0]!, tax: 16 }, { ...items[1]!, tax: 8 }], subtotal: 1, taxTotal: 0, total: 1 }).tasaIva).toBeNull();
    expect(desgloseDeTotal({ ...base, conIva: false, subtotal: 100, taxTotal: 0, total: 100 }).conIva).toBe(false);
  });
});

describe("indicadoresDe: solo lo que la API trae", () => {
  it("sin margen ni cambios de costo no hay indicadores", () => {
    expect(indicadoresDe({ marginPercent: null }, null)).toEqual([]);
    expect(indicadoresDe({ marginPercent: undefined }, {})).toEqual([]);
  });

  it("margen y costos de hoy en CT", () => {
    const costos: Record<number, CostoDeHoy> = {
      1: { costo: 1, diferencia: 0.05, piezas: 1, clave: "A", alDia: true, fecha: null },
      2: { costo: 1, diferencia: -0.12, piezas: 1, clave: "B", alDia: true, fecha: null },
    };
    const lista = indicadoresDe({ marginPercent: 20 }, costos);
    expect(lista.map((i) => i.id)).toEqual(["margen", "costos"]);
    expect(lista[0]!.titulo).toBe("Margen 20 %");
    expect(lista[1]!).toMatchObject({ tono: "aviso", titulo: "2 partidas cuestan distinto hoy en CT", texto: "La mayor diferencia: −12 %" });
  });
});

describe("campos del resumen", () => {
  it("la forma de pago y la entrega salen de las condiciones comerciales o, si faltan, de los términos", () => {
    const opciones = { condiciones: { formaPago: "50 % anticipo, 50 % entrega", tiempoEntrega: "10 días hábiles", garantia: "", vigencia: "" } } as CotizacionDetalle["opciones"];
    expect(formaDePago({ opciones, terminos: { modalidad: "", titulo: "", lineas: [] } })).toBe("50 % anticipo, 50 % entrega");
    expect(tiempoDeEntrega({ opciones, deliveryTime: null, terminos: { modalidad: "", titulo: "", lineas: [] } })).toBe("10 días hábiles");
    const terminos = { modalidad: "", titulo: "", lineas: [], partes: [{ clave: "pago" as const, titulo: "Forma de pago", texto: "Contra entrega.", personalizado: false }] };
    expect(formaDePago({ opciones: null, terminos })).toBe("Contra entrega.");
    expect(tiempoDeEntrega({ opciones: null, deliveryTime: "5 días", terminos })).toBe("5 días");
    expect(formaDePago({ opciones: null, terminos: { modalidad: "", titulo: "", lineas: [] } })).toBeNull();
  });

  it("fechas en hora de México", () => {
    const ahora = new Date("2026-12-04T18:00:00.000Z");
    expect(cuandoEnPalabras("2026-12-04T15:14:00.000Z", ahora)).toBe("Hoy 09:14");
    expect(cuandoEnPalabras("2026-12-03T23:30:00.000Z", ahora)).toBe("Ayer 17:30");
    expect(cuandoEnPalabras("2026-11-28T22:12:00.000Z", ahora)).toBe("28 nov 16:12");
    expect(fechaLarga("2026-12-19T00:00:00.000Z")).toBe("19 de diciembre");
    expect(fechaLarga(null)).toBeNull();
  });
});

it("la que lleva otra persona no ofrece editar, retomar ni el PDF interno", () => {
  for (const estado of ["BORRADOR", "ENVIADA", "APROBADA", "RECHAZADA", "VENCIDA"] as const) {
    const p = planDeAcciones({ estado, bloqueada: estado !== "BORRADOR", hilo: null, margenReservado: true }, true);
    const ofrece = [p.principal, ...p.secundarias, ...p.menu];
    for (const a of ["editar", "editor", "retomar", "revision", "pdf-interno"]) expect(ofrece).not.toContain(a);
    expect([p.principal, ...p.secundarias].filter((a) => a === "pdf")).toHaveLength(1);
  }
  expect(accionDelPanel({ estado: "BORRADOR", bloqueada: false, hilo: null, autorizacion: null, margenReservado: true }, ["el cliente"])).toBe("pdf");
});
