"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, ButtonLink, Field, LinkButton, Segmented, SkeletonRows, Textarea } from "@/components/base";
import { toast } from "@/components/Toast";
import Cajon from "@/components/ui/Cajon";
import {
  PALABRA_POSICION,
  descartarHallazgo,
  diaCorto,
  hallazgosDe,
  leerHallazgos,
  nombreDeRegistro,
  queCambia,
  recuperarHallazgo,
  type HallazgoAbierto,
  type Posicion,
  type ReglaVigilante,
  type ReglaVista,
  type RevisionVigilante,
  type SaludVista,
} from "@/lib/control-api";
import { formatApiError } from "@/lib/erp-api";
import { contar } from "@/lib/plural";
import { TONO_POSICION } from "./tonos";
import s from "./cajones.module.css";

/** Una regla: qué hace, cómo va y a dónde se mueve. Elegir otra posición dice qué cambia; el botón de abajo la mueve. */
export function CajonRegla({
  regla,
  hacia,
  botonRojo,
  onMover,
  onCerrar,
}: {
  regla: ReglaVista;
  /** La posición que ya viene elegida al abrir desde «Activar». */
  hacia?: Posicion;
  botonRojo: boolean;
  onMover: (regla: ReglaVista, a: Posicion) => Promise<void>;
  onCerrar: () => void;
}) {
  const [elegida, setElegida] = useState<Posicion>(hacia && regla.posiciones.includes(hacia) ? hacia : regla.posicion);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cerrojo = useRef(false);
  const cambia = elegida !== regla.posicion;
  const apagadaPorTodas = regla.tipo === "aprendizaje" && botonRojo;

  const mover = async () => {
    if (cerrojo.current) return;
    cerrojo.current = true;
    setGuardando(true);
    setError(null);
    try {
      await onMover(regla, elegida);
      onCerrar();
    } catch (e) {
      setError(formatApiError(e, "No se pudo mover la regla."));
      setGuardando(false);
      cerrojo.current = false;
    }
  };

  return (
    <Cajon
      titulo={regla.titulo}
      subtitulo={[PALABRA_POSICION[regla.posicion], regla.cuando].filter(Boolean).join(" · ")}
      onCerrar={onCerrar}
      pie={
        cambia ? (
          <>
            <Button onClick={() => setElegida(regla.posicion)} disabled={guardando}>
              Dejarla como está
            </Button>
            <Button variant={elegida === "apagado" ? "danger" : "primary"} loading={guardando} onClick={() => void mover()}>
              {elegida === "activo" ? "Activar" : elegida === "apagado" ? "Apagar" : "Poner a aprender"}
            </Button>
          </>
        ) : undefined
      }
    >
      <p className={s.texto}>{regla.descripcion}</p>
      {regla.comoVa ? (
        <div>
          <h3 className={s.rotulo}>Cómo va</h3>
          <p className={s.texto}>{regla.comoVa}</p>
        </div>
      ) : null}
      {regla.ilegible ? <Alert tone="warning">Lo que está guardado no se entiende, así que corre apagada. Elige una posición para arreglarlo.</Alert> : null}
      {regla.posiciones.length ? (
        <div className={s.posicion}>
          <h3 className={s.rotulo}>Posición</h3>
          <Segmented ariaLabel="Posición de la regla" value={elegida} onChange={setElegida} items={regla.posiciones.map((id) => ({ id, label: PALABRA_POSICION[id] }))} />
        </div>
      ) : (
        <Alert tone="info">
          {apagadaPorTodas
            ? "Las reglas nuevas están apagadas. Vuelve a prenderlas, abajo de la lista, para mover esta."
            : "Siempre está activa: es parte de cómo trabaja la empresa."}
        </Alert>
      )}
      {cambia ? (
        <Alert tone={elegida === "apagado" || regla.aviso ? "warning" : "info"} ariaLive="polite">
          <strong>Qué cambia.</strong> {queCambia(regla, elegida)}
          {regla.aviso && elegida === "activo" ? ` ${regla.aviso}` : ""}
        </Alert>
      ) : null}
      {error ? (
        <Alert tone="danger" role="alert">
          {error}
        </Alert>
      ) : null}
      {regla.ruta ? (
        <div>
          <ButtonLink href={regla.ruta}>Ajustar en Reglas de la empresa</ButtonLink>
        </div>
      ) : null}
    </Cajon>
  );
}

