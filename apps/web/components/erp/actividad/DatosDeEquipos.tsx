"use client";

import { useEffect, useState } from "react";
import { Button, Input, RecordSection } from "@/components/base";
import { useUser } from "@/components/UserContext";
import { equiposDeActividad, guardarDatosDeEquipo, type EquipoDeActividad } from "@/lib/equipos-api";
import { puntosDeEquipo } from "@/lib/equipos-api";
import s from "./DatosDeEquipos.module.css";

type Fila = Record<string, string>;

function aFilas(e: EquipoDeActividad): Fila[] {
  return Array.from({ length: e.cantidad }, (_, i) =>
    Object.fromEntries(e.campos.map((c) => [c.clave, e.valores[i]?.[c.clave] != null ? String(e.valores[i][c.clave]) : ""])),
  );
}

/**
 * Los equipos de la actividad y lo que se llena en sitio de cada unidad (serie, IP, ubicación, contador…).
 * Modelo único de actividades, Adam 18-12-2026. Sin equipos no se pinta.
 */
export default function DatosDeEquipos({ activityId, puedeLlenar }: { activityId: number; puedeLlenar: boolean }) {
  const { user } = useUser();
  const token = user?.token ?? "";
  const [equipos, setEquipos] = useState<EquipoDeActividad[]>([]);
  const [borrador, setBorrador] = useState<Record<number, Fila[]>>({});
  const [guardando, setGuardando] = useState<number | null>(null);
  const [aviso, setAviso] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!token || !activityId) return;
    let vivo = true;
    equiposDeActividad(token, activityId)
      .then((r) => {
        if (!vivo) return;
        setEquipos(r);
        setBorrador(Object.fromEntries(r.map((e) => [e.id, aFilas(e)])));
      })
      .catch(() => vivo && setEquipos([]));
    return () => {
      vivo = false;
    };
  }, [token, activityId]);

  if (!equipos.length) return null;

  const guardar = async (e: EquipoDeActividad) => {
    setGuardando(e.id);
    setAviso((a) => ({ ...a, [e.id]: "" }));
    try {
      const filas = borrador[e.id] ?? [];
      const valores = filas.map((f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim() !== "")));
      await guardarDatosDeEquipo(token, activityId, e.id, valores);
      setAviso((a) => ({ ...a, [e.id]: "Guardado." }));
    } catch (err) {
      setAviso((a) => ({ ...a, [e.id]: err instanceof Error ? err.message : "No se pudo guardar." }));
    } finally {
      setGuardando(null);
    }
  };

  return (
    <RecordSection title="Equipos" subtitle={puedeLlenar ? "Llena los datos de cada equipo en sitio." : "Lo que se registró de cada equipo."}>
      <div className={s.lista}>
        {equipos.map((e) => {
          const nombres = puntosDeEquipo(e.nombre, e.cantidad);
          const filas = borrador[e.id] ?? aFilas(e);
          return (
            <section key={e.id} className={s.equipo} aria-label={e.nombre}>
              <h3 className={s.titulo}>
                {e.nombre} <span>× {e.cantidad}</span>
              </h3>
              {!puedeLlenar ? (
                // Solo lectura: una tabla (una fila por unidad) se lee de un vistazo y no repite etiquetas (capataz 19-12).
                <div className={s.tablaWrap}>
                  <table className={s.tabla}>
                    <thead>
                      <tr>
                        <th scope="col">Unidad</th>
                        {e.campos.map((c) => (
                          <th key={c.clave} scope="col">
                            {c.etiqueta}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {filas.map((f, i) => (
                        <tr key={i}>
                          <th scope="row">{nombres[i]}</th>
                          {e.campos.map((c) => (
                            <td key={c.clave} className={f[c.clave] ? undefined : s.vacia}>
                              {f[c.clave] || "—"}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
              <div className={s.unidades}>
                {filas.map((f, i) => (
                  <fieldset key={i} className={s.unidad}>
                    <legend className={s.unidadNombre}>{nombres[i]}</legend>
                    <div className={s.campos}>
                      {e.campos.map((c) => (
                        <label key={c.clave} className={s.campo}>
                          <span className={s.etiqueta}>{c.etiqueta}</span>
                          {puedeLlenar ? (
                            <Input
                              aria-label={`${c.etiqueta} de ${nombres[i]}`}
                              inputMode={c.tipo === "numero" ? "decimal" : undefined}
                              value={f[c.clave] ?? ""}
                              maxLength={200}
                              onChange={(ev) =>
                                setBorrador((b) => ({
                                  ...b,
                                  [e.id]: filas.map((x, j) => (j === i ? { ...x, [c.clave]: ev.target.value } : x)),
                                }))
                              }
                            />
                          ) : (
                            <span className={s.valor}>{f[c.clave] || "—"}</span>
                          )}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
              </div>
              )}
              {puedeLlenar ? (
                <div className={s.acciones}>
                  {aviso[e.id] ? <span role="status">{aviso[e.id]}</span> : null}
                  <Button size="sm" variant="secondary" loading={guardando === e.id} onClick={() => void guardar(e)}>
                    Guardar datos
                  </Button>
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </RecordSection>
  );
}
