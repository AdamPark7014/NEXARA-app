"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Avatar, Badge, Button, EmptyState, FilterChip, FilterChips, LinkButton, SkeletonRows, type Tone } from "@/components/base";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { toast } from "@/components/Toast";
import { decidirBaja, listarBajas, type BajaRequest } from "@/lib/delegated-users-api";
import { formatApiError } from "@/lib/erp-api";
import { cuandoFue, nombreCorto } from "@/lib/incidencias-rh";
import FormBaja, { MOTIVO_BAJA } from "./FormBaja";
import s from "./incidencias.module.css";

type Fila = BajaRequest & {
  user?: { id: number; nombre: string; avatarUrl?: string | null };
  decididoPor?: { id: number; nombre: string } | null;
  motivoRechazo?: string | null;
};
type Filtro = "todas" | "esperan" | "cerradas";

/** La que Recursos Humanos aplicó con el visto bueno de palabra sigue esperando que Dirección lo confirme aquí. */
const porConfirmar = (b: Fila) => b.estado === "APROBADA" && b.modo === "APLICADA_CON_VOBO" && !b.decididoPor;
const espera = (b: Fila) => b.estado === "PENDIENTE" || porConfirmar(b);

function insignia(b: Fila): { texto: string; tono: Tone } {
  if (b.estado === "PENDIENTE") return { texto: "Con Dirección", tono: "info" };
  if (porConfirmar(b)) return { texto: "Falta confirmarla", tono: "warning" };
  if (b.estado === "APROBADA") return { texto: "Dada de baja", tono: "neutral" };
  if (b.estado === "RECHAZADA") return { texto: "No autorizada", tono: "neutral" };
  return { texto: "Revertida", tono: "success" };
}

