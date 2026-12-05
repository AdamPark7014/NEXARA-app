/**
 * CLABE interbancaria (18 dígitos): 3 de banco, 3 de plaza, 11 de cuenta y 1 de control.
 * El dígito de control usa los pesos 3, 7, 1 sobre los primeros 17 (norma de Banxico).
 */
const BANCOS: Record<string, string> = {
  '002': 'Banamex',
  '012': 'BBVA',
  '014': 'Santander',
  '021': 'HSBC',
  '030': 'Bajío',
  '036': 'Inbursa',
  '042': 'Mifel',
  '044': 'Scotiabank',
  '058': 'Banregio',
  '062': 'Afirme',
  '072': 'Banorte',
  '127': 'Azteca',
  '130': 'Compartamos',
  '137': 'BanCoppel',
  '138': 'Ualá',
  '646': 'STP',
  '722': 'Mercado Pago',
};

export function bancoDeClabe(clabe: string): string | null {
  return BANCOS[clabe.slice(0, 3)] ?? null;
}

export function validarClabe(texto: unknown): { ok: true; clabe: string; banco: string | null } | { ok: false; error: string } {
  const clabe = String(texto ?? '').replace(/[\s-]/g, '');
  if (!/^\d{18}$/.test(clabe)) return { ok: false, error: 'La CLABE lleva 18 dígitos.' };
  const pesos = [3, 7, 1];
  let suma = 0;
  for (let i = 0; i < 17; i += 1) suma += (Number(clabe[i]) * pesos[i % 3]) % 10;
  const control = (10 - (suma % 10)) % 10;
  if (control !== Number(clabe[17])) return { ok: false, error: 'La CLABE no es válida: revisa los dígitos.' };
  return { ok: true, clabe, banco: bancoDeClabe(clabe) };
}