/** Una regla rota: qué debe cumplirse y los registros que no la cumplen, para abrirlos o descartar los que no son error. */
export function CajonHallazgo({
  regla,
  revision,
  token,
  onCambio,
  onVerMemoria,
  onCerrar,
}: {
  regla: ReglaVigilante;
  revision: RevisionVigilante;
  token: string | null;
  /** Se descartó o se recuperó uno: hay que volver a contar. */
  onCambio: () => void;
  /** Abre la regla que guarda los hallazgos; sin ella no se puede descartar. */
  onVerMemoria: () => void;
  onCerrar: () => void;
}) {
  const seGuardan = regla.abiertos !== undefined;
  const [abiertos, setAbiertos] = useState<{ total: number; hallazgos: HallazgoAbierto[] } | null>(null);
  const [cargando, setCargando] = useState(seGuardan);
  const [error, setError] = useState<string | null>(null);
  const [descartando, setDescartando] = useState<number | null>(null);
  const vista = hallazgosDe({ ...revision, reglas: [regla] })[0];
  const id = regla.id;

  const cargar = useCallback(async () => {
    if (!seGuardan) return;
    setCargando(true);
    setError(null);
    try {
      setAbiertos(await leerHallazgos(token, id));
    } catch (e) {
      setError(formatApiError(e, "No se pudieron leer los registros."));
    } finally {
      setCargando(false);
    }
  }, [seGuardan, token, id]);
  useEffect(() => void cargar(), [cargar]);

  const recuperar = async (h: HallazgoAbierto) => {
    try {
      await recuperarHallazgo(token, h.id);
      toast.success("Volvió a la lista.");
      void cargar();
      onCambio();
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo recuperar."));
    }
  };
  const descartar = async (h: HallazgoAbierto, nota: string) => {
    await descartarHallazgo(token, h.id, nota);
    toast.success({ message: `${nombreDeRegistro(h.registroId, h.ruta)} ya no cuenta como error.`, onUndo: () => void recuperar(h) });
    setDescartando(null);
    setAbiertos((a) => a && { total: a.total - 1, hallazgos: a.hallazgos.filter((x) => x.id !== h.id) });
    onCambio();
  };

  const guardados = abiertos?.hallazgos;
  const sinPantalla = !guardados && regla.muestra.length > 0 && regla.muestra.every((m) => !m.ruta);
  const total = abiertos?.total ?? regla.rotos;
  const vistos = guardados?.length ?? regla.muestra.length;

  return (
    <Cajon titulo={vista?.titulo ?? regla.debe} subtitulo={vista?.detalle} onCerrar={onCerrar}>
      <div>
        <h3 className={s.rotulo}>Debe cumplirse</h3>
        <p className={s.texto}>{regla.debe}</p>
      </div>
      {error ? (
        <Alert tone="danger" role="alert" action={<Button size="sm" onClick={() => void cargar()}>Reintentar</Button>}>
          {error}
        </Alert>
      ) : cargando && !abiertos ? (
        <SkeletonRows rows={4} label="Cargando los registros" />
      ) : guardados && guardados.length === 0 ? (
        <Alert tone="success">Ya no queda ninguno.</Alert>
      ) : (
        <div>
          <h3 className={s.rotulo}>Los registros</h3>
          <ul className={s.registros}>
            {guardados
              ? guardados.map((h) => (
                  <li key={h.id}>
                    <div className={s.registro}>
                      <Registro id={h.registroId} ruta={h.ruta} detalle={`desde ${diaCorto(h.primeraVezAt)}`} />
                      {descartando === h.id ? null : (
                        <Button size="sm" onClick={() => setDescartando(h.id)} aria-label={`Descartar ${nombreDeRegistro(h.registroId, h.ruta)}`}>
                          Descartar
                        </Button>
                      )}
                    </div>
                    {descartando === h.id ? <Descartar onDescartar={(nota) => descartar(h, nota)} onCancelar={() => setDescartando(null)} /> : null}
                  </li>
                ))
              : regla.muestra.map((m) => (
                  <li key={m.id}>
                    <div className={s.registro}>
                      <Registro id={m.id} ruta={m.ruta} />
                    </div>
                  </li>
                ))}
          </ul>
          {total > vistos || regla.hayMas ? <p className={s.nota}>Se ven {vistos} de {regla.hayMas && !guardados ? `más de ${regla.rotos}` : total}. Al corregir estos aparecen los siguientes.</p> : null}
          {sinPantalla ? <p className={s.nota}>Estos registros todavía no tienen una pantalla propia que abrir.</p> : null}
        </div>
      )}
      {!seGuardan ? (
        <p className={s.nota}>
          Para descartar los que no son un error hace falta guardarlos.{" "}
          <LinkButton onClick={onVerMemoria}>Ver «Memoria del vigilante»</LinkButton>
        </p>
      ) : null}
    </Cajon>
  );
}