/** Bajas del personal: Recursos Humanos las pide y Dirección las autoriza, confirma o revierte. */
export default function Bajas({ token, autoriza, pedir, onPedir }: { token: string; autoriza: boolean; pedir: boolean; onPedir: (v: boolean) => void }) {
  const [filas, setFilas] = useState<Fila[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [texto, setTexto] = useState<PedirTextoEstado | null>(null);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);

  const cargar = useCallback(async () => {
    try {
      setFilas((await listarBajas(token)) as Fila[]);
      setError(null);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar las bajas."));
    }
  }, [token]);
  useEffect(() => void cargar(), [cargar]);

  const hacer = async (b: Fila, accion: "aprobar" | "confirmar" | "revertir", hecho: string) => {
    if (ocupado) return;
    setOcupado(b.id);
    try {
      await decidirBaja(token, b.id, accion);
      toast.success(hecho);
      await cargar();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar."));
    } finally {
      setOcupado(null);
    }
  };

  const visibles = (filas ?? []).filter((b) => filtro === "todas" || (filtro === "esperan") === espera(b));
  return (
    <>
      {filas?.length ? (
        <div className={s.filtros}>
          <FilterChips ariaLabel="Cuáles ver">
            <FilterChip active={filtro === "todas"} count={filas.length} dot="neutral" onClick={() => setFiltro("todas")}>
              Todas
            </FilterChip>
            <FilterChip active={filtro === "esperan"} count={filas.filter(espera).length} dot="info" onClick={() => setFiltro("esperan")}>
              Con Dirección
            </FilterChip>
            <FilterChip active={filtro === "cerradas"} count={filas.filter((b) => !espera(b)).length} dot="success" onClick={() => setFiltro("cerradas")}>
              Cerradas
            </FilterChip>
          </FilterChips>
        </div>
      ) : null}
      {error ? (
        <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
          {error}
        </Alert>
      ) : null}
      {!filas ? (
        error ? null : (
          <SkeletonRows rows={4} label="Cargando las bajas" />
        )
      ) : visibles.length ? (
        <ul className={s.rejilla} aria-label="Bajas">
          {visibles.map((b) => {
            const nombre = b.user?.nombre ?? "Persona";
            const e = insignia(b);
            const sin = ocupado !== null;
            return (
              <li key={b.id} className={s.tarjeta}>
                <span className={s.fila}>
                  <Avatar name={nombre} url={b.user?.avatarUrl} size={38} />
                  <span className={s.texto}>
                    <b>{nombre}</b>
                    <span>
                      {MOTIVO_BAJA[b.motivo] ?? "Baja"} · {cuandoFue(b.fechaBaja.slice(0, 10))}
                    </span>
                  </span>
                  <Badge tone={e.tono} dot>
                    {e.texto}
                  </Badge>
                </span>
                <p>
                  {[
                    b.comentario,
                    b.justificacion ? `Visto bueno: ${b.justificacion}` : null,
                    b.motivoRechazo ? `No se autorizó: ${b.motivoRechazo}` : null,
                    `La pidió ${nombreCorto(b.solicitadoPor?.nombre ?? "Recursos Humanos")}${b.decididoPor && b.decididoPor.id !== b.solicitadoPor?.id ? ` y la decidió ${nombreCorto(b.decididoPor.nombre)}` : ""}.`,
                  ]
                    .filter(Boolean)
                    .map((t) => String(t).trim())
                    .map((t) => (/[.!?]$/.test(t) ? t : `${t}.`))
                    .join(" ")}
                </p>
                {autoriza && (b.estado === "PENDIENTE" || b.estado === "APROBADA") ? (
                  <span className={s.pie}>
                    {b.estado === "PENDIENTE" ? (
                      <>
                        <Button
                          disabled={sin}
                          onClick={() =>
                            setTexto({
                              titulo: "No autorizar la baja",
                              etiqueta: "Por qué no",
                              descripcion: "Quien la pidió verá este motivo.",
                              confirmar: "No autorizar",
                              minimo: 3,
                              fn: async (motivo) => {
                                await decidirBaja(token, b.id, "rechazar", motivo);
                                toast.success("No se autorizó. Su cuenta sigue activa.");
                                await cargar();
                              },
                            })
                          }
                        >
                          No autorizar
                        </Button>
                        <Button
                          data-principal=""
                          variant="primary"
                          loading={ocupado === b.id}
                          disabled={sin}
                          onClick={() =>
                            setConfirmar({
                              title: `Autorizar la baja de ${nombre}`,
                              message: "Ya no podrá entrar a la plataforma. Sus registros se conservan y la baja se puede revertir.",
                              confirmLabel: "Autorizar baja",
                              danger: true,
                              fn: () => hacer(b, "aprobar", `La baja de ${nombre} quedó autorizada.`),
                            })
                          }
                        >
                          Autorizar
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          disabled={sin}
                          onClick={() =>
                            setConfirmar({
                              title: `Revertir la baja de ${nombre}`,
                              message: "Su cuenta vuelve a estar activa.",
                              confirmLabel: "Revertir baja",
                              fn: () => hacer(b, "revertir", `La cuenta de ${nombre} está activa otra vez.`),
                            })
                          }
                        >
                          Revertir
                        </Button>
                        {porConfirmar(b) ? (
                          <Button
                            data-principal=""
                            variant="primary"
                            loading={ocupado === b.id}
                            disabled={sin}
                            onClick={() => void hacer(b, "confirmar", "Quedó confirmada.")}
                          >
                            Sí la autoricé
                          </Button>
                        ) : null}
                      </>
                    )}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : filas.length ? (
        <EmptyState
          tone="neutral"
          title={filtro === "esperan" ? "Ninguna espera a Dirección" : "Ninguna cerrada"}
          action={<Button onClick={() => setFiltro("todas")}>Ver todas</Button>}
        />
      ) : error ? null : (
        <EmptyState
          tone="neutral"
          title="Sin bajas"
          description={
            autoriza ? "Las que pida Recursos Humanos llegan aquí para autorizarlas." : "La que pidas se manda a Dirección; su cuenta sigue activa mientras."
          }
          action={<Button onClick={() => onPedir(true)}>Registrar una baja</Button>}
        />
      )}
      {pedir ? (
        <FormBaja
          token={token}
          autoriza={autoriza}
          onCerrar={() => onPedir(false)}
          onListo={() => {
            onPedir(false);
            void cargar();
          }}
        />
      ) : null}
      <PedirTexto estado={texto} onCerrar={() => setTexto(null)} />
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </>
  );
}
