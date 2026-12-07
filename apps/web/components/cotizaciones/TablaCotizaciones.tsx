"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, type MouseEvent } from "react";
import { Checkbox } from "@/components/base";
import { useAnchoMenorQue } from "@/lib/use-ancho-menor";
import { formatoMoneda, type CotizacionRow } from "@/lib/cotizaciones-api";
import { textoDeSuma, seguimientoDe, pideAtencion, tonoDeEstado, type GrupoDeFilas, type Orden, type SumaImportes } from "@/lib/cotizaciones-lista";
import { medioDeEnvio } from "@/lib/hilo-negocio";
import { recortar } from "@/lib/inicio-reglas";
import { Desplegable, OpcionDeMenu } from "./desplegable";
import { FolioColor, folioEnPalabras } from "./folio";
import { Ico } from "./iconos";
import { Persona } from "./persona";
import s from "./cotizaciones.module.css";

const ROL: Record<string, string> = {
  ELABORO: "Elaboró",
  LEVANTAMIENTO: "Levantamiento",
  REVISO: "Revisó",
  APROBO: "Aprobó",
  ENVIO: "Envió",
  REVISION_PEDIDA: "Revisión pedida",
};

/** Quién intervino y con qué papel, para el título de la celda del responsable. */
function quienIntervino(row: CotizacionRow): string {
  const lineas = row.intervinieron
    .filter((p) => p.nombre)
    .map((p) => `${p.nombre} · ${ROL[p.rol] ?? p.rol}`);
  return [row.elaboro?.nombre ? `${row.elaboro.nombre} · la elaboró` : null, ...lineas.filter((l) => !l.endsWith("Elaboró"))]
    .filter(Boolean)
    .join("\n");
}

export type AccionesDeFila = {
  /** «La ganamos» / «La perdimos» (enviadas) y «Crear proyecto» (ganadas sin proyecto). */
  onDecidir: (row: CotizacionRow, tipo: "ganada" | "perdida") => void;
  onPdf: (row: CotizacionRow) => void;
  /** Id de la fila que tiene un diálogo abierto o en camino (deshabilita sus opciones). */
  ocupada?: number | null;
};

/** El «⋯» de la fila: solo lo que esa cotización puede hacer hoy, con las mismas funciones de siempre. */
function MenuDeFila({ row, acciones }: { row: CotizacionRow; acciones: AccionesDeFila }) {
  const sinProyecto = row.estado === "APROBADA" && !row.proyectoId;
  return (
    <Desplegable
      etiqueta={`Más acciones de ${row.folio}`}
      boton={<Ico nombre="more" size={18} />}
      claseBoton={s.boton3}
    >
      {(cerrar) => (
        <>
          <OpcionDeMenu href={`/erp/cotizaciones/${row.id}`} icono={<Ico nombre="eye" />}>
            Abrir
          </OpcionDeMenu>
          <OpcionDeMenu
            icono={<Ico nombre="pdf" />}
            onClick={() => {
              cerrar();
              acciones.onPdf(row);
            }}
          >
            Descargar PDF
          </OpcionDeMenu>
          {row.estado === "ENVIADA" ? (
            <>
              <OpcionDeMenu
                icono={<Ico nombre="trophy" />}
                onClick={() => {
                  cerrar();
                  acciones.onDecidir(row, "ganada");
                }}
              >
                La ganamos
              </OpcionDeMenu>
              <OpcionDeMenu
                peligro
                icono={<Ico nombre="ban" />}
                onClick={() => {
                  cerrar();
                  acciones.onDecidir(row, "perdida");
                }}
              >
                La perdimos
              </OpcionDeMenu>
            </>
          ) : null}
          {sinProyecto ? (
            <OpcionDeMenu
              icono={<Ico nombre="folder" />}
              onClick={() => {
                cerrar();
                acciones.onDecidir(row, "ganada");
              }}
            >
              Crear proyecto
            </OpcionDeMenu>
          ) : null}
        </>
      )}
    </Desplegable>
  );
}

