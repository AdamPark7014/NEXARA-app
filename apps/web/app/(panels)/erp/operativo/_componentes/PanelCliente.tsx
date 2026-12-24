"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import { Alert, Badge, Button, LinkButton, SkeletonRows, type Tone } from "@/components/base";
import { toast } from "@/components/Toast";
import { formatApiError } from "@/lib/erp-api";
import {
  archivarClienteFinal,
  desdeCuando,
  diaCorto,
  iniciales,
  obtenerClienteFinal,
  pesos,
  textoEntrega,
  type ClienteFinalFicha,
} from "@/lib/operativo-api";
import FormCliente from "./FormCliente";
import NuevaActividad from "./NuevaActividad";
import s from "./clientes.module.css";

const COTIZACION: Record<string, { label: string; tono: Tone; cuando: string }> = {
  DRAFT: { label: "Borrador", tono: "warning", cuando: "del" },
  SENT: { label: "Enviada", tono: "info", cuando: "enviada el" },
  APPROVED: { label: "Ganada", tono: "success", cuando: "enviada el" },
  REJECTED: { label: "Perdida", tono: "neutral", cuando: "enviada el" },
  EXPIRED: { label: "Vencida", tono: "neutral", cuando: "enviada el" },
};
const TIPO_DOCUMENTO: Record<string, string> = { CARTA: "Carta", OFICIO: "Oficio", INFORME: "Informe", CONSTANCIA: "Constancia", CONTRATO: "Contrato" };

/** Un cliente final con todo lo suyo: contacto, ventas, cotizaciones y documentos. Va al lado de la lista o en su pantalla. */
export default function PanelCliente({
  token,
  id,
  version = "",
  conNombre = true,
  onDatos,
  onCambio,
}: {
  token: string;
  id: number;
  /** Cambia cuando cambia su renglón. */
  version?: string;
  /** En su propia pantalla el nombre ya va de título. */
  conNombre?: boolean;
  /** Cada vez que llegan sus datos. */
  onDatos?: (c: ClienteFinalFicha) => void;
  onCambio?: () => void;
}) {
  const [c, setC] = useState<ClienteFinalFicha | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [abierto, setAbierto] = useState<"editar" | "venta" | null>(null);

  const alLlegar = useRef(onDatos);
  alLlegar.current = onDatos;

  const cargar = useCallback(
    async (sigue: () => boolean = () => true) => {
      setError(null);
      try {
        const f = await obtenerClienteFinal(token, id);
        if (!sigue()) return;
        setC(f);
        alLlegar.current?.(f);
      } catch (e) {
        if (sigue()) setError(formatApiError(e, "No se pudo abrir el cliente."));
      }
    },
    [token, id],
  );
  useEffect(() => {
    let vivo = true;
    void cargar(() => vivo);
    return () => {
      vivo = false;
    };
  }, [cargar, version]);

  const cambio = () => {
    onCambio?.();
    return cargar();
  };
  const archivar = async (guardar: boolean) => {
    if (ocupado) return;
    setOcupado(true);
    try {
      await archivarClienteFinal(token, id, guardar);
      toast.success(
        guardar
          ? { message: `${c?.nombre ?? "El cliente"} quedó archivado. Sus ventas, cotizaciones y documentos se conservan.`, onUndo: () => void archivar(false) }
          : `${c?.nombre ?? "El cliente"} está vigente otra vez.`,
      );
      await cambio();
    } catch (e) {
      toast.error(formatApiError(e, guardar ? "No se pudo archivar." : "No se pudo reactivar."));
    } finally {
      setOcupado(false);
    }
  };

  if (!c) {
    return (
      <div className={s.panel} aria-busy={!error}>
        {error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : (
          <SkeletonRows rows={7} label="Abriendo el cliente" />
        )}
      </div>
    );
  }

  const ventas = c.actividades.filter((a) => a.cuenta !== false).length;
  return (
    <div className={s.panel}>
      {conNombre ? (
        <header className={s.cabeza}>
          <span className={s.siglas} data-grande="" aria-hidden>
            {iniciales(c.nombre)}
          </span>
          <span className={s.texto}>
            <h2 className={s.nombre}>{c.nombre}</h2>
            <span>Cliente final · {desdeCuando(c.createdAt)}</span>
          </span>
          {c.archivadoAt ? <Badge tone="neutral">Archivado</Badge> : null}
        </header>
      ) : c.archivadoAt ? (
        <Alert tone="neutral">Está archivado desde el {diaCorto(c.archivadoAt)}. Reactívalo para venderle otra vez.</Alert>
      ) : null}

      <dl className={s.datos}>
        <Dato rotulo="Contacto" valor={c.contacto} />
        <Dato rotulo="Teléfono" valor={c.telefono} href={c.telefono ? `tel:${c.telefono.replace(/[^\d+]/g, "")}` : undefined} />
        <Dato rotulo="Correo" largo valor={c.correo} href={c.correo ? `mailto:${c.correo}` : undefined} />
        <Dato rotulo="RFC" valor={c.rfc} />
        {c.notas ? <Dato rotulo="Notas" valor={c.notas} ancho /> : null}
      </dl>

      <Seccion titulo="Ventas" cuantas={ventas} vacio="Todavía no hay ventas.">
        {c.actividades.map((a) => {
          const entrega = a.abierta ? textoEntrega(a.fechaEntregaEsperada) : null;
          return (
            <Renglon
              key={a.id}
              href={`/erp/actividades/${a.id}`}
              titulo={a.titulo}
              sub={
                a.abierta
                  ? [entrega?.texto ?? "Sin fecha", a.responsable?.nombre].filter(Boolean).join(" · ")
                  : a.fechaFinalizacion && a.cuenta !== false
                    ? `Entregada el ${diaCorto(a.fechaFinalizacion)}`
                    : (a.anNumber ?? "")
              }
              estado={a.estatus}
              tono={!a.abierta ? (a.estatus === "Finalizada" ? "success" : "neutral") : entrega?.vencida ? "danger" : "info"}
            />
          );
        })}
      </Seccion>

      <Seccion titulo="Cotizaciones" cuantas={c.cotizaciones.length} vacio="Aquí aparecen las que mandes a este cliente con «Mandar a… › Cliente final».">
        {c.cotizaciones.map((q) => {
          const e = COTIZACION[q.status];
          const dia = q.sentAt ?? q.issueDate;
          return (
            <Renglon
              key={q.id}
              href={`/erp/cotizaciones/${q.id}`}
              titulo={[q.quoteNumber, q.projectName].filter(Boolean).join(" · ")}
              sub={[pesos(q.total), dia ? `${q.sentAt ? (e?.cuando ?? "del") : "del"} ${diaCorto(dia)}` : null].filter(Boolean).join(" · ")}
              estado={e?.label ?? q.status}
              tono={e?.tono ?? "neutral"}
            />
          );
        })}
      </Seccion>

      <Seccion
        titulo="Documentos"
        cuantas={c.documentos.length}
        vacio="Una carta, un oficio o una garantía para este cliente."
        accion={
          <Link className={s.agregar} href={`/erp/documentos/nuevo?cliente=${c.id}`}>
            Nuevo documento
          </Link>
        }
      >
        {c.documentos.map((d) => (
          <Renglon
            key={d.id}
            href={`/erp/documentos/${d.id}`}
            titulo={`${d.folio} · ${d.titulo}`}
            sub={`${TIPO_DOCUMENTO[d.tipo] ?? "Documento"} del ${diaCorto(d.emitidoAt ?? d.createdAt)}`}
            estado={d.estado === "EMITIDO" ? "Emitido" : "Borrador"}
            tono={d.estado === "EMITIDO" ? "success" : "warning"}
          />
        ))}
      </Seccion>

      <footer className={s.pie}>
        {c.archivadoAt ? null : (
          <Button variant="ghost" disabled={ocupado} onClick={() => void archivar(true)}>
            Archivar
          </Button>
        )}
        <span className={s.botones}>
          <Button onClick={() => setAbierto("editar")}>Editar datos</Button>
          {c.archivadoAt ? (
            <Button variant="primary" loading={ocupado} onClick={() => void archivar(false)}>
              Reactivar
            </Button>
          ) : (
            <Button variant="primary" iconStart={<AddRoundedIcon aria-hidden />} onClick={() => setAbierto("venta")}>
              Nueva venta
            </Button>
          )}
        </span>
      </footer>

      {abierto === "editar" ? (
        <FormCliente
          cliente={c}
          onCerrar={() => setAbierto(null)}
          onListo={() => {
            setAbierto(null);
            void cambio();
          }}
        />
      ) : abierto === "venta" ? (
        <NuevaActividad
          tipo="comercial"
          cliente={{ id: c.id, nombre: c.nombre }}
          onCerrar={() => setAbierto(null)}
          onCreada={() => {
            setAbierto(null);
            void cambio();
          }}
        />
      ) : null}
    </div>
  );
}

