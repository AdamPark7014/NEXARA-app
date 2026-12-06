"use client";

import { useCallback, useEffect, useState } from "react";
import Section from "@/components/ui/Section";
import Button from "@/components/ui/Button";
import InlineAlert from "@/components/ui/InlineAlert";
import { Tag } from "@/components/ui/DataTable";
import { toast } from "@/components/Toast";
import { erpFetch, formatApiError } from "@/lib/erp-api";
import { ROLE_LABELS, type RoleKey } from "@/lib/rbac/roles";
import s from "./reglas.module.css";

type Paso = { paso: number; rolKey: string; etiqueta: string; montoDesde: number | null };
type Flujo = { flujo: string; etiqueta: string; esPorOmision: boolean; pasos: Paso[]; fabrica: Paso[]; desde: string | null };
type PasoBorrador = { rolKey: string; etiqueta: string; montoDesde: string };

const MAX_PASOS = 6;
/** Mismos roles que acepta la API (`ROLES_APROBADORES`): ni cliente ni super admin firman una cadena. */
const ROLES_QUE_FIRMAN = (Object.keys(ROLE_LABELS) as RoleKey[]).filter((r) => r !== "cliente" && r !== "super_admin");

const pesos = (n: number) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 2 });
const nombreRol = (r: string) => ROLE_LABELS[r as RoleKey] ?? r;
const aBorrador = (pasos: Paso[]): PasoBorrador[] =>
  pasos.map((p) => ({ rolKey: p.rolKey, etiqueta: p.etiqueta, montoDesde: p.montoDesde == null ? "" : String(p.montoDesde) }));

function esFlujo(x: unknown): x is Flujo {
  return Boolean(x) && typeof x === "object" && Array.isArray((x as Flujo).pasos) && typeof (x as Flujo).flujo === "string";
}

/**
 * «Quién firma» en Reglas de la empresa: la cadena de viáticos, vehículos y multas
 * (`GET/PUT /api/reglas-aprobacion`). Un cambio aplica a lo que se pida desde ese momento; lo que ya
 * iba en camino termina con la cadena con la que nació. Solo dirección edita.
 */
