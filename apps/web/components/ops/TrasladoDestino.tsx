"use client";

/**
 * De qué proyecto es un traslado (Adam, 16-12-2026): «que sí tengan que ponerle… de qué proyecto es o de qué
 * servicio», y con el título «Traslado Tlaxcala» el sistema «detecte qué cliente es y puedan cambiarlo si está mal».
 * La propuesta la hace la API (`GET activities/traslado-propuesta`); aquí se enseña y se puede cambiar.
 * Adam, 17-12-2026: «de qué servicio o proyecto, o si es solo de temas de oficina». El valor es el id del proyecto,
 * `s:<id>` para un cliente de servicio o `oficina` (`destinoDeTraslado` lo traduce para la API).
 */
import { useEffect, useState } from "react";
import { Field, Select } from "@/components/base";
import { fetchPropuestaDeTraslado, type OperationalProjectRow, type PropuestaDeTraslado } from "@/lib/ops-activities-api";

/** Mismo criterio que la API: la palabra «traslado(s)», con o sin acento. Solo evita preguntar de más. */
export function pareceTraslado(titulo: string): boolean {
  return /(^|[^a-z0-9])traslados?([^a-z0-9]|$)/.test(titulo.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase());
}

/** Lo que va a la API según lo elegido: proyecto (con su cliente), cliente de servicio u oficina. */
export function destinoDeTraslado(
  valor: string,
  proyectos: OperationalProjectRow[],
): { projectId: number; clientId: number } | { clientId: number } | { trasladoDe: "INTERNO" } | null {
  if (valor === OFICINA) return { trasladoDe: "INTERNO" };
  if (valor.startsWith("s:")) {
    const id = Number(valor.slice(2));
    return id > 0 ? { clientId: id } : null;
  }
  const p = proyectos.find((x) => String(x.id) === valor);
  return p ? { projectId: p.id, clientId: p.client.id } : null;
}

type Props = {
  token: string;
  titulo: string;
  /** Si el título no alcanza, la API busca aquí el nombre del cliente. */
  indicaciones?: string;
  proyectos: OperationalProjectRow[];
  /** Clientes de servicio (id del cliente de operación). */
  clientesServicio?: Array<{ id: number; nombre: string }>;
  /** Lo elegido: id del proyecto, `s:<id>` u `oficina` ("" = nada). */
  value: string;
  onChange: (proyectoId: string) => void;
  /** Espera después de la última tecla antes de preguntar. */
  esperaMs?: number;
};

const OTRO = "otro-cliente";
const OFICINA = "oficina";

export default function TrasladoDestino({ token, titulo, indicaciones = "", proyectos, clientesServicio = [], value, onChange, esperaMs = 500 }: Props) {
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
      fetchPropuestaDeTraslado(token, titulo.trim(), indicaciones.trim())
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
    // onChange y tocado no disparan otra consulta: solo lo escrito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [traslado, titulo, indicaciones, token, esperaMs]);

  if (!traslado || !respuesta?.esTraslado) return null;
  const p = respuesta.propuesta;
  const soloCliente = p && p.proyectoId == null && !todos;
  const lista = soloCliente ? proyectos.filter((x) => x.client.id === p.clienteId) : proyectos;
  const elegido = proyectos.find((x) => String(x.id) === value);
  const servicio = value.startsWith("s:") ? clientesServicio.find((c) => `s:${c.id}` === value) : undefined;

  let nota: string;
  if (value === OFICINA) nota = "De oficina: sin proyecto ni cliente, su pasaje queda en Operativo.";
  else if (servicio) nota = `Su pasaje y sus gastos entran al cliente de servicio ${servicio.nombre}.`;
  else if (elegido && p?.proyectoId && String(p.proyectoId) === value && !tocado) nota = `Lo propuso el título: ${p.texto}. Cámbialo si no es.`;
  else if (elegido) nota = `Su pasaje y sus gastos entran a «${elegido.title}».`;
  else if (p && p.proyectoId == null) nota = `Parece de ${p.cliente}: elige cuál de sus proyectos.`;
  else if (respuesta.exigir)
    nota = "¿De qué es? Pon el cliente o el lugar en el título, por ejemplo «Traslado Tlaxcala», o elige el proyecto, el cliente de servicio o «De oficina». Si el cliente no está dado de alta, elige «De oficina» y luego se liga.";
  else nota = "Sin proyecto, su pasaje queda en Operativo.";

  return (
    <Field label="¿De qué es este traslado?" required={respuesta.exigir} hint={nota} fullWidth>
      <Select
        aria-label="¿De qué es este traslado?"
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
        <option value="">Elige de qué es</option>
        <optgroup label="Proyectos">
          {lista.map((x) => (
            <option key={x.id} value={String(x.id)}>
              {x.title} · {x.client.name}
            </option>
          ))}
        </optgroup>
        {soloCliente ? (
          <option value={OTRO}>Otro cliente…</option>
        ) : (
          <>
            {clientesServicio.length ? (
              <optgroup label="Clientes de servicio">
                {clientesServicio.map((c) => (
                  <option key={c.id} value={`s:${c.id}`}>
                    {c.nombre} · cliente de servicio
                  </option>
                ))}
              </optgroup>
            ) : null}
            <option value={OFICINA}>De oficina (interno)</option>
          </>
        )}
      </Select>
    </Field>
  );
}
