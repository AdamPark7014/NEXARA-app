"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import DialogoMasivo from "@/components/cotizaciones/DialogoMasivo";
import { Ico } from "@/components/cotizaciones/iconos";
import { toast } from "@/components/Toast";
import { useUser } from "@/components/UserContext";
import {
  actualizarCotizacion,
  costosDeHoyDeCotizacion,
  enviarCotizacion,
  obtenerCotizacion,
  urlPdfCotizacion,
  urlPdfCotizacionInterno,
  type CostoDeHoy,
  type CotizacionDetalle,
  type CotizacionRow,
} from "@/lib/cotizaciones-api";
import { faltasParaEnviar, type AccionDeDetalle } from "@/lib/cotizaciones-detalle";
import { folioCorto } from "@/lib/cotizacion-folio";
import { formatApiError } from "@/lib/erp-api";
import { triggerFileDownload } from "@/lib/file-download";
import { conRegreso } from "@/lib/regreso";
import { avisarCotizacionGuardada } from "../[id]/eventos";
import MandarA from "../[id]/MandarA";
import { DialogoGanada, DialogoPerdida } from "./ComoTermino";
import DialogoEnvio from "./DialogoEnvio";

type Dialogo = null | "enviar" | "ganada" | "perdida" | "pasar" | "revisar" | "descartar" | "mandar";

const ETIQUETA: Record<AccionDeDetalle, string> = {
  enviar: "Enviar al cliente",
  editar: "Editar",
  pdf: "PDF para el cliente",
  "pdf-interno": "PDF interno",
  retomar: "Retomar como borrador",
  revision: "Crear revisión",
  pasar: "Pasar a un compañero",
  revisar: "Marcar como revisada",
  descartar: "Descartar",
  ganada: "La ganamos",
  perdida: "La perdimos",
  proyecto: "Ver el proyecto",
  editor: "Abrir el editor",
};

const ICONO: Partial<Record<AccionDeDetalle, Parameters<typeof Ico>[0]["nombre"]>> = {
  enviar: "send",
  editar: "pencil",
  pdf: "pdf",
  "pdf-interno": "pdf",
  retomar: "pencil",
  revision: "copy",
  pasar: "user",
  revisar: "eye",
  descartar: "ban",
  ganada: "trophy",
  proyecto: "folder",
  editor: "pencil",
};

export function etiquetaDeAccion(a: AccionDeDetalle, d: Pick<CotizacionDetalle, "revision">): string {
  return a === "revision" ? `Crear revisión R${(d.revision || 1) + 1}` : ETIQUETA[a];
}

export function iconoDeAccion(a: AccionDeDetalle): ReactNode {
  return ICONO[a] ? <Ico nombre={ICONO[a]!} size={16} /> : null;
}

export const esPeligrosa = (a: AccionDeDetalle) => a === "perdida" || a === "descartar";

/** Lo que cuesta distinto hoy en CT, solo para quien ve costos. Si falla, la pantalla sigue sin ese aviso. */
export function useCostosDeHoy({ id, estado }: Pick<CotizacionDetalle, "id" | "estado">, veCostos: boolean): Record<number, CostoDeHoy> | null {
  const { token } = useUser();
  const [costos, setCostos] = useState<Record<number, CostoDeHoy> | null>(null);
  useEffect(() => {
    if (!token || !veCostos || estado === "APROBADA") return;
    let vivo = true;
    costosDeHoyDeCotizacion(token, id)
      .then((c) => vivo && setCostos(c))
      .catch(() => vivo && setCostos(null));
    return () => {
      vivo = false;
    };
  }, [token, veCostos, id, estado]);
  return costos;
}

/**
 * Todo lo que se le puede hacer a una cotización ya abierta, con sus diálogos. Lo usan su ficha y el panel de la lista,
 * para que enviar, ganar o mandar sea lo mismo en los dos lados.
 */
