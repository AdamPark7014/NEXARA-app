"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, SkeletonRows } from "@/components/base";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  archivarClienteFinal,
  editarClienteFinal,
  obtenerClienteFinal,
  pesos,
  textoEntrega,
  type ClienteFinalDatos,
  type ClienteFinalFicha,
} from "@/lib/operativo-api";
import { CamposCliente } from "./NuevoClienteFinal";
import s from "../operativo.module.css";

const ESTADO_COT: Record<string, string> = {
  DRAFT: "Borrador",
  SENT: "Enviada",
  APPROVED: "Ganada",
  REJECTED: "Perdida",
  EXPIRED: "Vencida",
};

const aDatos = (c: ClienteFinalFicha): ClienteFinalDatos => ({
  nombre: c.nombre,
  contacto: c.contacto ?? "",
  telefono: c.telefono ?? "",
  correo: c.correo ?? "",
  rfc: c.rfc ?? "",
  notas: c.notas ?? "",
});

/** Ficha del cliente final: sus datos, sus ventas, sus cotizaciones y sus documentos, en un solo lugar. */
export default function FichaClienteFinal({
  id,
  onCerrar,
  onCambio,
  onNuevaVenta,
}: {
  id: number;
  onCerrar: () => void;
  onCambio: () => void;
  onNuevaVenta: () => void;
}) {
  const { token } = useUser();
  const [c, setC] = useState<ClienteFinalFicha | null>(null);
  const [datos, setDatos] = useState<ClienteFinalDatos | null>(null);
  const [editando, setEditando] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      const f = await obtenerClienteFinal(token, id);
      setC(f);
      setDatos(aDatos(f));
    } catch (e) {
      setError(formatApiError(e, "No se pudo abrir el cliente"));
    }
  }, [token, id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const guardar = async () => {
    if (!token || !datos) return;
    setOcupado(true);
    setError(null);
    try {
      await editarClienteFinal(token, id, datos);
      toast.success("Cliente actualizado.");
      setEditando(false);
      onCambio();
      await cargar();
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar"));
    } finally {
      setOcupado(false);
    }
  };

  const archivar = async () => {
    if (!token || !c) return;
    setOcupado(true);
    setError(null);
    try {
      await archivarClienteFinal(token, id, !c.archivadoAt);
      toast.success(c.archivadoAt ? "Cliente reactivado." : "Cliente archivado. Sus ventas y documentos se conservan.");
      onCambio();
      onCerrar();
    } catch (e) {
      setError(formatApiError(e, "No se pudo archivar"));
    } finally {
      setOcupado(false);
    }
  };

  const pie = !c ? undefined : editando ? (
    <>
      <span className={s.pista} />
      <Button
        onClick={() => {
          setEditando(false);
          setDatos(aDatos(c));
        }}
      >
        Cancelar
      </Button>
      <Button variant="primary" loading={ocupado} disabled={ocupado || (datos?.nombre.trim().length ?? 0) < 2} onClick={() => void guardar()}>
        Guardar
      </Button>
    </>
  ) : (
    <>
      <Button variant="danger-ghost" disabled={ocupado} onClick={() => void archivar()}>
        {c.archivadoAt ? "Reactivar" : "Archivar"}
      </Button>
      <span className={s.pista} />
      <Button onClick={() => setEditando(true)}>Editar datos</Button>
      {c.archivadoAt ? null : (
        <Button variant="primary" onClick={onNuevaVenta}>
          Nueva venta
        </Button>
      )}
    </>
  );

  return (
    <Cajon titulo={c?.nombre ?? "Cliente final"} subtitulo={c?.archivadoAt ? "Archivado" : "Cliente final"} onCerrar={onCerrar} pie={pie}>
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      {!c || !datos ? (
        error ? null : <SkeletonRows rows={5} label="Cargando el cliente" />
      ) : editando ? (
        <CamposCliente datos={datos} onCambio={setDatos} autoFocus />
      ) : (
        <>
          <dl className={s.datos}>
            <Dato rotulo="Contacto" valor={c.contacto} />
            <Dato rotulo="Teléfono" valor={c.telefono} href={c.telefono ? `tel:${c.telefono.replace(/[^\d+]/g, "")}` : undefined} />
            <Dato rotulo="Correo" valor={c.correo} href={c.correo ? `mailto:${c.correo}` : undefined} />
            <Dato rotulo="RFC" valor={c.rfc} />
            {c.notas ? <Dato rotulo="Notas" valor={c.notas} ancho /> : null}
          </dl>

          <section className={s.seccion} aria-label="Ventas">
            <h3 className={s.seccionTitulo}>
              Ventas <span className={s.cuenta}>{c.actividades.length}</span>
            </h3>
            {c.actividades.length ? (
              <ul className={s.mini}>
                {c.actividades.map((a) => {
                  const e = a.abierta ? textoEntrega(a.fechaEntregaEsperada) : null;
                  return (
                    <li key={a.id}>
                      <Link href={`/erp/actividades/${a.id}`} className={s.miniFila}>
                        <span className={s.miniTitulo}>{a.titulo}</span>
                        {a.abierta ? (
                          <span className={s.entrega} data-vencida={e?.vencida || undefined}>
                            {e?.texto ?? "Abierta"}
                          </span>
                        ) : (
                          <Badge size="sm" tone={a.estatus === "Finalizada" ? "success" : "neutral"}>
                            {a.estatus}
                          </Badge>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className={s.secundario}>Todavía no hay ventas.</p>
            )}
          </section>

          <section className={s.seccion} aria-label="Cotizaciones">
            <h3 className={s.seccionTitulo}>
              Cotizaciones <span className={s.cuenta}>{c.cotizaciones.length}</span>
            </h3>
            {c.cotizaciones.length ? (
              <ul className={s.mini}>
                {c.cotizaciones.map((q) => (
                  <li key={q.id}>
                    <Link href={`/erp/cotizaciones/${q.id}`} className={s.miniFila}>
                      <span className={s.miniTitulo}>
                        {q.quoteNumber}
                        {q.projectName ? ` · ${q.projectName}` : ""}
                      </span>
                      <span className={s.miniLado}>
                        {pesos(q.total)} · {ESTADO_COT[q.status] ?? q.status}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={s.secundario}>Las cotizaciones que mandes a este cliente desde Cotizaciones aparecen aquí.</p>
            )}
          </section>

          <section className={s.seccion} aria-label="Documentos">
            <h3 className={s.seccionTitulo}>
              Documentos <span className={s.cuenta}>{c.documentos.length}</span>
            </h3>
            {c.documentos.length ? (
              <ul className={s.mini}>
                {c.documentos.map((d) => (
                  <li key={d.id}>
                    <Link href={`/erp/documentos/${d.id}`} className={s.miniFila}>
                      <span className={s.miniTitulo}>
                        {d.folio} · {d.titulo}
                      </span>
                      <span className={s.miniLado}>{d.estado === "EMITIDO" ? "Emitido" : "Borrador"}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={s.secundario}>Sin documentos.</p>
            )}
          </section>
        </>
      )}
    </Cajon>
  );
}

function Dato({ rotulo, valor, href, ancho }: { rotulo: string; valor: string | null; href?: string; ancho?: boolean }) {
  return (
    <div className={s.dato} data-ancho={ancho || undefined}>
      <dt>{rotulo}</dt>
      <dd>{valor ? href ? <a href={href}>{valor}</a> : valor : <span className={s.secundario}>—</span>}</dd>
    </div>
  );
}
