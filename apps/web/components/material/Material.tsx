"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { FotoAlmacen } from "@/components/almacen/PiezasAlmacen";
import { Alert, Button, EmptyState, EvidenceGallery, EvidencePhoto, Segmented, SkeletonRows, StatusBadge } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { getSocketBaseUrl } from "@/lib/api-base";
import { textoDiaPactado } from "@/lib/dia-pactado";
import { resolveAssetUrl } from "@/lib/evidence-display";
import { errorSeguidoDe, formatApiError } from "@/lib/erp-api";
import { ESTATUS_MATERIAL, accionesDe, comoVaRenglon, materialDeTodos, miMaterial, moverMaterial, type AccionMaterial, type SolicitudMaterial } from "@/lib/material-api";
import { createRealtimeSocket } from "@/lib/realtime-socket";
import DialogoMaterial, { type AccionConDialogo } from "./DialogoMaterial";
import s from "./material.module.css";

type Vista = "abiertas" | "todas" | "mio";

const VERBO: Record<AccionMaterial, string> = {
  aprobar: "Aprobar",
  rechazar: "Rechazar",
  entregar: "Entregar",
  recibir: "Recibir",
  comprobar: "Comprobar",
  cancelar: "Cancelar",
};

/**
 * Material del almacén: el personal ve lo suyo; quien opera el almacén, además, lo que espera respuesta, entrega o
 * regreso. Cada solicitud enseña solo el paso que sigue.
 */
