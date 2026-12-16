"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import PageHeader from "@/components/ui/PageHeader";
import Section from "@/components/ui/Section";
import Button from "@/components/ui/Button";
import InlineAlert from "@/components/ui/InlineAlert";
import { Tag } from "@/components/ui/DataTable";
import { SkeletonRows } from "@/components/base";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import { erpFetch, formatApiError } from "@/lib/erp-api";
import s from "./reglas.module.css";
import QuienFirma from "./QuienFirma";

type Parametro = {
  clave: string;
  etiqueta: string;
  ayuda: string;
  grupo: string;
  tipo: "hora" | "entero" | "decimal" | "lista";
  /** Solo `lista`: lo que se puede marcar. Se guarda como claves separadas por coma. */
  opciones?: Array<{ valor: string; etiqueta: string }>;
  porOmision: string | number;
  min?: number;
  max?: number;
  unidad?: string;
  valor: string | number;
  esPorOmision: boolean;
  /** Ya lo lee el sistema; si no, se enseña como «aún fijo» y no se edita. */
  activo?: boolean;
};

/**
 * Reglas de la empresa (`/erp/settings/reglas`): horario, radios, fotos y avisos que antes estaban
 * fijos en el código. La API valida y guarda (`PUT /api/parametros/:clave`); vacío = valor de fábrica.
 * Solo dirección guarda; los demás las ven.
 */
/** «ing_campo, ing_soporte» → ["ing_campo", "ing_soporte"]. */
function clavesDe(valor: string): string[] {
  return valor
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

export default function ReglasEmpresaPage() {
  const { user } = useUser();
  const token = user?.token ?? "";
  const puedeEditar = Boolean(user?.isSuperAdmin);
  const [lista, setLista] = useState<Parametro[]>([]);
  const [borrador, setBorrador] = useState<Record<string, string>>({});
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    setCargando(true);
    setError(null);
    try {
      const data = await erpFetch<Parametro[]>("parametros", token);
      setLista(data ?? []);
      setBorrador({});
    } catch (e) {
      setError(formatApiError(e, "No se pudieron cargar las reglas."));
    } finally {
      setCargando(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const grupos = useMemo(() => {
    const m = new Map<string, Parametro[]>();
    for (const p of lista) m.set(p.grupo, [...(m.get(p.grupo) ?? []), p]);
    return [...m.entries()];
  }, [lista]);

  async function guardar(p: Parametro, valor: string) {
    if (guardando) return;
    setGuardando(p.clave);
    try {
      const r = await erpFetch<{ valor: string | number; esPorOmision: boolean }>(`parametros/${encodeURIComponent(p.clave)}`, token, {
        method: "PUT",
        body: JSON.stringify({ valor }),
      });
      setLista((l) => l.map((x) => (x.clave === p.clave ? { ...x, valor: r.valor, esPorOmision: r.esPorOmision } : x)));
      setBorrador((b) => {
        const { [p.clave]: _, ...resto } = b;
        return resto;
      });
      toast.success(r.esPorOmision ? `${p.etiqueta}: de vuelta al valor de fábrica` : `${p.etiqueta}: guardado`);
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar."));
    } finally {
      setGuardando(null);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Core · Configuración"
        title="Reglas de la empresa"
        subtitle="Lo que antes estaba fijo en el sistema. Las marcadas «Aún fijo» se irán abriendo; las demás aplican en la web y en las apps al volver a abrirlas."
        density="ops"
        backHref="/erp/settings"
        backLabel="Configuración"
      />
      {!puedeEditar && <InlineAlert variant="info" message="Solo dirección cambia estas reglas. Aquí puedes consultarlas." />}
      {error && (
        <InlineAlert
          variant="warning"
          message={error}
          action={
            <Button size="sm" variant="ghost" onClick={() => void cargar()}>
              Reintentar
            </Button>
          }
        />
      )}
      {cargando && !lista.length ? (
        <SkeletonRows rows={6} />
      ) : (
        grupos.map(([grupo, params]) => (
          <Section key={grupo} title={grupo}>
            <ul className={s.lista}>
              {params.map((p) => {
                const actual = borrador[p.clave] ?? String(p.valor);
                const cambiado = borrador[p.clave] != null && borrador[p.clave] !== String(p.valor);
                const id = `param-${p.clave}`;
                const editable = puedeEditar && Boolean(p.activo);
                return (
                  <li key={p.clave} className={s.fila}>
                    <div className={s.texto}>
                      {p.tipo === "lista" ? (
                        <span className={s.etiqueta}>{p.etiqueta}</span>
                      ) : (
                        <label htmlFor={id} className={s.etiqueta}>
                          {p.etiqueta}
                        </label>
                      )}
                      <span className={s.ayuda}>{p.ayuda}</span>
                    </div>
                    <div className={p.tipo === "lista" ? `${s.control} ${s.controlAncho}` : s.control}>
                      {p.tipo === "lista" ? (
                        <fieldset className={s.opciones} disabled={!editable || guardando === p.clave}>
                          <legend className={s.soloLector}>{p.etiqueta}</legend>
                          {(p.opciones ?? []).map((o) => {
                            const marcadas = clavesDe(actual);
                            return (
                              <label key={o.valor} className={s.opcion}>
                                <input
                                  type="checkbox"
                                  checked={marcadas.includes(o.valor)}
                                  onChange={(e) =>
                                    setBorrador((b) => ({
                                      ...b,
                                      [p.clave]: (p.opciones ?? [])
                                        .map((x) => x.valor)
                                        .filter((v) => (v === o.valor ? e.target.checked : marcadas.includes(v)))
                                        .join(", "),
                                    }))
                                  }
                                />
                                <span>{o.etiqueta}</span>
                              </label>
                            );
                          })}
                        </fieldset>
                      ) : (
                        <input
                          id={id}
                          className={s.input}
                          type={p.tipo === "hora" ? "time" : "number"}
                          step={p.tipo === "decimal" ? "0.05" : p.tipo === "entero" ? "1" : undefined}
                          min={p.min}
                          max={p.max}
                          value={actual}
                          disabled={!editable || guardando === p.clave}
                          onChange={(e) => setBorrador((b) => ({ ...b, [p.clave]: e.target.value }))}
                        />
                      )}
                      {p.unidad && <span className={s.unidad}>{p.unidad}</span>}
                      {!p.activo ? (
                        <Tag variant="neutral">Aún fijo en el sistema</Tag>
                      ) : p.esPorOmision ? (
                        <Tag variant="neutral">De fábrica</Tag>
                      ) : (
                        <Tag variant="accent">Ajustado</Tag>
                      )}
                      {editable && cambiado && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={guardando === p.clave || (p.tipo === "lista" && !clavesDe(actual).length)}
                          onClick={() => void guardar(p, actual)}
                        >
                          Guardar
                        </Button>
                      )}
                      {editable && !p.esPorOmision && !cambiado && (
                        <Button size="sm" variant="ghost" disabled={guardando === p.clave} onClick={() => void guardar(p, "")}>
                          {p.tipo === "lista" ? "Volver a los de fábrica" : `Volver a ${String(p.porOmision)}`}
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Section>
        ))
      )}
      <QuienFirma token={token} puedeEditar={puedeEditar} />
    </>
  );
}
