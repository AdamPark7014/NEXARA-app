"use client";

import { useEffect, useState } from "react";
import LinkOutlinedIcon from "@mui/icons-material/LinkOutlined";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import { Badge, Button } from "@/components/base";
import { Persona } from "@/components/cotizaciones/persona";
import { toast } from "@/components/Toast";
import { useLlamadas } from "@/components/llamadas/LlamadasProvider";
import { primerNombre } from "@/lib/celebraciones";
import { formatApiError } from "@/lib/erp-api";
import { llamadasApi } from "@/lib/llamadas-api";
import type { AhoraReunion } from "@/lib/meetings-api";
import { contar } from "@/lib/plural";
import { horaCorta, textoMedio } from "@/lib/reuniones-tablero";
import { Gente, Sello } from "./Comunes";
import s from "./tablero.module.css";

const SALA = "nexara.com.mx/sala/";

/** Lo que está pasando: quién está dentro, a quién falta, quién espera en la sala y por dónde entrar. */
export default function Ahora({ a, token, onCambio, onAbrir }: { a: AhoraReunion; token: string; onCambio: () => Promise<void> | void; onAbrir: () => void }) {
  const llamadas = useLlamadas();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);
  const minutos = useMinutosDesde(a.desde);

  const hacer = async (clave: string, fn: () => Promise<unknown>, falla: string) => {
    if (ocupado) return;
    setOcupado(clave);
    try {
      await fn();
      await onCambio();
    } catch (e) {
      toast.error(formatApiError(e, falla));
    } finally {
      setOcupado(null);
    }
  };
  const timbrar = (id: number, nombre: string) =>
    hacer(
      `t${id}`,
      async () => {
        await llamadasApi.timbrar(token, a.id, id);
        toast.success(`Le está sonando a ${primerNombre(nombre)}`);
      },
      "No se le pudo timbrar.",
    );
  const admitir = (participanteId: number, pasa: boolean) =>
    hacer(`e${participanteId}`, () => llamadasApi.admitir(token, a.llamadaId!, participanteId, pasa), "No se pudo responder.");
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(`https://${SALA}${a.salaCodigo}`);
      setCopiado(true);
      window.setTimeout(() => setCopiado(false), 2000);
    } catch {
      toast.error("No se pudo copiar. Selecciona la liga y cópiala a mano.");
    }
  };

  const faltan = a.faltan.map((p) => primerNombre(p.nombre));
  const falta =
    faltan.length === 0
      ? null
      : faltan.length === 1
        ? `${faltan[0]} no ha entrado`
        : faltan.length === 2
          ? `${faltan[0]} y ${faltan[1]} no han entrado`
          : `faltan ${faltan.length}`;
  const cuantos = a.llamadaId ? `${a.dentro.length} dentro` : contar(a.dentro.length, "persona");

  return (
    <section className={s.ahora} aria-label={`Ahora: ${a.titulo}`}>
      <div className={s.renglon}>
        <p className={s.rotulo}>Ahora</p>
        <Badge tone={a.sonando ? "info" : "success"} dot>
          {a.sonando ? "Sonando" : a.grabando && !a.llamadaId ? `Grabando · ${minutos} min` : `En curso · ${minutos} min`}
        </Badge>
      </div>
      <div className={s.quienes}>
        <Sello medio={a.medio} grande />
        <div className={s.texto}>
          <h2>{a.titulo}</h2>
          <p className={s.meta}>
            {[horaCorta(a.horaInicio), textoMedio(a.medio).toLowerCase(), a.convoco ? `la convocó ${primerNombre(a.convoco)}` : null]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>
      <div className={s.dentro}>
        <Gente personas={a.dentro} />
        <p className={s.meta}>{[cuantos, falta].filter(Boolean).join(" · ")}</p>
      </div>
      {a.puede.timbrar && a.faltan.length ? (
        <div className={s.junto}>
          {a.faltan.map((p) => (
            <Button key={p.id} size="sm" loading={ocupado === `t${p.id}`} disabled={p.sonando || Boolean(ocupado)} onClick={() => void timbrar(p.id, p.nombre)}>
              {p.sonando ? `Sonando a ${primerNombre(p.nombre)}` : a.faltan.length === 1 ? "Timbrarle otra vez" : `Timbrar a ${primerNombre(p.nombre)}`}
            </Button>
          ))}
        </div>
      ) : null}
      {a.esperando.map((e) => (
        <div key={e.participanteId} className={s.espera}>
          <Persona nombre={e.nombre} tam={32} />
          <p className={s.meta}>
            <strong>
              {e.nombre}
              {e.empresa ? `, de ${e.empresa},` : ""}
            </strong>{" "}
            espera en la sala
          </p>
          {a.puede.admitir ? (
            <span className={s.junto}>
              <Button size="sm" disabled={Boolean(ocupado)} onClick={() => void admitir(e.participanteId, false)} aria-label={`No dejar pasar a ${e.nombre}`}>
                No
              </Button>
              <Button
                size="sm"
                variant="primary"
                loading={ocupado === `e${e.participanteId}`}
                onClick={() => void admitir(e.participanteId, true)}
                aria-label={`Admitir a ${e.nombre}`}
              >
                Admitir
              </Button>
            </span>
          ) : null}
        </div>
      ))}
      {a.salaCodigo ? (
        <div className={s.liga}>
          <LinkOutlinedIcon aria-hidden />
          <span className={s.ligaTexto}>
            <code>
              {SALA}
              {a.salaCodigo}
            </code>
            <span className={s.pista}>vale solo hoy</span>
          </span>
          <Button size="sm" onClick={() => void copiar()}>
            {copiado ? "Copiada" : "Copiar"}
          </Button>
        </div>
      ) : null}
      {a.puede.entrar && !a.yoDentro ? (
        <Button
          variant="primary"
          size="lg"
          fullWidth
          iconStart={<VideocamOutlinedIcon aria-hidden />}
          disabled={!llamadas || llamadas.enLlamada}
          onClick={() => void llamadas?.entrarReunion(a.id)}
        >
          {llamadas?.enLlamada ? "Estás en otra llamada" : "Entrar a la reunión"}
        </Button>
      ) : (
        <Button fullWidth onClick={onAbrir}>
          {a.yoDentro ? "Ver la reunión en la que estás" : "Ver la reunión"}
        </Button>
      )}
    </section>
  );
}

/** Minutos desde que empezó; se mueve solo. */
export function useMinutosDesde(desde: string | null): number {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!desde) return;
    setAhora(Date.now());
    const t = window.setInterval(() => setAhora(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, [desde]);
  return desde ? Math.max(0, Math.floor((ahora - Date.parse(desde)) / 60_000)) : 0;
}
