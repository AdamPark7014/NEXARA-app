import { BadRequestException } from '@nestjs/common';

/** La dirección de un PDF firmado: de los archivos subidos o HTTPS. Vacío = no mandaron ninguno. */
export function urlDePdfFirmado(valor: unknown): string | null {
  const url = String(valor ?? '').trim();
  if (!url) return null;
  if (!(url.startsWith('https://') || url.startsWith('/uploads/')) || !/\.pdf(?:[?#].*)?$/i.test(url) || url.length > 500 || /\s/.test(url)) {
    throw new BadRequestException('Indica una URL HTTPS o de archivos subidos que corresponda al PDF firmado.');
  }
  return url;
}
