"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Avatar } from "@/components/base";
import Button from "@/components/ui/Button";
import InlineAlert from "@/components/ui/InlineAlert";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { formatApiError } from "@/lib/erp-api";
import {
  ACCION_DECISION,
  cargarDecisiones,
  decidir,
  type ClaveDecision,
  type ElementoDecision,
  type GrupoDecision,
} from "@/lib/decisiones";
import s from "./TeTocaDecidir.module.css";

export type Decision = ElementoDecision & { clave: ClaveDecision };

/** Cuántas caben en Inicio: la primera grande y dos renglones (maqueta «Dirección · Te toca decidir», 16-12). */
export const EN_INICIO = 3;

/**
 * Todas las decisiones en una sola fila, primero lo que se decide aquí mismo y, dentro de eso, lo de más dinero.
 * La API ya filtró por permiso y quitó lo propio.
 */
export function ordenarDecisiones(grupos: readonly GrupoDecision[]): Decision[] {
  const todas = grupos.flatMap((g) => g.elementos.map((e) => ({ ...e, clave: g.clave })));
  return todas.sort((a, b) => {
    if (a.aprobable !== b.aprobable) return a.aprobable ? -1 : 1;
    return (b.monto ?? 0) - (a.monto ?? 0);
  });
}

const pesos = (n: number) =>
  new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(n);

/** Texto corto de lo que se hizo, para el aviso que queda en su lugar. */
export function hecho(d: Decision, accion: "aprobar" | "rechazar"): string {
  if (accion === "rechazar") return `Rechazaste «${d.titulo}».`;
  return d.clave === "gastos" ? `Autorizaste «${d.titulo}».` : `Aprobaste «${d.titulo}».`;
}

/**
 * «Te toca decidir» en Inicio (maqueta aprobada «Dirección · Te toca decidir»): la decisión más importante con sus dos
 * botones ahí mismo y las dos siguientes como renglones. Antes Inicio solo mostraba un número que llevaba a
 * Aprobaciones: decidir costaba tres toques o más. Cada decisión usa la ruta de siempre de su módulo, que vuelve a
 * revisar permisos y montos.
 */
export default function TeTocaDecidir({
  token,
  onCantidad,
}: {
  token: string | null | undefined;
  /** Cuántas esperan, para que el saludo no diga «nada te espera» mientras aquí hay decisiones. */
  onCantidad?: (n: number) => void;
}) {
  const [lista, setLista] = useState<Decision[] | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: "ok" | "error"; texto: string } | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);

  const cargar = useCallback(() => {
    if (!token) return;
    cargarDecisiones(token).then(
      (g) => setLista(ordenarDecisiones(g)),
      () => setLista((previa) => previa ?? []),
    );
  }, [token]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  useEffect(() => {
    if (lista) onCantidad?.(lista.length);
  }, [lista, onCantidad]);

  if (!lista || lista.length === 0) {
    return aviso ? (
      <div className={s.aviso}>
        <InlineAlert variant={aviso.tono === "ok" ? "success" : "danger"} message={aviso.texto} />
      </div>
    ) : null;
  }

  const llave = (d: Decision) => `${d.clave}-${d.id}`;

  const ejecutar = async (d: Decision, accion: "aprobar" | "rechazar", motivo?: string) => {
    if (!token) return;
    setOcupado(llave(d));
    setAviso(null);
    try {
      await decidir(token, d.clave, d.id, accion, motivo);
      setLista((l) => (l ? l.filter((x) => llave(x) !== llave(d)) : l));
      setAviso({ tono: "ok", texto: hecho(d, accion) });
      cargar();
    } catch (err) {
      setAviso({ tono: "error", texto: formatApiError(err, "No se pudo guardar la decisión. Inténtalo otra vez.") });
      throw err;
    } finally {
      setOcupado(null);
    }
  };

  const rechazar = (d: Decision) =>
    setPedir({
      titulo: `Rechazar «${d.titulo}»`,
      etiqueta: "Motivo",
      descripcion: d.persona ? `Le llega a ${d.persona} con tu motivo.` : undefined,
      placeholder: "Por qué no se autoriza",
      confirmar: "Rechazar",
      minimo: 3,
      peligro: true,
      fn: (texto) => ejecutar(d, "rechazar", texto),
    });

  const [primera, ...resto] = lista;
  const siguientes = resto.slice(0, EN_INICIO - 1);
  const ocupada = ocupado === llave(primera);

  return (
    <section className={s.decidir} aria-labelledby="te-toca-decidir">
      <header className={s.cabeza}>
        <h2 id="te-toca-decidir" className={s.titulo}>
          Te toca decidir
        </h2>
        <Link href="/erp/approvals" className={s.todas}>
          {lista.length === 1 ? "1 pendiente" : `${lista.length} pendientes`}
        </Link>
      </header>

      {aviso ? (
        <InlineAlert variant={aviso.tono === "ok" ? "success" : "danger"} message={aviso.texto} dense />
      ) : null}

      <article className={s.principal} aria-label={primera.titulo}>
        <div className={s.quien}>
          <Avatar name={primera.persona ?? primera.titulo} size={44} />
          <div className={s.texto}>
            <Link href={primera.href} className={s.nombre}>
              {primera.titulo}
            </Link>
            <span className={s.detalle}>
              {[primera.persona, primera.monto != null ? pesos(primera.monto) : null, primera.detalle]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
        </div>
        {primera.aprobable && primera.clave !== "cotizaciones" ? (
          <div className={s.botones}>
            <Button variant="secondary" disabled={ocupada} onClick={() => rechazar(primera)}>
              Rechazar
            </Button>
            <Button
              variant="primary"
              disabled={ocupada}
              onClick={() => {
                void ejecutar(primera, "aprobar").catch(() => undefined);
              }}
            >
              {ocupada ? "Guardando…" : ACCION_DECISION[primera.clave]}
            </Button>
          </div>
        ) : (
          <div className={s.botones} data-uno="">
            {primera.motivoNo ? <span className={s.motivo}>{primera.motivoNo}</span> : null}
            <Link href={primera.href} className={`nx-btn nx-btn--primary ${s.revisar}`}>
              Revisar
            </Link>
          </div>
        )}
      </article>

      {siguientes.length ? (
        <ul className={s.renglones}>
          {siguientes.map((d) => (
            <li key={llave(d)}>
              <Link href={d.href} className={s.renglon}>
                <Avatar name={d.persona ?? d.titulo} size={36} />
                <span className={s.texto}>
                  <strong>{d.titulo}</strong>
                  <span>{d.persona ?? d.detalle}</span>
                </span>
                {d.monto != null ? <span className={s.monto}>{pesos(d.monto)}</span> : null}
                <span className={s.flecha} aria-hidden="true">
                  ›
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </section>
  );
}
