"use client";

/**
 * Motivos de los avisos insistentes (Adam, 03-12-2026).
 *
 * - `DejarMotivo`: la persona deja por qué no registra entrada o no tiene actividad, de una lista cerrada. La regla
 *   (lista, rechazo de excusas, quién lo revisa, cuánto calla el aviso) vive en la API
 *   (`apps/api/src/attendance/motivos-aviso.ts`); aquí solo se pinta y se muestra el error tal cual.
 * - `MotivosEquipo`: el jefe directo (o dirección) acepta u objeta los de su gente. Sin pendientes no se pinta.
 */
import { useCallback, useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import { Alert, Badge, Button, Card, CardHead, Field, Textarea } from "@/components/base";
import { erpFetch, formatApiError } from "@/lib/erp-api";
import { fetchEstadoJornada } from "@/lib/jornada-candado";
import s from "./motivos-aviso.module.css";

export type AvisoConMotivo = "sin_entrada" | "sin_actividad";

type Categoria = { clave: string; etiqueta: string; pideAutorizo?: boolean; pausaMaxMin?: number; detalleMinimo?: number };
export type Catalogo = Record<AvisoConMotivo, Categoria[]>;

export type MotivoAviso = {
  id: number;
  userId: number;
  persona: string | null;
  fecha: string;
  aviso: AvisoConMotivo;
  categoria: string;
  etiqueta: string;
  detalle: string;
  autorizoId: number | null;
  hasta: string | null;
  estado: "pendiente" | "aceptado" | "objetado";
  nota: string | null;
  creadoAt: string;
};

const BASE = "attendance/motivos-aviso";
const DETALLE_MINIMO = 15;

const TITULO: Record<AvisoConMotivo, string> = {
  sin_entrada: "¿Por qué no registras entrada hoy?",
  sin_actividad: "¿Por qué no tienes una actividad en curso?",
};

const BOTON: Record<AvisoConMotivo, string> = {
  sin_entrada: "Hoy no entro: dejar motivo",
  sin_actividad: "No puedo iniciar una actividad: dejar motivo",
};

const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit" });

/** El motivo de hoy que sigue vigente para ese aviso (pendiente o aceptado y sin vencer), si hay. */
export function motivoVigente(mios: MotivoAviso[], aviso: AvisoConMotivo, ahora = new Date()): MotivoAviso | null {
  return (
    mios.find(
      (m) =>
        m.aviso === aviso &&
        (m.estado === "pendiente" || m.estado === "aceptado") &&
        (m.hasta == null || new Date(m.hasta).getTime() > ahora.getTime()),
    ) ?? null
  );
}

export function textoVigente(m: MotivoAviso): string {
  const estado = m.estado === "aceptado" ? "aceptado por tu jefe" : "pendiente de que tu jefe lo revise";
  const hasta = m.hasta ? ` Los avisos se pausan hasta las ${hora(m.hasta)}.` : " Los avisos de hoy se pausan.";
  return `Motivo registrado: ${m.etiqueta} (${estado}).${hasta}`;
}

/** Franja con el botón y la hoja para dejar el motivo. `aviso` lo decide quien la usa (con o sin jornada abierta). */
export function DejarMotivo({ token, aviso }: { token: string; aviso: AvisoConMotivo }) {
  const [catalogo, setCatalogo] = useState<Catalogo | null>(null);
  const [mios, setMios] = useState<MotivoAviso[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [categoria, setCategoria] = useState("");
  const [detalle, setDetalle] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargarMios = useCallback(async () => {
    if (!token) return;
    try {
      setMios(await erpFetch<MotivoAviso[]>(`${BASE}/mios`, token));
    } catch {
      /* Sin red: la franja sigue ofreciendo el botón. */
    }
  }, [token]);

  useEffect(() => {
    void cargarMios();
  }, [cargarMios]);

  const abrir = async () => {
    setError(null);
    setAbierto(true);
    if (!catalogo) {
      try {
        setCatalogo(await erpFetch<Catalogo>(`${BASE}/catalogo`, token));
      } catch (e) {
        setError(formatApiError(e, "No se pudo cargar la lista de motivos"));
      }
    }
  };

  const opciones = catalogo?.[aviso] ?? [];
  const elegida = opciones.find((o) => o.clave === categoria);
  const minimo = elegida?.detalleMinimo ?? DETALLE_MINIMO;
  const largo = detalle.trim().length;

  const enviar = async () => {
    setEnviando(true);
    setError(null);
    try {
      const nuevo = await erpFetch<MotivoAviso>(BASE, token, {
        method: "POST",
        body: JSON.stringify({ aviso, categoria, detalle: detalle.trim() }),
      });
      setMios((prev) => [nuevo, ...prev]);
      setAbierto(false);
      setCategoria("");
      setDetalle("");
    } catch (e) {
      setError(formatApiError(e, "No se pudo registrar el motivo"));
    } finally {
      setEnviando(false);
    }
  };

  const vigente = motivoVigente(mios, aviso);
  const objetado = mios.find((m) => m.aviso === aviso && m.estado === "objetado");

  return (
    <div className={s.franja}>
      {vigente ? (
        <p className={s.franjaTexto} role="status">
          {textoVigente(vigente)}
        </p>
      ) : (
        <>
          <p className={s.franjaTexto}>
            {objetado
              ? `Tu jefe objetó tu motivo${objetado.nota ? `: «${objetado.nota}»` : ""}. Los avisos siguen.`
              : aviso === "sin_entrada"
                ? "¿Hoy no te toca entrar? Deja el motivo para que tu jefe lo revise."
                : "¿En junta, en traslado o esperando material? Deja el motivo para que tu jefe lo revise."}
          </p>
          {/* La salida honesta, no la acción del día: sin borde ni relleno para no competir con «Auto-asignarme». */}
          <Button variant="ghost" size="lg" onClick={() => void abrir()}>
            {BOTON[aviso]}
          </Button>
        </>
      )}

      <Modal
        open={abierto}
        onClose={() => !enviando && setAbierto(false)}
        title={TITULO[aviso]}
        description="Tu jefe directo lo revisa. Si lo objeta, los avisos vuelven."
        dirty={largo > 0 && !enviando}
        footer={
          <>
            <Button variant="ghost" onClick={() => setAbierto(false)} disabled={enviando}>
              Cancelar
            </Button>
            <Button
              variant="primary"
              onClick={() => void enviar()}
              disabled={!categoria || largo < minimo}
              loading={enviando}
            >
              Enviar motivo
            </Button>
          </>
        }
      >
        <div className={s.cuerpo}>
          <fieldset className={s.opciones} aria-label="Motivo">
            {opciones.map((o) => (
              <label key={o.clave} className={s.opcion}>
                <input
                  type="radio"
                  name={`motivo-${aviso}`}
                  value={o.clave}
                  checked={categoria === o.clave}
                  onChange={() => setCategoria(o.clave)}
                />
                {o.etiqueta}
              </label>
            ))}
          </fieldset>
          {elegida?.pideAutorizo ? (
            <p className={s.texto}>Queda a nombre de tu jefe directo como quien lo autorizó; él lo confirma o lo objeta.</p>
          ) : null}
          <Field label="Explica el motivo" required hint={`${largo}/${minimo} caracteres mínimo: qué, dónde y con quién`}>
            <Textarea
              value={detalle}
              onChange={(e) => setDetalle(e.target.value)}
              rows={3}
              maxLength={500}
              placeholder={
                aviso === "sin_entrada"
                  ? "Ej. Luis me dio el día por cubrir el sábado en la obra de Cholula."
                  : "Ej. Junta con el cliente de la torre médica hasta las 12:00."
              }
            />
          </Field>
          {error ? (
            <Alert tone="danger" role="alert">
              {error}
            </Alert>
          ) : null}
        </div>
      </Modal>
    </div>
  );
}

/** Según su jornada: sin entrada abierta, motivo de «sin entrada»; con jornada, de «sin actividad». */
export function MotivoDelDia({ token }: { token: string }) {
  // `undefined`: la API aún no contesta. Se aparta el lugar de la franja para que lo de abajo no brinque al llegar.
  const [aviso, setAviso] = useState<AvisoConMotivo | null | undefined>(undefined);
  useEffect(() => {
    if (!token) return;
    let vivo = true;
    fetchEstadoJornada(token)
      .then((e) => vivo && setAviso(e.jornadaAbierta ? "sin_actividad" : "sin_entrada"))
      .catch(() => vivo && setAviso(null));
    return () => {
      vivo = false;
    };
  }, [token]);
  if (aviso === undefined) return <div className={s.franjaReserva} aria-hidden="true" />;
  return aviso ? <DejarMotivo token={token} aviso={aviso} /> : null;
}

/** Bandeja del jefe: aceptar u objetar los motivos de su gente. Sin pendientes (o sin permiso) no se pinta. */
export function MotivosEquipo({ token }: { token: string }) {
  const [lista, setLista] = useState<MotivoAviso[]>([]);
  const [objetando, setObjetando] = useState<MotivoAviso | null>(null);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      setLista(await erpFetch<MotivoAviso[]>(`${BASE}/por-decidir`, token));
    } catch {
      setLista([]);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const decidir = async (m: MotivoAviso, decision: "aceptar" | "objetar", texto?: string) => {
    setEnviando(m.id);
    setError(null);
    try {
      await erpFetch(`${BASE}/${m.id}/decidir`, token, {
        method: "POST",
        body: JSON.stringify({ decision, nota: texto }),
      });
      setLista((prev) => prev.filter((x) => x.id !== m.id));
      setObjetando(null);
      setNota("");
    } catch (e) {
      setError(formatApiError(e, "No se pudo guardar tu decisión"));
    } finally {
      setEnviando(null);
    }
  };

  if (!lista.length) return null;

  return (
    <Card aria-label="Motivos de tu equipo">
      <CardHead
        title="Motivos de tu equipo"
        subtitle={lista.length === 1 ? "1 espera tu decisión" : `${lista.length} esperan tu decisión`}
      />
      <div className={s.cuerpo} style={{ padding: "0 var(--ui-card-pad) var(--ui-card-pad)" }}>
        {error && !objetando ? (
          <Alert tone="danger" role="alert">
            {error}
          </Alert>
        ) : null}
        <ul className={s.lista}>
          {lista.map((m) => (
            <li key={m.id} className={s.tarjeta}>
              <div className={s.quien}>
                <span>{m.persona ?? "Alguien de tu equipo"}</span>
                <Badge tone="warning">{m.aviso === "sin_entrada" ? "Sin entrada" : "Sin actividad"}</Badge>
              </div>
              <p className={s.que}>
                {m.etiqueta}
                {m.hasta ? ` · hasta las ${hora(m.hasta)}` : ""} · {m.fecha}
              </p>
              <p className={s.detalle}>«{m.detalle}»</p>
              <div className={s.acciones}>
                <Button variant="danger-ghost" size="lg" onClick={() => setObjetando(m)} disabled={enviando === m.id}>
                  Objetar
                </Button>
                <Button variant="primary" size="lg" onClick={() => void decidir(m, "aceptar")} loading={enviando === m.id}>
                  Aceptar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>

      <Modal
        open={objetando != null}
        onClose={() => enviando == null && setObjetando(null)}
        title="Objetar motivo"
        description="Escribe por qué. A la persona le vuelven los avisos y recibe tu nota."
        footer={
          <>
            <Button variant="ghost" onClick={() => setObjetando(null)} disabled={enviando != null}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              onClick={() => objetando && void decidir(objetando, "objetar", nota.trim())}
              disabled={nota.trim().length < 5}
              loading={enviando != null}
            >
              Objetar
            </Button>
          </>
        }
      >
        <div className={s.cuerpo}>
          {objetando ? (
            <p className={s.texto}>
              {objetando.persona} · {objetando.etiqueta}: «{objetando.detalle}»
            </p>
          ) : null}
          <Field label="Por qué lo objetas" required>
            <Textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} maxLength={500} placeholder="Ej. No hubo junta hoy." />
          </Field>
          {error ? (
            <Alert tone="danger" role="alert">
              {error}
            </Alert>
          ) : null}
        </div>
      </Modal>
    </Card>
  );
}
