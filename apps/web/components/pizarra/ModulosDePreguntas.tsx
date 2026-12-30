"use client";

import { useEffect, useId, useRef, useState, type RefObject } from "react";
import AddIcon from "@mui/icons-material/Add";
import CheckIcon from "@mui/icons-material/Check";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import RemoveIcon from "@mui/icons-material/Remove";
import { Button, Input, Textarea } from "@/components/base";
import type { PreguntaAsistente } from "@/lib/asistente-ia-api";
import { campoAbierto, claveDePregunta, componerRespuestas, entradaDe, estaContestada, omitidasDe, sePuedeMandar, siguientePregunta, tituloDe, tituloDeFaltantes, type Respuestas } from "@/lib/asistente-ia-modulos";
import s from "./ModulosDePreguntas.module.css";

const CANTIDADES = [1, 2, 4, 8, 16];

type Props = {
  preguntas: readonly PreguntaAsistente[];
  /** De qué tarjetas es cada pregunta, si no es de todas. */
  deQuien: (q: PreguntaAsistente) => string | null;
  ocupado: boolean;
  tituloRef?: RefObject<HTMLHeadingElement | null>;
  /** `texto` vacío: se saltó todo lo opcional. */
  alMandar: (texto: string, omitidas: string[]) => void;
};

