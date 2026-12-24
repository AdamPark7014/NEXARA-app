"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Alert, Button, Checkbox, DateInput, Field, Input, Segmented, SkeletonRows } from "@/components/base";
import { toast } from "@/components/Toast";
import Cajon from "@/components/ui/Cajon";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { formatApiError } from "@/lib/erp-api";
import { diaCorto, hoyMx } from "@/lib/horarios-api";
import { etiquetaFormaPago, formatoMonedaMx, leerMonto } from "@/lib/nomina-pago-api";
import { ETIQUETA_RECIBO, periodoLargo, reciboPath } from "@/lib/recibos-nomina";
import {
  abrirComprobantePeriodo,
  anularPeriodo,
  asistenciaEnDatos,
  emitirReciboPeriodo,
  faltaParaPagar,
  loQueFalta,
  pagarPeriodo,
  personaPeriodo,
  totalElegido,
  type FilaPeriodo,
  type FormaPagoPeriodo,
  type PagoHecho,
  type PersonaPeriodo,
  type Rango,
} from "@/lib/pago-periodo-api";
import s from "./periodo.module.css";

const COMPROBANTE_MAX = 10 * 1024 * 1024;
const FORMAS: Array<{ id: FormaPagoPeriodo; label: string }> = [
  { id: "transferencia", label: "Transferencia" },
  { id: "deposito", label: "Depósito" },
  { id: "efectivo", label: "Efectivo" },
];

