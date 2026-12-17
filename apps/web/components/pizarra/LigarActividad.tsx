"use client";

import { useEffect, useMemo, useState } from "react";
import { Button, SearchInput, Skeleton } from "@/components/base";
import Modal from "@/components/ui/Modal";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { admiteCampo, ligarActividad, opcionesParaLigar, type DestinoActividad, type OpcionesLigar, type PedidoLigar } from "@/lib/ligar-actividad-api";
import type { ClaseActividad } from "@/lib/team-board-api";
import piezas from "@/components/base/piezas.module.css";
import s from "./LigarActividad.module.css";

const DESTINOS: ReadonlyArray<{ id: DestinoActividad; nombre: string; frase: string }> = [
  { id: "PROYECTO", nombre: "Proyecto", frase: "Obra, levantamiento o cotización de un proyecto." },
  { id: "SERVICIO", nombre: "Cliente de servicio", frase: "Póliza, ticket o mantenimiento de un cliente." },
  { id: "COMERCIAL", nombre: "Cliente comercial", frase: "Venta, entrega de equipo o levantamiento para un cliente comercial." },
  { id: "INTERNO", nombre: "Interna", frase: "Oficina y pendientes internos: no es de ningún cliente." },
];

type Opcion = { id: number; nombre: string; detalle: string | null };

