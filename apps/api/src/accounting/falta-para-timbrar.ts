import { contarEs } from '../common/contar-es.js';

/** Lo que el SAT pide y a la factura le falta. La misma lista frena el timbrado y se enseña antes de intentarlo. */
export function faltaParaTimbrar(
  f: {
    receptorName?: string | null;
    receptorRfc?: string | null;
    receptorZipCode?: string | null;
    receptorRegime?: string | null;
    emisorRfc?: string | null;
    emisorRegime?: string | null;
    cfdiUsage?: string | null;
    items?: Array<{ satProductKey?: string | null; satUnitKey?: string | null }> | null;
  },
  emisorZipCode?: string | null,
): string[] {
  const falta: string[] = [];
  if (!f.receptorRfc) falta.push('RFC del receptor');
  if (!f.receptorZipCode) falta.push('CP fiscal del receptor (CFDI 4.0)');
  if (!f.receptorRegime) falta.push('régimen fiscal del receptor (CFDI 4.0)');
  if (!f.emisorRfc) falta.push('RFC del emisor');
  if (!f.emisorRegime) falta.push('régimen fiscal del emisor');
  if (!f.cfdiUsage) falta.push('uso de CFDI');
  if (!f.items?.length) falta.push('al menos un concepto');
  if (!emisorZipCode) falta.push('CP fiscal del emisor (LugarExpedicion — configurar en perfil de empresa o ajustes fiscales)');
  const sinClave = (f.items ?? []).filter((it) => !it.satProductKey || !it.satUnitKey).length;
  if (sinClave > 0) falta.push(`claves SAT (ClaveProdServ + ClaveUnidad) en ${contarEs(sinClave, 'concepto')}`);
  return falta;
}
