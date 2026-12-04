import JSZip from 'jszip';
import { xmlsDeZip } from './xml-de-zip';

describe('xmlsDeZip (FIN-01)', () => {
  it('saca solo los XML del paquete, también en carpetas', async () => {
    const zip = new JSZip();
    zip.file('A1B2.xml', '<cfdi:Comprobante Total="116"/>');
    zip.file('sub/C3D4.XML', '<cfdi:Comprobante Total="58"/>');
    zip.file('leeme.txt', 'no');
    const buffer = await zip.generateAsync({ type: 'nodebuffer' });
    const xmls = await xmlsDeZip(buffer);
    expect(xmls).toHaveLength(2);
    expect(xmls.join('')).toContain('Total="116"');
  });

  it('un archivo que no es ZIP falla con error', async () => {
    await expect(xmlsDeZip(Buffer.from('no soy zip'))).rejects.toBeTruthy();
  });
});