function Registro({ id, ruta, detalle }: { id: number; ruta: string | null; detalle?: string }) {
  const nombre = nombreDeRegistro(id, ruta);
  return (
    <span className={s.nombre}>
      {ruta ? <Link href={ruta}>{nombre}</Link> : nombre}
      {detalle ? <small>{detalle}</small> : null}
    </span>
  );
}

function Descartar({ onDescartar, onCancelar }: { onDescartar: (nota: string) => Promise<void>; onCancelar: () => void }) {
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const cerrojo = useRef(false);
  const guardar = async () => {
    if (cerrojo.current) return;
    if (!nota.trim()) return setError("Escribe por qué no es un error.");
    cerrojo.current = true;
    setGuardando(true);
    try {
      await onDescartar(nota.trim());
    } catch (e) {
      setError(formatApiError(e, "No se pudo descartar."));
      setGuardando(false);
      cerrojo.current = false;
    }
  };
  return (
    <form
      className={s.descartar}
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <Field label="¿Por qué no es un error?" error={error ?? undefined}>
        <Textarea rows={2} maxLength={300} autoFocus value={nota} onChange={(e) => (setNota(e.target.value), setError(null))} />
      </Field>
      <div className={s.botones}>
        <Button size="sm" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </Button>
        <Button size="sm" variant="primary" type="submit" loading={guardando}>
          Descartar
        </Button>
      </div>
    </form>
  );
}

const TONO_SALUD = { ok: "success", aviso: "warning", rojo: "danger" } as const;

export function CajonSalud({ filas, onCerrar }: { filas: SaludVista[]; onCerrar: () => void }) {
  const mal = filas.filter((f) => f.estado !== "ok").length;
  return (
    <Cajon titulo="Salud de la plataforma" subtitulo={mal ? `${contar(mal, "cosa")} por revisar de ${filas.length}` : "Todo en orden"} onCerrar={onCerrar}>
      <ul className={s.registros}>
        {filas.map((f) => (
          <li key={f.id}>
            <div className={s.registro}>
              <span className={s.nombre}>
                {f.titulo}
                {f.detalle ? <small>{f.detalle}</small> : null}
              </span>
              <Badge tone={TONO_SALUD[f.estado]} dot>
                {f.palabra}
              </Badge>
            </div>
          </li>
        ))}
      </ul>
    </Cajon>
  );
}

export function InsigniaPosicion({ posicion }: { posicion: Posicion }) {
  return (
    <Badge tone={TONO_POSICION[posicion]} dot>
      {PALABRA_POSICION[posicion]}
    </Badge>
  );
}
