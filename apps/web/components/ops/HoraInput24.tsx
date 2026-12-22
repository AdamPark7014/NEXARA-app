"use client";

import { Input } from "@/components/base";
import { completarHora24, teclearHora24 } from "@/lib/ops-activity-form";

/**
 * Hora en 24 h («14:30»), igual en cualquier navegador. El `<input type="time">` de Chrome en español
 * sale en 12 h con «a. m.» marcado y se guardaban actividades de la tarde como de madrugada (18-11-2026).
 */
export default function HoraInput24({
  id,
  value,
  onChange,
  required,
  placeholder = "HH:MM",
  porOmision = "",
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (hora: string) => void;
  required?: boolean;
  placeholder?: string;
  /** La hora que se pone al salir si el campo quedó vacío. */
  porOmision?: string;
  "aria-label"?: string;
}) {
  const completar = (texto: string) => {
    const hora = completarHora24(texto) || porOmision;
    if (hora !== value) onChange(hora);
  };
  return (
    <Input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      maxLength={5}
      placeholder={placeholder}
      pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
      title="Hora en formato de 24 horas, por ejemplo 14:30"
      aria-label={ariaLabel}
      required={required}
      value={value}
      onChange={(e) => onChange(teclearHora24(e.target.value))}
      onBlur={(e) => completar(e.target.value)}
      // Enter guarda sin salir del campo: la hora se completa antes de enviar.
      onKeyDown={(e) => {
        if (e.key === "Enter") completar(e.currentTarget.value);
      }}
    />
  );
}
