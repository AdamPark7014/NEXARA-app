"use client";

import type { ReactNode } from "react";
import { KeyFacts } from "@/components/base";
import Cajon from "./Cajon";

/**
 * El detalle de un renglón que no tiene página propia (un gasto, una multa, un pedido): sus datos completos en el
 * panel lateral. Los datos en `null`, `undefined` o vacíos no se pintan. Lo que se toque en `acciones` cierra el panel,
 * porque abre su propio diálogo.
 */
export default function DetalleCajon({
  titulo,
  subtitulo,
  datos,
  children,
  acciones,
  onCerrar,
}: {
  titulo: string;
  subtitulo?: string;
  datos: ReadonlyArray<readonly [etiqueta: string, valor: ReactNode]>;
  children?: ReactNode;
  acciones?: ReactNode;
  onCerrar: () => void;
}) {
  const visibles = datos.filter(([, valor]) => valor !== null && valor !== undefined && valor !== "" && valor !== false);
  return (
    <Cajon
      titulo={titulo}
      subtitulo={subtitulo}
      onCerrar={onCerrar}
      pie={
        acciones ? (
          <div style={{ display: "contents" }} onClick={(e) => ((e.target as HTMLElement).closest("button") ? onCerrar() : undefined)}>
            {acciones}
          </div>
        ) : undefined
      }
    >
      <KeyFacts items={visibles.map(([label, value]) => ({ label, value }))} />
      {children}
    </Cajon>
  );
}
