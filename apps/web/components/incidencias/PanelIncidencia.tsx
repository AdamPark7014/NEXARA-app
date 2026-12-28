"use client";

import { PersonaTocable } from "@/components/persona/PersonaTocable";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Avatar, Badge, Button, LinkButton, SkeletonRows } from "@/components/base";
import { Ico } from "@/components/cotizaciones/iconos";
import { toast } from "@/components/Toast";
import PedirTexto, { type PedirTextoEstado } from "@/components/ui/PedirTexto";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import { resolveAssetUrl } from "@/lib/evidence-display";
import {
  abrirIncidencia,
  cuandoFue,
  decidirIncidencia,
  enLista,
  escribirVersion,
  momento,
  nombreCorto,
  pedirVersion,
  pesos,
  primerNombre,
  reabrirIncidencia,
  responderDescuento,
  type Fuente,
  type IncidenciaDetalle,
  type Medida,
} from "@/lib/incidencias-rh";
import { contar } from "@/lib/plural";
import FormIncidencia from "./FormIncidencia";
import QueProcede from "./QueProcede";
import { EscribirVersion, Version } from "./SuVersion";
import s from "./incidencias.module.css";

const HECHO: Record<Medida, string> = {
  SOLO_REGISTRO: "Queda en su expediente.",
  LLAMADA_ATENCION: "La hoja quedó lista en «Medidas» para que la firme de enterado.",
  DESCUENTO: "Dirección ya tiene el descuento por aprobar.",
  JUSTIFICADA: "Quedó justificada también en Asistencia.",
  SIN_EFECTO: "Quedó sin efecto.",
};
const DECIDIDO: Record<Medida, string> = {
  SOLO_REGISTRO: "Solo queda registrada.",
  LLAMADA_ATENCION: "Llamada de atención por escrito.",
  DESCUENTO: "Descuento.",
  JUSTIFICADA: "Falta justificada.",
  SIN_EFECTO: "Sin efecto.",
};
const HOJA: Record<string, string> = {
  BORRADOR: "La hoja está lista; falta entregársela.",
  NOTIFICADA: "Ya se le entregó; falta su firma.",
  FIRMADA: "Ya la firmó de enterado.",
  CERRADA: "Firmada y cerrada.",
  ANULADA: "La hoja se anuló.",
};

/**
 * Una incidencia de cerca: qué quedó registrado, cuántas lleva, su versión y qué procede. La misma ficha sirve a quien
 * decide, a la persona y a su jefe; los botones salen de `puede`, lo que el servidor de verdad le deja hacer.
 */
