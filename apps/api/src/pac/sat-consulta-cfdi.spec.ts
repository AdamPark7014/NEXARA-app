import { SatService } from './sat.service.js';

const respuesta = `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><ConsultaResponse xmlns="http://tempuri.org/">
<ConsultaResult xmlns:a="http://schemas.datacontract.org/2004/07/Sat.Cfdi.Negocio.ConsultaCfdi.Servicio" xmlns:i="http://www.w3.org/2001/XMLSchema-instance">
<a:CodigoEstatus>S - Comprobante obtenido satisfactoriamente.</a:CodigoEstatus><a:EsCancelable>Cancelable con aceptación</a:EsCancelable>
<a:Estado>Vigente</a:Estado><a:EstatusCancelacion>Solicitud rechazada</a:EstatusCancelacion></ConsultaResult></ConsultaResponse></s:Body></s:Envelope>`;

describe('SatService', () => {
  const servicio = new SatService();
  const datos = { uuid: 'ad662d33-6934-459c-a128-bdf0393e0f44', rfcEmisor: 'A&A010101AAA', rfcReceptor: 'xaxx010101000', total: '1160' };
  let pedir: jest.SpyInstance;

  beforeEach(() => { pedir = jest.spyOn(globalThis, 'fetch'); });
  afterEach(() => pedir.mockRestore());

  it('pregunta por SOAP y lee en qué va la cancelación', async () => {
    pedir.mockResolvedValue(new Response(respuesta));
    expect(await servicio.queryCfdiStatus(datos)).toMatchObject({
      estado: 'Vigente', esCancelable: 'Cancelable con aceptación', estatusCancelacion: 'Solicitud rechazada',
    });
    const [url, init] = pedir.mock.calls[0];
    expect(url).toMatch(/ConsultaCFDIService\.svc$/);
    expect(init.method).toBe('POST');
    expect(init.body).toContain('<![CDATA[?re=A&amp;A010101AAA&rr=XAXX010101000&tt=1160&id=AD662D33-6934-459C-A128-BDF0393E0F44]]>');
  });

  it('un campo vacío no toma el valor del siguiente', async () => {
    pedir.mockResolvedValue(new Response(respuesta.replace('<a:EstatusCancelacion>Solicitud rechazada</a:EstatusCancelacion>', '<a:EstatusCancelacion/>')));
    expect((await servicio.queryCfdiStatus(datos)).estatusCancelacion).toBe('');
  });

  it('si el SAT no contesta, lo dice sin tronar', async () => {
    pedir.mockRejectedValue(new Error('fetch failed'));
    expect((await servicio.queryCfdiStatus(datos)).estado).toBe('Error de consulta');
  });

  it('un RFC mal escrito trae su porqué', () => {
    expect(servicio.validateRfc('ABC').reason).toContain('Formato de RFC inválido');
    expect(servicio.validateRfc('XAXX010101000').reason).toBeUndefined();
  });
});
