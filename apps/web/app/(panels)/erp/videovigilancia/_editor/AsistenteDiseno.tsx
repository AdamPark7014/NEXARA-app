"use client";

/**
 * Diseñar con IA en un solo chat (Adam, 11-12-2026: junta «Armar con IA» y «Digitalizar plano»). Se sube el plano
 * o el croquis y/o se describe lo que se necesita:
 * - con plano: se sube como croquis y la IA lo lee (muros, áreas y cámaras); se revisa antes de usarlo, y lo escrito
 *   va como indicación para la lectura;
 * - solo con texto: la IA saca unos cuantos datos de la frase y `generarSitio` arma el diseño aquí mismo;
 * - o una plantilla, sin IA.
 * Lo que sale son las mismas piezas de siempre: se ajusta y se deshace.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import AutoAwesomeRoundedIcon from "@mui/icons-material/AutoAwesomeRounded";
import AttachFileRoundedIcon from "@mui/icons-material/AttachFileRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import SendRoundedIcon from "@mui/icons-material/SendRounded";
import { Alert, Button } from "@/components/base";
import { leerFraseDeSitio } from "@/lib/cctv/api";
import { generarSitio, PLANTILLAS, type DisenoGenerado } from "@/lib/cctv/generarSitio";
import styles from "./editor.module.css";

const MAX_FRASE = 1500;

export default function AsistenteDiseno({
  token,
  hayContenido,
  tiposPlano,
  onCerrar,
  onArmado,
  onPlano,
}: {
  token: string;
  /** Si ya hay algo dibujado, se avisa que se reemplaza. */
  hayContenido: boolean;
  /** Lo que acepta el croquis (JPG, PNG, PDF…). */
  tiposPlano: string;
  onCerrar: () => void;
  onArmado: (d: DisenoGenerado) => void;
  /** Con plano: el editor lo sube, la IA lo lee y se abre la revisión. */
  onPlano: (archivo: File, indicacion: string) => void;
}) {
  const [frase, setFrase] = useState("");
  const [plano, setPlano] = useState<File | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const archivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !leyendo) onCerrar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [leyendo, onCerrar]);

  const texto = frase.trim();
  const listo = Boolean(plano) || Boolean(texto);

  const enviar = async () => {
    if (!listo || leyendo) return;
    setError(null);
    if (plano) {
      onPlano(plano, texto);
      return;
    }
    setLeyendo(true);
    try {
      onArmado(generarSitio(await leerFraseDeSitio(token, texto)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo armar. Prueba con una plantilla o sube el plano.");
      setLeyendo(false);
    }
  };

  return createPortal(
    <div className={styles.asistenteFondo} role="dialog" aria-modal="true" aria-label="Diseñar con IA">
      <div className={styles.asistente}>
        <header>
          <h2>
            <AutoAwesomeRoundedIcon fontSize="small" />
            Diseñar con IA
          </h2>
          <Button variant="ghost" icon aria-label="Cerrar" title="Cerrar" onClick={onCerrar} disabled={leyendo}>
            <CloseRoundedIcon fontSize="small" />
          </Button>
        </header>

        <div className={styles.chatIa} aria-live="polite">
          <p className={styles.burbujaIa}>
            Súbeme el plano o una foto del croquis y dime qué necesitas: cuántas cámaras, qué zonas cuidar, marca, días de
            grabación. Si no tienes plano, cuéntame cómo es el sitio y te armo uno. Al final ajustas lo que quieras.
          </p>
          {leyendo ? <p className={styles.burbujaIa}>Leyendo lo que me contaste…</p> : null}
        </div>

        {error ? <Alert tone="danger">{error}</Alert> : null}

        <div className={styles.chatComposer}>
          {plano ? (
            <div className={styles.chatAdjunto}>
              <AttachFileRoundedIcon fontSize="small" />
              <span title={plano.name}>{plano.name}</span>
              <Button variant="ghost" size="sm" onClick={() => setPlano(null)} disabled={leyendo} aria-label="Quitar el plano">
                Quitar
              </Button>
            </div>
          ) : null}
          <textarea
            className={styles.asistenteFrase}
            rows={3}
            maxLength={MAX_FRASE}
            value={frase}
            autoFocus
            disabled={leyendo}
            aria-label="Qué necesitas"
            placeholder="Bodega de 40 por 25 con oficinas al frente y patio de maniobras. 12 cámaras Dahua, 30 días de grabación y control de acceso en la entrada."
            onChange={(e) => setFrase(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void enviar();
            }}
          />
          <div className={styles.asistenteAcciones}>
            <input
              ref={archivo}
              type="file"
              accept={tiposPlano}
              hidden
              onChange={(e) => {
                setPlano(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <Button variant="secondary" iconStart={<AttachFileRoundedIcon fontSize="small" />} disabled={leyendo} onClick={() => archivo.current?.click()}>
              {plano ? "Cambiar plano" : "Subir plano"}
            </Button>
            <span>{hayContenido ? "Reemplaza lo dibujado. Se deshace con Ctrl+Z." : "No se guarda nada hasta que lo veas."}</span>
            <Button variant="primary" iconStart={<SendRoundedIcon fontSize="small" />} loading={leyendo} disabled={!listo} onClick={() => void enviar()}>
              {plano ? "Leer el plano" : "Diseñar"}
            </Button>
          </div>
        </div>

        <p className={styles.seccion}>O empieza con una plantilla</p>
        <div className={styles.asistentePlantillas}>
          {PLANTILLAS.map((p) => (
            <button key={p.id} type="button" disabled={leyendo} onClick={() => onArmado(generarSitio(p.espec))}>
              <b>{p.nombre}</b>
              <span>{p.descripcion}</span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
