import { describe, expect, it } from "vitest";
import {
  bloquesDesdeApi,
  bloquesParaApi,
  cambiosEntre,
  documentoConRedaccion,
  documentoConTextos,
  documentoDesdeDetalle,
  documentoVacio,
  escribirObjetivo,
  escribirTerminos,
  faltaParaEnviar,
  faltaParaGuardar,
  itemsDesdeTextos,
  leerObjetivo,
  mover,
  nuevoBloque,
  partidaNueva,
  partidasParaApi,
  payloadDeDocumento,
  porcentajeMargen,
  precioConMargen,
  sinTextosPropios,
  sumarDias,
  textosDelDocumento,
  terminosPropiosDeDetalle,
  terminosPropiosDeNota,
  totalesDePartidas,
} from "./cotizacion-documento";
import { formatoFecha, type CotizacionDetalle } from "./cotizaciones-api";

describe("textos de «Redactar con IA»", () => {
  const redaccion = {
    via: "ia" as const,
    proyecto: "Suministro de lectores",
    objetivo: { intro: "Intro.", beneficios: ["Uno: dos."], cierre: "Cierre." },
    bloques: [{ clave: "ia:justificacion", titulo: "Justificación tecnológica", texto: "Por qué.", vinetas: ["A: b."] }],
    quitadas: 0,
  };

  it("llena el 01, el 02 y el título que falta", () => {
    const d = documentoConRedaccion(documentoVacio(), redaccion);
    expect(d.projectName).toBe("Suministro de lectores");
    expect(d.objetivo.intro).toBe("Intro.");
    expect(d.objetivo.beneficios.map((b) => b.texto)).toEqual(["Uno: dos."]);
    expect(d.bloques[0]).toMatchObject({ clave: "ia:justificacion", titulo: "Justificación tecnológica", texto: "Por qué." });
  });

  it("un título ya escrito se respeta", () => {
    expect(documentoConRedaccion({ ...documentoVacio(), projectName: "Bodega norte" }, redaccion).projectName).toBe("Bodega norte");
  });

  it("sin título sugerido queda vacío: el PDF pone el suyo", () => {
    expect(documentoConRedaccion(documentoVacio(), { ...redaccion, proyecto: null }).projectName).toBe("");
  });

  it("reemplaza lo escrito pero deja lo que puso un paquete, al final", () => {
    const paquete = nuevoBloque({ clave: "paquete:camara", titulo: "Cámara instalada" });
    const propio = nuevoBloque({ titulo: "Lo mío" });
    const d = documentoConRedaccion({ ...documentoVacio(), bloques: [propio, paquete] }, redaccion);
    expect(d.bloques.map((b) => b.titulo)).toEqual(["Justificación tecnológica", "Cámara instalada"]);
  });

  it("enciende las secciones apagadas, y deshacer las regresa con todo lo demás", () => {
    const base = documentoVacio();
    const apagada = { ...base, projectName: "", opciones: { ...base.opciones, secciones: { ...base.opciones.secciones, objetivo: false, alcance: false } } };
    const d = documentoConRedaccion(apagada, redaccion);
    expect(d.opciones.secciones).toMatchObject({ objetivo: true, alcance: true });
    const deshecho = documentoConTextos(d, textosDelDocumento(apagada));
    expect(deshecho.opciones.secciones).toMatchObject({ objetivo: false, alcance: false });
    expect(deshecho.projectName).toBe("");
    expect(deshecho.objetivo.intro).toBe("");
    expect(deshecho.bloques).toEqual([]);
  });

  it("deshacer no toca lo que no es texto: las partidas se quedan como estén", () => {
    const guardados = textosDelDocumento(documentoVacio());
    const conPartida = { ...documentoVacio(), partidas: [partidaNueva({ name: "Lector" })] };
    expect(documentoConTextos(conPartida, guardados).partidas.map((p) => p.name)).toEqual(["Lector"]);
  });

  it("sabe si ya hay texto propio; lo de un paquete no cuenta", () => {
    expect(sinTextosPropios(documentoVacio())).toBe(true);
    expect(sinTextosPropios({ ...documentoVacio(), bloques: [nuevoBloque({ clave: "paquete:x", titulo: "X" })] })).toBe(true);
    expect(sinTextosPropios({ ...documentoVacio(), bloques: [nuevoBloque({ titulo: "X" })] })).toBe(false);
    expect(sinTextosPropios({ ...documentoVacio(), objetivo: { intro: "Algo", beneficios: [], cierre: "" } })).toBe(false);
    expect(sinTextosPropios({ ...documentoVacio(), objetivo: { intro: "", beneficios: itemsDesdeTextos(["Algo"]), cierre: "" } })).toBe(false);
  });
});