export default function Material({
  token,
  miId,
  opera,
  pide,
  resaltada,
  vueltas = 0,
  onPedir,
  onAsignar,
}: {
  token: string;
  miId: number;
  opera: boolean;
  pide: boolean;
  resaltada?: number | null;
  /** Cambia al guardar un formulario: vuelve a leer. */
  vueltas?: number;
  onPedir: () => void;
  onAsignar: () => void;
}) {
  const [vista, setVista] = useState<Vista>(opera ? "abiertas" : "mio");
  const [filas, setFilas] = useState<SolicitudMaterial[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState<{ accion: AccionConDialogo; x: SolicitudMaterial } | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);
  const [ocupada, setOcupada] = useState<number | null>(null);
  const turno = useRef(0);

  const cargar = useCallback(async () => {
    if (!token) return;
    const mio = ++turno.current;
    try {
      const d = await (vista === "mio" ? miMaterial() : materialDeTodos(vista));
      if (mio !== turno.current) return;
      setFilas(d);
      setError(null);
    } catch (e) {
      if (mio === turno.current) setError(formatApiError(e, "No se pudo cargar el material"));
    }
  }, [token, vista]);

  useEffect(() => {
    void cargar();
  }, [cargar, vueltas]);

  useEffect(() => {
    if (!token) return;
    const socket = createRealtimeSocket(getSocketBaseUrl(), { transports: ["polling", "websocket"] });
    let espera: ReturnType<typeof setTimeout> | null = null;
    socket.on("entity:updated", (c: { model?: string }) => {
      if (c?.model !== "MaterialSolicitud" || espera) return;
      espera = setTimeout(() => {
        espera = null;
        void cargar();
      }, 600);
    });
    return () => {
      if (espera) clearTimeout(espera);
      socket.disconnect();
    };
  }, [token, cargar]);

  // Un aviso puede llevar a algo que ya se cerró: entonces está entre todas, no entre lo que espera.
  const buscada = useRef<number | null>(null);
  useEffect(() => {
    if (!resaltada || !filas || buscada.current === resaltada) return;
    if (filas.some((x) => x.id === resaltada)) {
      buscada.current = resaltada;
      document.getElementById(`material-${resaltada}`)?.scrollIntoView?.({ block: "center" });
    } else if (vista === "abiertas") {
      setFilas(null);
      setVista("todas");
    }
  }, [resaltada, filas, vista]);

  const cambiarVista = (v: Vista) => {
    if (v === vista) return;
    setFilas(null);
    setVista(v);
  };

  const hacer = (accion: AccionMaterial, x: SolicitudMaterial) => {
    if (accion === "rechazar") {
      setPedir({
        titulo: "Rechazar material",
        descripcion: `${x.usuario.nombre} recibe el motivo en su aviso.`,
        etiqueta: "Por qué no",
        placeholder: "Ej. llega el lunes",
        confirmar: "Rechazar",
        peligro: true,
        minimo: 3,
        fn: async (motivo) => {
          await moverMaterial(x.id, "rechazar", { motivo });
          toast.success("Rechazado. Ya le avisamos.");
          await cargar();
        },
      });
    } else if (accion === "cancelar") {
      setOcupada(x.id);
      moverMaterial(x.id, "cancelar")
        .then(
          () => toast.success(x.estatus === "APARTADO" ? "Cancelado. Lo apartado quedó libre." : "Solicitud cancelada."),
          (e) => toast.error(formatApiError(e, "No se pudo cancelar")),
        )
        .finally(() => {
          setOcupada(null);
          void cargar();
        });
    } else {
      setDialogo({ accion, x });
    }
  };

  const vistas: Array<{ id: Vista; label: string }> = [
    { id: "abiertas", label: "Por atender" },
    { id: "todas", label: "Todo" },
    ...(pide ? [{ id: "mio" as const, label: "Lo mío" }] : []),
  ];

  return (
    <div className={s.pila}>
      {opera ? (
        <div>
          <Segmented ariaLabel="Qué material ver" value={vista} onChange={cambiarVista} items={vistas} />
        </div>
      ) : null}
      {error ? (
        <Alert
          tone={filas ? "warning" : "danger"}
          role="alert"
          action={
            <Button size="sm" variant="secondary" onClick={() => void cargar()}>
              Reintentar
            </Button>
          }
        >
          {filas ? errorSeguidoDe(error, "Se muestra lo último que cargó.") : error}
        </Alert>
      ) : null}
      {!filas ? (
        error ? null : (
          <SkeletonRows rows={3} label="Cargando material" />
        )
      ) : filas.length === 0 ? (
        <EmptyState
          title={vista === "mio" ? "No tienes material pedido" : vista === "abiertas" ? "Nadie espera material" : "Todavía no se entrega material"}
          description={
            vista === "mio"
              ? "Pide lo que necesitas y aquí ves si ya está apartado, qué te entregaron y qué falta comprobar."
              : "Si asignas material, queda apartado: la persona pasa por él y comprueba en qué lo usó."
          }
          action={
            vista === "mio" ? (
              pide ? (
                <Button variant="secondary" onClick={onPedir}>
                  Pedir material
                </Button>
              ) : undefined
            ) : (
              <Button variant="secondary" onClick={onAsignar}>
                Asignar material
              </Button>
            )
          }
        />
      ) : (
        <section className={s.lista} aria-label="Solicitudes de material">
          {filas.map((x) => {
            const mio = x.usuario.id === miId;
            const e = ESTATUS_MATERIAL[x.estatus];
            const acciones = accionesDe(x, { id: miId, opera });
            const fotos = [...x.entregaFotos.map((url) => ({ url, de: "Salió" })), ...x.comprobacionFotos.map((url) => ({ url, de: "Se usó" }))];
            const nombre = x.actividad?.titulo ?? x.para ?? "Material";
            return (
              <article key={x.id} id={`material-${x.id}`} className={s.solicitud} data-resaltada={x.id === resaltada ? "" : undefined}>
                <div className={s.cabeza}>
                  {vista === "mio" ? null : <Persona nombre={x.usuario.nombre} avatarUrl={x.usuario.avatarUrl} tam={40} />}
                  <div className={s.quien}>
                    <h3>{vista === "mio" ? nombre : x.usuario.nombre}</h3>
                    <p>{[vista === "mio" ? null : nombre, x.paraCuando ? `para el ${textoDiaPactado(x.paraCuando)}` : null].filter(Boolean).join(" · ")}</p>
                  </div>
                  <StatusBadge label={e.texto} tone={e.tono} size="sm" dot />
                </div>
                <ul className={s.renglones}>
                  {x.items.map((i) => (
                    <li key={i.id}>
                      <FotoAlmacen src={i.imagenUrl} size={36} />
                      <span className={s.articulo}>
                        <b>{i.nombre}</b>
                        <span>{comoVaRenglon(i)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                {x.asignadoPor ? <p className={s.dato}>{mio ? `Te lo asignó ${x.asignadoPor.nombre}` : `Lo asignó ${x.asignadoPor.nombre}`}</p> : null}
                {x.nota ? <p className={s.dato}>{x.nota}</p> : null}
                {x.motivoRechazo ? <p className={s.dato}>Motivo: {x.motivoRechazo}</p> : null}
                {x.comprobacionNota ? <p className={s.dato}>{x.comprobacionNota}</p> : null}
                {fotos.length ? (
                  <EvidenceGallery cols={3}>
                    {fotos.map((p) => (
                      <EvidencePhoto key={p.url} src={resolveAssetUrl(p.url)} href={resolveAssetUrl(p.url)} alt={`${p.de}: foto del material`} caption={p.de} />
                    ))}
                  </EvidenceGallery>
                ) : null}
                {mio && x.estatus === "PENDIENTE" && opera ? <p className={s.dato}>Lo pediste tú: lo aprueba dirección.</p> : null}
                {mio && x.estatus === "APARTADO" ? <p className={s.dato}>Pasa por él al almacén.</p> : null}
                {mio && x.estatus === "POR_DEVOLVER" ? <p className={s.dato}>Lleva al almacén lo que sobró.</p> : null}
                {acciones.length ? (
                  <div className={s.acciones}>
                    {acciones.map((a, i) => (
                      <Button
                        key={a}
                        variant={a === "cancelar" || a === "rechazar" ? "ghost" : i === 0 ? "primary" : "secondary"}
                        disabled={ocupada === x.id}
                        aria-label={`${VERBO[a]} material de ${x.usuario.nombre}`}
                        onClick={() => hacer(a, x)}
                      >
                        {VERBO[a]}
                      </Button>
                    ))}
                  </div>
                ) : null}
              </article>
            );
          })}
        </section>
      )}

      {dialogo ? (
        <DialogoMaterial
          accion={dialogo.accion}
          solicitud={dialogo.x}
          onCerrar={() => setDialogo(null)}
          onListo={(mensaje) => {
            toast.success(mensaje);
            setDialogo(null);
            void cargar();
          }}
        />
      ) : null}
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </div>
  );
}
