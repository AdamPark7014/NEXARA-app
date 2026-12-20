"use client";

import { useEffect, useMemo, useState } from "react";
import ModuloTile from "@/components/ui/ModuloTile";
import type { ShellIconName } from "@/components/app-shell/ShellIcons";
import type { TintaModulo } from "@/lib/tintas-modulo";
import styles from "./chat-v2.module.css";
import { apiFetch } from "./chat-utils";
import { folioCorto } from "@/lib/cotizacion-folio";
import { tonoDeEstado } from "./folios";
import {
  ETIQUETA_TIPO,
  LISTA_DE_TIPO,
  refsDelMensaje,
  type RefLiga,
  type TarjetaLiga,
  type TipoLiga,
} from "@/lib/ligas";

/*
 * Tarjetas de las ligas de un mensaje: actividad, evidencia, cotización, cliente, proyecto,
 * asistencia de una persona en un día, viático, factura y recibo de nómina. Un solo endpoint (`POST chat/ligas`) las
 * arma con los permisos de quien las ve; sin acceso queda compacta con el título genérico.
 *
 * Las peticiones de todas las tarjetas que se pintan a la vez (una página de mensajes) se juntan en
 * una sola llamada, y cada liga se pide una vez por sesión.
 *
 * Cara de la dirección v2: mosaico del módulo, «Cotización NEX-0010», cliente y concepto, el importe
 * en grande con el chip de estado y «Abrir». Solo trae los botones que la API respalda: abrir el
 * registro (la API no manda «aprobable por ti», así que no hay «Revisar y aprobar» inventado).
 */

/** Tinta y glifo del mosaico de cada tipo de liga (las tintas de módulo de la dirección v2). */
export const MOSAICO_TIPO: Record<TipoLiga, { tinta: TintaModulo; glifo: ShellIconName }> = {
  actividad: { tinta: "actividades", glifo: "task" },
  evidencia: { tinta: "actividades", glifo: "camera" },
  cotizacion: { tinta: "cotizaciones", glifo: "quote" },
  cliente: { tinta: "clientes", glifo: "users" },
  proyecto: { tinta: "proyectos", glifo: "folder" },
  asistencia: { tinta: "asistencia", glifo: "clock" },
  viatico: { tinta: "viaticos", glifo: "wallet" },
  factura: { tinta: "contable", glifo: "receipt" },
  recibo: { tinta: "nomina", glifo: "receipt" },
};

const resueltas = new Map<string, TarjetaLiga>();
const enVuelo = new Map<string, Promise<TarjetaLiga>>();
let cola: Array<{ clave: string; ref: RefLiga; token: string; listo: (t: TarjetaLiga) => void }> = [];
let temporizador: ReturnType<typeof setTimeout> | null = null;

/** Solo para pruebas: vacía la caché entre casos. */
export function limpiarCacheTarjetas() {
  resueltas.clear();
  enVuelo.clear();
  cola = [];
  if (temporizador) clearTimeout(temporizador);
  temporizador = null;
}

function claveDe(ref: string, token: string) {
  return `${token.slice(-16)}|${ref}`;
}

function sinCargar(ref: RefLiga): TarjetaLiga {
  return {
    ref: ref.ref,
    tipo: ref.tipo,
    acceso: false,
    folio: ref.folio,
    titulo: ref.folio ? `${ETIQUETA_TIPO[ref.tipo]} ${ref.folio}` : ETIQUETA_TIPO[ref.tipo],
    estado: null,
    detalle: [],
    monto: null,
    href: ref.ref.startsWith("/") ? ref.ref : LISTA_DE_TIPO[ref.tipo],
    motivo: "No se pudo cargar",
  };
}

async function vaciarCola() {
  temporizador = null;
  const tanda = cola;
  cola = [];
  const porToken = new Map<string, typeof tanda>();
  for (const p of tanda) porToken.set(p.token, [...(porToken.get(p.token) ?? []), p]);
  await Promise.all(
    [...porToken.entries()].map(async ([token, pedidos]) => {
      let mapa: Record<string, TarjetaLiga> = {};
      try {
        const data = await apiFetch("chat/ligas", token, {
          method: "POST",
          body: JSON.stringify({ refs: [...new Set(pedidos.map((p) => p.ref.ref))] }),
        });
        if (data && typeof data === "object") mapa = data as Record<string, TarjetaLiga>;
      } catch {
        mapa = {};
      }
      for (const p of pedidos) {
        const t = mapa[p.ref.ref] ?? sinCargar(p.ref);
        // Lo que falló por red se vuelve a pedir la próxima vez; lo demás queda en caché.
        if (mapa[p.ref.ref]) resueltas.set(p.clave, t);
        enVuelo.delete(p.clave);
        p.listo(t);
      }
    }),
  );
}

export function pedirTarjeta(ref: RefLiga, token: string): Promise<TarjetaLiga> {
  const clave = claveDe(ref.ref, token);
  const ya = resueltas.get(clave);
  if (ya) return Promise.resolve(ya);
  const curso = enVuelo.get(clave);
  if (curso) return curso;
  const promesa = new Promise<TarjetaLiga>((listo) => {
    cola.push({ clave, ref, token, listo });
    if (!temporizador) temporizador = setTimeout(() => void vaciarCola(), 25);
  });
  enVuelo.set(clave, promesa);
  return promesa;
}

