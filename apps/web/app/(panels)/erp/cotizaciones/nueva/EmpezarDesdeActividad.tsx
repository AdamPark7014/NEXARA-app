"use client";

/**
 * «Para hacer una cotización se debe de iniciar la actividad de la cotización» (Adam, 18-12-2026). Antes del editor:
 * se elige la actividad (ya iniciada, o se inicia aquí) o se crea la propia y se inicia en el mismo paso. El editor
 * abre con `?activityId=`, y la API no deja cotizar desde una actividad sin iniciar.
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/components/UserContext";
import { Alert, Button, ButtonLink, Field, Input, PageHead } from "@/components/base";
import { actividadesParaCotizar, type ActividadParaCotizar } from "@/lib/cotizaciones-api";
import { formatApiError } from "@/lib/erp-api";
import { createMyActivity, iniciarMiActividad } from "@/lib/my-activities-api";
import s from "./EmpezarDesdeActividad.module.css";

/** El editor con la actividad, conservando la plantilla o el proyecto con que se llegó. */
export function rutaDelEditor(activityId: number, resto: URLSearchParams): string {
  const qs = new URLSearchParams(resto);
  qs.set("activityId", String(activityId));
  return `/erp/cotizaciones/nueva?${qs.toString()}`;
}

export default function EmpezarDesdeActividad({ resto }: { resto: URLSearchParams }) {
  const { token, user } = useUser();
  const router = useRouter();
  const [lista, setLista] = useState<ActividadParaCotizar[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<number | "nueva" | null>(null);
  const [que, setQue] = useState("");

  const cargar = useCallback(async () => {
    if (!token) return;
    try {
      setLista(await actividadesParaCotizar(token));
    } catch (e) {
      setLista([]);
      setError(formatApiError(e, "No se pudieron cargar tus actividades."));
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  async function iniciarYCotizar(id: number) {
    if (!token) return;
    setOcupado(id);
    setError(null);
    try {
      await iniciarMiActividad(token, id);
      router.push(rutaDelEditor(id, resto));
    } catch (e) {
      setError(formatApiError(e, "No se pudo iniciar la actividad."));
      setOcupado(null);
    }
  }

  async function crearEIniciar() {
    const titulo = que.trim();
    if (!token || !user?.id || titulo.length < 6) return;
    setOcupado("nueva");
    setError(null);
    try {
      const creada = await createMyActivity(token, {
        titulo: (/^cotizaci/i.test(titulo) ? titulo : `Cotización ${titulo}`).slice(0, 200),
        descripcion: "Hacer la cotización y enviársela al cliente.",
        coreKind: "comercial",
        activityType: "INTERNAL",
        creadoPorId: Number(user.id),
        responsableId: Number(user.id),
        fechaInicio: new Date().toISOString(),
      });
      await iniciarMiActividad(token, creada.id);
      router.push(rutaDelEditor(creada.id, resto));
    } catch (e) {
      setError(formatApiError(e, "No se pudo crear la actividad."));
      setOcupado(null);
    }
  }

  return (
    <div className={s.pagina}>
      <PageHead
        title="Nueva cotización"
        description="Toda cotización sale de su actividad: inicia la actividad y luego cotiza. Al enviar la cotización al cliente, esa actividad queda hecha."
      />
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {lista === null ? (
        <p className={s.meta}>Cargando tus actividades…</p>
      ) : lista.length ? (
        <ul className={s.lista} aria-label="Tus actividades de cotización">
          {lista.map((a) => (
            <li key={a.id} className={s.fila}>
              <div className={s.dato}>
                <p className={s.titulo}>{a.titulo}</p>
                <p className={s.meta}>
                  {a.anNumber} · {a.iniciada ? "Iniciada" : a.estatus}
                </p>
              </div>
              {a.iniciada ? (
                <ButtonLink href={rutaDelEditor(a.id, resto)} variant="primary">
                  Cotizar
                </ButtonLink>
              ) : (
                <Button type="button" onClick={() => void iniciarYCotizar(a.id)} disabled={ocupado !== null}>
                  {ocupado === a.id ? "Iniciando…" : "Iniciar y cotizar"}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className={s.meta}>No tienes actividades de cotización abiertas.</p>
      )}

      <div className={s.nueva}>
        <div className={s.campo}>
          <Field label="¿Otra cotización? Crea tu actividad" hint="Qué vas a cotizar y para quién. Ej.: cámaras para la bodega de IPADE.">
            <Input value={que} onChange={(e) => setQue(e.target.value)} maxLength={180} aria-label="Qué vas a cotizar y para quién" />
          </Field>
        </div>
        <Button type="button" variant="primary" className={s.boton} onClick={() => void crearEIniciar()} disabled={ocupado !== null || que.trim().length < 6}>
          {ocupado === "nueva" ? "Creando…" : "Crear, iniciar y cotizar"}
        </Button>
      </div>
    </div>
  );
}