export default function QuienFirma({ token, puedeEditar }: { token: string; puedeEditar: boolean }) {
  const [flujos, setFlujos] = useState<Flujo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [editando, setEditando] = useState<string | null>(null);
  const [borrador, setBorrador] = useState<PasoBorrador[]>([]);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const data = await erpFetch<unknown>("reglas-aprobacion", token);
      setFlujos(Array.isArray(data) ? data.filter(esFlujo) : []);
    } catch (e) {
      setError(formatApiError(e, "No se pudo cargar quién firma cada flujo."));
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function guardar(flujo: Flujo, pasos: PasoBorrador[] | null) {
    if (guardando) return;
    setGuardando(true);
    try {
      const r = await erpFetch<Flujo>(`reglas-aprobacion/${encodeURIComponent(flujo.flujo)}`, token, {
        method: "PUT",
        body: JSON.stringify({ pasos: pasos ?? [] }),
      });
      if (esFlujo(r)) setFlujos((l) => l.map((f) => (f.flujo === flujo.flujo ? r : f)));
      setEditando(null);
      toast.success(pasos ? `${flujo.etiqueta}: cadena guardada. Aplica a lo que se pida desde ahora.` : `${flujo.etiqueta}: de vuelta a la cadena de fábrica`);
    } catch (e) {
      toast.error(formatApiError(e, "No se pudo guardar la cadena."));
    } finally {
      setGuardando(false);
    }
  }

  const cambiarPaso = (i: number, cambio: Partial<PasoBorrador>) =>
    setBorrador((b) => b.map((p, j) => (j === i ? { ...p, ...cambio } : p)));
  const mover = (i: number, d: -1 | 1) =>
    setBorrador((b) => {
      const j = i + d;
      if (j < 0 || j >= b.length) return b;
      const c = [...b];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });

  if (error) {
    return (
      <Section title="Quién firma">
        <InlineAlert
          variant="warning"
          message={error}
          action={
            <Button size="sm" variant="ghost" onClick={() => void cargar()}>
              Reintentar
            </Button>
          }
        />
      </Section>
    );
  }
  if (!flujos.length) return null;

  return (
    <Section title="Quién firma">
      <p className={s.ayuda}>
        Los pasos se firman en orden. Un paso con monto mínimo solo aplica desde ese monto. Lo que ya iba en camino termina con la
        cadena con la que se pidió.
      </p>
      <ul className={s.lista}>
        {flujos.map((f) => {
          const abierto = editando === f.flujo;
          return (
            <li key={f.flujo} className={s.fila}>
              <div className={s.texto}>
                <span className={s.etiqueta} id={`firma-${f.flujo}`}>
                  {f.etiqueta}
                </span>
                {!abierto && (
                  <ol className={s.pasos} aria-labelledby={`firma-${f.flujo}`}>
                    {f.pasos.map((p) => (
                      <li key={p.paso}>
                        {p.etiqueta} · {nombreRol(p.rolKey)}
                        {p.montoDesde != null ? ` · desde ${pesos(p.montoDesde)}` : ""}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
              {!abierto ? (
                <div className={s.control}>
                  {f.esPorOmision ? <Tag variant="neutral">De fábrica</Tag> : <Tag variant="accent">Ajustado</Tag>}
                  {puedeEditar && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setEditando(f.flujo);
                        setBorrador(aBorrador(f.pasos));
                      }}
                    >
                      Cambiar
                    </Button>
                  )}
                  {puedeEditar && !f.esPorOmision && (
                    <Button size="sm" variant="ghost" disabled={guardando} onClick={() => void guardar(f, null)}>
                      Volver a la de fábrica
                    </Button>
                  )}
                </div>
              ) : (
                <div className={s.editor}>
                  {borrador.map((p, i) => (
                    <fieldset key={i} className={s.paso}>
                      <legend className={s.etiqueta}>Paso {i + 1}</legend>
                      <label className={s.campo}>
                        <span>Nombre del paso</span>
                        <input
                          className={s.inputAncho}
                          value={p.etiqueta}
                          maxLength={120}
                          onChange={(e) => cambiarPaso(i, { etiqueta: e.target.value })}
                        />
                      </label>
                      <label className={s.campo}>
                        <span>Quién firma</span>
                        <select className={s.inputAncho} value={p.rolKey} onChange={(e) => cambiarPaso(i, { rolKey: e.target.value })}>
                          {ROLES_QUE_FIRMAN.map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className={s.campo}>
                        <span>Desde (MXN, opcional)</span>
                        <input
                          className={s.input}
                          type="number"
                          min={0}
                          step="0.01"
                          inputMode="decimal"
                          value={p.montoDesde}
                          onChange={(e) => cambiarPaso(i, { montoDesde: e.target.value })}
                        />
                      </label>
                      <div className={s.control}>
                        <Button size="sm" variant="ghost" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={`Subir el paso ${i + 1}`}>
                          Subir
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={i === borrador.length - 1}
                          onClick={() => mover(i, 1)}
                          aria-label={`Bajar el paso ${i + 1}`}
                        >
                          Bajar
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={borrador.length === 1}
                          onClick={() => setBorrador((b) => b.filter((_, j) => j !== i))}
                          aria-label={`Quitar el paso ${i + 1}`}
                        >
                          Quitar
                        </Button>
                      </div>
                    </fieldset>
                  ))}
                  <div className={s.control}>
                    {borrador.length < MAX_PASOS && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setBorrador((b) => [...b, { rolKey: "ceo", etiqueta: "Autorización", montoDesde: "" }])}
                      >
                        Agregar paso
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" disabled={guardando} onClick={() => setEditando(null)}>
                      Cancelar
                    </Button>
                    <Button size="sm" variant="primary" disabled={guardando} onClick={() => void guardar(f, borrador)}>
                      Guardar cadena
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
