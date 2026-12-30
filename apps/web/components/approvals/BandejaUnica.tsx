"use client";

/** Tarjetas de la bandeja única: una por tipo de pendiente, con su botón para resolverlo (15-11). */
import ChevronRightRoundedIcon from "@mui/icons-material/ChevronRightRounded";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useUser } from "@/components/UserContext";
import { cargarBandeja, type GrupoBandeja } from "@/lib/bandeja";
import { decidir, type ClaveDecision, type ElementoDecision } from "@/lib/decisiones";
import { decidirBaja, listarBajas, type BajaRequest } from "@/lib/delegated-users-api";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import InlineAlert from "@/components/ui/InlineAlert";
import { Avatar } from "@/components/base";
import Button from "@/components/ui/Button";
import { formatApiError } from "@/lib/erp-api";
import s from "./BandejaUnica.module.css";

export default function BandejaUnica({
  token,
  onGrupos,
  recarga = 0,
}: {
  token: string;
  onGrupos?: (grupos: GrupoBandeja[] | null) => void;
  recarga?: number;
}) {
  const { user } = useUser();
  const puedeDecidirBajas = user?.roleKey === "ceo" || user?.roleKey === "super_admin";
  const [falloCarga, setFalloCarga] = useState(false);
  const [grupos, setGrupos] = useState<GrupoBandeja[] | null>(null);
  const [pendientes, setPendientes] = useState<BajaRequest[]>([]);
  const [vobo, setVobo] = useState<BajaRequest[]>([]);
  const [busy, setBusy] = useState<number | null>(null);
  const [tick, setTick] = useState(0);
  const [aviso, setAviso] = useState<string | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    setFalloCarga(false);
    Promise.all([
      cargarBandeja(token, { roleKey: user?.roleKey, isSuperAdmin: Boolean(user?.isSuperAdmin) }),
      puedeDecidirBajas ? listarBajas(token, "PENDIENTE") : Promise.resolve([] as BajaRequest[]),
      puedeDecidirBajas ? listarBajas(token, "APROBADA") : Promise.resolve([] as BajaRequest[]),
    ]).then(([g, pend, apr]) => {
      if (!vivo) return;
      const sinFirmas = g.filter((x) => x.clave !== "firmas" && (puedeDecidirBajas || (x.clave !== "bajas" && x.clave !== "bajasRevisar")));
      setGrupos(sinFirmas);
      onGrupos?.(sinFirmas);
      setPendientes(pend);
      setVobo(apr.filter((x) => x.modo === "APLICADA_CON_VOBO" && (x as { decididoPorId?: number | null }).decididoPorId == null));
    }).catch((err) => {
      if (!vivo) return;
      setFalloCarga(true);
      setAviso(formatApiError(err, "No se pudo cargar la bandeja."));
    });
    return () => {
      vivo = false;
    };
  }, [token, recarga, tick, puedeDecidirBajas]); // eslint-disable-line react-hooks/exhaustive-deps

  const MXN = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });
  /** Decidir aquí mismo: aprobar de un toque (o confirmando, si lo pide), rechazar con motivo. */
  const decidirAqui = async (g: GrupoBandeja, e: ElementoDecision, accion: "aprobar" | "rechazar", confirmado = false) => {
    if (busy !== null) return;
    const grupo = { clave: g.clave as ClaveDecision, decision: g.decision };
    setAviso(null);
    if (accion === "rechazar") {
      setPedir({
        titulo: `Rechazar: ${e.titulo}`,
        etiqueta: "Motivo",
        descripcion: e.persona ? `${e.persona} verá este motivo.` : "Quien lo pidió verá este motivo.",
        confirmar: "Rechazar",
        minimo: 5,
        peligro: true,
        fn: async (motivo) => {
          await decidir(token, grupo, e.id, "rechazar", motivo);
          setTick((n) => n + 1);
        },
      });
      return;
    }
    if (e.confirmar && !confirmado) {
      setConfirmar({ title: e.titulo, message: e.confirmar, confirmLabel: g.accionDecision ?? "Aprobar", fn: () => decidirAqui(g, e, "aprobar", true) });
      return;
    }
    setBusy(e.id);
    try {
      await decidir(token, grupo, e.id, "aprobar");
      setTick((n) => n + 1);
    } catch (err) {
      setAviso(formatApiError(err, "No se pudo completar la acción."));
      // Quizá ya la decidió alguien más: se vuelve a leer para no dejar un botón que ya no aplica.
      setTick((n) => n + 1);
    } finally {
      setBusy(null);
    }
  };

  const actuar = async (id: number, accion: "aprobar" | "rechazar" | "revertir" | "confirmar") => {
    if (busy !== null) return;
    if (accion === "rechazar") {
      // El motivo se pide en un diálogo de Core; si el servidor lo rechaza, lo escrito no se pierde.
      setAviso(null);
      setPedir({
        titulo: "Rechazar la baja",
        etiqueta: "Motivo del rechazo",
        descripcion: "Quien la pidió verá este motivo.",
        confirmar: "Rechazar",
        minimo: 3,
        peligro: true,
        fn: async (motivo) => {
          await decidirBaja(token, id, "rechazar", motivo);
          setTick((n) => n + 1);
        },
      });
      return;
    }
    setBusy(id);
    setAviso(null);
    try {
      await decidirBaja(token, id, accion);
      setTick((n) => n + 1);
    } catch (err) {
      setAviso(formatApiError(err, "No se pudo completar la acción."));
    } finally {
      setBusy(null);
    }
  };

  if (falloCarga) {
    return (
      <InlineAlert
        variant="danger"
        title="No se pudo cargar lo que espera tu firma"
        message={aviso ?? "No se pudo cargar la bandeja."}
        action={<Button size="sm" variant="secondary" onClick={() => setTick((n) => n + 1)}>Reintentar</Button>}
      />
    );
  }
  if (grupos === null) {
    return (
      <div className={s.rejilla} role="status" aria-busy="true" aria-label="Juntando lo que espera tu firma">
        <div className={s.esqueleto} />
      </div>
    );
  }
  // Sin pendientes no pinta nada: la página ya dice «Todo al día» (salían dos avisos de lo mismo, uno sobre otro).
  if (!grupos.length) return null;

  return (
    <section className={s.rejilla} aria-label="Lo que espera tu firma">
      {aviso ? (
        <div className={s.aviso}>
          <InlineAlert variant="danger" dense message={aviso} onDismiss={() => setAviso(null)} />
        </div>
      ) : null}
      {grupos.map((g) => (
        <article key={g.clave} className={s.tarjeta} data-clave={g.clave}>
          <header className={s.cabeza}>
            <h2 className={s.titulo}>{g.titulo}</h2>
            <span className={s.cantidad}>{g.cantidad}</span>
          </header>
          {g.resumen && !(g.ejemplos.length && g.ejemplos.every((e) => e.persona)) ? <p className={s.resumen}>{g.resumen}</p> : null}
          {g.clave === "bajas" && !g.decisiones?.length && pendientes.length ? (
            <ul className={s.ejemplos}>
              {pendientes.map((b) => (
                <li key={b.id} style={{ display: "grid", gap: 6 }}>
                  <span>{b.user?.nombre || "Persona"}</span>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className={s.boton} disabled={busy !== null} onClick={() => actuar(b.id, "aprobar")}>
                      Aprobar
                    </button>
                    <button type="button" className={s.boton} disabled={busy === b.id} onClick={() => actuar(b.id, "rechazar")}>
                      Rechazar
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : g.clave === "bajasRevisar" && vobo.length ? (
            <ul className={s.ejemplos}>
              {vobo.map((b) => (
                <li key={b.id} style={{ display: "grid", gap: 6 }}>
                  <span>{b.user?.nombre || "Persona"}</span>
                  {b.justificacion ? <small>{b.justificacion}</small> : null}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className={s.boton} disabled={busy === b.id} onClick={() => actuar(b.id, "confirmar")}>
                      Sí la autoricé
                    </button>
                    <button type="button" className={s.boton} disabled={busy === b.id} onClick={() => actuar(b.id, "revertir")}>
                      Revertir
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : g.decisiones?.length ? (
            <ul className={s.renglones}>
              {g.decisiones.map((e) => (
                <li key={e.id} className={s.renglon} data-abre={e.aprobable ? undefined : "true"}>
                  <Avatar name={e.persona ?? e.titulo} avatarUrl={e.avatarUrl} size={36} />
                  <div className={s.renglonTexto}>
                    {/* Lo que se decide en su pantalla se abre tocando el renglón entero, sin un «Abrir» al lado. */}
                    {e.aprobable ? (
                      <span className={s.renglonTitulo}>{e.titulo}</span>
                    ) : (
                      <Link href={e.href} className={`${s.renglonTitulo} ${s.renglonLiga}`}>
                        {e.titulo}
                      </Link>
                    )}
                    <span className={s.renglonDetalle}>
                      {/* «Permiso · Ana Solís» ya dice quién. */}
                      {[e.persona && !e.titulo.includes(e.persona) ? e.persona : null, e.monto != null ? MXN.format(e.monto) : null, e.detalle || null].filter(Boolean).join(" · ")}
                    </span>
                    {e.alerta ? <span className={s.renglonAlerta}>{e.alerta}</span> : null}
                    {e.motivoNo ? <span className={s.renglonDetalle}>{e.motivoNo}</span> : null}
                  </div>
                  <div className={s.renglonBotones}>
                    {e.aprobable ? (
                      <>
                        <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => decidirAqui(g, e, "rechazar")}>
                          Rechazar
                        </Button>
                        <Button size="sm" variant="primary" disabled={busy !== null} onClick={() => decidirAqui(g, e, "aprobar")}>
                          {busy === e.id ? "Guardando…" : (g.accionDecision ?? "Aprobar")}
                        </Button>
                      </>
                    ) : (
                      <ChevronRightRoundedIcon className={s.flecha} aria-hidden="true" />
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : g.ejemplos.length && g.ejemplos.every((e) => e.persona) ? (
            // De una persona (las evidencias): su foto y qué es, en renglones como los demás.
            <ul className={s.renglones}>
              {g.ejemplos.map((e, i) => (
                <li key={i} className={s.renglon}>
                  <Avatar name={e.persona!} avatarUrl={e.avatarUrl} size={36} />
                  <div className={s.renglonTexto}>
                    <span className={s.renglonTitulo}>{e.titulo}</span>
                    <span className={s.renglonDetalle}>{e.detalle}</span>
                  </div>
                </li>
              ))}
            </ul>
          ) : g.ejemplos.length ? (
            <ul className={s.ejemplos}>
              {g.ejemplos.map((e, i) => (
                <li key={i}>
                  {/* Cada texto va dentro de su propia caja que recorta: lo cortado con «…» no queda debajo del vecino. */}
                  <span>
                    <span title={e.titulo}>{e.titulo}</span>
                  </span>
                  {e.detalle ? (
                    <small>
                      <span title={e.detalle}>{e.detalle}</span>
                    </small>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {/* Con sus renglones a la vista, «Ver …» solo hace falta si hay más de los que caben. */}
          {g.clave !== "bajas" && g.clave !== "bajasRevisar" && !(g.decisiones?.length && g.decisiones.length >= g.cantidad) ? (
            <Link href={g.href} className={s.boton}>
              {g.accion} →
            </Link>
          ) : null}
        </article>
      ))}
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </section>
  );
}
