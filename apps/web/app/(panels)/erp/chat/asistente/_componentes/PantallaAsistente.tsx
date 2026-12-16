"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, ButtonLink, EmptyState, LinkButton, ModulePage, SkeletonRows, Tabs, type TabItem } from "@/components/base";
import { estadoAsistente, textosAsistente, type AmbitoTexto, type EstadoAsistenteChat, type TextoAsistente } from "@/lib/asistente-chat-api";
import BandejaSoporte from "./BandejaSoporte";
import PreguntasSitio from "./PreguntasSitio";
import TextosEmpresa from "./TextosEmpresa";
import s from "./asistente-admin.module.css";

type Seccion = "soporte" | "textos" | "sitio";
type Textos = { ambitos: AmbitoTexto[]; tope: number; textos: TextoAsistente[] };

type Props = {
  token: string;
  /** `?caso=<id>`: llegó desde el aviso de un caso de soporte. */
  casoInicial?: number | null;
  /** `?tab=soporte|textos|sitio`. */
  tabInicial?: string | null;
};

const CHAT = "/erp/chat?asistente=1";

/**
 * Lo que dirección y Recursos Humanos administran del Asistente NEXARA, en una sola pantalla (Adam, 16-12-2026:
 * «que no se abran muchos módulos distintos»): la bandeja de soporte, lo que el asistente sabe de la empresa y lo
 * que preguntan en el sitio. Cada quien ve solo las secciones que le tocan; lo decide el servidor.
 */
export default function PantallaAsistente({ token, casoInicial = null, tabInicial = null }: Props) {
  const [estado, setEstado] = useState<EstadoAsistenteChat | null>(null);
  const [textos, setTextos] = useState<Textos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [elegida, setElegida] = useState<Seccion | null>(null);
  const [esperan, setEsperan] = useState<number | null>(null);

  const cargar = useCallback(async () => {
    if (!token) return;
    setCargando(true);
    setError(null);
    try {
      const e = await estadoAsistente(token);
      // Los textos solo se piden a quien puede escribirlos: a los demás el servidor les contestaría que no.
      const t = e.administra ? await textosAsistente(token) : null;
      setEstado(e);
      setTextos(t);
      setEsperan(e.soporte?.nuevos ?? null);
    } catch (e) {
      setError(`No se pudo abrir: ${e instanceof Error && e.message ? e.message : "intenta de nuevo"}.`);
    } finally {
      setCargando(false);
    }
  }, [token]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const secciones = useMemo<Seccion[]>(() => {
    if (!estado) return [];
    return [
      ...(estado.soporte ? (["soporte"] as const) : []),
      ...(textos ? (["textos"] as const) : []),
      ...(textos?.ambitos.includes("CLIENTES") ? (["sitio"] as const) : []),
    ];
  }, [estado, textos]);

  const pedida = casoInicial && secciones.includes("soporte") ? "soporte" : secciones.find((x) => x === tabInicial);
  const actual: Seccion | null = (elegida && secciones.includes(elegida) ? elegida : null) ?? pedida ?? secciones[0] ?? null;

  const pestanas: TabItem<Seccion>[] = secciones.map((x) =>
    x === "soporte"
      ? { id: x, label: "Soporte", ...(esperan ? { count: esperan } : {}) }
      : x === "textos"
        ? { id: x, label: "Lo que sabe" }
        : { id: x, label: "Preguntas del sitio" },
  );

  const descripcion = !estado
    ? undefined
    : estado.soporte
      ? "Lo que reporta el equipo, lo que el asistente sabe de la empresa y lo que preguntan en el sitio."
      : "Lo que el asistente sabe de la empresa para contestarle al equipo.";

  return (
    <div className={s.pagina}>
      <div className={s.dentro}>
        <ModulePage
          title="Asistente NEXARA"
          description={descripcion}
          back={{ href: CHAT, label: "Chat" }}
          tabs={pestanas.length > 1 ? <Tabs<Seccion> ariaLabel="Secciones del asistente" items={pestanas} value={actual} onChange={setElegida} todasVisibles /> : undefined}
          card={false}
        >
          {error ? (
            <Alert tone="danger" role="alert" action={<LinkButton onClick={() => void cargar()}>Reintentar</LinkButton>}>
              {error}
            </Alert>
          ) : cargando || !estado ? (
            <SkeletonRows rows={5} label="Cargando el asistente" />
          ) : actual === "soporte" ? (
            <BandejaSoporte token={token} casoInicial={casoInicial} onCuenta={setEsperan} />
          ) : actual === "textos" && textos ? (
            <TextosEmpresa token={token} ambitos={textos.ambitos} tope={textos.tope} textosIniciales={textos.textos} />
          ) : actual === "sitio" ? (
            <PreguntasSitio token={token} />
          ) : (
            <EmptyState
              tone="neutral"
              size="page"
              titleAs="h2"
              title="Esta pantalla es de dirección y Recursos Humanos"
              description="Aquí se escribe lo que el asistente sabe de la empresa y se revisan los reportes del equipo. Para preguntarle algo, ábrelo en el chat."
              action={
                <ButtonLink variant="primary" href={CHAT}>
                  Volver al chat
                </ButtonLink>
              }
            />
          )}
        </ModulePage>
      </div>
    </div>
  );
}
