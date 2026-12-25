import { Input } from "@/components/base";
import { admiteFraccion } from "@/lib/material-api";
import s from "./material.module.css";

/** Cuánto, con su unidad a la vista. */
export function CampoCantidad({
  nombre,
  unidad,
  valor,
  mal,
  disabled,
  onChange,
}: {
  nombre: string;
  unidad: string;
  valor: string;
  mal?: boolean;
  disabled?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <span className={s.cantidad}>
      <Input
        value={valor}
        inputMode={admiteFraccion(unidad) ? "decimal" : "numeric"}
        maxLength={9}
        autoComplete="off"
        placeholder="0"
        invalid={mal}
        disabled={disabled}
        aria-label={`Cantidad de ${nombre}`}
        onChange={(e) => onChange(e.target.value)}
      />
      <span>{unidad}</span>
    </span>
  );
}
