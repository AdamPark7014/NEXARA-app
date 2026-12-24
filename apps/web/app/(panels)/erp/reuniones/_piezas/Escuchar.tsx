"use client";

import { useEffect, useState } from "react";
import PlayArrowOutlinedIcon from "@mui/icons-material/PlayArrowOutlined";
import StopRoundedIcon from "@mui/icons-material/StopRounded";
import { Button } from "@/components/base";
import type { Minuta } from "@/lib/grabacion-api";
import { callar, leerEnVoz, puedeLeerEnVoz } from "@/lib/leer-en-voz";
import { guionDeVoz } from "@/lib/reuniones-tablero";

/** Lee la minuta en voz alta con la voz del aparato. Se calla al salir. */
export default function Escuchar({ titulo, m, acuerdos }: { titulo: string; m: Minuta; acuerdos: Array<{ descripcion: string; quien: string | null }> }) {
  const [leyendo, setLeyendo] = useState(false);
  const [puede, setPuede] = useState(false);
  useEffect(() => {
    setPuede(puedeLeerEnVoz());
    return callar;
  }, []);
  if (!puede) return null;
  const tocar = () => {
    if (leyendo) {
      callar();
      setLeyendo(false);
      return;
    }
    setLeyendo(true);
    leerEnVoz(guionDeVoz(titulo, m, acuerdos), () => setLeyendo(false));
  };
  return (
    <Button iconStart={leyendo ? <StopRoundedIcon aria-hidden /> : <PlayArrowOutlinedIcon aria-hidden />} aria-pressed={leyendo} onClick={tocar}>
      {leyendo ? "Callar" : "Escuchar"}
    </Button>
  );
}
