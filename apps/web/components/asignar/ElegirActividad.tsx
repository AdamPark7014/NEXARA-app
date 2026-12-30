"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Alert, Button, Field, FilterChip, Input, LinkButton, SearchInput, Textarea } from "@/components/base";
import { buscarActividades, fetchOpcionesAsignar, type ActividadAsignable } from "@/lib/asignaciones-api";
import { actividadSugerida } from "@/lib/actividad-sugerida";
import { listarMisActividadesParaHerramienta } from "@/lib/almacen-api";
import { formatApiError } from "@/lib/erp-api";
import { createPeerRequest } from "@/lib/peer-requests-api";
import s from "./ElegirActividad.module.css";

const DIA = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", weekday: "short", day: "numeric", month: "short" });
const diaDe = (iso: string) => DIA.format(new Date(iso)).replace(/[.,]/g, "").replace(/ de /g, " ");
/** Lo justo para reconocerla: de quién es el trabajo, quién lo hace, cuándo y su folio. */
const detalleDe = (a: ActividadAsignable) =>
  [a.de, a.responsable, a.fecha ? diaDe(a.fecha) : null, a.terminada ? "Terminada" : null, a.folio].filter(Boolean).join(" · ");

export type ActividadElegida = Pick<ActividadAsignable, "id" | "titulo" | "folio"> & Partial<ActividadAsignable>;

/**
 * La actividad a la que se carga un viático o un vehículo (Adam, 28-12-2026: «debe de haber un porqué de los gastos con
 * una actividad ligada… y si no está, deben solicitárselas a sus superiores»). Busca en la API, no en una lista recortada.
 */
