"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Button, EmptyState, SkeletonRows, Stat, StatRow, StatusBadge } from "@/components/base";
import { rangoCorto } from "@/lib/ausencias-api";
import { formatApiError } from "@/lib/erp-api";
import { ETIQUETA_ESTADO, descargarDispersion, formatoAjuste, formatoMonedaMx, semanaPago, type SemanaPago } from "@/lib/nomina-pago-api";
import { toast } from "@/components/Toast";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import {
  emitirRecibo,
  estadoDeRecibo,
  puedeEmitirA,
  recibosDeSemana,
  reciboPath,
  reciboVigenteDe,
  type RecibosDeSemana,
} from "@/lib/recibos-nomina";
import DetallePago from "./DetallePago";
import s from "./pago.module.css";

const personas = (n: number) => `${n} ${n === 1 ? "persona" : "personas"}`;

/** Pestaña «Pago» del Control semanal: sugerido, ajuste, pagado y saldo de cada persona. */
export default function PagoSemanal({ token, semana, onCambio }: { token: string; semana: string; onCambio?: () => void }) {
  const [datos, setDatos] = useState<SemanaPago | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<{ userId: number; nombre: string; vista: "calculo" | "registrar" } | null>(null);
  /** Recibos de la semana; si el API no los da (sin permiso o sin red) la columna «Recibo» no se muestra. */
  const [recibos, setRecibos] = useState<RecibosDeSemana | null>(null);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const pedido = useRef(0);

  const cargar = useCallback(async () => {
    if (!token) return;
    const id = ++pedido.current;
    setError(null);
    // Los recibos son un adorno del pago: si fallan no estorban a la tabla (solo no hay columna «Recibo»).
    // Se espera a los dos antes de pintar para que la columna no aparezca después y recorra la tabla.
    // A quien no ve montos (Recursos Humanos) la API le niega los recibos: ni se piden.
    try {
      const r = await semanaPago(token, semana);
      const rec = r.montosOcultos ? null : await recibosDeSemana(token, semana).catch(() => null);
      if (id === pedido.current) {
        setRecibos(rec);
        setDatos(r);
      }
    } catch (e) {
      if (id === pedido.current) setError(formatApiError(e, "No se pudieron cargar los pagos."));
    }
  }, [token, semana]);

  const emitir = (userId: number, nombre: string) =>
    setConfirmar({
      title: "Emitir el recibo",
      message: `¿Emitir el recibo de nómina de ${nombre}? Se le manda por correo para que lo revise y lo firme de conformidad.`,
      confirmLabel: "Emitir recibo",
      danger: false,
      fn: async () => {
        try {
          const r = await emitirRecibo(token, { semana, userId });
          toast.success({
            title: "Recibo enviado para firma",
            message: `${r.folio} de ${nombre}.`,
            action: { label: "Ver recibo", onClick: () => window.location.assign(reciboPath(r.id)) },
          });
          void cargar();
          onCambio?.();
        } catch (e) {
          toast.error(formatApiError(e, "No se pudo emitir el recibo."));
        }
      },
    });

  useEffect(() => {
    setAbierto(null);
    void cargar();
  }, [cargar]);

  const v = datos?.semana.inicio === semana ? datos : null;

  if (!v) {
    return error ? (
      <div className={s.cuerpo}>
        <Alert
          tone="danger"
          role="alert"
          title="No se pudieron cargar los pagos"
          action={
            <Button size="sm" onClick={() => void cargar()}>
              Reintentar
            </Button>
          }
        >
          {error}
        </Alert>
      </div>
    ) : (
      <SkeletonRows rows={6} label="Cargando pagos" />
    );
  }
  if (v.montosOcultos) {
    return (
      <div className={s.cuerpo}>
        <EmptyState title="Montos ocultos" description="Los montos los ven dirección y contabilidad." tone="neutral" />
      </div>
    );
  }
  if (!v.filas.length) {
    return (
      <div className={s.cuerpo}>
        <EmptyState title="Nadie en esta semana" description="Aparecen las personas que tienen nómina en la semana elegida." />
      </div>
    );
  }

  const t = v.totales!;
  const siguiente = v.filas.find((f) => (f.saldo?.saldo ?? 0) > 0);
  return (
    <div className={s.cuerpo}>
      {error ? (
        <Alert tone="warning" role="alert">
          {error} Se muestra la última versión que cargó.
        </Alert>
      ) : null}
      <StatRow ariaLabel="Resumen del pago">
        <Stat label="Por pagar" value={formatoMonedaMx(t.saldo)} hint={personas(t.porPagar)} />
        <Stat label="Pagado" value={formatoMonedaMx(t.pagado)} hint={`${t.completas} ${t.completas === 1 ? "completo" : "completos"}, ${t.parciales} ${t.parciales === 1 ? "parcial" : "parciales"}`} />
        <Stat label="Sugerido" value={formatoMonedaMx(t.sugerido)} hint="el total del Control semanal" />
        <Stat label="Ajustes" value={formatoAjuste(t.ajustes)} hint="cada uno con su motivo" />
      </StatRow>
      {v.puedeRegistrar && siguiente ? (
        <div className={s.acciones}>
          <Button
            variant="secondary"
            onClick={() =>
              void descargarDispersion(token, semana)
                .then((r) => {
                  const falta = r.sinClabe.length ? ` Sin CLABE (págales aparte): ${r.sinClabe.join(", ")}.` : "";
                  if (r.sinClabe.length) toast.warning(`Archivo con ${r.personas} personas por ${formatoMonedaMx(r.total)}.${falta}`);
                  else toast.success(`Archivo con ${r.personas} personas por ${formatoMonedaMx(r.total)}.`);
                })
                .catch((e) => toast.error(formatApiError(e, "No se pudo generar el archivo para el banco.")))
            }
          >
            Archivo para el banco
          </Button>
          <Button
            variant="primary"
            onClick={() => setAbierto({ userId: siguiente.userId, nombre: siguiente.nombre, vista: "registrar" })}
          >
            Registrar pago
          </Button>
        </div>
      ) : null}
      <div className={s.marco} tabIndex={0} role="region" aria-label="Pago de la semana">
        <table className={s.tabla}>
          <thead>
            <tr>
              <th scope="col">Persona</th>
              <th scope="col" className={s.n}>
                Sugerido
              </th>
              <th scope="col" className={s.n}>
                Ajuste
              </th>
              <th scope="col" className={s.n}>
                A pagar
              </th>
              <th scope="col" className={s.n}>
                Pagado
              </th>
              <th scope="col" className={s.n}>
                Saldo
              </th>
              <th scope="col">Estado</th>
              {recibos ? <th scope="col">Recibo</th> : null}
              <th scope="col">
                <span className="ui-sr-only">Detalle</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {v.filas.map((f) => {
              const e = ETIQUETA_ESTADO[f.estado ?? "sin_monto"];
              const x = f.saldo!;
              return (
                <tr key={f.userId}>
                  <th scope="row">
                    <PersonaTocable id={f.userId} nombre={f.nombre}><span className={s.nombre}>{f.nombre}</span></PersonaTocable>
                    {f.area ? <span className={s.meta}>{f.area}</span> : null}
                  </th>
                  <td className={s.n} data-l="Sugerido">
                    {formatoMonedaMx(x.sugerido)}
                  </td>
                  <td className={s.n} data-l="Ajuste">
                    {formatoAjuste(x.ajustes)}
                  </td>
                  <td className={`${s.n} ${s.fuerte}`} data-l="A pagar">
                    {formatoMonedaMx(x.final)}
                  </td>
                  <td className={s.n} data-l="Pagado">
                    {x.pagado ? formatoMonedaMx(x.pagado) : "—"}
                  </td>
                  <td className={`${s.n} ${s.fuerte}`} data-l="Saldo">
                    {formatoMonedaMx(x.saldo)}
                  </td>
                  <td data-l="Estado">
                    <StatusBadge label={e.texto} tone={e.tono} size="sm" />
                    {f.pagadoEnPeriodo ? <span className={s.meta}>del {rangoCorto(f.pagadoEnPeriodo.desde, f.pagadoEnPeriodo.hasta)}</span> : null}
                  </td>
                  {recibos ? <CeldaRecibo recibos={recibos} fila={f} onEmitir={emitir} /> : null}
                  <td>
                    <Button
                      size="sm"
                      variant="tertiary"
                      aria-label={`Ver el cálculo de ${f.nombre}`}
                      onClick={() => setAbierto({ userId: f.userId, nombre: f.nombre, vista: "calculo" })}
                    >
                      Ver cálculo
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{personas(v.filas.length)}</th>
              <td className={s.n} data-l="Sugerido">
                {formatoMonedaMx(t.sugerido)}
              </td>
              <td className={s.n} data-l="Ajuste">
                {formatoAjuste(t.ajustes)}
              </td>
              <td className={s.n} data-l="A pagar">
                {formatoMonedaMx(t.final)}
              </td>
              <td className={s.n} data-l="Pagado">
                {formatoMonedaMx(t.pagado)}
              </td>
              <td className={s.n} data-l="Saldo">
                {formatoMonedaMx(t.saldo)}
              </td>
              <td colSpan={recibos ? 3 : 2} />
            </tr>
          </tfoot>
        </table>
      </div>
      {abierto ? (
        <DetallePago
          key={abierto.userId}
          token={token}
          semana={semana}
          userId={abierto.userId}
          nombre={abierto.nombre}
          vistaInicial={abierto.vista}
          onCerrar={() => setAbierto(null)}
          onCambio={() => {
            void cargar();
            onCambio?.();
          }}
        />
      ) : null}
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </div>
  );
}

/** El recibo de una persona en la semana: su estado, «Ver recibo» y, si ya cobró todo y no hay uno vigente, «Emitir recibo». */
function CeldaRecibo({
  recibos,
  fila,
  onEmitir,
}: {
  recibos: RecibosDeSemana;
  fila: SemanaPago["filas"][number];
  onEmitir: (userId: number, nombre: string) => void;
}) {
  const vigente = reciboVigenteDe(recibos.items, fila.userId);
  const anulado = vigente ? null : (recibos.items.find((r) => r.userId === fila.userId && r.estado === "ANULADO") ?? null);
  const estado = anulado ? { texto: "Anulado", tono: "neutral" as const } : estadoDeRecibo(vigente);
  const ver = vigente ?? anulado;
  const emitible = puedeEmitirA({ puedeEmitir: recibos.puedeEmitir, saldo: fila.saldo?.saldo, pagado: fila.saldo?.pagado, vigente });
  // Sin nada que pagar ni pagado, el Estado ya dice «Sin monto»: un segundo «Sin recibo» en cada fila es ruido.
  const sinNada = !ver && !emitible && !((fila.saldo?.saldo ?? 0) > 0) && !((fila.saldo?.pagado ?? 0) > 0);
  if (sinNada) {
    return (
      <td data-l="Recibo" data-vacia="true">
        <span className="ui-sr-only">Sin recibo</span>
        <span aria-hidden="true">—</span>
      </td>
    );
  }
  return (
    <td data-l="Recibo">
      <span className={s.celdaRecibo}>
        <StatusBadge label={estado.texto} tone={estado.tono} size="sm" />
        {ver ? (
          <Link className={s.enlaceRecibo} href={reciboPath(ver.id)} aria-label={`Ver recibo ${ver.folio} de ${fila.nombre}`}>
            Ver recibo
          </Link>
        ) : null}
        {emitible ? (
          <Button size="sm" variant="secondary" aria-label={`Emitir recibo de ${fila.nombre}`} onClick={() => onEmitir(fila.userId, fila.nombre)}>
            Emitir recibo
          </Button>
        ) : null}
      </span>
    </td>
  );
}
