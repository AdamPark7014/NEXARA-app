"use client";

import { useState } from "react";
import AutorenewRoundedIcon from "@mui/icons-material/AutorenewRounded";
import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import NotificationsNoneRoundedIcon from "@mui/icons-material/NotificationsNoneRounded";
import { Badge, Button, LinkButton } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import { elDia } from "@/lib/almacen-resumen-api";
import { formatApiError } from "@/lib/erp-api";
import {
  ETIQUETA_PARA,
  moverDevolucion,
  recordarDevolucion,
  sePuedeAvisar,
  sumarDias,
  textoDelKit,
  type HerramientaTarde,
  type ResumenHerramientas,
} from "@/lib/herramientas-api";
import s from "./herramientas.module.css";

/** Cuántos días más da «Renovar»: lo de todos los días. Otra cosa se elige en «Otra fecha». */
const DIAS_DE_RENOVACION = 2;
const KITS_A_LA_VISTA = 6;
const primero = (nombre: string) => nombre.trim().split(/\s+/)[0] || nombre;

/** A un lado: lo que no ha vuelto y el kit de cada quien. */
export default function Lateral({
  token,
  datos,
  puedeDecidir,
  onCambio,
  onVerPrestamo,
  onVerKits,
  onOtraFecha,
}: {
  token: string;
  datos: ResumenHerramientas;
  puedeDecidir: boolean;
  onCambio: () => Promise<void> | void;
  onVerPrestamo: (id: number) => void;
  /** Sin él, los kits se leen pero no se abren. */
  onVerKits?: () => void;
  onOtraFecha: (h: HerramientaTarde) => void;
}) {
  const [elegida, setElegida] = useState<number | null>(null);
  const [haciendo, setHaciendo] = useState<"avisar" | "renovar" | null>(null);
  const h = datos.tarde.find((x) => x.id === elegida) ?? datos.tarde[0] ?? null;
  const otras = datos.tarde.filter((x) => x.id !== h?.id);
  const [todos, setTodos] = useState(false);
  const kits = todos ? datos.kits : datos.kits.slice(0, KITS_A_LA_VISTA);

  const hacer = async (que: "avisar" | "renovar", accion: () => Promise<string>) => {
    if (haciendo) return;
    setHaciendo(que);
    try {
      toast.success(await accion());
      await onCambio();
    } catch (e) {
      toast.error(formatApiError(e, que === "avisar" ? "No se pudo avisar" : "No se pudo renovar"));
    } finally {
      setHaciendo(null);
    }
  };

  return (
    <aside className={s.lateral} aria-label="Lo que no ha vuelto y los kits">
      {h ? (
        <section className={s.tarde} aria-labelledby="herramienta-tarde">
          <div className={s.quien}>
            <Persona nombre={h.persona.nombre} avatarUrl={h.persona.avatarUrl} tam={40} />
            <div className={s.texto}>
              <h2 id="herramienta-tarde">{h.herramienta} no ha vuelto</h2>
              <p>
                {h.persona.nombre} · debía regresar {elDia(h.vuelve, datos.hoy)}
              </p>
            </div>
          </div>
          <dl className={s.fichas}>
            <div>
              <dt>Para qué</dt>
              <dd>{h.para ? (h.para.nombre ?? ETIQUETA_PARA[h.para.tipo].texto) : "Préstamo suelto"}</dd>
            </div>
            <div>
              <dt>Días de atraso</dt>
              <dd>{h.dias}</dd>
            </div>
          </dl>
          {puedeDecidir && !h.esMia ? (
            <div className={s.dos}>
              <Button
                variant="secondary"
                iconStart={<NotificationsNoneRoundedIcon aria-hidden />}
                loading={haciendo === "avisar"}
                disabled={Boolean(haciendo) || !sePuedeAvisar(h.avisadoEl)}
                onClick={() =>
                  void hacer("avisar", async () => {
                    await recordarDevolucion(token, h.id);
                    return `Se le avisó a ${primero(h.persona.nombre)}.`;
                  })
                }
              >
                {sePuedeAvisar(h.avisadoEl) ? "Avisarle" : "Ya se le avisó"}
              </Button>
              <Button
                variant="primary"
                iconStart={<AutorenewRoundedIcon aria-hidden />}
                loading={haciendo === "renovar"}
                disabled={Boolean(haciendo)}
                onClick={() =>
                  void hacer("renovar", async () => {
                    const { vuelve } = await moverDevolucion(token, h.id, sumarDias(datos.hoy, DIAS_DE_RENOVACION));
                    return `Renovada: la devuelve ${elDia(vuelve, datos.hoy)}.`;
                  })
                }
              >
                Renovar {DIAS_DE_RENOVACION} días
              </Button>
            </div>
          ) : null}
          <div className={s.enlaces}>
            {puedeDecidir && !h.esMia ? <LinkButton onClick={() => onOtraFecha(h)}>Otra fecha</LinkButton> : null}
            <LinkButton onClick={() => onVerPrestamo(h.id)}>{puedeDecidir ? "Ya volvió: recibirla" : "Ver el préstamo"}</LinkButton>
          </div>
          {puedeDecidir && h.esMia ? <p className={s.nota}>La traes tú: la fecha te la mueve dirección.</p> : null}
          {otras.length > 0 ? (
            <ul className={s.otras} aria-label="También van tarde">
              {otras.map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => setElegida(o.id)}>
                    <Persona nombre={o.persona.nombre} avatarUrl={o.persona.avatarUrl} tam={28} />
                    <span>{o.herramienta}</span>
                    <Badge tone="danger" size="sm" dot>
                      {o.dias === 1 ? "1 día tarde" : `${o.dias} días tarde`}
                    </Badge>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : (
        <p className={s.nadie}>
          <CheckRoundedIcon aria-hidden /> {datos.cifras.prestadas > 0 ? "Todo lo prestado va a tiempo." : "No hay nada prestado."}
        </p>
      )}

      <section className={s.kits} aria-labelledby="kits-por-persona">
        <h3 id="kits-por-persona">Kits por persona</h3>
        {datos.kits.length === 0 ? (
          <p className={s.nota}>Nadie tiene kit asignado todavía.</p>
        ) : (
          <ul>
            {kits.map((k) => {
              const estado = textoDelKit(k.estado, datos.hoy);
              return (
                <li key={k.persona.id}>
                  <Persona nombre={k.persona.nombre} avatarUrl={k.persona.avatarUrl} tam={28} />
                  <span>
                    {k.persona.nombre} · {k.piezas === 1 ? "1 pieza" : `${k.piezas} piezas`}
                  </span>
                  <Badge tone={estado.tono} size="sm" dot>
                    {estado.texto}
                  </Badge>
                </li>
              );
            })}
          </ul>
        )}
        {onVerKits || datos.kits.length > KITS_A_LA_VISTA ? (
          <div className={s.enlaces}>
            {datos.kits.length > KITS_A_LA_VISTA ? (
              <LinkButton onClick={() => setTodos((v) => !v)}>{todos ? "Ver menos" : `Ver los ${datos.kits.length}`}</LinkButton>
            ) : null}
            {onVerKits ? <LinkButton onClick={onVerKits}>{datos.kits.length === 0 ? "Asignar un kit" : "Administrar kits"}</LinkButton> : null}
          </div>
        ) : null}
        <p className={s.nota}>Cada préstamo dice de qué proyecto o tarea es. La foto al prestar y al regresar queda en su ficha.</p>
      </section>
    </aside>
  );
}