/** Mismos casos que `apps/api/src/cotizaciones/alcance-y-objetivo.spec.ts`: web y PDF leen igual. */
describe("objetivo como texto", () => {
  const partes = {
    intro: "Este proyecto permitirá contar con un sistema más confiable.\n\nSegundo párrafo.",
    beneficios: ["Mayor cobertura con 15 nuevas cámaras.", "Monitoreo remoto."],
    cierre: "Como resultado, el cliente dispondrá de mayor cobertura.",
  };

  it("ida y vuelta", () => {
    expect(leerObjetivo(escribirObjetivo(partes))).toEqual(partes);
  });

  it("guarda el texto con las marcas que lee la API", () => {
    expect(escribirObjetivo(partes)).toBe(
      `${partes.intro}\n\nBeneficios:\n1. ${partes.beneficios[0]}\n2. ${partes.beneficios[1]}\n\nCierre:\n${partes.cierre}`,
    );
  });

  it("un cierre sin beneficios no se vuelve introducción", () => {
    expect(leerObjetivo(escribirObjetivo({ intro: "Intro.", beneficios: [], cierre: "Cierre." }))).toEqual({
      intro: "Intro.",
      beneficios: [],
      cierre: "Cierre.",
    });
  });

  it("lee un objetivo viejo en texto libre como introducción", () => {
    expect(leerObjetivo("Dejar el patio cubierto.")).toEqual({ intro: "Dejar el patio cubierto.", beneficios: [], cierre: "" });
  });

  it("lee lo pegado del documento modelo (lista numerada sin marcas)", () => {
    const pegado = "Intro.\n\nEntre los principales beneficios se encuentran:\n1. Uno\n   que sigue.\n2) Dos.\n\nCierre final.";
    expect(leerObjetivo(pegado)).toEqual({ intro: "Intro.", beneficios: ["Uno que sigue.", "Dos."], cierre: "Cierre final." });
  });
});

describe("subsecciones de alcance", () => {
  it("del editor a la API: sin viñetas vacías ni bloques vacíos", () => {
    const bloques = [
      nuevoBloque({ clave: "libre-1", titulo: " Mantenimiento ", texto: "Actividades:", vinetas: ["Recableado.", "  ", "Balunes."] }),
      nuevoBloque({ clave: "libre-2" }),
    ];
    expect(bloquesParaApi(bloques)).toEqual([
      { clave: "libre-1", titulo: "Mantenimiento", texto: "Actividades:", vinetas: ["Recableado.", "Balunes."] },
    ]);
  });

  it("de la API al editor: acepta bloques viejos y conserva los parámetros del paquete", () => {
    const bloques = bloquesDesdeApi([
      { clave: "paquete:camara-bala-instalada", titulo: "Cámara bala", texto: "8 cámaras", parametros: { cantidad: 8 } },
      { titulo: "Exclusiones", vinetas: "Obra civil\nPermisos" },
      null,
    ]);
    expect(bloques).toHaveLength(2);
    expect(bloques[0]!.parametros).toEqual({ cantidad: 8 });
    expect(bloques[1]!.clave).toBe("libre-2");
    expect(bloques[1]!.vinetas.map((v) => v.texto)).toEqual(["Obra civil", "Permisos"]);
    // Ida y vuelta.
    expect(bloquesParaApi(bloques)[0]).toEqual({
      clave: "paquete:camara-bala-instalada",
      titulo: "Cámara bala",
      texto: "8 cámaras",
      vinetas: [],
      parametros: { cantidad: 8 },
    });
  });

  it("mover no muta y respeta los límites", () => {
    const lista = ["a", "b", "c"];
    expect(mover(lista, 0, 2)).toEqual(["b", "c", "a"]);
    expect(mover(lista, 0, -1)).toBe(lista);
    expect(lista).toEqual(["a", "b", "c"]);
  });
});

