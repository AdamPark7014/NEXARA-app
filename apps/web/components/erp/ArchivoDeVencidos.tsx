"use client";

/**
 * El archivo de lo vencido (Adam, 18-12-2026: «todo lo que pase de su fecha quede archivado… se pueden reactivar…
 * que quede un archivo y que los puedas ver»). Una lista sencilla: qué es, por qué está aquí, abrirlo y reactivarlo.
 * Nada se borra. Sirve para cotizaciones y proyectos; si reactivar pide fecha nueva, la pide en la misma fila.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Alert, Button, ButtonLink, PageHead } from "@/components/base";
import s from "./ArchivoDeVencidos.module.css";

export type FilaDeArchivo = { id: number; titulo: string; detalle: string; href: string; vencioFin?: boolean };

export default function ArchivoDeVencidos({
  titulo,
  explicacion,
  volverHref,
  volverTexto,
  cargar,
  reactivar,
  vacio,
}: {
  titulo: string;
  explicacion: string;
  volverHref: string;
  volverTexto: string;
  cargar: () => Promise<FilaDeArchivo[]>;
  /** `fin` solo cuando la fila pide fecha nueva (proyectos con la fecha de fin vencida). */
  reactivar: (id: number, fin?: string) => Promise<string>;
  vacio: string;
}) {
  const [filas, setFilas] = useState<FilaDeArchivo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [pideFecha, setPideFecha] = useState<number | null>(null);
  const [fin, setFin] = useState("");

  const leer = useCallback(async () => {
    setError(null);
    try {
      setFilas(await cargar());
    } catch (e) {
      setFilas([]);
      setError(e instanceof Error ? e.message : "No se pudo cargar el archivo.");
    }
  }, [cargar]);

  useEffect(() => {
    void leer();
  }, [leer]);

  async function hacerReactivar(f: FilaDeArchivo) {
    if (f.vencioFin && pideFecha !== f.id) {
      setPideFecha(f.id);
      setFin("");
      return;
    }
    setOcupado(f.id);
    setError(null);
    setAviso(null);
    try {
      const texto = await reactivar(f.id, f.vencioFin ? fin : undefined);
      setFilas((l) => (l ?? []).filter((x) => x.id !== f.id));
      setPideFecha(null);
      setAviso(texto);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo reactivar.");
    } finally {
      setOcupado(null);
    }
  }

  return (
    <div className={s.pagina}>
      <PageHead
        title={titulo}
        description={explicacion}
        actions={
          <ButtonLink href={volverHref} variant="secondary">
            {volverTexto}
          </ButtonLink>
        }
      />
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {aviso ? <Alert tone="success">{aviso}</Alert> : null}
      {filas === null ? (
        <p className={s.meta}>Cargando el archivo…</p>
      ) : filas.length ? (
        <ul className={s.lista} aria-label={titulo}>
          {filas.map((f) => (
            <li key={f.id} className={s.fila}>
              <div className={s.dato}>
                <Link href={f.href} className={s.titulo}>
                  {f.titulo}
                </Link>
                <p className={s.meta}>{f.detalle}</p>
              </div>
              {pideFecha === f.id ? (
                <label className={s.fecha}>
                  <span>Nueva fecha de fin</span>
                  <input type="date" value={fin} onChange={(e) => setFin(e.target.value)} aria-label="Nueva fecha de fin" />
                </label>
              ) : null}
              <Button
                type="button"
                onClick={() => void hacerReactivar(f)}
                disabled={ocupado !== null || (pideFecha === f.id && !fin)}
              >
                {ocupado === f.id ? "Reactivando…" : "Reactivar"}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={s.meta}>{vacio}</p>
      )}
    </div>
  );
}
