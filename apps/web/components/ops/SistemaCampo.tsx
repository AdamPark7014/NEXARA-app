"use client";

import { Field, Input, Select } from "@/components/base";
import {
  SISTEMAS_RESPALDO,
  SISTEMA_OTRO_ETIQUETA,
  SISTEMA_OTRO_MAX,
  SISTEMA_OTRO_OPCION,
  nombreOtroSistema,
  opcionDeSistema,
  sistemaDeOtro,
  validarSistema,
} from "@/lib/sistemas-actividad";

/**
 * «Sistema» de la actividad (Adam, 20-12-2026): una lista de los sistemas que se instalan y se mantienen y, al final,
 * «Otro…» para escribir cuál. El valor es el sistema tal cual, o «Otro: <texto>».
 */
export default function SistemaCampo({
  id,
  value,
  onChange,
  sistemas,
  intentado = false,
  obligatorio = false,
}: {
  id: string;
  value: string;
  onChange: (valor: string) => void;
  /** La lista que manda la API; sin ella, la de respaldo. */
  sistemas?: readonly string[] | null;
  /** Ya se intentó guardar: el error del «Otro» se muestra aunque no se haya tocado. */
  intentado?: boolean;
  obligatorio?: boolean;
}) {
  const lista = sistemas && sistemas.length ? sistemas : SISTEMAS_RESPALDO;
  const opcion = opcionDeSistema(value, lista);
  const error = validarSistema(value);
  return (
    <>
      <Field
        label="Sistema"
        optional={!obligatorio}
        required={obligatorio}
        hint="¿De qué sistema es el trabajo? Si no está en la lista, elige «Otro…» y escríbelo."
      >
        <Select
          id={id}
          value={opcion}
          onChange={(e) => {
            const v = e.target.value;
            onChange(v === SISTEMA_OTRO_OPCION ? sistemaDeOtro("") : v);
          }}
        >
          <option value="">Sin sistema</option>
          {lista.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
          <option value={SISTEMA_OTRO_OPCION}>{SISTEMA_OTRO_ETIQUETA}</option>
        </Select>
      </Field>
      {opcion === SISTEMA_OTRO_OPCION ? (
        <Field label="¿Qué sistema es?" required error={intentado || nombreOtroSistema(value) ? error : null}>
          <Input
            id={`${id}-otro`}
            autoFocus
            aria-label="¿Qué sistema es?"
            maxLength={SISTEMA_OTRO_MAX + 10}
            placeholder="Ej. Cercas eléctricas"
            value={nombreOtroSistema(value)}
            onChange={(e) => onChange(sistemaDeOtro(e.target.value))}
          />
        </Field>
      ) : null}
    </>
  );
}
