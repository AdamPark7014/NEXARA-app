import { BadRequestException } from '@nestjs/common';
import { workDateKey } from '../common/time/workday';

/** Con qué salió el dinero de un gasto. Los textos viven en las pantallas; aquí solo la clave. */
export const FORMAS_DE_PAGO = ['TRANSFERENCIA', 'EFECTIVO', 'TARJETA', 'CHEQUE'] as const;
export type FormaDePago = (typeof FORMAS_DE_PAGO)[number];

export type DatosDelPago = { fechaPago?: string; formaPago?: FormaDePago; referenciaPago?: string };

const REFERENCIA_MAX = 60;

/**
 * Lo que se dijo del pago, ya revisado. Todo es opcional: una app anterior marca pagado sin mandar nada.
 * El día es el de la empresa y no puede ser futuro.
 */
export function leerDatosDelPago(cuerpo: Record<string, unknown> | null | undefined, ahora: Date = new Date()): DatosDelPago {
  const texto = (clave: string) => {
    const valor = cuerpo?.[clave];
    return typeof valor === 'string' ? valor.trim() : '';
  };
  const datos: DatosDelPago = {};

  const fecha = texto('fechaPago');
  if (fecha) {
    const dia = new Date(`${fecha}T00:00:00.000Z`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(dia.getTime()) || dia.toISOString().slice(0, 10) !== fecha) {
      throw new BadRequestException('La fecha del pago no se entiende');
    }
    if (fecha > workDateKey(ahora)) throw new BadRequestException('La fecha del pago no puede ser futura');
    datos.fechaPago = fecha;
  }

  const forma = texto('formaPago').toUpperCase();
  if (forma) {
    if (!(FORMAS_DE_PAGO as readonly string[]).includes(forma)) throw new BadRequestException('Esa forma de pago no existe');
    datos.formaPago = forma as FormaDePago;
  }

  const referencia = texto('referenciaPago');
  if (referencia.length > REFERENCIA_MAX) throw new BadRequestException(`La referencia es de máximo ${REFERENCIA_MAX} caracteres`);
  if (referencia) datos.referenciaPago = referencia;
  return datos;
}