function formatoMoneda(total: number, moneda: string | null) {
  try {
    return new Intl.NumberFormat("es-MX", { style: "currency", currency: moneda || "MXN" }).format(total);
  } catch {
    return `$${total.toFixed(2)}`;
  }
}

const TONO_CHIP: Record<ReturnType<typeof tonoDeEstado>, string | undefined> = {
  proc: "info",
  val: "warn",
  fin: "ok",
  alta: "bad",
  neu: undefined,
};

function Chip({ texto }: { texto: string }) {
  return (
    <span className="nx-chip" data-tone={TONO_CHIP[tonoDeEstado(texto)]}>
      <i aria-hidden="true" />
      {texto}
    </span>
  );
}

function Mosaico({ tipo }: { tipo: TipoLiga }) {
  const { tinta, glifo } = MOSAICO_TIPO[tipo];
  return <ModuloTile tinta={tinta} glifo={glifo} size={32} />;
}

function Abrir({ href, tipo, nombre, principal }: { href: string; tipo: TipoLiga; nombre: string; principal?: boolean }) {
  return (
    <a
      className={`${styles.btn} ${principal ? styles.btnPri : styles.btnOut}`}
      href={href}
      aria-label={`Abrir ${ETIQUETA_TIPO[tipo].toLowerCase()} ${nombre}`}
    >
      Abrir
    </a>
  );
}

export function LigaCard({ liga, token }: { liga: RefLiga; token: string }) {
  const clave = claveDe(liga.ref, token);
  const [datos, setDatos] = useState<TarjetaLiga | null>(() => resueltas.get(clave) ?? null);

  useEffect(() => {
    let vivo = true;
    const ya = resueltas.get(clave);
    if (ya) {
      setDatos(ya);
      return;
    }
    void pedirTarjeta(liga, token).then((d) => {
      if (vivo) setDatos(d);
    });
    return () => {
      vivo = false;
    };
    // `clave` resume la ruta y el token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave]);

  const tipo = datos?.tipo ?? liga.tipo;
  const nombre = datos?.folio || datos?.titulo || liga.folio || "";
  const encabezado = `${ETIQUETA_TIPO[tipo]}${(datos?.folio ?? liga.folio) ? ` ${folioCorto(datos?.folio ?? liga.folio)}` : ""}`;

  if (!datos) {
    return (
      <div className={styles.ecard} role="group" aria-busy="true" aria-label={`${ETIQUETA_TIPO[tipo]} ${liga.folio ?? ""}`.trim()}>
        <div className={styles.ecardTop}>
          <Mosaico tipo={tipo} />
          <div className={styles.ecardTitulo}>
            <span className={styles.ecardKind} title={encabezado}>{encabezado}</span>
            <span className={styles.ecardSub}>Cargando…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!datos.acceso) {
    return (
      <div className={`${styles.ecard} ${styles.ecardCompacta}`} role="group" aria-label={datos.titulo}>
        <div className={styles.ecardTop}>
          <Mosaico tipo={tipo} />
          <div className={styles.ecardTitulo}>
            <span className={styles.ecardKind} title={encabezado}>{encabezado}</span>
            {datos.motivo ? <span className={styles.ecardSub}>{datos.motivo}</span> : null}
          </div>
          <Abrir href={datos.href} tipo={tipo} nombre={nombre} />
        </div>
      </div>
    );
  }

  const sub = [datos.titulo, ...datos.detalle].filter(Boolean).join(" · ");
  const partes = [datos.titulo, ...datos.detalle].filter(Boolean);
  return (
    <div className={styles.ecard} role="group" aria-label={`${ETIQUETA_TIPO[tipo]} ${nombre}`}>
      <div className={styles.ecardTop}>
        <Mosaico tipo={tipo} />
        <div className={styles.ecardTitulo}>
          <span className={styles.ecardKind} title={encabezado}>{encabezado}</span>
          <span className={styles.ecardSub} title={sub}>
            {partes.map((p) => (
              <span key={p}>{p}</span>
            ))}
          </span>
        </div>
      </div>
      {datos.monto || datos.montoOculto || datos.estado ? (
        <div className={styles.ecardMonto}>
          {datos.monto ? (
            <b className={styles.ecardNum}>
              {formatoMoneda(datos.monto.total, datos.monto.moneda)}
              <small className={styles.ecardMoneda}>{datos.monto.moneda}</small>
            </b>
          ) : datos.montoOculto ? (
            <b className={styles.ecardNum}>Confidencial</b>
          ) : (
            <span />
          )}
          {datos.estado ? <Chip texto={datos.estado} /> : null}
        </div>
      ) : null}
      <div className={styles.ecardAcciones}>
        <Abrir href={datos.href} tipo={tipo} nombre={nombre} />
      </div>
    </div>
  );
}

/** Tarjetas de las ligas que trae el cuerpo del mensaje (hasta tres). */
export default function EntityCards({ body, token }: { body: string; token: string }) {
  const ligas = useMemo(() => refsDelMensaje(body), [body]);
  if (!ligas.length || !token) return null;
  return (
    <div className={styles.ecards}>
      {ligas.map((l) => (
        <LigaCard key={l.ref} liga={l} token={token} />
      ))}
    </div>
  );
}
