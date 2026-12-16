"use client";

/**
 * De qué proyecto es un traslado (Adam, 16-12-2026): «que sí tengan que ponerle… de qué proyecto es o de qué
 * servicio», y con el título «Traslado Tlaxcala» el sistema «detecte qué cliente es y puedan cambiarlo si está mal».
 * La propuesta la hace la API (`GET activities/traslado-propuesta`); aquí se enseña y se puede cambiar.
 */
import { useEffect, useState } from "react";
import { Field, Select } from "@/components/base";
import { fetchPropuestaDeTraslado, type OperationalProjectRow, type PropuestaDeTraslado } from "@/lib/ops-activities-api";

/** Mismo criterio que la API: la palabra «traslado(s)», con o sin acento. Solo evita preguntar de más. */
export function pareceTraslado(titulo: string): boolean {
  return /(^|[^a-z0-9])traslados?([^a-z0-9]|$)/.test(titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase());
}

type Props = {
  token: string;
  titulo: string;
  proyectos: OperationalProjectRow[];
  /** Proyecto elegido, como texto ("" = ninguno). */
  value: string;
  onChange: (proyectoId: string) => void;
  /** Espera después de la última tecla antes de preguntar. */
  esperaMs?: number;
};

const OTRO = "otro-cliente";

export default function TrasladoDestino({ token, titulo, proyectos, value, onChange, esperaMs = 500 }: Props) {
  const [respuesta, setRespuesta] = useState<PropuestaDeTraslado | null>(null);
  const [tocado, setTocado] = useState(false);
  const [todos, setTodos] = useState(false);
  const traslado = pareceTraslado(titulo);

  useEffect(() => {
    if (!traslado || !token) {
      setRespuesta(null);
      return;
    }
    let vivo = true;
    const t = setTimeout(() => {
      fetchPropuestaDeTraslado(token, titulo.trim())
        .then((r) => {
          if (!vivo) return;
          setRespuesta(r);
          if (!tocado && r.propuesta?.proyectoId) onChange(String(r.propuesta.proyectoId));
        })
        .catch(() => {
          if (vivo) setRespuesta(null);
        });
    }, esperaMs);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
    // onChange y tocado no disparan otra consulta: solo el título.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traslado, titulo, token, esperaMs]);

  if (!traslado || !respuesta?.esTraslado) return null;
  const p = respuesta.propuesta;
  const soloCliente = p && p.proyectoId == null && !todos;
  const lista = soloCliente ? proyectos.filter((x) => x.client.id === p.clienteId) : proyectos;
  const elegido = proyectos.find((x) => String(x.id) === value);

  let nota: string;
  if (elegido && p?.proyectoId && String(p.proyectoId) === value && !tocado) nota = `Lo propuso el título: ${p.texto}. Cámbialo si no es.`;
  else if (elegido) nota = `Su pasaje y sus gastos entran a «${elegido.title}».`;
  else if (p && p.proyectoId == null) nota = `Parece de ${p.cliente}: elige cuál de sus proyectos.`;
  else if (respuesta.exigir) nota = "¿De qué proyecto es? Pon el cliente o el lugar en el título, por ejemplo «Traslado Tlaxcala», o elige el proyecto.";
  else nota = "Sin proyecto, su pasaje queda en Operativo.";

  return (
    <Field label="¿De qué proyecto es este traslado?" required={respuesta.exigir} hint={nota} fullWidth>
      <Select
        aria-label="¿De qué proyecto es este traslado?"
        value={value}
        onChange={(e) => {
          if (e.target.value === OTRO) {
            setTodos(true);
            return;
          }
          setTocado(true);
          onChange(e.target.value);
        }}
      >
        <option value="">Elige el proyecto</option>
        {lista.map((x) => (
          <option key={x.id} value={String(x.id)}>
            {x.title} · {x.client.name}
          </option>
        ))}
        {soloCliente ? <option value={OTRO}>Otro cliente…</option> : null}
      </Select>
    </Field>
  );
}