describe("partidas y totales", () => {
  it("IVA por renglón y total con dos decimales", () => {
    const t = totalesDePartidas([
      partidaNueva({ name: "Cámara bala", qty: 8, unitPrice: 592.42, grupo: "EQUIPOS" }),
      partidaNueva({ name: "Instalación", qty: 15, unitPrice: 1000, grupo: "MANO_DE_OBRA" }),
      partidaNueva({ name: "", qty: 3, unitPrice: 999 }),
    ]);
    expect(t.subtotal).toBe(19739.36);
    expect(t.iva).toBe(3158.3);
    expect(t.total).toBe(22897.66);
    expect(t.porGrupo.MANO_DE_OBRA).toBe(15000);
  });

  it("sin factura no lleva IVA y el margen va sobre el subtotal", () => {
    const partidas = [partidaNueva({ name: "Instalación", qty: 1, unitPrice: 1000 })];
    expect(totalesDePartidas(partidas, null, false)).toMatchObject({ subtotal: 1000, conIva: false, iva: 0, total: 1000 });
    expect(totalesDePartidas(partidas, 20, false).total).toBe(1200);
    expect(totalesDePartidas(partidas).iva).toBe(160);
  });

  it("a la API no van renglones vacíos, ni la clave local, y la cantidad es al menos 1", () => {
    const [p, ...resto] = partidasParaApi([
      partidaNueva({ name: " Poste 3 m ", qty: Number.NaN, unitPrice: 2661.58, unit: "" }),
      partidaNueva({ name: "   " }),
    ]);
    expect(resto).toHaveLength(0);
    expect(p).toMatchObject({ name: "Poste 3 m", qty: 1, unitPrice: 2661.58, unit: "Pieza", tax: 16 });
    expect(p).not.toHaveProperty("key");
  });

  it("20% sobre el total con IVA: 100 + IVA 16 son 116, y el total es 139.20", () => {
    const t = totalesDePartidas([partidaNueva({ name: "Poste", qty: 1, unitPrice: 100, tax: 16 })], 20);
    expect(t.subtotal).toBe(100);
    expect(t.iva).toBe(16);
    expect(t.baseConIva).toBe(116);
    expect(t.total).toBe(139.2);
    expect(t.margenMonto).toBe(23.2);
  });

  it("20 no se muestra como 204: ni la coma, ni el Decimal, ni un porciento de más", () => {
    expect(porcentajeMargen(20)).toBe(20);
    expect(porcentajeMargen("20.00")).toBe(20);
    expect(porcentajeMargen("20%")).toBe(20);
    expect(porcentajeMargen("20,4")).toBe(20.4);
    expect(porcentajeMargen({ s: 1, e: 1, d: [2040000] })).toBe(20.4);
    expect(porcentajeMargen({ s: 1, e: 1, d: [20] })).toBe(20);
    expect(porcentajeMargen(0.2)).toBe(0.2);
  });

  it("margen de la partida: costo × (1 + margen/100), y null cuando falta alguno de los dos", () => {
    expect(precioConMargen(100, 50)).toBe(150);
    expect(precioConMargen(100, 0)).toBe(100);
    expect(precioConMargen(null, 50)).toBeNull();
    expect(precioConMargen(100, null)).toBeNull();
    expect(precioConMargen(0, 50)).toBeNull();
  });
});

