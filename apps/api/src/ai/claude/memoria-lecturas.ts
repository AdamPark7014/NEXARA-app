import { createHash } from 'node:crypto';

/**
 * Lecturas de IA de un mismo archivo, en memoria: volver a subir el mismo PDF o croquis no se paga dos veces
 * (auditoría IA-11, 13-12-2026). La llave es empresa + proceso + SHA-256 del contenido (y lo que cambie la respuesta,
 * como la nota). Se olvida a las 24 h o al pasar de `max` (sale la más vieja). Solo para lecturas que no escriben nada.
 */
export class MemoriaLecturas<T> {
  private readonly datos = new Map<string, { en: number; valor: T }>();

  constructor(
    private readonly max = 200,
    private readonly vidaMs = 24 * 60 * 60_000,
  ) {}

  static llave(companyId: number, proceso: string, contenido: Buffer | string, extra = ''): string {
    const h = createHash('sha256').update(contenido).update('\u0000').update(extra).digest('hex');
    return `${companyId}:${proceso}:${h}`;
  }

  leer(llave: string, ahora = Date.now()): T | undefined {
    const e = this.datos.get(llave);
    if (!e) return undefined;
    if (ahora - e.en > this.vidaMs) {
      this.datos.delete(llave);
      return undefined;
    }
    return e.valor;
  }

  guardar(llave: string, valor: T, ahora = Date.now()): void {
    this.datos.delete(llave);
    this.datos.set(llave, { en: ahora, valor });
    while (this.datos.size > this.max) this.datos.delete(this.datos.keys().next().value as string);
  }
}
