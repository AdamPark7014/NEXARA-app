"use client";

/**
 * La ficha de cualquier persona del equipo, desde cualquier pantalla de `/erp`: se toca su foto o su nombre y se abre.
 * Hay una sola, montada en el layout; las pantallas solo ponen `<PersonaTocable>` o llaman `useFichaPersona()`.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import AssignmentOutlinedIcon from "@mui/icons-material/AssignmentOutlined";
import BadgeOutlinedIcon from "@mui/icons-material/BadgeOutlined";
import CallOutlinedIcon from "@mui/icons-material/CallOutlined";
import ChatBubbleOutlineIcon from "@mui/icons-material/ChatBubbleOutline";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import FolderSharedOutlinedIcon from "@mui/icons-material/FolderSharedOutlined";
import ScheduleOutlinedIcon from "@mui/icons-material/ScheduleOutlined";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import { Avatar, Button } from "@/components/base";
import { useLlamadas } from "@/components/llamadas/LlamadasProvider";
import Cajon from "@/components/ui/Cajon";
import { useUser } from "@/components/UserContext";
import { abrirDirecto } from "@/lib/asistente-chat-api";
import { erpFetch, formatApiError } from "@/lib/erp-api";
import type { OrgChartNode } from "@/lib/orgchart-layout";
import { enlacesDePersona, personaDelOrganigrama, type EnlaceDePersona, type PersonaDeFicha } from "@/lib/persona-ficha";
import { FichaCtx, type PersonaQueSeAbre } from "./PersonaTocable";
import s from "./FichaPersona.module.css";

const ICONO: Record<EnlaceDePersona["clave"], { icono: ReactNode; tono: string }> = {
  actividades: { icono: <AssignmentOutlinedIcon fontSize="small" />, tono: "verde" },
  asistencia: { icono: <ScheduleOutlinedIcon fontSize="small" />, tono: "azul" },
  desempeno: { icono: <TrendingUpIcon fontSize="small" />, tono: "violeta" },
  expediente: { icono: <FolderSharedOutlinedIcon fontSize="small" />, tono: "ambar" },
  perfil: { icono: <BadgeOutlinedIcon fontSize="small" />, tono: "azul" },
};

export default function FichaPersonaProvider({ children }: { children: ReactNode }) {
  const { user } = useUser();
  const [abierta, setAbierta] = useState<PersonaQueSeAbre | null>(null);
  const pathname = usePathname();
  const interno = Boolean(user?.token) && user?.roleKey !== "cliente";

  // Al ir a otra pantalla la ficha se quita sola.
  useEffect(() => setAbierta(null), [pathname]);

  const abrir = useCallback((p: PersonaQueSeAbre) => setAbierta(p), []);
  return (
    <FichaCtx.Provider value={interno ? abrir : null}>
      {children}
      {interno && abierta ? <Ficha persona={abierta} onAbrir={abrir} onCerrar={() => setAbierta(null)} /> : null}
    </FichaCtx.Provider>
  );
}

function Ficha({ persona, onAbrir, onCerrar }: { persona: PersonaQueSeAbre; onAbrir: (p: PersonaQueSeAbre) => void; onCerrar: () => void }) {
  const { user } = useUser();
  const token = user?.token ?? "";
  const yo = Number(user?.id ?? 0);
  const router = useRouter();
  const llamadas = useLlamadas();
  const [raices, setRaices] = useState<OrgChartNode[] | null>(null);
  const [fallo, setFallo] = useState<string | null>(null);
  const [abriendoChat, setAbriendoChat] = useState(false);

  useEffect(() => {
    let vivo = true;
    erpFetch<OrgChartNode[]>("users/orgchart", token)
      .then((r) => vivo && setRaices(Array.isArray(r) ? r : []))
      // Sin organigrama la ficha sirve igual: se escribe y se llama con lo que ya se sabía de la persona.
      .catch(() => vivo && setRaices([]));
    return () => {
      vivo = false;
    };
  }, [token]);

  useEffect(() => setFallo(null), [persona.id]);

  const completa: PersonaDeFicha = useMemo(() => {
    const p = raices ? personaDelOrganigrama(raices, persona.id) : null;
    return p ? { ...p, avatarUrl: p.avatarUrl ?? persona.avatarUrl, puesto: p.puesto ?? persona.puesto } : persona;
  }, [raices, persona]);
  const enlaces = useMemo(() => (raices ? enlacesDePersona(user, persona.id, raices) : []), [user, persona.id, raices]);
  const esYo = yo === persona.id;

  const escribir = async () => {
    setAbriendoChat(true);
    setFallo(null);
    try {
      const canal = await abrirDirecto(token, persona.id);
      onCerrar();
      router.push(`/erp/chat?channel=${canal.id}`);
    } catch (e) {
      setFallo(formatApiError(e, "No se pudo abrir la conversación"));
    } finally {
      setAbriendoChat(false);
    }
  };
  const llamar = (video: boolean) => {
    onCerrar();
    void llamadas?.llamar([persona.id], video);
  };

  return (
    <Cajon titulo={esYo ? "Tu ficha" : "Ficha de la persona"} onCerrar={onCerrar}>
      <div className={s.cara}>
        <Avatar name={completa.nombre} avatarUrl={completa.avatarUrl} size={112} />
        <h3 className={s.nombre}>{completa.nombre}</h3>
        {completa.puesto ? <p className={s.puesto}>{completa.puesto}</p> : null}
        {completa.area ? <span className={s.area}>{completa.area}</span> : null}
      </div>

      {!esYo ? (
        <div className={s.acciones}>
          <Button variant="primary" size="lg" iconStart={<ChatBubbleOutlineIcon fontSize="small" />} loading={abriendoChat} onClick={() => void escribir()}>
            Escribirle
          </Button>
          {llamadas?.modulo?.activo ? (
            <Button size="lg" iconStart={<CallOutlinedIcon fontSize="small" />} disabled={llamadas.enLlamada} onClick={() => llamar(false)}>
              Llamarle
            </Button>
          ) : null}
          {llamadas?.modulo?.activo && llamadas.modulo.video ? (
            <Button size="lg" icon aria-label={`Videollamada con ${completa.nombre}`} disabled={llamadas.enLlamada} onClick={() => llamar(true)}>
              <VideocamOutlinedIcon fontSize="small" />
            </Button>
          ) : null}
        </div>
      ) : null}
      {fallo ? (
        <p role="alert" className={s.fallo}>
          {fallo}
        </p>
      ) : null}

      {raices === null ? <p className={s.cargando} role="status">Cargando sus datos…</p> : null}

      {enlaces.length ? (
        <nav className={s.lista} aria-label={`Más de ${completa.nombre}`}>
          {enlaces.map((e) => (
            <Link key={e.clave} href={e.href} className={s.renglon} onClick={onCerrar}>
              <span className={s.ico} data-tono={ICONO[e.clave].tono} aria-hidden="true">
                {ICONO[e.clave].icono}
              </span>
              <span className={s.texto}>{e.texto}</span>
              <ChevronRightIcon fontSize="small" className={s.flecha} aria-hidden="true" />
            </Link>
          ))}
        </nav>
      ) : null}

      {completa.jefe ? (
        <Grupo titulo="Le reporta a">
          <Companero persona={completa.jefe} onAbrir={onAbrir} />
        </Grupo>
      ) : null}
      {completa.equipo?.length ? (
        <Grupo titulo={`Su equipo (${completa.equipo.length})`}>
          {completa.equipo.map((p) => (
            <Companero key={p.id} persona={p} onAbrir={onAbrir} />
          ))}
        </Grupo>
      ) : null}
    </Cajon>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section>
      <h4 className={s.grupo}>{titulo}</h4>
      <div className={s.lista}>{children}</div>
    </section>
  );
}

function Companero({ persona, onAbrir }: { persona: PersonaQueSeAbre; onAbrir: (p: PersonaQueSeAbre) => void }) {
  return (
    <button type="button" className={s.renglon} onClick={() => onAbrir(persona)}>
      <Avatar name={persona.nombre} avatarUrl={persona.avatarUrl} size={32} />
      <span className={s.texto}>{persona.nombre}</span>
      <ChevronRightIcon fontSize="small" className={s.flecha} aria-hidden="true" />
    </button>
  );
}