/** Lo que le falta a la IA, una pregunta a la vez: se toca, se escribe otra cosa o se salta si es opcional. */
export default function ModulosDePreguntas({ preguntas, deQuien, ocupado, tituloRef, alMandar }: Props) {
  const id = useId();
  const [respuestas, setRespuestas] = useState<Respuestas>({});
  const [paso, setPaso] = useState(0);
  /** Pregunta en la que se abrió «Otra respuesta». */
  const [otra, setOtra] = useState<string | null>(null);
  const preguntaRef = useRef<HTMLParagraphElement>(null);
  const movio = useRef(false);

  const n = Math.min(paso, preguntas.length - 1);
  const q = preguntas[n];
  const clave = q ? claveDePregunta(q) : "";
  // Al cambiar de pregunta, el foco va a ella: se lee en voz alta y el teclado sigue de ahí.
  useEffect(() => {
    if (!movio.current) return;
    movio.current = false;
    preguntaRef.current?.focus();
  }, [clave]);
  if (!q) return null;

  const varias = preguntas.length > 1;
  const entrada = entradaDe(q);
  const dicha = respuestas[clave] ?? "";
  const escribeOtra = entrada === "opciones" && (otra === clave || campoAbierto(q) || Boolean(dicha && !q.opciones.includes(dicha)));
  const poner = (valor: string | null): Respuestas => {
    const sig = { ...respuestas, [clave]: valor };
    setRespuestas(sig);
    return sig;
  };
  const irA = (i: number) => {
    movio.current = i !== n;
    setPaso(i);
  };
  const mandar = (r: Respuestas) => alMandar(componerRespuestas(preguntas, r), omitidasDe(preguntas, r));
  const pendiente = (r: Respuestas) => preguntas.some((x) => r[claveDePregunta(x)] === undefined || (x.obligatoria && !estaContestada(x, r)));

  const elegir = (opcion: string) => {
    setOtra(null);
    const r = poner(opcion);
    // Una sola pregunta se contesta con un toque.
    if (!varias) mandar(r);
    else irA(siguientePregunta(preguntas, n, r));
  };
  const saltar = () => {
    setOtra(null);
    const r = poner(null);
    if (pendiente(r)) irA(siguientePregunta(preguntas, n, r));
    else mandar(r);
  };
  const contestada = estaContestada(q, respuestas);
  const lista = sePuedeMandar(preguntas, respuestas);
  // «Enviar» solo al final: antes, «Siguiente» lleva a lo que falta.
  const esFinal = lista && !preguntas.some((x, i) => i !== n && respuestas[claveDePregunta(x)] === undefined);
  const seguir = () => {
    if (esFinal) mandar(respuestas);
    else if (contestada) irA(siguientePregunta(preguntas, n, respuestas));
  };
  const para = deQuien(q);
  const cantidad = Math.max(0, Number.parseInt(dicha, 10) || 0);

  return (
    <section className={s.modulo} aria-labelledby={`${id}-t`}>
      <header className={s.cabeza}>
        <h3 id={`${id}-t`} ref={tituloRef} tabIndex={-1} className={s.titulo}>
          {tituloDeFaltantes(preguntas)}
        </h3>
        {varias ? <span className={s.cuenta}>{n + 1} de {preguntas.length}</span> : null}
      </header>
      {varias ? (
        <ol className={s.pasos} aria-label="Preguntas">
          {preguntas.map((x, i) => {
            const r = respuestas[claveDePregunta(x)];
            const estado = estaContestada(x, respuestas) ? "contestada" : r === null ? "saltada" : "pendiente";
            return (
              <li key={claveDePregunta(x)}>
                <button type="button" className={s.paso} data-estado={estado} aria-current={i === n ? "step" : undefined} aria-label={`${tituloDe(x)}, ${estado}`} disabled={ocupado} onClick={() => irA(i)}>
                  <span aria-hidden="true">{tituloDe(x)}</span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}

      <div className={s.cuerpo} key={clave}>
        <p id={`${id}-q`} ref={preguntaRef} tabIndex={-1} className={s.pregunta}>
          {q.corta ?? q.texto}
        </p>
        {para ? <p className={s.para}>Para: {para}</p> : null}

        {entrada === "opciones" ? (
          <div role="group" aria-labelledby={`${id}-q`} className={s.opciones}>
            {q.opciones.map((o) => (
              <button key={o} type="button" className={s.opcion} aria-pressed={dicha === o} disabled={ocupado} onClick={() => elegir(o)}>
                <span className={s.texto}>{o}</span>
                <span className={s.marca} aria-hidden="true">{dicha === o ? <CheckIcon fontSize="inherit" /> : null}</span>
              </button>
            ))}
            {escribeOtra ? (
              <div className={s.otra}>
                <Input
                  autoFocus={otra === clave}
                  autoComplete="off"
                  value={q.opciones.includes(dicha) ? "" : dicha}
                  maxLength={300}
                  disabled={ocupado}
                  placeholder={q.ejemplo ? `Ej. ${q.ejemplo}` : "Escribe tu respuesta"}
                  aria-label={`Otra respuesta: ${tituloDe(q)}`}
                  onChange={(e) => poner(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      seguir();
                    }
                  }}
                />
              </div>
            ) : (
              <button type="button" className={s.opcion} data-otra="true" disabled={ocupado} onClick={() => setOtra(clave)}>
                <span className={s.texto}>Otra respuesta</span>
                <span className={s.marca} aria-hidden="true"><EditOutlinedIcon fontSize="inherit" /></span>
              </button>
            )}
          </div>
        ) : entrada === "numero" ? (
          <div className={s.numero} role="group" aria-labelledby={`${id}-q`}>
            <div className={s.contador}>
              <button type="button" aria-label="Uno menos" disabled={ocupado || cantidad <= 1} onClick={() => poner(String(cantidad - 1))}><RemoveIcon aria-hidden /></button>
              <input
                inputMode="numeric"
                aria-label={tituloDe(q)}
                value={dicha}
                placeholder="0"
                disabled={ocupado}
                onChange={(e) => poner(e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 4))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    seguir();
                  }
                }}
              />
              <button type="button" aria-label="Uno más" disabled={ocupado || cantidad >= 9999} onClick={() => poner(String(cantidad + 1))}><AddIcon aria-hidden /></button>
            </div>
            <div className={s.rapidas}>
              {CANTIDADES.map((c) => (
                <button key={c} type="button" aria-pressed={cantidad === c} disabled={ocupado} onClick={() => poner(String(c))}>{c}</button>
              ))}
            </div>
          </div>
        ) : (
          <Textarea
            rows={2}
            value={dicha}
            maxLength={500}
            disabled={ocupado}
            placeholder={q.ejemplo ? `Ej. ${q.ejemplo}` : "Escribe tu respuesta"}
            aria-labelledby={`${id}-q`}
            onChange={(e) => poner(e.target.value)}
          />
        )}
      </div>

      <footer className={s.pie}>
        {varias && n > 0 ? <Button variant="ghost" size="sm" className={s.boton} disabled={ocupado} onClick={() => irA(n - 1)}>Atrás</Button> : null}
        <span className={s.hueco} />
        {!q.obligatoria && !contestada ? <Button variant="ghost" size="sm" className={s.boton} disabled={ocupado} onClick={saltar}>Saltar</Button> : null}
        {esFinal || contestada || entrada !== "opciones" || escribeOtra ? (
          <Button variant="primary" size="sm" className={s.boton} data-principal="true" disabled={ocupado || !(esFinal || contestada)} onClick={seguir}>
            {!varias ? "Enviar respuesta" : esFinal ? "Enviar respuestas" : "Siguiente"}
          </Button>
        ) : null}
      </footer>
    </section>
  );
}
