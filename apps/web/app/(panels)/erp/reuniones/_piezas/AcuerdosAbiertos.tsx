"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, EmptyState, FilterChip, FilterChips, LinkButton, SkeletonRows } from "@/components/base";
import { toast } from "@/components/Toast";
import Modal from "@/components/ui/Modal";
import { formatApiError } from "@/lib/erp-api";
import { actividadParaAcuerdo, acuerdosAbiertos, updateAgreement, updateMyAgreement, type AcuerdoAbierto, type AgreementStatus, type AvisoDeActividad } from "@/lib/meetings-api";
import { claveDia, diaCorto } from "@/lib/reuniones-tablero";
import { RenglonAcuerdo } from "./AcuerdosGuardados";
import s from "./tablero.module.css";

type Filtro = "todos" | "mios" | "tarde";
const PASA: Record<Filtro, (a: AcuerdoAbierto) => boolean> = { todos: () => true, mios: (a) => a.mio, tarde: (a) => a.vencido };

/** Los acuerdos sin cumplir: los propios y los de las reuniones que se pueden ver. */
export default function AcuerdosAbiertos({
  token,
  inicial = "todos",
  onCerrar,
  onAbrirReunion,
  onCambio,
}: {
  token: string;
  inicial?: Filtro;
  onCerrar: () => void;
  onAbrirReunion: (id: number) => void;
  onCambio: () => void;
}) {
  const [lista, setLista] = useState<AcuerdoAbierto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>(inicial);
  const [ocupado, setOcupado] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    try {
      setLista((await acuerdosAbiertos(token)).acuerdos);
      setError(null);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar los acuerdos."));
    }
  }, [token]);
  useEffect(() => void cargar(), [cargar]);

  const hacer = async (a: AcuerdoAbierto, fn: () => Promise<unknown>, listo: string) => {
    if (ocupado) return;
    setOcupado(a.id);
    try {
      const { avisoActividad, solicitada } = ((await fn()) ?? {}) as AvisoDeActividad;
      if (avisoActividad && !solicitada) toast.error(avisoActividad);
      else toast.success(avisoActividad ?? listo);
      await cargar();
      onCambio();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo actualizar el acuerdo."));
    } finally {
      setOcupado(null);
    }
  };
  const mover = (a: AcuerdoAbierto, estado: AgreementStatus, listo: string) =>
    hacer(a, () => (a.mio ? updateMyAgreement(token, a.id, estado) : updateAgreement(token, a.meetingId, a.id, { estado })), listo);

  const visibles = (lista ?? []).filter(PASA[filtro]);
  return (
    <Modal open onClose={onCerrar} size="lg" title="Acuerdos abiertos" description="Lo que se quedó de hacer en una reunión y sigue sin cumplirse.">
      <div className={s.campos}>
        {error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : null}
        {!lista ? (
          error ? null : (
            <SkeletonRows rows={4} label="Cargando los acuerdos" />
          )
        ) : (
          <>
            {lista.length ? (
              <FilterChips ariaLabel="Filtrar acuerdos">
                <FilterChip active={filtro === "todos"} count={lista.length} onClick={() => setFiltro("todos")}>
                  Todos
                </FilterChip>
                <FilterChip active={filtro === "mios"} count={lista.filter(PASA.mios).length} onClick={() => setFiltro("mios")}>
                  Míos
                </FilterChip>
                <FilterChip active={filtro === "tarde"} count={lista.filter(PASA.tarde).length} dot="danger" onClick={() => setFiltro("tarde")}>
                  Van tarde
                </FilterChip>
              </FilterChips>
            ) : null}
            {visibles.length ? (
              <ul className={s.acuerdos}>
                {visibles.map((a) => (
                  <RenglonAcuerdo
                    key={a.id}
                    a={a}
                    mueve={a.puede.mover}
                    conduce={a.puede.mover && !a.mio}
                    puedeCrear={a.puede.crearActividad}
                    ocupado={ocupado === a.id}
                    reunion={
                      a.meeting
                        ? {
                            texto: `${a.meeting.titulo}, ${diaCorto(claveDia(a.meeting.fecha))}`,
                            onAbrir: a.puede.abrirReunion ? () => onAbrirReunion(a.meetingId) : undefined,
                          }
                        : undefined
                    }
                    onMover={(estado, listo) => void mover(a, estado, listo)}
                    onActividad={() => void hacer(a, () => actividadParaAcuerdo(token, a.meetingId, a.id), "Ya es actividad")}
                  />
                ))}
              </ul>
            ) : (
              <EmptyState
                titleAs="h3"
                tone="success"
                title={filtro === "todos" ? "Ningún acuerdo abierto" : filtro === "mios" ? "Nada a tu nombre" : "Nada va tarde"}
              />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