const DE_UN_VISTAZO = 4;

function Seccion({ titulo, cuantas, vacio, accion, children }: { titulo: string; cuantas: number; vacio: string; accion?: ReactNode; children: ReactNode[] }) {
  const [todas, setTodas] = useState(false);
  const visibles = todas ? children : children.slice(0, DE_UN_VISTAZO);
  return (
    <section className={s.seccion} aria-label={titulo}>
      <h3 className={s.rotulo}>
        <span>
          {titulo} · {cuantas}
        </span>
        {accion}
      </h3>
      {children.length ? <ul className={s.renglones}>{visibles}</ul> : <p className={s.vacio}>{vacio}</p>}
      {children.length > visibles.length ? <LinkButton onClick={() => setTodas(true)}>Ver las {children.length}</LinkButton> : null}
    </section>
  );
}

function Renglon({ href, titulo, sub, estado, tono }: { href: string; titulo: string; sub: string; estado: string; tono: Tone }) {
  return (
    <li>
      <Link href={href} className={s.renglon}>
        <span className={s.texto}>
          <b>{titulo}</b>
          <span>{sub}</span>
        </span>
        <Badge tone={tono} dot>
          {estado}
        </Badge>
      </Link>
    </li>
  );
}

function Dato({ rotulo, valor, href, ancho, largo }: { rotulo: string; valor: string | null; href?: string; ancho?: boolean; largo?: boolean }) {
  return (
    <div className={s.dato} data-ancho={ancho ? "" : undefined} data-largo={largo ? "" : undefined}>
      <dt>{rotulo}</dt>
      <dd>{valor ? href ? <a href={href}>{valor}</a> : valor : <span className={s.sin}>Sin dato</span>}</dd>
    </div>
  );
}
