"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Alert, Badge, Button, EmptyState, Field, Input, Segmented, Select, Switch, Textarea } from "@/components/base";
import Cajon from "@/components/ui/Cajon";
import ConfirmDialog, { type ConfirmState } from "@/components/ui/ConfirmDialog";
import { toast } from "@/components/Toast";
import { borrarTextoAsistente, guardarTextoAsistente, type AmbitoTexto, type AudienciaTexto, type TextoAsistente } from "@/lib/asistente-chat-api";
import s from "./asistente-admin.module.css";

type Props = {
  token: string;
  /** Lo que esta persona puede escribir: dirección, los dos; Recursos Humanos, solo lo del personal. */
  ambitos: AmbitoTexto[];
  /** Cuántos textos caben por ámbito. */
  tope: number;
  textosIniciales: TextoAsistente[];
};

type Borrador = { id?: number; ambito: AmbitoTexto; titulo: string; contenido: string; audiencia: AudienciaTexto; activo: boolean };

const AUDIENCIA: Record<AudienciaTexto, string> = {
  TODOS: "Todo el personal",
  JEFES: "Jefes con equipo",
  RH: "Recursos Humanos",
  DIRECCION: "Dirección",
};
const DE: Record<AmbitoTexto, string> = { PERSONAL: "para el personal", CLIENTES: "para clientes" };
const EXPLICA: Record<AmbitoTexto, string> = {
  PERSONAL:
    "El asistente contesta reglas y políticas solo con lo que esté escrito aquí. Si no hay texto del tema, dice que no tiene ese dato y manda a preguntar al jefe o a Recursos Humanos.",
  CLIENTES: "Esto es lo que el asistente del sitio puede decirles a los clientes. Nunca da precios: para eso pide sus datos y los pasa a ventas.",
};
/** La ayuda de cada campo habla de a quién le va a contestar el asistente con ese texto. */
const PISTA_TITULO: Record<AmbitoTexto, string> = {
  PERSONAL: "El tema, como lo preguntarían: «Vacaciones y permisos».",
  CLIENTES: "El tema, como lo preguntaría un cliente: «Garantías».",
};
const PISTA_TEXTO: Record<AmbitoTexto, string> = {
  PERSONAL: "La regla completa: qué se puede, cómo se pide, con quién y en cuánto tiempo.",
  CLIENTES: "Lo que el cliente debe saber, como se lo dirías por teléfono. Sin montos: el asistente nunca da precios.",
};
const PARA_EMPEZAR: Record<AmbitoTexto, string[]> = {
  PERSONAL: ["Vacaciones y permisos", "Viáticos y caja chica", "Horario y retardos", "Reglamento interno", "Uso de vehículos"],
  CLIENTES: ["Zonas donde trabajamos", "Tiempos de respuesta", "Garantías", "Cómo pedir una cotización"],
};
const MAXIMO = 8000;
const miles = new Intl.NumberFormat("es-MX");
const fecha = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", day: "numeric", month: "short" });
const cuando = (iso?: string) => (iso ? fecha.format(new Date(iso)).replace(/\./g, "") : "");
const huella = (b: Borrador) => JSON.stringify([b.titulo.trim(), b.contenido.trim(), b.audiencia, b.activo]);

/** Las mismas reglas que el servidor (`limpiarConocimiento`), para decirlo antes de mandar. */
function revisar(b: Borrador): { titulo?: string; contenido?: string } {
  const titulo = b.titulo.replace(/\s+/g, " ").trim();
  const contenido = b.contenido.trim();
  return {
    ...(titulo.length < 3 || titulo.length > 160 ? { titulo: "El título va de 3 a 160 caracteres." } : {}),
    ...(contenido.length < 10
      ? { contenido: "El texto es muy corto: escribe la regla completa." }
      : contenido.length > MAXIMO
        ? { contenido: "El texto pasa de 8,000 caracteres: divídelo en dos temas." }
        : {}),
  };
}

/**
 * Lo que el Asistente NEXARA sabe de la empresa: reglas y políticas que escriben dirección y Recursos Humanos.
 * Sin un texto aquí, el asistente contesta «no tengo ese dato» en vez de inventar una política.
 */