function celdaDeSeguimiento(row: CotizacionRow, ahora: Date) {
  const seg = seguimientoDe(row, ahora);
  const medio = row.estado === "ENVIADA" ? medioDeEnvio(row.enviadaPor) : null;
  const titulo = [seg.detalle, medio ? `Salió por ${medio}` : null].filter(Boolean).join(" · ") || undefined;
  return (
    <span className={`${s.seguimiento} ${seg.aviso ? s.seguimientoAviso : ""}`} title={titulo}>
      {seg.reloj ? <Ico nombre="clock" size={14} /> : null}
      {seg.texto}
    </span>
  );
}

function detener(e: MouseEvent) {
  e.stopPropagation();
}

export default function TablaCotizaciones({
  grupos,
  agrupada,
  cuantas,
  suma,
  orden,
  onOrden,
  ahora,
  acciones,
  seleccion,
  onAlternar,
  onAlternarVarias,
  colapsados,
  onColapsar,
}: {
  grupos: GrupoDeFilas[];
  agrupada: boolean;
  /** Cuántas hay en la vista (todas las páginas). */
  cuantas: number;
  suma: SumaImportes | null;
  orden: Orden;
  onOrden: (o: Orden) => void;
  ahora: Date;
  acciones: AccionesDeFila;
  /** Con selección, cada fila lleva su casilla. Sin ella la tabla va sin casillas. */
  seleccion?: ReadonlySet<number>;
  onAlternar?: (id: number) => void;
  onAlternarVarias?: (ids: number[], marcar: boolean) => void;
  colapsados?: ReadonlySet<string>;
  onColapsar?: (clave: string) => void;
}) {
  const router = useRouter();
  const movil = useAnchoMenorQue(1280);
  // En laptops (1280–1439) el nombre del responsable se acorta en una palabra entera (el completo va en el title de la celda):
  // cortarlo con CSS dejaba el resto del texto debajo de la celda de al lado.
  const compacta = useAnchoMenorQue(1440);
  const conCasillas = Boolean(seleccion && onAlternar);
  const visibles = grupos.flatMap((g) => (colapsados?.has(g.clave) ? [] : g.filas));
  const todas = grupos.flatMap((g) => g.filas);
  const marcadas = conCasillas ? todas.filter((r) => seleccion!.has(r.id)).length : 0;
  const cabecera = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (cabecera.current) cabecera.current.indeterminate = marcadas > 0 && marcadas < todas.length;
  }, [marcadas, todas.length]);

  const todasMarcadas = todas.length > 0 && marcadas === todas.length;
  const moneda = suma?.moneda ?? (todas[0]?.currency || "MXN").toUpperCase();
  const mezcla = !suma && todas.some((r) => (r.currency || "MXN").toUpperCase() !== moneda);

  return (
    <div className={s.tarjeta}>
      {movil ? null : (
      <div className={s.desplaza} role="region" aria-label="Cotizaciones" tabIndex={0}>
        <table className={s.tb}>
          <caption className="ui-sr-only">Cotizaciones</caption>
          <thead>
            <tr>
              {conCasillas ? (
                <th scope="col" className={s.cSel}>
                  <Checkbox
                    ref={cabecera}
                    checked={todasMarcadas}
                    onChange={() => onAlternarVarias?.(todas.map((r) => r.id), !todasMarcadas)}
                    aria-label={todasMarcadas ? "Quitar selección de todas" : "Seleccionar todas"}
                  />
                </th>
              ) : null}
              <th scope="col">Folio</th>
              <th scope="col">Cliente y concepto</th>
              <th scope="col" className={s.cTipo}>
                Tipo
              </th>
              <th scope="col">Responsable</th>
              <th scope="col">Seguimiento</th>
              <th scope="col">Estado</th>
              <th scope="col" className={s.der} aria-sort={orden === "monto-desc" ? "descending" : orden === "monto-asc" ? "ascending" : "none"}>
                <button
                  type="button"
                  className={s.ordenar}
                  onClick={() => onOrden(orden === "monto-desc" ? "monto-asc" : orden === "monto-asc" ? "recientes" : "monto-desc")}
                  title="Ordenar por monto"
                >
                  {mezcla ? "Monto" : `Monto (${moneda})`}
                  {orden !== "recientes" ? <Ico nombre={orden === "monto-desc" ? "sortd" : "up"} size={12} strokeWidth={2.2} /> : null}
                </button>
              </th>
              <th scope="col" className={s.cAcc}>
                <span className="ui-sr-only">Acciones</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => {
              const cerrado = Boolean(colapsados?.has(g.clave));
              const marcadasDelGrupo = conCasillas ? g.filas.filter((r) => seleccion!.has(r.id)).length : 0;
              return [
                agrupada ? (
                  <tr key={`g-${g.clave}`} className={s.grupo}>
                    <td colSpan={conCasillas ? 9 : 8}>
                      <div className={s.grupoLinea}>
                        <button type="button" className={s.grupoBoton} aria-expanded={!cerrado} onClick={() => onColapsar?.(g.clave)}>
                          <Ico nombre="down" size={12} strokeWidth={2.2} />
                          {g.titulo} · {g.filas.length}
                          {marcadasDelGrupo ? ` (${marcadasDelGrupo} marcadas)` : ""}
                        </button>
                        <span className={s.grupoSuma}>{textoDeSuma(g.suma) ?? ""}</span>
                      </div>
                    </td>
                  </tr>
                ) : null,
                ...(cerrado
                  ? []
                  : g.filas.map((row) => {
                      const atencion = pideAtencion(row, ahora);
                      const marcada = conCasillas && seleccion!.has(row.id);
                      const cliente = row.clienteNombre || row.clienteEmpresa || "Sin cliente";
                      const concepto = row.projectName || (row.clienteEmpresa && row.clienteEmpresa !== row.clienteNombre ? row.clienteEmpresa : "");
                      return (
                        <tr
                          key={row.id}
                          className={[s.fila, marcada ? s.marcada : "", atencion ? s.atencion : ""].filter(Boolean).join(" ")}
                          onClick={() => router.push(`/erp/cotizaciones/${row.id}`)}
                          aria-selected={conCasillas ? marcada : undefined}
                        >
                          {conCasillas ? (
                            <td className={s.cSel} onClick={detener}>
                              <Checkbox
                                checked={marcada}
                                onChange={() => onAlternar?.(row.id)}
                                aria-label={`Seleccionar ${row.folio}`}
                              />
                            </td>
                          ) : null}
                          <td className={s.cFolio} title={[folioEnPalabras(row), row.necesitaRefolio ? "Borrador de antes de la nomenclatura" : ""].filter(Boolean).join("\n")}>
                            <Link href={`/erp/cotizaciones/${row.id}`} className={s.folioEnlace} onClick={detener}>
                              <FolioColor folio={row.folio} />
                            </Link>
                            {row.necesitaRefolio ? <span className={s.sinNomenclatura}>Sin nomenclatura</span> : null}
                          </td>
                          <td className={s.cCliente}>
                            <Link href={`/erp/cotizaciones/${row.id}`} className={s.cliente} onClick={detener}>
                              {cliente}
                            </Link>
                            <span className={s.concepto}>
                              {concepto || "Sin proyecto"}
                              <span className={s.tipoEnLinea}> · {row.segmentoEtiqueta}</span>
                            </span>
                          </td>
                          <td className={s.cTipo}>{row.segmentoEtiqueta}</td>
                          <td className={s.cResp} title={quienIntervino(row) || undefined}>
                            {row.elaboro?.nombre ? (
                              <span className={s.responsable}>
                                <Persona nombre={row.elaboro.nombre} avatarUrl={row.elaboro.avatarUrl} />
                                <span className={s.responsableNombre} title={compacta ? row.elaboro.nombre : undefined}>{compacta ? recortar(row.elaboro.nombre, 18) : row.elaboro.nombre}</span>
                              </span>
                            ) : (
                              <span className={s.sin}>—</span>
                            )}
                          </td>
                          <td className={s.cSeg}>{celdaDeSeguimiento(row, ahora)}</td>
                          <td className={s.cEstado}>
                            <span className="nx-chip" data-tone={tonoDeEstado(row.estado)}>
                              <i aria-hidden="true" />
                              {row.estadoEtiqueta}
                            </span>
                          </td>
                          <td className={`${s.cMonto} ${s.der}`}>
                            <span className={s.monto}>{formatoMoneda(row.total, row.currency ?? "MXN")}</span>
                          </td>
                          <td className={s.cAcc} onClick={detener}>
                            <MenuDeFila row={row} acciones={acciones} />
                          </td>
                        </tr>
                      );
                    })),
              ];
            })}
          </tbody>
        </table>
      </div>
      )}
      {/* Teléfono: una lista de tarjetas en lugar de la tabla (por debajo de 900 px la tabla ni se pinta). */}
      {movil ? (
      <ul className={s.movil} aria-label="Cotizaciones">
        {grupos.map((g) => {
          const cerrado = Boolean(colapsados?.has(g.clave));
          return (
            <Fragment key={g.clave}>
              {agrupada ? (
                <li className={s.movilGrupo}>
                  <button type="button" className={s.grupoBoton} aria-expanded={!cerrado} onClick={() => onColapsar?.(g.clave)}>
                    <Ico nombre="down" size={12} strokeWidth={2.2} />
                    {g.titulo} · {g.filas.length}
                  </button>
                  <span className={s.grupoSuma}>{textoDeSuma(g.suma) ?? ""}</span>
                </li>
              ) : null}
              {cerrado
                ? null
                : g.filas.map((row) => {
                    const marcada = conCasillas && seleccion!.has(row.id);
                    const cliente = row.clienteNombre || row.clienteEmpresa || "Sin cliente";
                    const concepto = row.projectName || (row.clienteEmpresa && row.clienteEmpresa !== row.clienteNombre ? row.clienteEmpresa : "");
                    return (
                      <li
                        key={row.id}
                        className={[s.movilFila, marcada ? s.marcada : "", pideAtencion(row, ahora) ? s.atencion : ""].filter(Boolean).join(" ")}
                        onClick={() => router.push(`/erp/cotizaciones/${row.id}`)}
                      >
                        {conCasillas ? (
                          <span className={s.movilSel} onClick={detener}>
                            <Checkbox checked={marcada} onChange={() => onAlternar?.(row.id)} aria-label={`Seleccionar ${row.folio}`} />
                          </span>
                        ) : null}
                        <Link href={`/erp/cotizaciones/${row.id}`} className={s.movilCliente} onClick={detener}>
                          {cliente}
                        </Link>
                        <span className={`${s.movilMonto} nx-tnum`}>{formatoMoneda(row.total, row.currency ?? "MXN")}</span>
                        <span className={s.movilConcepto} title={`${concepto || "Sin proyecto"} · ${row.segmentoEtiqueta}`}>
                          {concepto || "Sin proyecto"} · {row.segmentoEtiqueta}
                        </span>
                        <span className={`nx-chip ${s.movilEstado}`} data-tone={tonoDeEstado(row.estado)}>
                          <i aria-hidden="true" />
                          {row.estadoEtiqueta}
                        </span>
                        <span className={s.movilFolio}>
                          <FolioColor folio={row.folio} />
                          <span className={s.movilSeg}>{celdaDeSeguimiento(row, ahora)}</span>
                        </span>
                        <span className={s.movilAcc} onClick={detener}>
                          <MenuDeFila row={row} acciones={acciones} />
                        </span>
                      </li>
                    );
                  })}
            </Fragment>
          );
        })}
      </ul>
      ) : null}
      <div className={s.pie}>
        <span>
          {cuantas === 1 ? "1 cotización" : `${cuantas} cotizaciones`} · Total de la vista
          {visibles.length !== todas.length ? ` (${visibles.length} a la vista)` : ""}
        </span>
        {suma ? <b className={s.pieTotal}>{textoDeSuma(suma)}</b> : null}
      </div>
    </div>
  );
}
