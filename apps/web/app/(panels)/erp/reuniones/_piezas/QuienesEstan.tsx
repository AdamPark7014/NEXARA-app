"use client";

import { useState } from "react";
import FiberManualRecordRoundedIcon from "@mui/icons-material/FiberManualRecordRounded";
import { Button } from "@/components/base";
import Modal from "@/components/ui/Modal";
import type { PersonaDelEquipo } from "./Comunes";
import ElegirPersonas from "./ElegirPersonas";
import s from "./tablero.module.css";

/** Antes de grabar: quién está. Solo ellos, sus jefes y Dirección verán la reunión. */
export default function QuienesEstan({
  personas,
  yo,
  onCerrar,
  onEmpezar,
}: {
  personas: PersonaDelEquipo[];
  yo: number;
  onCerrar: () => void;
  onEmpezar: (ids: number[]) => void;
}) {
  const [ids, setIds] = useState<number[]>(yo ? [yo] : []);
  return (
    <Modal
      open
      onClose={onCerrar}
      title="¿Quién está en la reunión?"
      description="Solo ellos y sus jefes verán la reunión, la minuta y los acuerdos. Dirección las ve todas."
      footer={
        <Button variant="primary" iconStart={<FiberManualRecordRoundedIcon aria-hidden />} disabled={!ids.length} onClick={() => onEmpezar(ids)}>
          Empezar a grabar
        </Button>
      }
    >
      <div className={s.campos}>
        <ElegirPersonas titulo="Están aquí" personas={personas} elegidos={ids} onCambio={setIds} />
        <p className={s.pista}>A los de fuera los agregas después, en los datos de la reunión.</p>
      </div>
    </Modal>
  );
}
