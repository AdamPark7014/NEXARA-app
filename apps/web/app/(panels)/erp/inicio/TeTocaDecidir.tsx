"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/base";
import Button from "@/components/ui/Button";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import InlineAlert from "@/components/ui/InlineAlert";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { formatApiError } from "@/lib/erp-api";
import { getSocketBaseUrl } from "@/lib/api-base";
import { createRealtimeSocket } from "@/lib/realtime-socket";
import {
  accionDe,
  cargarDecisiones,
  decidir,
  MODELOS_DE_DECISION,
  rutaDecision,
  type ElementoDecision,
  type GrupoDecision,
} from "@/lib/decisiones";
import s from "./TeTocaDecidir.module.css";

export type Decision = ElementoDecision & Pick<GrupoDecision, "clave" | "decision"> & { accion: string; grupo: string };

/** Cuántas caben en Inicio: la primera grande y dos renglones (maqueta «Dirección · Te toca decidir», 16-12). */
export const EN_INICIO = 3;

/**
 * Todas las decisiones en una sola fila, primero lo que se decide aquí mismo y, dentro de eso, lo de más dinero.
 * La API ya filtró por permiso y quitó lo propio.
 */
export function ordenarDecisiones(grupos: readonly GrupoDecision[]): Decision[] {
  const todas = grupos.flatMap((g) => g.elementos.map((e) => ({ ...e, clave: g.clave, decision: g.decision, accion: accionDe(g), grupo: g.titulo })));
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
  const verbo = d.accion === "Aceptar" ? "Aceptaste" : "Aprobaste";
  return `${verbo} «${d.titulo}».`;
}

/** Se decide aquí si la API lo permite y dice con qué ruta. */
const seDecideAqui = (d: Decision) => d.aprobable && rutaDecision(d, d.id, "aprobar") != null;

/**
 * «Te toca decidir» en Inicio (maqueta aprobada «Dirección · Te toca decidir»): la decisión más importante con sus dos
 * botones ahí mismo y las siguientes como renglones; tocar un renglón lo sube para decidirlo, y «N pendientes» los abre
 * todos sin salir de aquí (21-12-2026: «que no te tengas que ir hasta el módulo directo»). Trae todo lo que se
 * aprueba: viáticos, gastos, multas, firmas, permisos, bajas, vehículos, herramienta… Cada decisión usa la ruta de
 * siempre de su módulo, que vuelve a revisar permisos y montos.
 */