export function useAccionesDeCotizacion({
  detalle,
  alActualizar,
  alMandar,
  regreso,
}: {
  detalle: CotizacionDetalle;
  /** Lo que devolvió la API tras una acción (gana, retoma, envía…). */
  alActualizar: (d: CotizacionDetalle) => void;
  /** Ya quedó en su proyecto, servicio o cliente final. Sin él, se abre ese destino. */
  alMandar?: (ruta: string) => void;
  /** A dónde vuelve el editor al cerrarlo. */
  regreso: string;
}) {
  const router = useRouter();
  const { token, user } = useUser();
  const [dialogo, setDialogo] = useState<Dialogo>(null);
  const [ocupado, setOcupado] = useState<AccionDeDetalle | null>(null);
  const [error, setError] = useState<string | null>(null);

  const id = detalle.id;
  const hrefEditor = conRegreso(`/erp/cotizaciones/${id}?editar=1`, regreso);
  const faltas = useMemo(() => faltasParaEnviar(detalle), [detalle]);
  const filaParaDialogos = useMemo(() => ({ id, folio: detalle.folio, estado: detalle.estado }) as unknown as CotizacionRow, [id, detalle.folio, detalle.estado]);

  const recargar = useCallback(async () => {
    if (!token) return;
    alActualizar(await obtenerCotizacion(token, id));
    avisarCotizacionGuardada(id);
  }, [token, id, alActualizar]);

  async function correr(accion: AccionDeDetalle, hacer: () => Promise<unknown>, falla: string) {
    setError(null);
    setOcupado(accion);
    try {
      await hacer();
    } catch (e) {
      setError(formatApiError(e, falla));
    } finally {
      setOcupado(null);
    }
  }

  const descargar = (interno: boolean) =>
    correr(
      interno ? "pdf-interno" : "pdf",
      () =>
        triggerFileDownload(interno ? urlPdfCotizacionInterno(id) : urlPdfCotizacion(id), `${detalle.folio}${interno ? "-interno" : ""}.pdf`, {
          authToken: token ?? undefined,
          mimeType: "application/pdf",
        }),
      "No se pudo descargar el PDF",
    );

  // Retomar o crear revisión: la API guarda la versión que vio el cliente y la deja como borrador; se sigue en el editor.
  const retomar = (accion: "retomar" | "revision") =>
    correr(
      accion,
      async () => {
        if (!token) return;
        await actualizarCotizacion(token, id, { status: "BORRADOR" });
        avisarCotizacionGuardada(id);
        toast.success("La versión enviada quedó guardada y ya puedes editar.");
        router.push(hrefEditor);
      },
      "No se pudo retomar la cotización",
    );

  function ejecutar(accion: AccionDeDetalle) {
    switch (accion) {
      case "enviar":
        return setDialogo("enviar");
      case "editar":
      case "editor":
        return router.push(hrefEditor);
      case "pdf":
        return void descargar(false);
      case "pdf-interno":
        return void descargar(true);
      case "retomar":
      case "revision":
        return void retomar(accion);
      case "pasar":
      case "revisar":
      case "descartar":
      case "ganada":
      case "perdida":
        return setDialogo(accion);
      case "proyecto":
        return detalle.hilo?.proyecto ? router.push(`/erp/proyectos/${detalle.hilo.proyecto.id}`) : undefined;
    }
  }

  const cerrar = () => setDialogo(null);
  const dialogos = (
    <>
      {dialogo === "mandar" ? (
        <MandarA
          id={id}
          folio={folioCorto(detalle.folio)}
          inicial={detalle.seccion}
          cliente={[detalle.clientCompany, detalle.clientName]}
          onCerrar={cerrar}
          onMandada={(ruta) => {
            cerrar();
            if (alMandar) alMandar(ruta);
            else router.push(ruta);
          }}
        />
      ) : null}
      {/* Sin destino la API no la deja salir: se pregunta aquí mismo y se sigue con el correo. */}
      {dialogo === "enviar" && detalle.faltaDestino ? (
        <MandarA
          id={id}
          folio={folioCorto(detalle.folio)}
          inicial={detalle.seccion}
          cliente={[detalle.clientCompany, detalle.clientName]}
          paraEnviar
          onCerrar={cerrar}
          onMandada={() =>
            void recargar().catch((e) => {
              cerrar();
              setError(formatApiError(e, "Ya quedó en su destino, pero no se pudo volver a leer la cotización"));
            })
          }
        />
      ) : null}
      {dialogo === "enviar" && !detalle.faltaDestino ? (
        <DialogoEnvio
          detalle={detalle}
          cliente={detalle.clientName ?? ""}
          proyecto={detalle.projectName ?? ""}
          correoCliente={detalle.clientEmail ?? ""}
          siglasUsuario={detalle.elaboro?.id === user?.id ? (detalle.elaboro?.siglas ?? null) : detalle.participantes.find((p) => p.userId === user?.id)?.siglas}
          faltas={faltas}
          onCerrar={cerrar}
          onEnviar={async (datos) => {
            if (!token) return;
            const enviada = await enviarCotizacion(token, id, datos);
            cerrar();
            await recargar();
            toast.success(`Enviada a ${datos.email} como ${enviada.quoteNumber}.`);
          }}
        />
      ) : null}
      {dialogo === "ganada" ? (
        <DialogoGanada
          detalle={detalle}
          onCerrar={cerrar}
          onSinProyecto={(mensaje) => {
            cerrar();
            setError(mensaje);
            void recargar().catch(() => undefined);
          }}
        />
      ) : null}
      {dialogo === "perdida" ? (
        <DialogoPerdida
          detalle={detalle}
          onCerrar={cerrar}
          onHecho={(d) => {
            cerrar();
            alActualizar(d);
            avisarCotizacionGuardada(id);
            toast.success("Quedó como perdida, con su motivo.");
          }}
        />
      ) : null}
      {dialogo === "pasar" || dialogo === "revisar" || dialogo === "descartar" ? (
        <DialogoMasivo
          accion={dialogo}
          filas={[filaParaDialogos]}
          onCerrar={cerrar}
          onTerminar={(hechas) => {
            cerrar();
            if (hechas.length) void recargar().catch((e) => setError(formatApiError(e, "No se pudo actualizar la cotización")));
          }}
        />
      ) : null}
    </>
  );

  return { ejecutar, correr, abrirMandar: () => setDialogo("mandar"), dialogos, ocupado, error, setError, faltas, hrefEditor, recargar };
}
