"use client";

/**
 * Portal del cliente: «Te invitaron a una videollamada» (18-12-2026). Solo la cuenta principal del cliente la ve
 * (Adam: «tiene que ser la cuenta principal del cliente»). Antes de que empiece, el botón espera y se enciende solo
 * en cuanto alguien de NEXARA entra; al tocarlo pasa directo a `/sala/:codigo`, sin sala de espera ni pedir nombre.
 */
import { useCallback, useEffect, useState } from "react";
import { recordarEntradaDeSala, type EntradaPortal, type InvitacionPortal } from "@/lib/llamadas-api";
import { IconoLlamada } from "./SalaVideo";
import s from "./invitaciones-portal.module.css";

export default function InvitacionesPortal({
  ver,
  entrar,
}: {
  ver: () => Promise<{ invitaciones?: InvitacionPortal[] } | null>;
  entrar: (codigo: string) => Promise<EntradaPortal>;
}) {
  const [lista, setLista] = useState<InvitacionPortal[]>([]);
  const [entrando, setEntrando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const r = await ver();
      setLista((r?.invitaciones ?? []).filter((i) => !i.termino));
    } catch {
      /* sin red: se vuelve a intentar */
    }
  }, [ver]);

  // Con una invitación que aún no empieza revisa cada 15 s; si no, cada minuto.
  const esperando = lista.some((i) => !i.empezo);
  useEffect(() => {
    void cargar();
    const i = window.setInterval(() => void cargar(), esperando ? 15_000 : 60_000);
    return () => window.clearInterval(i);
  }, [cargar, esperando]);

  if (!lista.length) return null;

  const pasar = async (codigo: string) => {
    setEntrando(codigo);
    setError(null);
    try {
      const e = await entrar(codigo);
      recordarEntradaDeSala(e);
      window.location.assign(`/sala/${encodeURIComponent(e.codigo)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo entrar. Intenta de nuevo.");
      setEntrando(null);
      void cargar();
    }
  };

  return (
    <section className={s.caja} aria-label="Videollamadas a las que te invitaron">
      {lista.map((i) => (
        <div key={i.codigo} className={s.tarjeta}>
          <span className={s.icono} data-vivo={i.empezo || undefined} aria-hidden>
            <IconoLlamada nombre="video" talla={20} />
          </span>
          <div className={s.texto}>
            <strong>{i.titulo}</strong>
            <span>
              {i.empezo ? "Ya empezó · te están esperando" : `Videollamada con NEXARA${i.hora ? ` · hoy a las ${i.hora.replace(/^0(\d)/, "$1")}` : " · hoy"}`}
            </span>
          </div>
          <button type="button" className={s.boton} disabled={!i.empezo || entrando != null} onClick={() => void pasar(i.codigo)}>
            {entrando === i.codigo ? "Entrando…" : i.empezo ? "Entrar a la videollamada" : "Se abre al empezar"}
          </button>
        </div>
      ))}
      {error ? (
        <p className={s.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
