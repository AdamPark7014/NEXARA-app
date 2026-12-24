"use client";

import { useCallback, useEffect, useState } from "react";
import { Alert, Button, Card, EmptyState, SkeletonRows, StatusBadge } from "@/components/base";
import Corregir from "@/components/correcciones/Corregir";
import { toast } from "@/components/Toast";
import { formatApiError } from "@/lib/erp-api";
import { cancelarAusencia, cuandoEs, ESTADO_AUSENCIA, misAusencias, type Ausencia, type MisAusencias } from "@/lib/ausencias-api";
import { claseDe } from "./EquipoAusencias";
import s from "./ausencias.module.css";

/** Lo mío: lo que viene, lo que espera respuesta y lo que ya pasó. */
export default function MisDias({ token, version, onPedir }: { token: string; version: number; onPedir: () => void }) {
  const [datos, setDatos] = useState<MisAusencias | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      setDatos(await misAusencias(token));
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar tus días."));
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar, version]);

  const cancelar = async (a: Ausencia) => {
    setOcupado(a.id);
    try {
      await cancelarAusencia(token, a.id);
      toast.success("Solicitud cancelada.");
      await cargar();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo cancelar."));
    } finally {
      setOcupado(null);
    }
  };

  if (error && !datos) {
    return (
      <Alert tone="danger" role="alert" title="No se pudieron cargar tus días" action={<Button size="sm" onClick={() => void cargar()}>Reintentar</Button>}>
        {error}
      </Alert>
    );
  }
  if (!datos) return <SkeletonRows rows={4} label="Cargando tus días" />;
  if (!datos.proximas.length && !datos.anteriores.length) {
    return (
      <EmptyState
        title="No tienes días pedidos"
        description="Pide vacaciones, un día o permiso para salir antes. Dirección o Recursos Humanos lo autoriza y te avisamos."
        action={<Button variant="primary" onClick={onPedir}>Pedir días</Button>}
      />
    );
  }

  const fila = (a: Ausencia) => (
    <li key={a.id} className={s.decision}>
      <i className={s.punto} data-tipo={claseDe(a)} />
      <span className={s.texto}>
        <strong>{a.etiqueta}</strong>
        <span className={s.meta}>{cuandoEs(a)}</span>
        {a.estado === "REJECTED" && a.motivoRechazo ? <span className={s.meta}>{a.motivoRechazo}</span> : a.motivo ? <span className={s.meta}>{a.motivo}</span> : null}
      </span>
      <span className={s.grupo}>
        <StatusBadge label={ESTADO_AUSENCIA[a.estado].texto} tone={ESTADO_AUSENCIA[a.estado].tono} size="sm" />
        {a.estado === "PENDING" ? (
          <Button variant="ghost" size="sm" loading={ocupado === a.id} onClick={() => void cancelar(a)}>
            Cancelar
          </Button>
        ) : null}
        {a.estado === "APPROVED" && a.hasta >= datos.hoy ? (
          <Corregir modulo="permiso" registro={a.id} version={a.estado} ariaLabel={`Corregir ${a.etiqueta.toLocaleLowerCase("es")}, ${cuandoEs(a)}`} onHecho={cargar} />
        ) : null}
      </span>
    </li>
  );

  return (
    <div className={s.pila}>
      <p className={s.nota}>
        Vacaciones de este año: <strong>{datos.vacacionesDelAnio} {datos.vacacionesDelAnio === 1 ? "día" : "días"}</strong>
      </p>
      {datos.proximas.length ? (
        <Card aria-label="Próximos días">
          <ul className={s.lista}>{datos.proximas.map(fila)}</ul>
        </Card>
      ) : null}
      {datos.anteriores.length ? (
        <section className={s.pila}>
          <h2 className={s.titulo}>Anteriores</h2>
          <Card>
            <ul className={s.lista}>{datos.anteriores.map(fila)}</ul>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