export default function TeTocaDecidir({
  token,
  onCantidad,
  puedeAbrir = () => true,
}: {
  token: string | null | undefined;
  /** Cuántas esperan, para que el saludo no diga «nada te espera» mientras aquí hay decisiones. */
  onCantidad?: (n: number) => void;
  /** Hay quien decide algo y no entra a su módulo (coordinación con las multas): sin permiso, el título no es enlace. */
  puedeAbrir?: (href: string) => boolean;
}) {
  const [lista, setLista] = useState<Decision[] | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [aviso, setAviso] = useState<{ tono: "ok" | "error"; texto: string } | null>(null);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  /** La que se subió tocando su renglón; sin elegir, manda el orden. */
  const [elegida, setElegida] = useState<string | null>(null);
  const [abierta, setAbierta] = useState(false);
  /** `null` hasta que la API contesta: si no contestó, Inicio no debe decir «nada te espera». */
  const [cantidad, setCantidad] = useState<number | null>(null);
  // Dos toques seguidos entran antes de que React deshabilite el botón: el segundo no manda nada.
  const enCamino = useRef(false);

  const cargar = useCallback(() => {
    if (!token) return;
    cargarDecisiones(token).then(
      (g) => {
        setLista(ordenarDecisiones(g));
        // La API manda hasta 20 por grupo; la cuenta es la de todos.
        setCantidad(g.reduce((n, x) => n + Math.max(x.cantidad, x.elementos.length), 0));
      },
      () => setLista((previa) => previa ?? []),
    );
  }, [token]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // Se entera solo: al volver a la pestaña y cuando alguien pide o decide algo (p. ej. el project manager firma un
  // viático y le toca al dueño), sin recargar la página.
  useEffect(() => {
    if (!token) return;
    const alVolver = () => {
      if (document.visibilityState === "visible") cargar();
    };
    document.addEventListener("visibilitychange", alVolver);
    let espera: ReturnType<typeof setTimeout> | null = null;
    const socket = createRealtimeSocket(getSocketBaseUrl(), { transports: ["polling", "websocket"] });
    socket.on("entity:updated", (p: { model?: string } | null) => {
      if (!p?.model || !MODELOS_DE_DECISION.has(p.model)) return;
      if (espera) clearTimeout(espera);
      espera = setTimeout(cargar, 1200);
    });
    return () => {
      document.removeEventListener("visibilitychange", alVolver);
      if (espera) clearTimeout(espera);
      socket.disconnect();
    };
  }, [token, cargar]);

  useEffect(() => {
    if (cantidad != null) onCantidad?.(cantidad);
  }, [cantidad, onCantidad]);

  if (!lista || lista.length === 0) {
    return aviso ? (
      <div className={s.aviso}>
        <InlineAlert variant={aviso.tono === "ok" ? "success" : "danger"} message={aviso.texto} />
      </div>
    ) : null;
  }

  const llave = (d: Decision) => `${d.clave}-${d.id}`;

  const ejecutar = async (d: Decision, accion: "aprobar" | "rechazar", motivo?: string) => {
    if (!token || enCamino.current) return;
    enCamino.current = true;
    setOcupado(llave(d));
    setAviso(null);
    try {
      const yaEstaba = await decidir(token, d, d.id, accion, motivo);
      setLista((l) => (l ? l.filter((x) => llave(x) !== llave(d)) : l));
      setCantidad((n) => (n == null ? n : Math.max(0, n - 1)));
      setElegida(null);
      setAviso({ tono: "ok", texto: yaEstaba ?? hecho(d, accion) });
      cargar();
    } catch (err) {
      setAviso({ tono: "error", texto: formatApiError(err, "No se pudo guardar la decisión. Inténtalo otra vez.") });
      // Quizá ya la decidió alguien más: se vuelve a leer para no dejar un botón que ya no aplica.
      cargar();
      throw err;
    } finally {
      enCamino.current = false;
      setOcupado(null);
    }
  };

  const rechazar = (d: Decision) =>
    setPedir({
      titulo: `Rechazar «${d.titulo}»`,
      etiqueta: "Motivo",
      descripcion: d.persona ? `Le llega a ${d.persona} con tu motivo.` : undefined,
      placeholder: "Por qué no se aprueba",
      confirmar: "Rechazar",
      minimo: 3,
      peligro: true,
      fn: (texto) => ejecutar(d, "rechazar", texto),
    });

  const aprobar = (d: Decision) => {
    if (d.confirmar) {
      setConfirmar({ title: d.titulo, message: d.confirmar, confirmLabel: d.accion, fn: () => ejecutar(d, "aprobar").catch(() => undefined) });
      return;
    }
    void ejecutar(d, "aprobar").catch(() => undefined);
  };

  const primera = lista.find((d) => llave(d) === elegida) ?? lista[0];
  const resto = lista.filter((d) => d !== primera);
  const siguientes = abierta ? resto : resto.slice(0, EN_INICIO - 1);
  const ocupada = ocupado != null;
  const cuantas = Math.max(cantidad ?? 0, lista.length);

  return (
    <section className={s.decidir} data-abierta={abierta ? "" : undefined} aria-labelledby="te-toca-decidir">
      <header className={s.cabeza}>
        <h2 id="te-toca-decidir" className={s.titulo}>
          Te toca decidir
        </h2>
        {resto.length ? (
          <button type="button" className={s.todas} aria-expanded={abierta} aria-controls="te-toca-decidir-lista" onClick={() => setAbierta((v) => !v)}>
            {abierta ? "Ver menos" : `Ver las ${cuantas}`}
          </button>
        ) : (
          <span className={s.todas}>1 pendiente</span>
        )}
      </header>

      {aviso ? (
        <InlineAlert variant={aviso.tono === "ok" ? "success" : "danger"} message={aviso.texto} dense />
      ) : null}

      <article className={s.principal} aria-label={primera.titulo}>
        <div className={s.quien}>
          {/* La foto abre lo mismo que el título; con el teclado basta el título. */}
          {puedeAbrir(primera.href) ? (
            <Link href={primera.href} tabIndex={-1} aria-hidden="true">
              <Avatar name={primera.persona ?? primera.titulo} avatarUrl={primera.avatarUrl} size={44} />
            </Link>
          ) : (
            <Avatar name={primera.persona ?? primera.titulo} avatarUrl={primera.avatarUrl} size={44} />
          )}
          <div className={s.texto}>
            {/* En línea dentro del renglón: así el dedo no abre un hueco entre el nombre y su detalle. */}
            <span>
              {puedeAbrir(primera.href) ? (
                <Link href={primera.href} className={s.nombre}>
                  {primera.titulo}
                </Link>
              ) : (
                <span className={s.nombre}>{primera.titulo}</span>
              )}
            </span>
            <span className={s.detalle}>
              {[primera.grupo, primera.persona, primera.monto != null ? pesos(primera.monto) : null, primera.detalle]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {primera.alerta ? <span className={s.alerta}>{primera.alerta}</span> : null}
          </div>
        </div>
        {seDecideAqui(primera) ? (
          <div className={s.botones}>
            <Button variant="secondary" disabled={ocupada} onClick={() => rechazar(primera)}>
              Rechazar
            </Button>
            <Button
              variant="primary"
              disabled={ocupada}
              onClick={() => aprobar(primera)}
            >
              {ocupado === llave(primera) ? "Guardando…" : primera.accion}
            </Button>
          </div>
        ) : (
          <div className={s.botones} data-uno="">
            {primera.motivoNo ? <span className={s.motivo}>{primera.motivoNo}</span> : null}
            {puedeAbrir(primera.href) ? (
              <Link href={primera.href} className={`nx-btn nx-btn--primary ${s.revisar}`}>
                Revisar
              </Link>
            ) : null}
          </div>
        )}
      </article>

      {siguientes.length ? (
        <ul className={s.renglones} id="te-toca-decidir-lista">
          {siguientes.map((d) => (
            <li key={llave(d)}>
              <button
                type="button"
                className={s.renglon}
                disabled={ocupada}
                onClick={() => {
                  setAviso(null);
                  setElegida(llave(d));
                }}
              >
                <Avatar name={d.persona ?? d.titulo} avatarUrl={d.avatarUrl} size={36} />
                <span className={s.texto}>
                  <strong>{d.titulo}</strong>
                  <span>{[d.grupo, d.persona].filter(Boolean).join(" · ")}</span>
                </span>
                {d.monto != null ? <span className={s.monto}>{pesos(d.monto)}</span> : null}
                <span className={s.flecha} aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ))}
          {abierta && cuantas > lista.length ? (
            <li>
              <Link href="/erp/approvals" className={s.todas}>
                Ver las demás en Aprobaciones
              </Link>
            </li>
          ) : null}
        </ul>
      ) : null}

      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </section>
  );
}
