/**
 * Un Facturama de mentira por HTTP, para probar el recorrido completo sin cuenta ni folios. Guarda lo «timbrado» en
 * memoria y rechaza lo mismo que rechazó el sandbox de verdad (serie sin dar de alta, PUE con forma 99, totales que no
 * cuadran, uuidReplacement fuera del motivo 01). Solo se usa en pruebas.
 */
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export class FacturamaSimulado {
  readonly cfdis: any[] = [];
  readonly series = new Set<string>(['A', 'P']);
  /** Con `true` la cancelación queda esperando al cliente. */
  cancelarConAceptacion = false;
  /** Timbra, pero corta la conexión antes de contestar (una vez). */
  cortarAlTimbrar = false;
  clave = 'usuario:secreto';
  emisor = 'NEE240925V73';
  private server!: Server;

  async abrir(): Promise<string> {
    this.server = createServer((req, res) => {
      let texto = '';
      req.on('data', (d) => (texto += d));
      req.on('end', () => {
        const r = this.contestar(req.method ?? 'GET', new URL(req.url ?? '/', 'http://x'), req.headers.authorization, texto);
        if (r === 'corte') return void req.socket.destroy();
        res.statusCode = r[0];
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(r[1] ?? null));
      });
    });
    await new Promise<void>((ok) => this.server.listen(0, '127.0.0.1', ok));
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  async cerrar(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise((ok) => this.server.close(ok));
  }

  private contestar(metodo: string, url: URL, auth: string | undefined, texto: string): [number, unknown] | 'corte' {
    if (auth !== `Basic ${Buffer.from(this.clave).toString('base64')}`) return [401, { Message: 'Unauthorized' }];
    const ruta = url.pathname;
    if (metodo === 'GET' && ruta === '/BranchOffice') return [200, [{ Id: 'b1', Name: 'Matriz', Address: { ZipCode: '72775' } }]];
    if (metodo === 'GET' && ruta === '/serie/b1') return [200, [...this.series].map((Name) => ({ Name }))];
    if (metodo === 'POST' && ruta === '/serie/b1') {
      this.series.add(JSON.parse(texto).Name);
      return [200, {}];
    }
    if (metodo === 'POST' && ruta === '/3/cfdis') return this.timbrar(JSON.parse(texto));
    if (metodo === 'GET' && ruta === '/cfdi') {
      const q = url.searchParams;
      return [
        200,
        this.cfdis.filter(
          (c) => c.Folio === q.get('folio') && c.Serie === q.get('Serie') && (!q.get('status') || c.Status === q.get('status')),
        ),
      ];
    }
    const archivo = /^\/cfdi\/(xml|pdf)\/issued\/(.+)$/.exec(ruta);
    if (archivo) {
      const c = this.cfdis.find((x) => x.Id === archivo[2]);
      if (!c) return [404, { Message: 'No existe' }];
      const contenido = archivo[1] === 'pdf' ? `%PDF-1.4 ${c.Id}` : c.xml;
      return [200, { ContentEncoding: 'base64', Content: Buffer.from(contenido).toString('base64') }];
    }
    const c = this.cfdis.find((x) => ruta === `/cfdi/${x.Id}`);
    if (!c) return [404, { Message: 'No existe' }];
    if (metodo === 'GET') return [200, c];
    if (metodo === 'DELETE') {
      const motivo = url.searchParams.get('motive');
      if (url.searchParams.has('uuidReplacement') !== (motivo === '01')) return [400, { Message: 'uuidReplacement inválido' }];
      c.Status = this.cancelarConAceptacion ? 'pending' : 'canceled';
      return [200, { Status: c.Status, RequestDate: '2026-12-24T10:00:00', ExpirationDate: '2026-12-27T10:00:00' }];
    }
    return [405, null];
  }

  private timbrar(p: any): [number, unknown] | 'corte' {
    const malo = (campo: string, m: string): [number, unknown] => [400, { Message: 'La solicitud no es válida.', ModelState: { [campo]: [m] } }];
    if (!this.series.has(p.Serie)) return malo('cfdiToCreate.Serie', "'Serie' debe existir");
    if (p.CfdiType !== 'P' && p.PaymentMethod === 'PUE' && p.PaymentForm === '99') return malo('cfdiToCreate.PaymentForm', 'FormaPago 99 con PUE');
    const centavos = (n: number) => Math.round(n * 100) / 100;
    for (const i of p.Items ?? []) {
      const impuestos = i.Taxes.reduce((s: number, t: any) => s + (t.IsRetention ? -t.Total : t.Total), 0);
      if (Math.abs(centavos(i.Subtotal - i.Discount + impuestos) - i.Total) > 0.005) return malo('Items', 'El total del concepto no cuadra');
    }
    for (const d of p.Complemento?.Payments?.[0]?.RelatedDocuments ?? []) {
      if (Math.abs(d.PreviousBalanceAmount - d.AmountPaid - d.ImpSaldoInsoluto) > 0.005) return malo('Payments', 'El saldo no cuadra');
      const base = d.Taxes.reduce((s: number, t: any) => s + (t.IsRetention ? -t.Total : t.Base + t.Total), 0);
      if (Math.abs(base - d.AmountPaid) > 0.02) return malo('Payments', 'Los impuestos del pago no cuadran');
    }
    const Uuid = randomUUID();
    const c: any = {
      Id: `fac-${this.cfdis.length + 1}`,
      Serie: p.Serie,
      Folio: p.Folio,
      CfdiType: p.CfdiType,
      Total: centavos((p.Items ?? []).reduce((s: number, i: any) => s + i.Total, 0)),
      Status: 'active',
      Issuer: { Rfc: this.emisor },
      Receiver: { Rfc: p.Receiver.Rfc },
      Complement: { TaxStamp: { Uuid, Date: '2026-12-24T09:00:00', SatCertNumber: '30001000000500003456' } },
      pedido: p,
      xml: `<?xml version="1.0"?><cfdi:Comprobante><tfd:TimbreFiscalDigital UUID="${Uuid}" FechaTimbrado="2026-12-24T09:00:00" NoCertificadoSAT="30001000000500003456" SelloSAT="PRUEBA"/></cfdi:Comprobante>`,
    };
    this.cfdis.push(c);
    if (this.cortarAlTimbrar) {
      this.cortarAlTimbrar = false;
      return 'corte';
    }
    return [201, c];
  }
}
