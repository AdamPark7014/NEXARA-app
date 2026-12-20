"use client";

/**
 * Mis recibos de nómina (Adam, 20-12-2026). Cada pago de nómina deja un recibo con folio que la persona revisa y
 * firma de conformidad; aquí están todos los suyos, los que esperan su firma arriba y resaltados. El detalle (PDF,
 * firma y correos) vive en `/erp/recibos-nomina/[id]`. La regla de negocio es del API (`me/recibos-nomina`).
 */

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, Badge, Button, Card, EmptyState, PageHead, SkeletonRows, StatusBadge } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { formatoMonedaMx } from "@/lib/nomina-pago-api";
import {
  ETIQUETA_RECIBO,
  TONO_RECIBO,
  fechaHora,
  misRecibos,
  ordenarRecibos,
  periodoLargo,
  reciboPath,
  type ReciboNomina,
} from "@/lib/recibos-nomina";
import s from "@/components/recibos/recibos.module.css";

function Fila({ r }: { r: ReciboNomina }) {
  const porFirmar = r.estado === "PENDIENTE_FIRMA";
  return (
    <li>
      <Link href={reciboPath(r.id)} className={s.fila} data-estado={r.estado} aria-label={`Recibo ${r.folio}, ${periodoLargo(r.semana, r.fin)}, ${ETIQUETA_RECIBO[r.estado]}`}>
        <span className={s.filaTexto}>
          <span className={s.folio}>{r.folio}</span>
          <span className={s.semana}>Semana del {periodoLargo(r.semana, r.fin)}</span>
          {porFirmar ? (
            <span className={s.filaFalta}>Falta tu firma</span>
          ) : r.estado === "FIRMADO" ? (
            <span className={s.filaMeta}>Firmado {fechaHora(r.firmadoAt)}</span>
          ) : (
            <span className={s.filaMeta}>Anulado{r.anuladoAt ? ` ${fechaHora(r.anuladoAt)}` : ""}</span>
          )}
        </span>
        <span className={s.filaDerecha}>
          <span className={s.monto}>{formatoMonedaMx(r.total)}</span>
          <StatusBadge label={ETIQUETA_RECIBO[r.estado]} tone={TONO_RECIBO[r.estado]} size="sm" />
        </span>
      </Link>
    </li>
  );
}

function Grupo({ titulo, cuenta, items, etiqueta }: { titulo: string; cuenta?: number; items: ReciboNomina[]; etiqueta: string }) {
  if (!items.length) return null;
  return (
    <section className={s.grupo} aria-label={etiqueta}>
      <h2 className={s.grupoTitulo}>
        {titulo}
        {cuenta ? (
          <Badge tone="warning" size="sm">
            {cuenta}
          </Badge>
        ) : null}
      </h2>
      <Card>
        <ul className={s.lista}>
          {items.map((r) => (
            <Fila key={r.id} r={r} />
          ))}
        </ul>
      </Card>
    </section>
  );
}

export default function MisRecibosNominaPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const [items, setItems] = useState<ReciboNomina[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      setItems((await misRecibos(token)).items);
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar tus recibos."));
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const ordenados = useMemo(() => ordenarRecibos(items ?? []), [items]);
  const porFirmar = ordenados.filter((r) => r.estado === "PENDIENTE_FIRMA");
  const anteriores = ordenados.filter((r) => r.estado !== "PENDIENTE_FIRMA");

  return (
    <div className={s.paginaAngosta}>
      <PageHead
        title="Mis recibos de nómina"
        description="Revisa cada recibo de tu pago y fírmalo de conformidad."
        breadcrumbs={[{ label: "Inicio", href: "/erp/inicio" }, { label: "Mis recibos de nómina" }]}
      />

      {error ? (
        <Alert
          tone="danger"
          role="alert"
          title="No se pudieron cargar tus recibos"
          action={
            <Button size="sm" onClick={() => void cargar()}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      ) : null}

      {!items && !error ? (
        <Card>
          <SkeletonRows rows={4} label="Cargando tus recibos" />
        </Card>
      ) : null}

      {items && !items.length ? (
        <Card>
          <EmptyState
            tone="neutral"
            title="Todavía no tienes recibos"
            description="Cuando se registre el pago completo de tu nómina de una semana, el recibo aparece aquí y te llega un aviso para firmarlo."
          />
        </Card>
      ) : null}

      <Grupo titulo="Por firmar" cuenta={porFirmar.length} items={porFirmar} etiqueta="Recibos por firmar" />
      <Grupo titulo={porFirmar.length ? "Anteriores" : "Tus recibos"} items={anteriores} etiqueta="Recibos firmados y anulados" />
    </div>
  );
}
