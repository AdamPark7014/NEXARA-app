/**
 * Íconos de trazo que el Inicio necesita y el juego del armazón (`ShellIcons`) todavía no trae.
 * Mismo estilo que el armazón: 24×24, trazo 1.8, puntas y uniones redondas. Decorativos (`aria-hidden`).
 */
const TRAZOS = {
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  checks: '<path d="m2.5 12.5 4.5 4.5L15 8.5"/><path d="m11 15 1.5 1.5L21.5 7.5"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
} as const;

export type IconoInicio = keyof typeof TRAZOS;

export function Icono({ nombre, size = 16 }: { nombre: IconoInicio; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: TRAZOS[nombre] }}
    />
  );
}

/** Triángulo de la comparación (▲ sube, ▼ baja). */
export function Triangulo({ sube, size = 10 }: { sube: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path d={sube ? "M6 2 11 10H1z" : "M6 10 1 2h10z"} fill="currentColor" />
    </svg>
  );
}
