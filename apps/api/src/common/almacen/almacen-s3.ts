import { createHash, createHmac } from 'node:crypto';

/**
 * Lo mínimo para guardar y leer archivos en un almacén compatible con S3 (Backblaze B2), sin traer el SDK de AWS:
 * firma v4 de una petición a `https://<endpoint>/<bucket>/<clave>`. Solo lo usa el servidor; la llave nunca sale de aquí.
 */
export type ConfigAlmacen = { endpoint: string; region: string; bucket: string; llaveId: string; llave: string };

/** `null` si falta algún dato: quien lo usa se queda con el disco del servidor. */
export function configDelAlmacen(env: NodeJS.ProcessEnv, prefijo: string): ConfigAlmacen | null {
  const leer = (k: string) => (env[`${prefijo}_${k}`] ?? '').trim();
  const endpoint = leer('ENDPOINT').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const bucket = leer('BUCKET');
  const llaveId = leer('KEY_ID');
  const llave = leer('KEY');
  if (!endpoint || !bucket || !llaveId || !llave) return null;
  // `s3.us-east-005.backblazeb2.com` → `us-east-005`.
  const region = leer('REGION') || /^s3\.([a-z0-9-]+)\./.exec(endpoint)?.[1] || 'us-east-1';
  return { endpoint, region, bucket, llaveId, llave };
}

const sha256 = (dato: string | Buffer) => createHash('sha256').update(dato).digest('hex');
const hmac = (llave: string | Buffer, dato: string) => createHmac('sha256', llave).update(dato).digest();
const codificar = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export function firmar(
  cfg: ConfigAlmacen,
  peticion: { metodo: string; clave: string; cuerpo?: Buffer; cabeceras?: Record<string, string> },
  ahora = new Date(),
): { url: string; headers: Record<string, string> } {
  const ruta = `/${[cfg.bucket, ...peticion.clave.split('/')].filter(Boolean).map(codificar).join('/')}`;
  const fecha = ahora.toISOString().replace(/[-:]|\.\d{3}/g, '');
  const dia = fecha.slice(0, 8);
  const resumen = sha256(peticion.cuerpo ?? '');
  const headers: Record<string, string> = { host: cfg.endpoint, 'x-amz-content-sha256': resumen, 'x-amz-date': fecha };
  for (const [k, v] of Object.entries(peticion.cabeceras ?? {})) headers[k.toLowerCase()] = v.trim();
  const nombres = Object.keys(headers).sort();
  const canonica = [peticion.metodo, ruta, '', ...nombres.map((n) => `${n}:${headers[n]}`), '', nombres.join(';'), resumen].join('\n');
  const alcance = `${dia}/${cfg.region}/s3/aws4_request`;
  const porFirmar = ['AWS4-HMAC-SHA256', fecha, alcance, sha256(canonica)].join('\n');
  const llave = ['s3', 'aws4_request'].reduce((k, d) => hmac(k, d), hmac(hmac(`AWS4${cfg.llave}`, dia), cfg.region));
  const firma = createHmac('sha256', llave).update(porFirmar).digest('hex');
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${cfg.llaveId}/${alcance}, SignedHeaders=${nombres.join(';')}, Signature=${firma}`;
  // `fetch` pone `host` por su cuenta.
  const { host: _host, ...resto } = headers;
  return { url: `https://${cfg.endpoint}${ruta}`, headers: resto };
}

export class AlmacenS3 {
  constructor(private readonly cfg: ConfigAlmacen, private readonly pedir: typeof fetch = fetch) {}

  /** Sube y comprueba que quedó completo; si no, lanza. */
  async subir(clave: string, cuerpo: Buffer, tipo: string): Promise<void> {
    const { url, headers } = firmar(this.cfg, { metodo: 'PUT', clave, cuerpo, cabeceras: { 'content-type': tipo } });
    const r = await this.pedir(url, { method: 'PUT', headers, body: cuerpo as never, signal: AbortSignal.timeout(120_000) });
    if (!r.ok) throw new Error(`El almacén no aceptó el archivo (${r.status})`);
    const pesa = await this.peso(clave);
    if (pesa !== cuerpo.length) throw new Error(`El archivo quedó incompleto en el almacén (${pesa ?? 0} de ${cuerpo.length} bytes)`);
  }

  async peso(clave: string): Promise<number | null> {
    const { url, headers } = firmar(this.cfg, { metodo: 'HEAD', clave });
    const r = await this.pedir(url, { method: 'HEAD', headers, signal: AbortSignal.timeout(20_000) });
    if (r.status === 404) return null;
    if (!r.ok) throw new Error(`El almacén no contestó (${r.status})`);
    return Number(r.headers.get('content-length') ?? NaN);
  }

  /** El archivo, entero o el pedazo que pide `rango` (el reproductor adelanta con `Range`). */
  leer(clave: string, metodo: 'GET' | 'HEAD', rango: string | undefined, corte: AbortSignal): Promise<Response> {
    const { url, headers } = firmar(this.cfg, { metodo, clave, cabeceras: rango ? { range: rango } : {} });
    return this.pedir(url, { method: metodo, headers, signal: corte });
  }
}