export default function TextosEmpresa({ token, ambitos, tope, textosIniciales }: Props) {
  const [textos, setTextos] = useState<TextoAsistente[]>(textosIniciales);
  const [ambito, setAmbito] = useState<AmbitoTexto>(ambitos[0] ?? "PERSONAL");
  const [editor, setEditor] = useState<Borrador | null>(null);
  const [original, setOriginal] = useState("");
  const [faltas, setFaltas] = useState<{ titulo?: string; contenido?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [confirmar, setConfirmar] = useState<ConfirmState | null>(null);

  const tituloRef = useRef<HTMLInputElement>(null);
  const textoRef = useRef<HTMLTextAreaElement>(null);

  const delAmbito = useMemo(
    () => textos.filter((t) => t.ambito === ambito).sort((a, b) => a.titulo.localeCompare(b.titulo, "es")),
    [textos, ambito],
  );
  const lleno = delAmbito.length >= tope;

  const abrir = (b: Borrador) => {
    setEditor(b);
    // Un texto nuevo con título sugerido todavía no tiene cambios de la persona: cerrar no debe preguntar.
    setOriginal(huella(b));
    setFaltas({});
    setError(null);
  };
  // El cajón toma el foco al abrir; aquí pasa a donde se va a escribir: el título, o el texto si el título ya venía.
  const abierto = editor ? (editor.id ?? "nuevo") : null;
  const conTituloSugerido = Boolean(editor && !editor.id && editor.titulo);
  useEffect(() => {
    if (abierto == null) return;
    (conTituloSugerido ? textoRef.current : tituloRef.current)?.focus();
    // Solo al abrir: escribir en el título no debe mover el foco.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);

  const nuevo = (titulo = "") => abrir({ ambito, titulo, contenido: "", audiencia: "TODOS", activo: true });
  const cerrar = () => {
    setEditor(null);
    setError(null);
  };
  const pedirCerrar = () => {
    if (!editor || guardando) return;
    if (huella(editor) === original) return cerrar();
    setConfirmar({
      title: "¿Salir sin guardar?",
      message: "Se pierde lo que cambiaste en este texto.",
      confirmLabel: "Salir sin guardar",
      fn: cerrar,
    });
  };

  const guardar = async () => {
    if (!editor || guardando) return;
    const mal = revisar(editor);
    setFaltas(mal);
    if (mal.titulo || mal.contenido) return;
    setGuardando(true);
    setError(null);
    try {
      const limpio: Borrador = {
        ...(editor.id ? { id: editor.id } : {}),
        ambito: editor.ambito,
        titulo: editor.titulo.replace(/\s+/g, " ").trim(),
        contenido: editor.contenido.trim(),
        audiencia: editor.ambito === "CLIENTES" ? "TODOS" : editor.audiencia,
        activo: editor.activo,
      };
      const guardado = await guardarTextoAsistente(token, limpio);
      const fila: TextoAsistente = { ...limpio, ...guardado, id: guardado?.id ?? limpio.id ?? 0 };
      setTextos((lista) => (limpio.id ? lista.map((t) => (t.id === limpio.id ? fila : t)) : [...lista, fila]));
      toast.success(
        fila.activo ? `Guardado. El asistente ya contesta con «${fila.titulo}».` : `Guardado. «${fila.titulo}» queda apagado: el asistente no lo usa.`,
      );
      cerrar();
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : "No se pudo guardar: intenta de nuevo.");
    } finally {
      setGuardando(false);
    }
  };

  const pedirBorrar = () => {
    if (!editor?.id) return;
    const { id } = editor;
    // Se borra el texto guardado: se nombra como está en la lista, no como va quedando a medio editar.
    const titulo = textos.find((t) => t.id === id)?.titulo ?? editor.titulo;
    setConfirmar({
      title: `¿Borrar «${titulo}»?`,
      message: "El asistente dejará de contestar con este texto. Si solo quieres pausarlo, apágalo.",
      confirmLabel: "Borrar texto",
      fn: async () => {
        try {
          await borrarTextoAsistente(token, id);
          setTextos((lista) => lista.filter((t) => t.id !== id));
          toast.success(`«${titulo}» borrado.`);
          cerrar();
        } catch (e) {
          setError(e instanceof Error && e.message ? e.message : "No se pudo borrar: intenta de nuevo.");
        }
      },
    });
  };

  return (
    <div className={s.textos}>
      <div className={s.textosBarra}>
        {ambitos.length > 1 ? (
          <Segmented<AmbitoTexto>
            ariaLabel="Para quién contesta"
            value={ambito}
            onChange={setAmbito}
            items={[
              { id: "PERSONAL", label: "Para el personal", count: textos.filter((t) => t.ambito === "PERSONAL").length },
              { id: "CLIENTES", label: "Para clientes", count: textos.filter((t) => t.ambito === "CLIENTES").length },
            ]}
          />
        ) : (
          <span />
        )}
        <Button variant="primary" disabled={lleno} onClick={() => nuevo()}>
          Nuevo texto
        </Button>
      </div>

      <p className={s.textosExplica}>{EXPLICA[ambito]}</p>
      {lleno ? (
        <Alert tone="warning" dense>
          Ya hay {tope} textos {DE[ambito]}: junta o borra alguno antes de agregar otro.
        </Alert>
      ) : null}

      {delAmbito.length === 0 ? (
        <EmptyState
          tone="brand"
          title={`Aún no hay textos ${DE[ambito]}`}
          description="Empieza por lo que más te preguntan. Un tema por texto, escrito como se lo dirías a alguien nuevo."
          action={
            <span className={s.sugeridos}>
              {PARA_EMPEZAR[ambito].map((t) => (
                <button key={t} type="button" className={s.sugerido} onClick={() => nuevo(t)}>
                  {t}
                </button>
              ))}
            </span>
          }
        />
      ) : (
        <ul className={s.textosLista}>
          {delAmbito.map((t) => (
            <li key={t.id}>
              <button type="button" className={s.textoFila} data-apagado={t.activo ? undefined : ""} onClick={() => abrir({ ...t })}>
                <span className={s.textoCabeza}>
                  <span className={s.textoTitulo}>{t.titulo}</span>
                  {t.ambito === "PERSONAL" ? (
                    <Badge size="sm" tone={t.audiencia === "TODOS" ? "neutral" : "info"}>
                      {AUDIENCIA[t.audiencia] ?? t.audiencia}
                    </Badge>
                  ) : null}
                  {t.activo ? null : (
                    <Badge size="sm" tone="outline">
                      Apagado
                    </Badge>
                  )}
                </span>
                <span className={s.textoExtracto}>{t.contenido}</span>
                {t.updatedAt ? <span className={s.textoFecha}>Actualizado el {cuando(t.updatedAt)}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}

      {editor ? (
        <Cajon
          titulo={editor.id ? "Editar texto" : "Nuevo texto"}
          subtitulo={editor.ambito === "PERSONAL" ? "Lo que el asistente le contesta al personal" : "Lo que el asistente del sitio les contesta a los clientes"}
          onCerrar={pedirCerrar}
          pie={
            <div className={s.cajonPie}>
              {editor.id ? (
                <Button variant="danger-ghost" disabled={guardando} onClick={pedirBorrar}>
                  Borrar
                </Button>
              ) : (
                <span />
              )}
              <span className={s.cajonPieFin}>
                <Button variant="ghost" disabled={guardando} onClick={pedirCerrar}>
                  Cancelar
                </Button>
                <Button variant="primary" loading={guardando} onClick={() => void guardar()}>
                  Guardar
                </Button>
              </span>
            </div>
          }
        >
          <form
            className={s.editor}
            onSubmit={(ev) => {
              ev.preventDefault();
              void guardar();
            }}
          >
            {error ? (
              <Alert tone="danger" role="alert" dense>
                {error}
              </Alert>
            ) : null}
            <Field label="Título" required error={faltas.titulo} hint={PISTA_TITULO[editor.ambito]}>
              <Input ref={tituloRef} value={editor.titulo} maxLength={160} onChange={(ev) => setEditor({ ...editor, titulo: ev.target.value })} />
            </Field>
            {editor.ambito === "PERSONAL" ? (
              <Field label="Para quién" hint="Solo esas personas reciben esta respuesta. En un grupo el asistente usa solo lo de «Todo el personal».">
                <Select value={editor.audiencia} onChange={(ev) => setEditor({ ...editor, audiencia: ev.target.value as AudienciaTexto })}>
                  {(Object.keys(AUDIENCIA) as AudienciaTexto[]).map((a) => (
                    <option key={a} value={a}>
                      {AUDIENCIA[a]}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Field label="Texto" required error={faltas.contenido} hint={PISTA_TEXTO[editor.ambito]}>
              <Textarea ref={textoRef} value={editor.contenido} rows={12} onChange={(ev) => setEditor({ ...editor, contenido: ev.target.value })} />
            </Field>
            <p className={s.cuenta} data-pasado={editor.contenido.trim().length > MAXIMO ? "" : undefined}>
              {miles.format(editor.contenido.trim().length)} de {miles.format(MAXIMO)}
            </p>
            <Switch
              checked={editor.activo}
              onChange={(ev) => setEditor({ ...editor, activo: ev.target.checked })}
              label="Encendido"
              description="Apagado, el texto se conserva pero el asistente no lo usa."
            />
          </form>
        </Cajon>
      ) : null}

      {/* Al final del documento: así queda encima del cajón, que también vive ahí y con la misma capa. */}
      {typeof document !== "undefined" ? createPortal(<ConfirmDialog state={confirmar} onClose={() => setConfirmar(null)} />, document.body) : null}
    </div>
  );
}
