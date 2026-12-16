"use client";

/**
 * Entrar a una videollamada de NEXARA con el link de la reunión (`nexara.com.mx/sala/K7P-42Q`), sin cuenta.
 * El link vale solo el día de la reunión. Se escribe el nombre, se espera en la sala de espera hasta que alguien
 * de dentro deja pasar, y solo entonces se conecta el audio y el video.
 */
import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { salaApi, type SalaPublica } from "@/lib/llamadas-api";
import { AudiosSala, Controles, Mosaico, useSalaVideo } from "@/components/llamadas/SalaVideo";
import s from "@/components/llamadas/llamadas.module.css";

type Fase =
  | { tipo: "cargando" }
  | { tipo: "error"; mensaje: string }
  | { tipo: "datos"; sala: SalaPublica }
  | { tipo: "esperando"; sala: SalaPublica; p: number; k: string }
  | { tipo: "dentro"; sala: SalaPublica; p: number; k: string; url: string; token: string }
  | { tipo: "fuera"; mensaje: string };

const LLAVE = "nexara_sala_invitado";

export default function SalaInvitadoPage() {
  const { codigo: crudo } = useParams<{ codigo: string }>();
  const codigo = String(crudo ?? "").toUpperCase();
  const [fase, setFase] = useState<Fase>({ tipo: "cargando" });
  const [nombre, setNombre] = useState("");
  const [empresa, setEmpresa] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    try {
      const sala = await salaApi.ver(codigo);
      // Si ya había entrado desde este navegador (recargó), sigue donde iba.
      const previo = leerPrevio(codigo);
      if (previo && sala.vigente) setFase({ tipo: "esperando", sala, ...previo });
      else setFase({ tipo: "datos", sala });
    } catch (e) {
      setFase({ tipo: "error", mensaje: e instanceof Error ? e.message : "Este link no es válido." });
    }
  }, [codigo]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Antes de que empiece: revisa cada 10 s; en la sala de espera, cada 3 s.
  useEffect(() => {
    if (fase.tipo === "datos" && !fase.sala.empezo && fase.sala.vigente) {
      const i = window.setInterval(() => void salaApi.ver(codigo).then((sala) => setFase((f) => (f.tipo === "datos" ? { tipo: "datos", sala } : f))).catch(() => undefined), 10_000);
      return () => window.clearInterval(i);
    }
    if (fase.tipo !== "esperando") return;
    const { p, k, sala } = fase;
    const revisar = async () => {
      try {
        const e = await salaApi.estado(codigo, p, k);
        if (e.terminada) setFase({ tipo: "fuera", mensaje: "La reunión terminó." });
        else if (e.estado === "RECHAZO") setFase({ tipo: "fuera", mensaje: "No te dejaron pasar a esta reunión." });
        else if (e.estado === "DENTRO" && e.url && e.token) setFase({ tipo: "dentro", sala, p, k, url: e.url, token: e.token });
      } catch {
        /* sin red: vuelve a intentar */
      }
    };
    void revisar();
    const i = window.setInterval(revisar, 3_000);
    return () => window.clearInterval(i);
  }, [fase, codigo]);

  const entrar = async () => {
    if (fase.tipo !== "datos") return;
    setEnviando(true);
    setError(null);
    try {
      const r = await salaApi.entrar(codigo, nombre.trim(), empresa.trim());
      guardarPrevio(codigo, { p: r.participanteId, k: r.clave });
      setFase({ tipo: "esperando", sala: fase.sala, p: r.participanteId, k: r.clave });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo entrar.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className={s.raiz} style={{ minHeight: "100dvh", background: "#030508", display: "grid" }}>
      {fase.tipo === "dentro" ? (
        <EnLaSala
          url={fase.url}
          token={fase.token}
          titulo={fase.sala.titulo}
          onSalir={() => {
            void salaApi.salir(codigo, fase.p, fase.k).catch(() => undefined);
            borrarPrevio(codigo);
            setFase({ tipo: "fuera", mensaje: "Saliste de la reunión." });
          }}
        />
      ) : (
        <div style={{ display: "grid", placeItems: "center", padding: 24 }}>
          <div style={{ width: "min(440px, 100%)", display: "grid", gap: 18 }}>
            <div className={s.etiqueta}>{fase.tipo === "datos" || fase.tipo === "esperando" ? fase.sala.empresa : "NEXARA"} · Videollamada</div>
            {fase.tipo === "cargando" ? <p className={s.aviso}>Cargando…</p> : null}
            {fase.tipo === "error" || fase.tipo === "fuera" ? (
              <h1 className={s.titulo} style={{ fontSize: 28, margin: 0 }}>
                {fase.mensaje}
              </h1>
            ) : null}
            {fase.tipo === "datos" ? (
              <>
                <h1 className={s.titulo} style={{ fontSize: 34, lineHeight: 1.1, margin: 0 }}>
                  {fase.sala.titulo}
                </h1>
                <p className={s.aviso}>
                  {fase.sala.hora ? `Hoy a las ${fase.sala.hora}. ` : ""}
                  {!fase.sala.vigente
                    ? "Este link vale solo el día de la reunión."
                    : fase.sala.empezo
                      ? "Ya empezó. Escribe tu nombre y alguien de dentro te deja pasar."
                      : "Aún no empieza: esta página se abre sola cuando empiece."}
                </p>
                {fase.sala.vigente ? (
                  <form
                    style={{ display: "grid", gap: 10 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void entrar();
                    }}
                  >
                    <input className={s.buscar} placeholder="Tu nombre" autoComplete="name" value={nombre} maxLength={120} onChange={(e) => setNombre(e.target.value)} required minLength={2} aria-label="Tu nombre" />
                    <input className={s.buscar} placeholder="Empresa (opcional)" autoComplete="organization" value={empresa} maxLength={120} onChange={(e) => setEmpresa(e.target.value)} aria-label="Empresa" />
                    <button type="submit" className={`${s.boton} ${s.verde}`} disabled={enviando || !fase.sala.empezo || nombre.trim().length < 2}>
                      {fase.sala.empezo ? "Pedir entrar" : "Esperando a que empiece…"}
                    </button>
                    {error ? <p className={s.error}>{error}</p> : null}
                  </form>
                ) : null}
                <p className={s.aviso} style={{ fontSize: 12 }}>
                  La reunión se graba para su minuta. Tu nombre y tu empresa quedan en la lista de asistentes.
                </p>
              </>
            ) : null}
            {fase.tipo === "esperando" ? (
              <>
                <h1 className={s.titulo} style={{ fontSize: 30, margin: 0 }}>
                  {fase.sala.titulo}
                </h1>
                <p className={s.aviso}>Ya avisamos que estás aquí. En cuanto te dejen pasar, entras solo.</p>
                <button
                  type="button"
                  className={s.boton}
                  onClick={() => {
                    void salaApi.salir(codigo, fase.p, fase.k).catch(() => undefined);
                    borrarPrevio(codigo);
                    setFase({ tipo: "datos", sala: fase.sala });
                  }}
                >
                  Cancelar
                </button>
              </>
            ) : null}
          </div>
        </div>
      )}
    </main>
  );
}

