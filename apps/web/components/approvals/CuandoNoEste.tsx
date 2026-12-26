"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/base";
import { DateInput, Select, Textarea } from "@/components/base/campos";
import { SkeletonRows } from "@/components/base/estados";
import { Persona } from "@/components/cotizaciones/persona";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import { FormField } from "@/components/ui/FormField";
import InlineAlert from "@/components/ui/InlineAlert";
import Modal from "@/components/ui/Modal";
import { toast } from "@/components/Toast";
import { esSinPermiso } from "@/lib/inicio-api";
import { chipDeDelegacion, errorDelegacion, hoyMx, rangoCorto, sePuedeCancelar, sumarDias } from "@/lib/delegaciones-reglas";
import { formatApiError } from "@/lib/erp-api";
import {
  cancelarDelegacion,
  crearDelegacion,
  listarCandidatosDelegacion,
  listarMisDelegaciones,
  type Delegacion,
  type MisDelegaciones,
} from "@/lib/workflow-api";
import s from "./cuando-no-este.module.css";

/**
 * «Cuando no esté»: ceder las aprobaciones del flujo a otra persona entre dos días (API v2, `workflow/delegaciones`).
 * Muestra lo que delegaste y lo que cubres, deja delegar y cancelar. Las reglas (permisos, traslapes, «nadie aprueba lo
 * suyo») las hace cumplir el servidor y su mensaje se muestra tal cual.
 */

type Estado = { fase: "cargando" } | { fase: "listo"; datos: MisDelegaciones } | { fase: "error"; mensaje: string } | { fase: "no-aplica" };

function Fila({
  d,
  rol,
  onCancelar,
  ocupada,
}: {
  d: Delegacion;
  rol: "dada" | "recibida";
  onCancelar: (d: Delegacion) => void;
  ocupada: boolean;
}) {
  const otro = rol === "dada" ? d.delegado : d.delegador;
  const chip = chipDeDelegacion(d);
  return (
    <li className={s.fila} role="listitem">
      <Persona nombre={otro.nombre} tam={36} />
      <div className={s.filaTexto}>
        <div className={s.filaNombre}>{rol === "dada" ? `Delegaste a ${otro.nombre}` : `Cubres a ${otro.nombre}`}</div>
        <div className={s.filaDetalle}>
          {rangoCorto(d.desde, d.hasta)} · {d.motivo}
        </div>
      </div>
      <div className={s.filaAcciones}>
        <span className="nx-chip" data-tone={chip.tono}>
          <i aria-hidden="true" />
          {chip.texto}
        </span>
        {sePuedeCancelar(d) ? (
          <Button size="sm" variant="ghost" disabled={ocupada} onClick={() => onCancelar(d)}>
            {rol === "dada" ? "Cancelar" : "Devolver"}
          </Button>
        ) : null}
      </div>
    </li>
  );
}

