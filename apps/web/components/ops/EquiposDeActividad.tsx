"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input, Select } from "@/components/base";
import {
  agregarEquipoAlCatalogo,
  buscarEquipos,
  nombreDeEquipo,
  type EquipoDelCatalogo,
  type EquipoElegido,
  type FamiliaEquipo,
} from "@/lib/equipos-api";
import s from "./EquiposDeActividad.module.css";

/**
 * Equipos de la actividad (Adam, 18-12-2026: «que no solo sean cámaras… que se puedan buscar como en un
 * catálogo, le puedas poner otro»). Se buscan en el catálogo; si no está, «Agregar otro» lo da de alta.
 * Cada unidad se vuelve un punto a documentar con fotos, y en sitio se llenan los campos de su familia.
 */
export default function EquiposDeActividad({
  token,
  value,
  onChange,
  disabled,
}: {
  token: string;
  value: EquipoElegido[];
  onChange: (v: EquipoElegido[]) => void;
  disabled?: boolean;
}) {
  const [q, setQ] = useState("");
  const [familias, setFamilias] = useState<FamiliaEquipo[]>([]);
  const [resultados, setResultados] = useState<EquipoDelCatalogo[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [otro, setOtro] = useState<{ familia: string; nombre: string; marca: string; modelo: string } | null>(null);
  const [guardandoOtro, setGuardandoOtro] = useState(false);

  useEffect(() => {
    if (!token) return;
    let vivo = true;
    setBuscando(true);
    const t = setTimeout(() => {
      buscarEquipos(token, q)
        .then((r) => {
          if (!vivo) return;
          setFamilias(r.familias);
          setResultados(r.equipos);
          setError(null);
        })
        .catch(() => vivo && setError("No se pudo cargar el catálogo. Intenta de nuevo."))
        .finally(() => vivo && setBuscando(false));
    }, 250);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [token, q]);

  const nombreFamilia = (clave: string) => familias.find((f) => f.clave === clave)?.nombre ?? "Otro";

  const poner = (e: EquipoDelCatalogo) => {
    const nombre = nombreDeEquipo(e);
    const ya = value.findIndex((x) => x.clave === e.clave);
    if (ya >= 0) {
      onChange(value.map((x, i) => (i === ya ? { ...x, cantidad: Math.min(200, x.cantidad + 1) } : x)));
    } else {
      onChange([...value, { clave: e.clave, familia: e.familia, nombre, cantidad: 1 }]);
    }
  };

  const guardarOtro = async () => {
    if (!otro || otro.nombre.trim().length < 2) return;
    setGuardandoOtro(true);
    setError(null);
    try {
      const nuevo = await agregarEquipoAlCatalogo(token, otro);
      poner(nuevo);
      setOtro(null);
      setQ("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo agregar el equipo.");
    } finally {
      setGuardandoOtro(false);
    }
  };

  const unidades = value.reduce((n, e) => n + e.cantidad, 0);

  return (
    <div className={s.equipos}>
      {value.length ? (
        <ul className={s.elegidos} aria-label="Equipos de la actividad">
          {value.map((e, i) => (
            <li key={`${e.clave ?? e.nombre}-${i}`} className={s.elegido}>
              <span className={s.elegidoNombre}>
                <strong>{e.nombre}</strong>
                <small>{nombreFamilia(e.familia)}</small>
              </span>
              <span className={s.cantidad}>
                <Button
                  icon
                  size="sm"
                  aria-label={`Uno menos de ${e.nombre}`}
                  disabled={disabled || e.cantidad <= 1}
                  onClick={() => onChange(value.map((x, j) => (j === i ? { ...x, cantidad: x.cantidad - 1 } : x)))}
                >
                  −
                </Button>
                <strong aria-live="polite">{e.cantidad}</strong>
                <Button
                  icon
                  size="sm"
                  aria-label={`Uno más de ${e.nombre}`}
                  disabled={disabled || e.cantidad >= 200}
                  onClick={() => onChange(value.map((x, j) => (j === i ? { ...x, cantidad: x.cantidad + 1 } : x)))}
                >
                  +
                </Button>
              </span>
              <Button variant="tertiary" size="sm" disabled={disabled} onClick={() => onChange(value.filter((_, j) => j !== i))}>
                Quitar
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {unidades ? (
        <p className={s.nota}>
          Se pedirá foto de {unidades === 1 ? "1 punto" : `${unidades} puntos`} y, en sitio, sus datos (serie, IP, ubicación…).
        </p>
      ) : null}

      <Field label="Buscar en el catálogo">
        <Input
          value={q}
          disabled={disabled}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Cámara, impresora, switch, UPS, marca o modelo…"
          autoComplete="off"
        />
      </Field>
      <ul className={s.resultados} aria-label="Equipos del catálogo" aria-busy={buscando}>
        {resultados.map((e) => (
          <li key={e.clave}>
            <button type="button" className={s.resultado} disabled={disabled} onClick={() => poner(e)}>
              <span>{nombreDeEquipo(e)}</span>
              <small>{nombreFamilia(e.familia)}</small>
            </button>
          </li>
        ))}
      </ul>
      {!buscando && !resultados.length && !error ? <p className={s.nota}>No está en el catálogo. Agrégalo abajo.</p> : null}
      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}

      {otro ? (
        <div className={s.otro} role="group" aria-label="Agregar otro equipo">
          <div className={s.otroCampos}>
            <Field label="Familia" required>
              <Select value={otro.familia} onChange={(e) => setOtro({ ...otro, familia: e.target.value })}>
                {familias.map((f) => (
                  <option key={f.clave} value={f.clave}>
                    {f.nombre}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Nombre" required>
              <Input value={otro.nombre} maxLength={120} onChange={(e) => setOtro({ ...otro, nombre: e.target.value })} placeholder="Ej. Impresora térmica" />
            </Field>
            <Field label="Marca" optional>
              <Input value={otro.marca} maxLength={80} onChange={(e) => setOtro({ ...otro, marca: e.target.value })} />
            </Field>
            <Field label="Modelo" optional>
              <Input value={otro.modelo} maxLength={120} onChange={(e) => setOtro({ ...otro, modelo: e.target.value })} />
            </Field>
          </div>
          <div className={s.otroAcciones}>
            <Button variant="tertiary" size="sm" onClick={() => setOtro(null)} disabled={guardandoOtro}>
              Cancelar
            </Button>
            <Button variant="primary" size="sm" loading={guardandoOtro} disabled={otro.nombre.trim().length < 2} onClick={() => void guardarOtro()}>
              Agregar y poner
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="secondary"
          size="sm"
          disabled={disabled}
          onClick={() => setOtro({ familia: familias[familias.length - 1]?.clave ?? "otros", nombre: q.trim(), marca: "", modelo: "" })}
        >
          Agregar otro
        </Button>
      )}
    </div>
  );
}