function EnLaSala({ url, token, titulo, onSalir }: { url: string; token: string; titulo: string; onSalir: () => void }) {
  const sala = useSalaVideo({ url, token }, { video: true, onDesconectada: undefined });
  return (
    <section className={s.escena} style={{ minHeight: "100dvh" }}>
      <AudiosSala sala={sala} />
      <header className={s.barra}>
        <div className={s.barraTexto}>
          <div className={s.etiqueta}>Videollamada</div>
          <h1 className={`${s.titulo} ${s.barraNombre}`}>{titulo}</h1>
        </div>
      </header>
      {sala.error ? <p className={s.error} style={{ padding: "0 22px" }}>{sala.error}</p> : null}
      <Mosaico sala={sala} />
      <Controles sala={sala} video onColgar={onSalir} />
    </section>
  );
}

function leerPrevio(codigo: string): { p: number; k: string } | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(LLAVE) ?? "null") as { c: string; p: number; k: string } | null;
    return v && v.c === codigo ? { p: v.p, k: v.k } : null;
  } catch {
    return null;
  }
}
function guardarPrevio(codigo: string, v: { p: number; k: string }) {
  try {
    window.sessionStorage.setItem(LLAVE, JSON.stringify({ c: codigo, ...v }));
  } catch {
    /* modo privado */
  }
}
function borrarPrevio(codigo: string) {
  try {
    if (leerPrevio(codigo)) window.sessionStorage.removeItem(LLAVE);
  } catch {
    /* nada */
  }
}
