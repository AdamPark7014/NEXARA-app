/** Lo que `Lienzo.tsx` le entrega a la portada animada y lo que puede pedirle. */
import type { Rotulo } from "./guion";

export type Montaje = {
  lienzo: HTMLCanvasElement;
  /** Caja pegajosa que contiene al lienzo: de ella sale el tamaño. */
  marco: HTMLElement;
  /** Contenedor alto del recorrido: lo que se ha bajado dentro de él es el paso. */
  escenario: HTMLElement;
  /** Tira de pasos; en teléfono se desliza de lado. */
  tira: HTMLElement;
  /** Cajas de texto: la de la portada y la de cada paso, en orden (siete). */
  cajas: HTMLElement[];
  velo: HTMLElement;
  notas: Partial<Record<Rotulo, HTMLElement>>;
  tablero: HTMLElement | null;
  avisoTitulo: HTMLElement | null;
  avisoTexto: HTMLElement | null;
  /** Enlaces de las cinco piezas (paso 1), en el orden de los servicios. */
  piezas: HTMLElement[];
  /** El emblema nace armado: la entrada ya se vio en esta sesión, o el sitio está en pausa y no podría correr. */
  armado: boolean;
  enPausa: boolean;
  alCambiarPaso?: (paso: number) => void;
  /** El emblema quedó armado: terminó la entrada, o nació así. Se avisa una vez. */
  alArmar?: () => void;
  /** La escena se quedó sin contexto 3D o va demasiado lenta: toca pasar al plano en vectores. */
  alFallar?: (motivo: string) => void;
};

export type Escena = {
  pausar(pausa: boolean): void;
  /** Vuelve a correr la entrada del emblema. */
  repetir(): void;
  destruir(): void;
  /** Para pruebas y capturas: fija el reloj (segundos desde la entrada), o lo suelta con `null`. */
  fijar(t: number | null): void;
  /** Para pruebas y capturas: lleva la cámara de golpe al paso que marca el desplazamiento y pinta un cuadro. */
  cuadro(): void;
  datos(): { paso: number; t: number; llamadas: number; triangulos: number; apilado: boolean; razon: number };
};