describe("términos reescritos", () => {
  it("solo se guarda lo que se reescribió, con su título", () => {
    expect(escribirTerminos({ noIncluye: "Obra civil." })).toBe("No incluye:\nObra civil.");
    expect(escribirTerminos({})).toBe("");
  });

  it("un término vaciado a propósito se guarda como su título solo, y así vuelve al reabrir", () => {
    // Antes un término en blanco no se guardaba: el PDF reponía el texto del segmento («50 % de
    // anticipo…») que la persona acababa de borrar, y el editor lo seguía enseñando vacío.
    const nota = escribirTerminos({ noIncluye: "Obra civil.", pago: "" });
    expect(nota).toBe("Forma de pago:\n\nNo incluye:\nObra civil.");
    expect(terminosPropiosDeNota(nota)).toEqual({ pago: "", noIncluye: "Obra civil." });
    // «Otras condiciones» nace vacía: dejarla en blanco no es borrar nada.
    expect(escribirTerminos({ otras: "" })).toBe("");
  });

  it("al reabrir, el término vaciado sigue vacío aunque la API ya no lo traiga en sus partes", () => {
    const propios = terminosPropiosDeDetalle({
      note: "Forma de pago:\n\nNo incluye:\nObra civil.",
      terminos: {
        modalidad: "SUMINISTRO",
        titulo: "Términos y condiciones",
        lineas: [],
        partes: [
          { clave: "alcance", titulo: "Alcance de la cotización", texto: "Solo equipo.", personalizado: false },
          { clave: "noIncluye", titulo: "No incluye", texto: "Obra civil.", personalizado: true },
        ],
      },
    });
    expect(propios).toEqual({ pago: "", noIncluye: "Obra civil." });
  });
});