export default function ElegirActividad({
  token,
  elegidas,
  onChange,
  varias = false,
  terminadas = false,
  proponer = false,
  error,
  disabled,
}: {
  token: string;
  elegidas: ActividadElegida[];
  onChange: (a: ActividadElegida[]) => void;
  varias?: boolean;
  /** Un gasto se captura después: también ofrece lo terminado hace poco. */
  terminadas?: boolean;
  /** Propone la que trae corriendo; se puede quitar. No al asignarle a otra persona: su trabajo es otro. */
  proponer?: boolean;
  error?: string | null;
  disabled?: boolean;
}) {
  const id = useId();
  const [texto, setTexto] = useState("");
  const [lista, setLista] = useState<ActividadAsignable[] | null>(null);
  const [falla, setFalla] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const [solicitando, setSolicitando] = useState(false);
  const buscando = varias || elegidas.length === 0;
  const actual = useRef({ elegidas, onChange });
  useEffect(() => {
    actual.current = { elegidas, onChange };
  });

  // Con dos a la vez, o sin poder leerlas, la elige la persona.
  useEffect(() => {
    if (!proponer) return;
    let vivo = true;
    listarMisActividadesParaHerramienta(token)
      .then((mias) => {
        const suya = actividadSugerida(mias);
        if (!vivo || !suya || actual.current.elegidas.length) return;
        actual.current.onChange([{ id: suya.id, titulo: suya.titulo, folio: suya.anNumber }]);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [proponer, token]);

  useEffect(() => {
    if (!buscando) return;
    let vivo = true;
    // Al abrir se pide enseguida; al escribir se espera a que termine la palabra.
    const espera = setTimeout(
      () => {
        buscarActividades(texto, terminadas).then(
          (r) => {
            if (!vivo) return;
            setLista(r);
            setFalla(null);
          },
          (e) => {
            if (!vivo) return;
            setLista(null);
            setFalla(formatApiError(e, "No se pudieron cargar las actividades"));
          },
        );
      },
      texto.trim() ? 250 : 0,
    );
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [texto, terminadas, buscando, vuelta]);

  const tocar = (a: ActividadAsignable) => {
    const ya = elegidas.some((x) => x.id === a.id);
    onChange(ya ? elegidas.filter((x) => x.id !== a.id) : varias ? [...elegidas, a] : [a]);
  };

  return (
    <div className={s.todo} role="group" aria-labelledby={`${id}-t`}>
      <span id={`${id}-t`} className={s.titulo}>
        {varias ? "Actividades que cubre" : "Actividad"}
      </span>
      {elegidas.length > 0 ? (
        <div className={s.elegidas}>
          {elegidas.map((a) => (
            <FilterChip key={a.id} disabled={disabled} removeLabel={`Quitar ${a.titulo || a.folio}`} onRemove={() => onChange(elegidas.filter((x) => x.id !== a.id))}>
              {[a.titulo, a.folio].filter(Boolean).join(" · ") || `Actividad ${a.id}`}
            </FilterChip>
          ))}
        </div>
      ) : null}
      {buscando ? (
        <>
          <SearchInput
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Buscar por trabajo, cliente, proyecto o persona…"
            aria-label="Buscar actividades"
            disabled={disabled}
          />
          {falla ? (
            <Alert tone="danger" dense action={<LinkButton onClick={() => setVuelta((n) => n + 1)}>Reintentar</LinkButton>}>
              {falla}
            </Alert>
          ) : (
            <div className={s.lista} role="group" aria-label="Lista de actividades" aria-busy={lista === null}>
              {lista === null ? (
                <p className={s.nota}>Cargando…</p>
              ) : lista.length === 0 ? (
                <p className={s.nota}>{texto.trim() ? "Ninguna actividad coincide." : "No hay actividades abiertas."}</p>
              ) : (
                lista.map((a) => (
                  <button key={a.id} type="button" className={s.opcion} aria-pressed={elegidas.some((x) => x.id === a.id)} disabled={disabled} onClick={() => tocar(a)}>
                    <span className={s.nombre}>{a.titulo}</span>
                    <span className={s.detalle}>{detalleDe(a)}</span>
                  </button>
                ))
              )}
            </div>
          )}
          {solicitando ? (
            <Solicitar token={token} inicial={texto} onCerrar={() => setSolicitando(false)} />
          ) : (
            <LinkButton onClick={() => setSolicitando(true)} disabled={disabled}>
              ¿No está? Solicítala
            </LinkButton>
          )}
        </>
      ) : null}
      {error ? (
        <div role="alert" className={s.error}>
          {error}
        </div>
      ) : null}
    </div>
  );
}

/** Para quien solo agrega lo suyo: «¿Es para otra persona? Solicítala». */
export function SolicitarActividad({ token, trabajo, para }: { token: string; trabajo: string; para: string }) {
  const [abierta, setAbierta] = useState(false);
  if (abierta) return <Solicitar token={token} inicial={trabajo} nota={para} onCerrar={() => setAbierta(false)} />;
  return (
    <div>
      <LinkButton onClick={() => setAbierta(true)}>¿Es para otra persona? Solicítala</LinkButton>
    </div>
  );
}

/** Llega como cualquier solicitud del equipo, a quien da de alta el trabajo. */
function Solicitar({ token, inicial, nota: notaInicial = "", onCerrar }: { token: string; inicial: string; nota?: string; onCerrar: () => void }) {
  const [a, setA] = useState<{ id: number; nombre: string } | null | undefined>(undefined);
  const [titulo, setTitulo] = useState(inicial.trim());
  const [nota, setNota] = useState(notaInicial);
  const [estado, setEstado] = useState<"captura" | "enviando" | "enviada">("captura");
  const [falla, setFalla] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    fetchOpcionesAsignar().then(
      (o) => vivo && setA(o.solicitarA ?? null),
      () => vivo && setA(null),
    );
    return () => {
      vivo = false;
    };
  }, []);

  if (a === null)
    return (
      <Alert tone="warning" dense>
        No encontramos a quién enviarla. Pídesela a tu jefe por el chat.
      </Alert>
    );
  if (estado === "enviada")
    return (
      <Alert tone="success" dense role="status">
        {notaInicial ? `Se la pedimos a ${a?.nombre}, que la crea y la asigna.` : `Se la pedimos a ${a?.nombre}. Cuando la cree, búscala aquí y termina el registro.`}
      </Alert>
    );

  const enviar = async () => {
    if (!a || !titulo.trim() || estado === "enviando") return;
    setEstado("enviando");
    setFalla(null);
    try {
      await createPeerRequest(token, {
        toUserId: a.id,
        title: `Crear actividad: ${titulo.trim()}`.slice(0, 200),
        description: nota.trim() || "La necesito para ligar un viático o un vehículo.",
      });
      setEstado("enviada");
    } catch (e) {
      setFalla(formatApiError(e, "No se pudo enviar la solicitud"));
      setEstado("captura");
    }
  };

  return (
    <div className={s.solicitar}>
      <Field label="Qué trabajo es">
        <Input value={titulo} maxLength={180} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej. Visita a Plaza Norte" disabled={estado === "enviando"} />
      </Field>
      <Field label="Para qué la necesitas" optional>
        <Textarea rows={2} value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} disabled={estado === "enviando"} />
      </Field>
      {falla ? (
        <Alert tone="danger" dense role="alert">
          {falla}
        </Alert>
      ) : null}
      <div className={s.acciones}>
        <Button size="sm" variant="ghost" onClick={onCerrar} disabled={estado === "enviando"}>
          Cancelar
        </Button>
        <Button size="sm" variant="secondary" onClick={() => void enviar()} loading={estado === "enviando"} disabled={!a || !titulo.trim() || estado === "enviando"}>
          {a ? `Solicitar a ${a.nombre}` : "Solicitar"}
        </Button>
      </div>
    </div>
  );
}
