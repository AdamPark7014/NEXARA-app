/**
 * Archivo de dispersión de la nómina semanal (FIN-10): una fila por persona con saldo por pagar y su
 * CLABE, para subirlo a la banca en línea y pagar a todos de un solo cargo. Puro.
 *
 * CSV genérico (nombre, CLABE, banco, importe, concepto). Quien no tiene CLABE o su saldo es cero no
 * entra al archivo: se lista aparte para que RH la capture o se pague a mano.
 */
export type FilaDispersion = { userId: number; nombre: string; clabe: string | null; banco: string | null; saldo: number };

const csv = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function armarDispersion(filas: FilaDispersion[], concepto: string) {
  const pagables = filas.filter((f) => f.saldo > 0.009 && f.clabe);
  const sinClabe = filas.filter((f) => f.saldo > 0.009 && !f.clabe).map((f) => ({ userId: f.userId, nombre: f.nombre, saldo: f.saldo }));
  const lineas = ['Nombre,CLABE,Banco,Importe,Concepto'];
  for (const f of pagables) {
    lineas.push([csv(f.nombre), f.clabe!, csv(f.banco ?? ''), f.saldo.toFixed(2), csv(concepto.slice(0, 40))].join(','));
  }
  const total = Math.round(pagables.reduce((a, f) => a + f.saldo, 0) * 100) / 100;
  return { csv: `${lineas.join('\r\n')}\r\n`, personas: pagables.length, total, sinClabe };
}