export default function PanelIncidencia({
  token,
  id,
  fuente,
  version = "",
  onCambio,
}: {
  token: string;
  id: number;
  fuente: Fuente;
  /** Cambia cuando cambia su renglón en la lista. */
  version?: string;
  onCambio?: () => void;
}) {
  const { user } = useUser();
  const [d, setD] = useState<IncidenciaDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [editar, setEditar] = useState(false);
  const [pedir, setPedir] = useState<PedirTextoEstado | null>(null);
  const alCambiar = useRef(onCambio);
  alCambiar.current = onCambio;

  const cargar = useCallback(
    async (sigue: () => boolean = () => true) => {
      setError(null);
      try {
        const r = await abrirIncidencia(token, id, fuente);
        if (sigue()) setD(r);
      } catch (e) {
        if (sigue()) setError(formatApiError(e, "No se pudo abrir la incidencia."));
      }
    },
    [token, id, fuente],
  );
  useEffect(() => {
    let vivo = true;
    void cargar(() => vivo);
    return () => {
      vivo = false;
    };
  }, [cargar, version]);

  const llego = (r: IncidenciaDetalle) => {
    setD(r);
    alCambiar.current?.();
  };
  const reabrir = async () => {
    if (ocupado) return;
    setOcupado(true);
    try {
      llego(await reabrirIncidencia(token, id));
      toast.success("Está abierta de nuevo: lo decidido ya no cuenta.");
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo abrir de nuevo."));
    } finally {
      setOcupado(false);
    }
  };
  const autorizar = async () => {
    if (ocupado) return;
    setOcupado(true);
    try {
      llego(await responderDescuento(token, id, "autorizar"));
      toast.success({ message: "Ya está en su nómina.", onUndo: () => void reabrir() });
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo aprobar."));
    } finally {
      setOcupado(false);
    }
  };

  if (!d) {
    return (
      <div className={s.panel} aria-busy={!error}>
        {error ? (
          <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
            {error}
          </Alert>
        ) : (
          <SkeletonRows rows={7} label="Abriendo la incidencia" />
        )}
      </div>
    );
  }

  const mia = Number(user?.id) === d.persona.id;
  const nombre = primerNombre(d.persona.nombre);
  const abierta = d.situacion.clave === "POR_DECIDIR";
  const sinVersion = d.version.pedidaAt
    ? abierta
      ? "Aún no responde"
      : "No respondió"
    : abierta
      ? mia
        ? "Aún no la escribes"
        : "No se le ha pedido"
      : "No la escribió";
  const conDecision = d.decision && !d.puede.decidir;
  const monto = d.decision?.montoPropuesto ?? d.monto;
  const espera = d.puede.autorizar;
  /** Lo que Recursos Humanos capturó con monto (un préstamo) no es un castigo: solo falta que entre a la nómina. */
  const capturado = d.decision?.clave !== "DESCUENTO";
  return (
    <div className={s.panel}>
      <header className={s.cabeza}>
        <PersonaTocable foto="sola" id={d.persona.id} nombre={d.persona.nombre} avatarUrl={d.persona.avatarUrl}><Avatar name={d.persona.nombre} url={d.persona.avatarUrl} size={52} /></PersonaTocable>
        <span className={s.texto}>
          <span className={s.rotulo}>Incidencia · {cuandoFue(d.fecha)}</span>
          <h2 className={s.titulo}>{d.titulo}</h2>
          <span>
            {[
              mia ? null : d.persona.nombre,
              mia ? null : d.persona.puesto,
              mia ? d.levanto.replace(/^la/, "La") : d.persona.jefe ? `con ${nombreCorto(d.persona.jefe)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </span>
        <Badge tone={d.situacion.tono} dot>
          {d.situacion.texto}
        </Badge>
      </header>

      {d.notaAnterior && abierta ? <Alert tone="info">{d.notaAnterior}</Alert> : null}

      {d.hechos.length ? (
        <section className={s.caja} aria-label="Qué pasó, según los registros">
          <h3 className={s.rotulo}>Qué pasó, según los registros</h3>
          <ol className={s.hechos}>
            {d.hechos.map((h, i) => {
              const repite = d.hechos[i - 1]?.dia === h.dia;
              return (
                <li key={i}>
                  <time dateTime={h.at ?? h.dia}>{!repite ? cuandoFue(h.dia) : h.at ? momento(h.at).split(" ").pop() : ""}</time>
                  <i aria-hidden />
                  <span>
                    <b>{h.titulo}</b> {h.texto}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      ) : null}

      <dl className={s.datos}>
        <Dato rotulo="En 90 días" valor={contar(d.en90Dias, "incidencia")} />
        <Dato rotulo="Del mismo tipo" valor={String(d.delMismoTipo)} />
        <Dato rotulo={mia ? "Tu versión" : "Su versión"} valor={d.version.texto ? (mia ? "Ya la mandaste" : "Ya la escribió") : sinVersion} />
      </dl>

      {d.puede.escribirVersion ? (
        <EscribirVersion
          key={d.version.at ?? "nueva"}
          d={d}
          onMandar={async (texto) => {
            llego(await escribirVersion(token, id, texto));
            toast.success("Tu versión ya quedó con tu incidencia.");
          }}
        />
      ) : (
        <Version d={d} mia={mia} />
      )}

      {conDecision && d.decision ? (
        <section className={s.caja} aria-label="Qué se decidió">
          <h3 className={s.rotulo}>Qué se decidió</h3>
          <p>
            <b>{DECIDIDO[d.decision.clave]}</b>
            {monto != null && d.decision.clave !== "SIN_EFECTO"
              ? ` ${pesos(monto)}.`
              : d.decision.causa === "DIA_NO_TRABAJADO" && !d.decision.direccion?.por
                ? " El día que no trabajó."
                : ""}
            {d.decision.nota ? ` ${d.decision.nota}` : ""}
          </p>
          <p>
            {d.decision.por
              ? `${nombreCorto(d.decision.por)}${d.decision.at ? `, ${momento(d.decision.at).toLowerCase()}` : ""}.`
              : "Quedó así al llegar; nadie tuvo que decidirla."}
            {d.decision.direccion?.por
              ? ` Lo aprobó ${nombreCorto(d.decision.direccion.por)}.`
              : d.situacion.clave === "CON_DIRECCION"
                ? capturado
                  ? " Falta que Dirección lo pase a la nómina."
                  : " Falta que Dirección lo apruebe."
                : ""}
          </p>
          {d.medida ? (
            <p>
              {HOJA[d.medida.estado] ?? ""} {fuente === "rh" ? <Link href="/erp/hr/medidas">Ver en Medidas</Link> : null}
            </p>
          ) : null}
        </section>
      ) : null}
      {d.cargo && fuente === "rh" ? (
        <p className={s.ayuda}>
          Tiene un cargo por pérdida. <Link href="/erp/hr/cargos-perdida">Seguirlo en Cargos por pérdida</Link>
        </p>
      ) : null}
      {d.justificanteUrl ? (
        <p className={s.ayuda}>
          <a href={resolveAssetUrl(d.justificanteUrl)} target="_blank" rel="noreferrer">
            Ver el justificante
          </a>
        </p>
      ) : null}

      {d.puede.decidir ? (
        <QueProcede
          key={`${d.id}-${d.decision?.clave ?? ""}`}
          d={d}
          onDecidir={async (que) => {
            const r = await decidirIncidencia(token, id, que);
            llego(r);
            const listo = que.medida === "DESCUENTO" && r.autoriza ? "El descuento ya está en su nómina." : HECHO[que.medida];
            toast.success(r.puede.reabrir ? { message: listo, onUndo: () => void reabrir() } : listo);
          }}
          onPedirVersion={async () => {
            llego(await pedirVersion(token, id));
            toast.success(`${nombre} ya tiene el aviso para escribir su versión.`);
          }}
        />
      ) : null}

      {mia ? null : (
        <p className={s.nota}>
          <Ico nombre="eye" size={16} />
          <span>
            {abierta ? `${nombre} ve esta incidencia en su cuenta y puede escribir su versión antes de que se decida. ` : ""}
            La ven {enLista(d.laVen.map((n) => (n === "tú" || n === "Dirección" ? n : primerNombre(n))))}.
          </span>
        </p>
      )}

      {espera || d.puede.reabrir || d.puede.editar ? (
        <footer className={s.pie}>
          {d.puede.editar ? (
            <Button disabled={ocupado} onClick={() => setEditar(true)}>
              Corregir datos
            </Button>
          ) : null}
          {d.puede.reabrir ? (
            <Button disabled={ocupado} onClick={() => void reabrir()}>
              Abrir de nuevo
            </Button>
          ) : null}
          {espera ? (
            <>
              <Button
                disabled={ocupado}
                onClick={() =>
                  setPedir({
                    titulo: capturado ? "No pasarlo a la nómina" : "Rechazar el descuento",
                    etiqueta: "Por qué no",
                    descripcion: "Vuelve a quedar por decidir, con tu motivo a la vista.",
                    confirmar: "Rechazar",
                    minimo: 3,
                    fn: async (motivo) => {
                      llego(await responderDescuento(token, id, "rechazar", motivo));
                      toast.success("No se descuenta. Quedó otra vez por decidir.");
                    },
                  })
                }
              >
                Rechazar
              </Button>
              <Button data-principal="" variant="primary" loading={ocupado} iconStart={<Ico nombre="check" size={17} />} onClick={() => void autorizar()}>
                {capturado ? "Pasar a la nómina" : "Aprobar descuento"}
              </Button>
            </>
          ) : null}
        </footer>
      ) : null}
      {editar ? (
        <FormIncidencia
          incidencia={d}
          onCerrar={() => setEditar(false)}
          onListo={() => {
            setEditar(false);
            void cargar();
            alCambiar.current?.();
          }}
        />
      ) : null}
      <PedirTexto estado={pedir} onCerrar={() => setPedir(null)} />
    </div>
  );
}

function Dato({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className={s.dato}>
      <dt>{rotulo}</dt>
      <dd>{valor}</dd>
    </div>
  );
}