export default function CuandoNoEste({ token, miId }: { token: string; miId: number }) {
  const [estado, setEstado] = useState<Estado>({ fase: "cargando" });
  const [historial, setHistorial] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);
  const [cancelando, setCancelando] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    setEstado((e) => (e.fase === "listo" ? e : { fase: "cargando" }));
    try {
      setEstado({ fase: "listo", datos: await listarMisDelegaciones(token, historial) });
    } catch (e) {
      if (esSinPermiso(e)) setEstado({ fase: "no-aplica" });
      else setEstado({ fase: "error", mensaje: formatApiError(e, "No pudimos cargar tus delegaciones.") });
    }
  }, [token, historial]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const pedirCancelar = (d: Delegacion) => {
    const soyDelegador = d.delegador.id === miId;
    setConfirmar({
      title: soyDelegador ? "Cancelar la delegación" : "Devolver las aprobaciones",
      message: soyDelegador
        ? `${d.delegado.nombre} dejará de recibir tus aprobaciones. Lo que ya decidió en tu nombre no se toca.`
        : `Dejarás de cubrir a ${d.delegador.nombre}. Lo que ya decidiste en su nombre no se toca.`,
      confirmLabel: soyDelegador ? "Cancelar delegación" : "Devolver",
      danger: false,
      fn: async () => {
        setCancelando(d.id);
        try {
          await cancelarDelegacion(token, d.id);
          toast.success({ message: soyDelegador ? "Delegación cancelada." : "Aprobaciones devueltas." });
          await cargar();
        } catch (e) {
          toast.error({ message: formatApiError(e, "No se pudo cancelar la delegación.") });
        } finally {
          setCancelando(null);
        }
      },
    });
  };

  const datos = estado.fase === "listo" ? estado.datos : null;
  const hayAlgo = Boolean(datos && (datos.dadas.length || datos.recibidas.length));

  return (
    <section className={s.seccion} aria-labelledby="cne-titulo">
      <div className={s.cabeza}>
        <div>
          <h2 id="cne-titulo" className={s.titulo}>
            Tus delegaciones
          </h2>
          <p className={s.apoyo}>
            Si vas a faltar, cede tus aprobaciones a alguien por unos días. Lo que te toque firmar también le llega a esa persona, y tú puedes
            cancelar cuando quieras.
          </p>
        </div>
        {estado.fase === "no-aplica" ? null : (
          <Button variant="primary" onClick={() => setAbierto(true)}>
            Delegar mis aprobaciones
          </Button>
        )}
      </div>

      {estado.fase === "cargando" ? (
        <div role="status" aria-busy="true" aria-label="Cargando tus delegaciones">
          <SkeletonRows rows={2} label="Cargando tus delegaciones" />
        </div>
      ) : estado.fase === "no-aplica" ? (
        <p className={s.apoyo}>Tu puesto no firma aprobaciones, así que no tienes nada que ceder mientras faltas.</p>
      ) : estado.fase === "error" ? (
        <div className={s.aviso}>
          <InlineAlert
            variant="danger"
            message={estado.mensaje}
            action={
              <Button size="sm" variant="secondary" onClick={() => void cargar()}>
                Reintentar
              </Button>
            }
          />
        </div>
      ) : !hayAlgo ? (
        <p className={s.vacio}>
          No has delegado tus aprobaciones ni cubres a nadie{historial ? "" : " por ahora"}. Cuando salgas de viaje o de vacaciones, usa
          «Delegar mis aprobaciones».
        </p>
      ) : (
        <>
          {datos!.dadas.length ? (
            <div className={s.grupo}>
              <h3 className={s.grupoTitulo}>Tú delegaste · {datos!.dadas.length}</h3>
              <ul style={{ margin: 0, padding: 0, listStyle: "none" }} aria-label="Delegaciones que diste">
                {datos!.dadas.map((d) => (
                  <Fila key={d.id} d={d} rol="dada" onCancelar={pedirCancelar} ocupada={cancelando === d.id} />
                ))}
              </ul>
            </div>
          ) : null}
          {datos!.recibidas.length ? (
            <div className={s.grupo}>
              <h3 className={s.grupoTitulo}>Cubres a · {datos!.recibidas.length}</h3>
              <ul style={{ margin: 0, padding: 0, listStyle: "none" }} aria-label="Delegaciones que recibiste">
                {datos!.recibidas.map((d) => (
                  <Fila key={d.id} d={d} rol="recibida" onCancelar={pedirCancelar} ocupada={cancelando === d.id} />
                ))}
              </ul>
            </div>
          ) : null}
        </>
      )}

      {estado.fase === "no-aplica" ? null : (
        <div className={s.historial}>
          <Button size="sm" variant="ghost" aria-pressed={historial} onClick={() => setHistorial((h) => !h)}>
            {historial ? "Ocultar lo que ya terminó" : "Ver también lo que ya terminó"}
          </Button>
        </div>
      )}

      <FormularioDelegar
        abierto={abierto}
        token={token}
        miId={miId}
        onCerrar={() => setAbierto(false)}
        onCreada={async () => {
          setAbierto(false);
          toast.success({ message: "Delegación creada. Le avisamos a la otra persona." });
          await cargar();
        }}
      />
      <ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />
    </section>
  );
}