/** Una persona en el periodo: su asistencia, la cuenta, qué descontar y el pago. */
export default function PagarPersona({ token, persona, rango, onCerrar, onCambio, onOtrasFechas }: { token: string; persona: FilaPeriodo; rango: Rango; onCerrar: () => void; onCambio: () => void; onOtrasFechas: (r: Rango) => void }) {
  const [d, setD] = useState<PersonaPeriodo | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [descontar, setDescontar] = useState<string[]>([]);
  const [conAjuste, setConAjuste] = useState(false);
  const [ajuste, setAjuste] = useState("");
  const [motivo, setMotivo] = useState("");
  const [forma, setForma] = useState<FormaPagoPeriodo>("transferencia");
  const [fecha, setFecha] = useState(hoyMx());
  const [archivo, setArchivo] = useState<File | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);
  const cerrojo = useRef(false);
  const archivoId = useId();
  const { userId } = persona;
  const { desde, hasta } = rango;

  const cargar = useCallback(async () => {
    setFalla(null);
    try {
      setD(await personaPeriodo(token, userId, { desde, hasta }));
    } catch (e) {
      setFalla(formatApiError(e, "No se pudo leer la cuenta."));
    }
  }, [token, userId, desde, hasta]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const montoAjuste = conAjuste ? leerMonto(ajuste) : null;
  const total = d ? totalElegido(d, descontar, montoAjuste ?? 0) : 0;

  const correr = async (fn: () => Promise<void>, siFalla: string) => {
    if (cerrojo.current) return;
    cerrojo.current = true;
    setOcupado(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(formatApiError(e, siFalla));
      // La cuenta pudo cambiar mientras tanto (otra pestaña, una extra aprobada): se lee otra vez sin perder lo escrito.
      void cargar();
    } finally {
      cerrojo.current = false;
      setOcupado(false);
    }
  };

  const pagar = () => {
    const falta = faltaParaPagar({ total, forma, conComprobante: Boolean(archivo), fecha, hoy: hoyMx(), ajuste: conAjuste ? { monto: montoAjuste, motivo } : null });
    if (falta) return setError(falta);
    void correr(async () => {
      const r = await pagarPeriodo(token, { userId, desde, hasta, forma, fecha, total, descontar, ajuste: conAjuste && montoAjuste ? { monto: montoAjuste, motivo: motivo.trim() } : null }, forma === "efectivo" ? null : archivo);
      if (r.aviso) toast.error(r.aviso);
      else {
        toast.success({
          title: "Pago registrado",
          message: `El recibo ya le llegó a ${persona.nombre} para firmarlo.`,
          ...(r.reciboId ? { action: { label: "Ver recibo", onClick: () => window.location.assign(reciboPath(r.reciboId!)) } } : {}),
        });
      }
      onCambio();
      onCerrar();
    }, "No se pudo registrar el pago. Lo que escribiste sigue aquí.");
  };

  const anular = (p: PagoHecho) =>
    setPedir({
      titulo: "Anular el pago",
      descripcion: `Se anulan el pago de ${formatoMonedaMx(p.total)} y su recibo. Después puedes volver a pagar esos días.`,
      etiqueta: "Motivo",
      placeholder: "Por ejemplo: el importe estaba mal",
      confirmar: "Anular pago",
      minimo: 5,
      peligro: true,
      fn: async (m) => {
        await anularPeriodo(token, p.id, m);
        toast.success("Pago anulado");
        onCambio();
        await cargar();
      },
    });

  const resto = d ? loQueFalta(rango, d.pagado) : null;
  const hecho = d?.pagado?.tipo === "periodo" ? (d.historial.find((h) => h.id === d.pagado!.id) ?? null) : null;

  return (
    <>
      <Cajon
        titulo={persona.nombre}
        subtitulo={periodoLargo(desde, hasta)}
        onCerrar={() => {
          if (!ocupado) onCerrar();
        }}
        pie={
          d && !d.pagado ? (
            <Button variant="primary" loading={ocupado} disabled={total <= 0} onClick={pagar}>
              Pagar {formatoMonedaMx(total)}
            </Button>
          ) : resto ? (
            <Button variant="primary" onClick={() => onOtrasFechas(resto)}>
              Pagar lo que falta: {periodoLargo(resto.desde, resto.hasta).replace(/ de \d{4}$/, "")}
            </Button>
          ) : undefined
        }
      >
        {falla && !d ? (
          <Alert
            tone="danger"
            role="alert"
            title="No se pudo leer la cuenta"
            action={
              <Button size="sm" onClick={() => void cargar()}>
                Reintentar
              </Button>
            }
          >
            {falla}
          </Alert>
        ) : !d ? (
          <SkeletonRows rows={8} label="Calculando" />
        ) : (
          <div className={s.pila}>
            {error ? (
              <Alert tone="danger" role="alert">
                {error}
              </Alert>
            ) : null}
            {d.pagado ? (
              <Alert tone="success" title={d.pagado.texto}>
                {hecho
                  ? `${formatoMonedaMx(hecho.total)}, ${etiquetaFormaPago(hecho.forma).toLowerCase()} del ${periodoLargo(hecho.fecha, hecho.fecha)}${hecho.pagadoPor ? `. Lo registró ${hecho.pagadoPor}` : ""}.`
                  : d.pagado.tipo === "semana"
                    ? "Se pagó en «Pago semanal». Para pagar otros días, cambia las fechas."
                    : "Está pagado en la lista de pagos. Para pagar otros días, cambia las fechas."}
              </Alert>
            ) : (
              d.avisos.map((a) => (
                <Alert key={a} tone="warning">
                  {a}
                </Alert>
              ))
            )}
            {hecho ? (
              <div className={s.botones}>
                {hecho.recibo ? (
                  <Link className={s.liga} href={reciboPath(hecho.recibo.id)}>
                    Recibo {hecho.recibo.folio} · {ETIQUETA_RECIBO[hecho.recibo.estado]}
                  </Link>
                ) : (
                  <Button
                    size="sm"
                    loading={ocupado}
                    onClick={() =>
                      void correr(async () => {
                        const r = await emitirReciboPeriodo(token, hecho.id);
                        toast.success(`Recibo ${r.folio} enviado para firma`);
                        onCambio();
                        await cargar();
                      }, "No se pudo emitir el recibo.")
                    }
                  >
                    Emitir recibo
                  </Button>
                )}
                {hecho.conComprobante ? (
                  <Button size="sm" onClick={() => void abrirComprobantePeriodo(token, hecho.id).catch((e) => toast.error(formatApiError(e, "No se pudo abrir el comprobante.")))}>
                    Ver comprobante
                  </Button>
                ) : null}
                <Button size="sm" variant="danger-ghost" onClick={() => anular(hecho)}>
                  Anular pago
                </Button>
              </div>
            ) : null}

            {d.asistencia ? (
              <section>
                <h3 className={s.titulo}>Asistencia</h3>
                <dl className={s.datos}>
                  {asistenciaEnDatos(d.asistencia).map((x) => (
                    <div key={x.nombre}>
                      <dt>{x.nombre}</dt>
                      <dd>{x.valor}</dd>
                    </div>
                  ))}
                </dl>
                <details className={s.dias}>
                  <summary>Día por día</summary>
                  <ul className={s.lista}>
                    {d.dias.map((x) => (
                      <li key={x.fecha} className={s.dia}>
                        <span>{diaCorto(x.fecha)}</span>
                        <span className={s.meta} data-falta={x.lugar === "Falta" ? "" : undefined}>
                          {x.festivo ?? x.lugar ?? "Por venir"}
                        </span>
                        <span className={s.hora}>{x.entrada ? `${x.entrada} a ${x.salida ?? "sin salida"}` : ""}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </section>
            ) : null}

            {!d.pagado ? (
              <>
                <section>
                  <h3 className={s.titulo}>La cuenta</h3>
                  <ul className={s.renglones}>
                    {d.renglones.map((r, i) => (
                      <li key={i}>
                        <span>
                          {r.concepto}
                          {r.detalle ? <span className={s.meta}>{r.detalle}</span> : null}
                        </span>
                        <span>{formatoMonedaMx(r.importe)}</span>
                      </li>
                    ))}
                  </ul>
                  {d.sugeridos.length ? (
                    <fieldset className={s.descuentos}>
                      <legend className={s.meta}>Marca lo que quieras descontar</legend>
                      {d.sugeridos.map((x) => (
                        <div key={x.fecha} className={s.descuento}>
                          <Checkbox
                            label={x.concepto}
                            checked={descontar.includes(x.fecha)}
                            onChange={(e) => setDescontar((y) => (e.target.checked ? [...y, x.fecha] : y.filter((f) => f !== x.fecha)))}
                          />
                          <span className={s.hora}>{formatoMonedaMx(-x.monto)}</span>
                        </div>
                      ))}
                    </fieldset>
                  ) : null}
                  {conAjuste ? (
                    <div className={s.ajuste}>
                      <Field label="Sumar o restar" hint="Con signo menos para restar">
                        <Input inputMode="text" iconStart="$" placeholder="-150.00" value={ajuste} onChange={(e) => setAjuste(e.target.value)} />
                      </Field>
                      <Field label="Motivo">
                        <Input value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
                      </Field>
                    </div>
                  ) : null}
                  <Button size="sm" variant="link" onClick={() => setConAjuste(!conAjuste)}>
                    {conAjuste ? "Quitar el ajuste" : "Agregar un ajuste"}
                  </Button>
                  <p className={s.total}>
                    <span>Total</span>
                    <strong>{formatoMonedaMx(total)}</strong>
                  </p>
                </section>

                <section className={s.pago}>
                  <h3 className={s.titulo}>Cómo se paga</h3>
                  <Segmented ariaLabel="Forma de pago" value={forma} onChange={setForma} items={FORMAS} />
                  <Field label="Fecha del pago">
                    <DateInput value={fecha} max={hoyMx()} onChange={(e) => setFecha(e.target.value)} />
                  </Field>
                  {forma === "efectivo" ? (
                    <p className={s.meta}>Queda marcado como entregado en efectivo. La firma del recibo es su comprobante.</p>
                  ) : (
                    <div>
                      <label className={s.etiqueta} htmlFor={archivoId}>
                        Comprobante (PDF o imagen)
                      </label>
                      <input
                        id={archivoId}
                        className={s.archivo}
                        type="file"
                        accept="application/pdf,image/jpeg,image/png,image/webp"
                        onChange={(e) => {
                          const f = e.target.files?.[0] ?? null;
                          const pesado = Boolean(f && f.size > COMPROBANTE_MAX);
                          if (pesado) e.target.value = "";
                          setError(pesado ? "El comprobante pesa más de 10 MB." : null);
                          setArchivo(pesado ? null : f);
                        }}
                      />
                    </div>
                  )}
                </section>
              </>
            ) : null}
          </div>
        )}
      </Cajon>
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </>
  );
}
