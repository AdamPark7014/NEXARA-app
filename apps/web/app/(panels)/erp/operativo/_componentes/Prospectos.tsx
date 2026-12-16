"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Avatar, Badge, Button, Field, Input } from "@/components/base";
import Cajon from "@/components/ui/Cajon";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { formatApiError } from "@/lib/erp-api";
import {
  diaCorto,
  mandarProspecto,
  quienEs,
  razonEnPalabras,
  tituloSugerido,
  type ClienteReconocido,
  type ProspectoFila,
  type PuedesMandar,
} from "@/lib/operativo-api";
import s from "../operativo.module.css";

export type Envio = { prospecto: ProspectoFila; cliente: ClienteReconocido };

/** Quién hace el envío: Operativo usa su ruta; Ventas pasa la suya. */
export type EnviarProspecto = typeof mandarProspecto;

/**
 * Prospectos que siguen esperando. A quien ya es cliente se le manda directo a un proyecto o a un ticket de
 * servicio (punto 5.4); a quien no conocemos se le deja como cliente nuevo, sin atajos.
 */
export default function ListaProspectos({ filas, puedes, onMandado }: { filas: ProspectoFila[]; puedes: PuedesMandar; onMandado: () => void }) {
  const [envio, setEnvio] = useState<Envio | null>(null);

  return (
    <>
      <ul className={s.lista}>
        {filas.map((p) => (
          <li key={p.id} className={s.prospecto}>
            <Avatar name={p.nombre || p.empresa || "?"} size={40} />
            <div className={s.prospectoTexto}>
              <span className={s.prospectoCabeza}>
                <span className={s.titulo}>{quienEs(p)}</span>
                {p.yaEsCliente.length ? (
                  <Badge tone="success" size="sm">
                    Ya es cliente
                  </Badge>
                ) : (
                  <Badge tone="neutral" size="sm">
                    Cliente nuevo
                  </Badge>
                )}
              </span>
              <span className={s.secundario}>{[p.correo, p.telefono, diaCorto(p.creado)].filter(Boolean).join(" · ")}</span>
              {p.mensaje ? <p className={s.prospectoMensaje}>{p.mensaje}</p> : null}
              {p.tomadoPor ? <span className={s.secundario}>Lo lleva {p.tomadoPor.nombre}</span> : null}
              {p.yaEsCliente.length ? (
                <div className={s.prospectoAcciones}>
                  {p.yaEsCliente.map((c) =>
                    puedes[c.vertiente] ? (
                      <span key={`${c.vertiente}-${c.id}`} className={s.prospectoAccion}>
                        <Button variant="primary" onClick={() => setEnvio({ prospecto: p, cliente: c })}>
                          Mandar a {c.vertiente} de {c.nombre}
                        </Button>
                        <span className={s.secundario}>Lo reconocimos por: {razonEnPalabras(c.por)}</span>
                      </span>
                    ) : (
                      <span key={`${c.vertiente}-${c.id}`} className={s.secundario}>
                        Pide a tu jefe mandarlo a {c.vertiente} de {c.nombre}.
                      </span>
                    ),
                  )}
                </div>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      {envio ? (
        <MandarProspecto
          envio={envio}
          onCerrar={() => setEnvio(null)}
          onMandado={() => {
            setEnvio(null);
            onMandado();
          }}
        />
      ) : null}
    </>
  );
}

export function MandarProspecto({
  envio,
  onCerrar,
  onMandado,
  enviar = mandarProspecto,
}: {
  envio: Envio;
  onCerrar: () => void;
  onMandado: () => void;
  enviar?: EnviarProspecto;
}) {
  const { token } = useUser();
  const router = useRouter();
  const { prospecto, cliente } = envio;
  const aProyecto = cliente.vertiente === "proyecto";
  const [titulo, setTitulo] = useState(() => tituloSugerido(prospecto.mensaje));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const falta = titulo.trim() ? null : aProyecto ? "escribe el nombre del proyecto" : "escribe qué pide";

  const mandar = async () => {
    if (!token || falta || guardando) return;
    setGuardando(true);
    setError(null);
    try {
      const r = await enviar(token, prospecto.id, { destino: cliente.vertiente, clienteId: cliente.id, titulo: titulo.trim() });
      toast.success(aProyecto ? `Proyecto abierto para ${cliente.nombre}.` : `Ticket ${r.folio ? `${r.folio} ` : ""}levantado para ${cliente.nombre}.`);
      onMandado();
      router.push(r.ruta);
    } catch (e) {
      setError(formatApiError(e, "No se pudo mandar el prospecto"));
      setGuardando(false);
    }
  };

  return (
    <Cajon
      titulo={aProyecto ? `Proyecto para ${cliente.nombre}` : `Ticket de servicio para ${cliente.nombre}`}
      subtitulo={`${quienEs(prospecto)} ya es cliente: no hace falta tratarlo como prospecto nuevo`}
      onCerrar={onCerrar}
      pie={
        <>
          {falta ? <span className={s.pista}>Falta: {falta}</span> : <span className={s.pista} />}
          <Button onClick={onCerrar}>Cancelar</Button>
          <Button variant="primary" loading={guardando} disabled={Boolean(falta) || guardando} onClick={() => void mandar()}>
            {aProyecto ? "Abrir proyecto" : "Levantar ticket"}
          </Button>
        </>
      }
    >
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      <Field
        label={aProyecto ? "Nombre del proyecto" : "Qué pide"}
        required
        hint={aProyecto ? "Queda planeado y a tu nombre; lo completas en su ficha." : "Queda abierto en los tickets de este cliente."}
      >
        <Input autoFocus value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} />
      </Field>
      <dl className={s.datos}>
        <div className={s.dato} data-ancho>
          <dt>Lo que escribió</dt>
          <dd>{prospecto.mensaje || "No dejó mensaje."}</dd>
        </div>
        <div className={s.dato}>
          <dt>Correo</dt>
          <dd>{prospecto.correo || "Sin correo"}</dd>
        </div>
        <div className={s.dato}>
          <dt>Teléfono</dt>
          <dd>{prospecto.telefono || "Sin teléfono"}</dd>
        </div>
      </dl>
    </Cajon>
  );
}
