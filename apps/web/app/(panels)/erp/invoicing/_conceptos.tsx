"use client";

import AddRoundedIcon from "@mui/icons-material/AddRounded";
import { Button, Field, FieldGrid, Input, Select } from "@/components/base";
import { Money } from "@/components/ui/DataTable";
import s from "./invoicing.module.css";

/** NEXARA · Conceptos de la factura: los que hagan falta, cada uno con su IVA y sus claves SAT. */

export type Concepto = {
  /** Solo para React: no viaja a la API. */
  clave: number;
  description: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  satProductKey: string;
  satUnitKey: string;
  unitName: string;
  discount?: number;
  isrRetRate?: number;
  ivaRetRate?: number;
};

let siguiente = 0;

export function conceptoNuevo(): Concepto {
  return {
    clave: ++siguiente,
    description: "",
    quantity: 1,
    unitPrice: 0,
    taxRate: 16,
    satProductKey: "80101500",
    satUnitKey: "E48",
    unitName: "Servicio",
  };
}

type Guardado = {
  description?: string | null;
  quantity?: number | string | null;
  unitPrice?: number | string | null;
  taxRate?: number | string | null;
  discount?: number | string | null;
  isrRetRate?: number | string | null;
  ivaRetRate?: number | string | null;
  satProductKey?: string | null;
  satUnitKey?: string | null;
  unitName?: string | null;
};

const opcional = (v: number | string | null | undefined) => (v != null && Number(v) > 0 ? Number(v) : undefined);

/** Todos los conceptos del borrador, con su descuento y sus retenciones: al guardar no se pierde ninguno. */
export function conceptosDe(items?: Guardado[] | null): Concepto[] {
  if (!items?.length) return [conceptoNuevo()];
  return items.map((i) => ({
    ...conceptoNuevo(),
    description: i.description ?? "",
    quantity: Number(i.quantity ?? 1),
    unitPrice: Number(i.unitPrice ?? 0),
    taxRate: Number(i.taxRate ?? 16),
    satProductKey: i.satProductKey ?? "80101500",
    satUnitKey: i.satUnitKey ?? "E48",
    unitName: i.unitName ?? "Servicio",
    discount: opcional(i.discount),
    isrRetRate: opcional(i.isrRetRate),
    ivaRetRate: opcional(i.ivaRetRate),
  }));
}

const centavos = (n: number) => Math.round(n * 100) / 100;

/** Mismo redondeo que el servidor, que es quien manda: esto solo adelanta el total en pantalla. */
export function totalDeConceptos(conceptos: Concepto[]): number {
  return centavos(
    conceptos.reduce((t, c) => {
      const base = centavos(centavos(c.quantity * c.unitPrice) - (c.discount ?? 0));
      return (
        t +
        base +
        centavos((base * c.taxRate) / 100) -
        centavos((base * (c.isrRetRate ?? 0)) / 100) -
        centavos((base * (c.ivaRetRate ?? 0)) / 100)
      );
    }, 0),
  );
}

export function problemaDeConceptos(conceptos: Concepto[]): string | null {
  for (const [i, c] of conceptos.entries()) {
    const cual = conceptos.length > 1 ? ` del concepto ${i + 1}` : "";
    if (!c.description.trim()) return `Indica la descripción${cual || " del concepto"}.`;
    if (!(c.quantity > 0)) return `La cantidad${cual} debe ser mayor a cero.`;
    if (!(c.unitPrice > 0)) return `El precio unitario${cual} debe ser mayor a cero.`;
    if (!/^\d{8}$/.test(c.satProductKey.trim())) return `La clave SAT de producto${cual} lleva 8 dígitos.`;
    if (!c.satUnitKey.trim()) return `Indica la clave SAT de unidad${cual}.`;
  }
  return null;
}

export function ConceptosEditor({ conceptos, onChange }: { conceptos: Concepto[]; onChange: (c: Concepto[]) => void }) {
  const cambiar = (clave: number, parte: Partial<Concepto>) =>
    onChange(conceptos.map((c) => (c.clave === clave ? { ...c, ...parte } : c)));

  return (
    <div className={s.conceptos}>
      {conceptos.map((c, i) => (
        <fieldset key={c.clave} className={s.concepto}>
          <legend className={s.conceptoTitulo}>{conceptos.length > 1 ? `Concepto ${i + 1}` : "Concepto"}</legend>
          <FieldGrid>
            <Field label="Descripción" fullWidth hint="Aparece tal cual en la factura que recibe el cliente.">
              <Input value={c.description} onChange={(e) => cambiar(c.clave, { description: e.target.value })} placeholder="Servicio de instalación CCTV" />
            </Field>
            <Field label="Cantidad">
              <Input type="number" min={0} step="any" value={c.quantity || ""} onChange={(e) => cambiar(c.clave, { quantity: +e.target.value })} />
            </Field>
            <Field label="Precio unitario" hint="Antes de IVA.">
              <Input type="number" min={0} step="0.01" value={c.unitPrice || ""} onChange={(e) => cambiar(c.clave, { unitPrice: +e.target.value })} />
            </Field>
            <Field label="IVA">
              <Select value={String(c.taxRate)} onChange={(e) => cambiar(c.clave, { taxRate: +e.target.value })}>
                <option value="16">16 %</option>
                <option value="8">8 % (frontera)</option>
                <option value="0">0 %</option>
              </Select>
            </Field>
            <Field label="Clave SAT producto" hint="8 dígitos. 80101500 es consultoría.">
              <Input value={c.satProductKey} inputMode="numeric" maxLength={8} onChange={(e) => cambiar(c.clave, { satProductKey: e.target.value })} />
            </Field>
            <Field label="Clave SAT unidad" hint="E48 es servicio, H87 es pieza.">
              <Input value={c.satUnitKey} maxLength={3} onChange={(e) => cambiar(c.clave, { satUnitKey: e.target.value.toUpperCase() })} />
            </Field>
          </FieldGrid>
          {conceptos.length > 1 && (
            <Button size="sm" variant="ghost" onClick={() => onChange(conceptos.filter((x) => x.clave !== c.clave))}>
              Quitar concepto {i + 1}
            </Button>
          )}
        </fieldset>
      ))}
      <div className={s.conceptosPie}>
        <Button size="sm" iconStart={<AddRoundedIcon />} onClick={() => onChange([...conceptos, conceptoNuevo()])}>
          Agregar concepto
        </Button>
        <span className={s.conceptosTotal}>
          Total <Money value={totalDeConceptos(conceptos)} />
        </span>
      </div>
    </div>
  );
}
