import type { Tone } from "@/components/base";
import type { Posicion } from "@/lib/control-api";

export const TONO_POSICION: Record<Posicion, Tone> = { activo: "success", observar: "info", apagado: "neutral" };