describe("documento y autoguardado", () => {
  const detalle = {
    id: 7,
    folio: "NEX-LJ75100126-0007",
    quoteNumber: "NEX-LJ75100126-0007",
    estado: "BORRADOR",
    estadoEtiqueta: "Borrador",
    bloqueada: false,
    segmento: "OBRA",
    segmentoEtiqueta: "Obra",
    revision: 1,
    issueDate: "2026-09-18T00:00:00.000Z",
    validUntil: "2026-10-03T00:00:00.000Z",
    clientName: "Plaza Norte",
    clientEmail: "compras@plazanorte.mx",
    projectName: "CCTV",
    scope: "Intro del alcance",
    objetivo: "Intro.\n\nBeneficios:\n1. Uno",
    alcanceBloques: [{ clave: "libre-1", titulo: "A", texto: "t", vinetas: ["v"] }],
    depositPercent: 60,
    subtotal: 0,
    taxTotal: 0,
    total: 0,
    incluyeInstalacion: false,
    terminos: {
      modalidad: "SUMINISTRO_INSTALACION",
      titulo: "Términos y condiciones",
      lineas: [],
      partes: [
        { clave: "pago", titulo: "Forma de pago", texto: "60 %", personalizado: false },
        { clave: "noIncluye", titulo: "No incluye", texto: "Obra civil.", personalizado: true },
      ],
    },
    grupos: [],
    totalesPorGrupo: { EQUIPOS: 0, MATERIALES: 0, MANO_DE_OBRA: 0 },
    items: [{ id: 1, name: "Cámara", qty: 2, unitPrice: 100, unit: "Pieza", tax: 16 }],
    participantes: [],
    actividades: [],
  } as unknown as CotizacionDetalle;

  it("del detalle al documento y de vuelta al payload, sin cambios fantasma", () => {
    const doc = documentoDesdeDetalle(detalle);
    expect(doc.issueDate).toBe("2026-09-18");
    expect(doc.objetivo.beneficios.map((b) => b.texto)).toEqual(["Uno"]);
    expect(doc.terminos).toEqual({ noIncluye: "Obra civil." });
    const payload = payloadDeDocumento(doc);
    expect(payload.note).toBe("No incluye:\nObra civil.");
    expect(payload.scope).toBe("Intro del alcance");
    // El mismo documento no genera cambios: abrir una cotización no la guarda.
    expect(cambiosEntre(payload, payloadDeDocumento(documentoDesdeDetalle(detalle)))).toEqual({});
  });

  it("solo viaja lo que cambió", () => {
    const doc = documentoDesdeDetalle(detalle);
    const antes = payloadDeDocumento(doc);
    const despues = payloadDeDocumento({
      ...doc,
      objetivo: { ...doc.objetivo, beneficios: [...doc.objetivo.beneficios, ...itemsDesdeTextos(["Dos"])] },
    });
    expect(Object.keys(cambiosEntre(antes, despues))).toEqual(["objetivo"]);
  });

  it("un correo a medio escribir o una fecha vacía no se mandan (la API los rechazaría)", () => {
    const doc = { ...documentoVacio("COMERCIAL", new Date(2026, 8, 18)), clientName: "Hotel", clientEmail: "compras@", validUntil: "" };
    const payload = payloadDeDocumento(doc);
    expect(payload).not.toHaveProperty("clientEmail");
    expect(payload).not.toHaveProperty("validUntil");
    expect(payload.issueDate).toBe("2026-09-18");
  });

  it("una nueva nace con 15 días de validez y se guarda en cuanto hay cliente", () => {
    const doc = documentoVacio("COMERCIAL", new Date(2026, 8, 18));
    expect(doc.validUntil).toBe("2026-10-03");
    expect(faltaParaGuardar(doc)).toMatch(/cliente/);
    expect(faltaParaGuardar({ ...doc, clientName: "Hotel Centro" })).toBeNull();
    expect(faltaParaEnviar({ ...doc, clientName: "Hotel Centro", salesClientId: 9 })).toEqual(["al menos una partida en 04 Cotización"]);
  });

  it("el margen no cambia el precio de la partida y 20 se guarda como 20", () => {
    const doc = documentoVacio("COMERCIAL", new Date(2026, 8, 18));
    expect(doc.marginPercent).toBe(20);
    const conPrecio = {
      ...doc,
      clientName: "Hotel",
      marginPercent: 20,
      partidas: [partidaNueva({ name: "Poste", unitCost: 100, unitPrice: 100 })],
    };
    expect(payloadDeDocumento(conPrecio).marginPercent).toBe(20);
    expect(payloadDeDocumento(conPrecio).items?.[0]?.unitPrice).toBe(100);
    expect(payloadDeDocumento({ ...doc, clientName: "Hotel", marginPercent: null }).marginPercent).toBeNull();
    const leido = documentoDesdeDetalle({ ...detalle, marginPercent: "20.00" } as unknown as CotizacionDetalle);
    expect(leido.marginPercent).toBe(20);
  });

  it("suma días sin tropezar con el cambio de mes", () => {
    expect(sumarDias("2026-09-25", 15)).toBe("2026-10-10");
  });

  it("una fecha de emisión (medianoche UTC) se lee en su día, no el anterior", () => {
    expect(formatoFecha("2026-09-18T00:00:00.000Z")).toMatch(/^18 /);
    expect(formatoFecha("2026-09-18")).toMatch(/^18 /);
    expect(formatoFecha(null)).toBe("—");
  });
});

/** Punto 8.2 (Adam, 13-12-2026): toda cotización sale para un proyecto, un cliente de servicio o un cliente final. */
describe("para enviarla hay que decir para qué es", () => {
  const lista = { ...documentoVacio(), clientName: "Hotel Centro", salesClientId: 9, partidas: [{ ...documentoVacio().partidas[0], name: "Cámara" }] };

  it("si el servidor dice que le falta destino, sale entre lo que falta", () => {
    expect(faltaParaEnviar(lista as never, { faltaDestino: true })).toEqual(["decir para qué es con «Mandar a…» (proyecto, cliente de servicio o cliente final)"]);
  });

  it("si no lo dice, o con un servidor anterior, no estorba", () => {
    expect(faltaParaEnviar(lista as never, { faltaDestino: false })).toEqual([]);
    expect(faltaParaEnviar(lista as never)).toEqual([]);
  });
});