function FormularioDelegar({
  abierto,
  token,
  miId,
  onCerrar,
  onCreada,
}: {
  abierto: boolean;
  token: string;
  miId: number;
  onCerrar: () => void;
  onCreada: () => void | Promise<void>;
}) {
  const hoy = useMemo(() => hoyMx(), []);
  const [personas, setPersonas] = useState<Array<{ id: number; nombre: string | null }> | null>(null);
  const [errorPersonas, setErrorPersonas] = useState<string | null>(null);
  const [delegadoId, setDelegadoId] = useState("");
  const [desde, setDesde] = useState(hoy);
  const [hasta, setHasta] = useState(sumarDias(hoy, 6));
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  // Cerrojo síncrono: un doble toque entra dos veces antes de que el botón se deshabilite.
  const cerrojo = useRef(false);

  useEffect(() => {
    if (!abierto || personas) return;
    let vivo = true;
    // Los candidatos los da el servidor: la lista de usuarios le contestaba 403 a contabilidad y almacén, y ofrecía a
    // personas a las que después no se les podía delegar.
    listarCandidatosDelegacion(token)
      .then((filas) => {
        if (vivo) setPersonas(filas);
      })
      .catch((e) => {
        if (vivo) setErrorPersonas(formatApiError(e, "No pudimos cargar la lista de personas."));
      });
    return () => {
      vivo = false;
    };
  }, [abierto, personas, token]);

  const opciones = useMemo(() => (personas ?? []).filter((p) => p.id !== miId), [personas, miId]);

  const enviar = async () => {
    if (cerrojo.current) return;
    const falla = errorDelegacion({ delegadoId: delegadoId ? Number(delegadoId) : null, desde, hasta, motivo }, hoy);
    if (falla) {
      setError(falla);
      return;
    }
    cerrojo.current = true;
    setEnviando(true);
    setError(null);
    try {
      await crearDelegacion(token, { delegadoId: Number(delegadoId), desde, hasta, motivo: motivo.trim() });
      setDelegadoId("");
      setMotivo("");
      await onCreada();
    } catch (e) {
      // El servidor dice el porqué (traslape, permiso, ausencia): se muestra tal cual.
      setError(formatApiError(e, "No se pudo crear la delegación."));
    } finally {
      cerrojo.current = false;
      setEnviando(false);
    }
  };

  return (
    <Modal
      open={abierto}
      onClose={onCerrar}
      title="Delegar mis aprobaciones"
      description="Mientras dure, lo que te toque aprobar también le llega a esa persona. Ella decide en tu nombre y tú sigues viéndolo."
      dirty={motivo.trim().length > 0 && !enviando}
      maxWidth={520}
      footer={
        <>
          <Button variant="secondary" onClick={onCerrar} disabled={enviando}>
            Cerrar
          </Button>
          <Button variant="primary" onClick={() => void enviar()} loading={enviando}>
            Delegar
          </Button>
        </>
      }
    >
      <div className={s.formulario}>
        <FormField label="¿A quién se las delegas?" required>
          <Select value={delegadoId} onChange={(e) => setDelegadoId(e.target.value)} disabled={!personas && !errorPersonas}>
            <option value="">{personas || errorPersonas ? "Elige a una persona" : "Cargando personas…"}</option>
            {opciones.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre ?? "Sin nombre"}
              </option>
            ))}
          </Select>
        </FormField>
        {errorPersonas ? <InlineAlert variant="danger" message={errorPersonas} /> : null}
        <div className={s.fechas}>
          <FormField label="Desde" required>
            <DateInput value={desde} min={hoy} onChange={(e) => setDesde(e.target.value)} />
          </FormField>
          <FormField label="Hasta" required>
            <DateInput value={hasta} min={desde || hoy} onChange={(e) => setHasta(e.target.value)} />
          </FormField>
        </div>
        <FormField label="Motivo" hint="Lo ve la otra persona (de 3 a 300 caracteres)." required>
          <Textarea rows={3} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Viaje a Monterrey, vacaciones, incapacidad…" />
        </FormField>
        <div className={s.contador} aria-hidden="true">
          {motivo.length} / 300
        </div>
        {error ? <InlineAlert variant="danger" message={error} /> : null}
      </div>
    </Modal>
  );
}