function normalizar(t: string): string {
  return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

/**
 * «Ligar» (Adam, 17-12-2026: «falta asignarla a un proyecto o servicio y operativa o administrativa… que salgan
 * proyectos o clientes o ninguno»; «en traslados es muy importante que pongas de qué servicio o proyecto, o si es solo
 * de oficina»). Se busca por proyecto o por cliente; la API decide quién puede y valida que exista en la empresa.
 */
export default function LigarActividad({
  actividadId,
  titulo,
  onCerrar,
  onListo,
}: {
  actividadId: number;
  titulo: string;
  onCerrar: () => void;
  onListo: () => void;
}) {
  const { token } = useUser();
  const [opciones, setOpciones] = useState<OpcionesLigar | null>(null);
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  const [destino, setDestino] = useState<DestinoActividad>("INTERNO");
  const [elegido, setElegido] = useState<Record<DestinoActividad, number | null>>({ PROYECTO: null, SERVICIO: null, COMERCIAL: null, INTERNO: null });
  const [clase, setClase] = useState<ClaseActividad>("administrativa");
  const [buscar, setBuscar] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    opcionesParaLigar(token, actividadId)
      .then((o) => {
        if (!vivo) return;
        setOpciones(o);
        setDestino(o.actual.destino);
        setClase(o.actual.clase);
        setElegido({ PROYECTO: o.actual.projectId, SERVICIO: o.actual.projectId ? null : o.actual.clientId, COMERCIAL: o.actual.clienteFinalId, INTERNO: null });
      })
      .catch((e) => vivo && setErrorCarga(formatApiError(e, "No pudimos cargar los proyectos y clientes.")));
    return () => {
      vivo = false;
    };
  }, [token, actividadId]);

  const lista: Opcion[] = useMemo(() => {
    if (!opciones) return [];
    const base: Opcion[] =
      destino === "PROYECTO"
        ? opciones.proyectos.map((p) => ({ id: p.id, nombre: p.nombre, detalle: p.cliente }))
        : destino === "SERVICIO"
          ? opciones.clientesServicio.map((c) => ({ id: c.id, nombre: c.nombre, detalle: null }))
          : destino === "COMERCIAL"
            ? // Los del padrón van con id negativo (su ficha) hasta que la API les crea su cliente final.
              [
                ...opciones.clientesComerciales.map((c) => ({ id: c.id, nombre: c.nombre, detalle: null })),
                ...(opciones.clientesDelPadron ?? []).map((c) => ({ id: -c.salesClientId, nombre: c.nombre, detalle: null })),
              ].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
            : [];
    const q = normalizar(buscar);
    return q ? base.filter((o) => normalizar(`${o.nombre} ${o.detalle ?? ""}`).includes(q)) : base;
  }, [opciones, destino, buscar]);

  const destinosVisibles = opciones?.soloProyectosPropios ? DESTINOS.filter((d) => d.id === "PROYECTO" || d.id === "INTERNO") : DESTINOS;
  const campoPosible = admiteCampo(destino, Boolean(opciones?.soloAdministrativa));
  const claseFinal: ClaseActividad = campoPosible ? clase : "administrativa";
  const id = elegido[destino];
  const falta =
    destino === "PROYECTO" && !id ? "Elige el proyecto." : destino === "SERVICIO" && !id ? "Elige el cliente de servicio." : destino === "COMERCIAL" && !id ? "Elige el cliente comercial." : null;

  const guardar = async () => {
    if (!token || falta) return;
    const pedido: PedidoLigar = { destino, clase: claseFinal };
    if (destino === "PROYECTO") pedido.projectId = id;
    if (destino === "SERVICIO") pedido.clientId = id;
    if (destino === "COMERCIAL" && id != null) {
      if (id < 0) pedido.salesClientId = -id;
      else pedido.clienteFinalId = id;
    }
    setGuardando(true);
    setError(null);
    try {
      await ligarActividad(token, actividadId, pedido);
      onListo();
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar. Intenta de nuevo."));
    } finally {
      setGuardando(false);
    }
  };

  const vacio =
    destino === "SERVICIO"
      ? "Aún no hay clientes de servicio."
      : destino === "COMERCIAL"
        ? "Aún no hay clientes comerciales. Se dan de alta en Operativo › Clientes."
        : "No hay proyectos vigentes.";
  const nombreLista = destino === "PROYECTO" ? "Proyectos" : destino === "SERVICIO" ? "Clientes de servicio" : "Clientes comerciales";

  return (
    <Modal
      open
      onClose={onCerrar}
      title="¿De qué es esta actividad?"
      description={titulo}
      size="md"
      footer={
        <div className={s.pie}>
          {falta && opciones ? <span className={s.falta}>{falta}</span> : <span />}
          <Button variant="secondary" onClick={onCerrar}>
            Cancelar
          </Button>
          <Button onClick={guardar} disabled={!opciones || Boolean(falta) || guardando} loading={guardando}>
            Guardar
          </Button>
        </div>
      }
    >
      {!opciones ? (
        errorCarga ? (
          <p role="alert" className={s.error}>
            {errorCarga}
          </p>
        ) : (
          <div aria-busy="true" className={s.cuerpo}>
            <Skeleton height={40} />
            <Skeleton height={160} />
          </div>
        )
      ) : (
        <div className={s.cuerpo}>
          <div className={s.destinos} role="group" aria-label="De qué es">
            {destinosVisibles.map((d) => (
              <button
                key={d.id}
                type="button"
                className={s.destino}
                aria-pressed={destino === d.id}
                onClick={() => {
                  setDestino(d.id);
                  setBuscar("");
                }}
              >
                {d.nombre}
              </button>
            ))}
          </div>
          <p className={s.frase}>{DESTINOS.find((d) => d.id === destino)!.frase}</p>

          {destino !== "INTERNO" ? (
            <div className={s.eleccion}>
              <SearchInput
                aria-label={destino === "PROYECTO" ? "Buscar proyecto o cliente" : "Buscar cliente"}
                placeholder={destino === "PROYECTO" ? "Buscar proyecto o cliente" : "Buscar cliente"}
                value={buscar}
                onChange={(e) => setBuscar(e.target.value)}
              />
              {lista.length ? (
                <ul className={s.opciones} role="radiogroup" aria-label={nombreLista}>
                  {lista.map((o) => (
                    <li key={o.id}>
                      <button
                        type="button"
                        role="radio"
                        aria-checked={id === o.id}
                        className={s.opcion}
                        onClick={() => setElegido((prev) => ({ ...prev, [destino]: o.id }))}
                      >
                        <span className={s.marca} aria-hidden="true" />
                        <span className={s.opcionTexto}>
                          <span className={s.opcionNombre}>{o.nombre}</span>
                          {o.detalle ? <span className={s.opcionDetalle}>{o.detalle}</span> : null}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={s.vacio}>{buscar ? "Nada coincide con la búsqueda." : vacio}</p>
              )}
            </div>
          ) : null}

          <div className={s.tipo}>
            <span className={s.tipoNombre}>Tipo de trabajo</span>
            <div className={piezas.segmented} role="group" aria-label="Tipo de trabajo">
              <button
                type="button"
                className={piezas.segment}
                aria-pressed={claseFinal === "campo"}
                disabled={!campoPosible}
                onClick={() => setClase("campo")}
              >
                De campo
              </button>
              <button type="button" className={piezas.segment} aria-pressed={claseFinal === "administrativa"} onClick={() => setClase("administrativa")}>
                Administrativa
              </button>
            </div>
            {!campoPosible ? (
              <span className={s.nota}>
                {opciones.soloAdministrativa
                  ? "Es una cotización o un plano: es administrativa."
                  : destino === "INTERNO"
                    ? "El trabajo de campo es para un cliente."
                    : "Lo de un cliente comercial cuenta como administrativo por ahora."}
              </span>
            ) : null}
          </div>

          {error ? (
            <p role="alert" className={s.error}>
              {error}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
