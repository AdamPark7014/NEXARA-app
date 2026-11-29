"use client";

import { useState } from "react";
import { Alert, Button } from "@/components/base";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { TEXTOS_CONFLICTO, textoConflicto, type ConflictoEdicion } from "@/lib/edicion-simultanea";

/**
 * El aviso de edición simultánea (409 `EDICION_SIMULTANEA`): otra persona guardó este registro
 * mientras se editaba. Lo escrito NO se toca: el formulario que lo pone sigue como estaba. Lo usan los
 * formularios de proyecto, actividad y vehículo para que digan y hagan lo mismo.
 *
 *  - «Ver lo nuevo» pide confirmar (se pierde lo escrito) y, solo si se confirma, llama a `alVerLoNuevo`.
 *  - «Guardar de todos modos» llama a `alGuardarDeTodosModos` con la versión nueva (`null` si la API no la
 *    dijo): quien lo pulsa decide pisar el cambio ajeno a sabiendas.
 */
export default function AvisoEdicionSimultanea({
  conflicto,
  ocupado = false,
  alVerLoNuevo,
  alGuardarDeTodosModos,
}: {
  conflicto: ConflictoEdicion;
  /** Hay un guardado en curso: las dos acciones se apagan. */
  ocupado?: boolean;
  /** Recarga el registro y suelta lo escrito. */
  alVerLoNuevo: () => void | Promise<void>;
  /** Reenvía lo escrito con la versión nueva (`null`: la API no la dijo, se manda sin versión). */
  alGuardarDeTodosModos: (versionNueva: string | null) => unknown;
}) {
  const [confirmando, setConfirmando] = useState(false);
  return (
    <>
      <Alert
        tone="warning"
        role="alert"
        action={
          <>
            <Button size="sm" variant="secondary" disabled={ocupado} onClick={() => setConfirmando(true)}>
              {TEXTOS_CONFLICTO.verLoNuevo}
            </Button>
            <Button size="sm" variant="tertiary" disabled={ocupado} onClick={() => void alGuardarDeTodosModos(conflicto.versionNueva)}>
              {TEXTOS_CONFLICTO.guardarDeTodosModos}
            </Button>
          </>
        }
      >
        {textoConflicto(conflicto)}
      </Alert>
      <ConfirmDialog
        state={confirmando ? { ...TEXTOS_CONFLICTO.confirmaVerLoNuevo, fn: alVerLoNuevo } : null}
        onClose={() => setConfirmando(false)}
      />
    </>
  );
}
