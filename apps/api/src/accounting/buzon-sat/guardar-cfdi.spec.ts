import { BuzonSatService } from './buzon-sat.service';

/** FIN-02: qué hace el buzón con cada CFDI recibido. */
const xml = (tipo: string, uuid: string) => `<?xml version="1.0" encoding="UTF-8"?>
<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0" Fecha="2026-12-01T10:00:00" SubTotal="1250.00" Moneda="MXN" Total="1450.00" TipoDeComprobante="${tipo}" MetodoPago="PUE" Exportacion="01" LugarExpedicion="74200">
  <cfdi:Emisor Rfc="HAT1203158K1" Nombre="HOTEL" RegimenFiscal="601"/>
  <cfdi:Receptor Rfc="NEX150611QJ8" Nombre="NEXARA" DomicilioFiscalReceptor="72000" RegimenFiscalReceptor="601" UsoCFDI="G03"/>
  <cfdi:Impuestos TotalImpuestosTrasladados="200.00"><cfdi:Traslados><cfdi:Traslado Base="1250.00" Impuesto="002" TipoFactor="Tasa" TasaOCuota="0.160000" Importe="200.00"/></cfdi:Traslados></cfdi:Impuestos>
  <cfdi:Complemento><tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" Version="1.1" UUID="${uuid}" FechaTimbrado="2026-12-01T10:01:00"/></cfdi:Complemento>
</cfdi:Comprobante>`;

function armar(ticket: { id: number; monto: number; estado?: string } | null) {
  const prisma: any = {
    invoice: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({ id: 31 }),
      update: jest.fn().mockResolvedValue({ id: 31 }),
    },
    companyProfile: { findFirst: jest.fn().mockResolvedValue({ rfc: 'NEX150611QJ8' }) },
    satCfdi: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({}) },
    satLista69B: { findUnique: jest.fn().mockResolvedValue(null) },
    supplier: { findFirst: jest.fn().mockResolvedValue({ id: 4 }), update: jest.fn() },
    viaticoTicket: {
      findMany: jest.fn(async ({ where }: any) => {
        const estado = ticket?.estado ?? 'APROBADO';
        const sirve = ticket && (where.estado?.in ?? [where.estado]).includes(estado);
        return sirve ? [{ id: ticket.id, monto: ticket.monto, estado, fechaHora: new Date('2026-12-01T18:00:00Z'), rfcEmisor: null }] : [];
      }),
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const polizas: any = { proponerParaInvoice: jest.fn().mockResolvedValue(null) };
  const service = new BuzonSatService(prisma, {} as any, polizas, { register: jest.fn() } as any);
  return { service, prisma, polizas };
}

describe('guardarCfdi (FIN-02)', () => {
  it('un pago, una nómina o una nota de crédito se quedan solo en el buzón', async () => {
    for (const tipo of ['P', 'N', 'E']) {
      const { service, prisma } = armar(null);
      const r: any = await service.guardarCfdi(1, xml(tipo, '6f1c2b8e-3d4a-4c1e-9b7f-2a5d8e0c9c1e'));
      expect(r.soloBuzon).toBe(true);
      expect(prisma.satCfdi.create).toHaveBeenCalled();
      expect(prisma.invoice.create).not.toHaveBeenCalled();
    }
  });

  it('un ingreso ya pagado con viático queda pagado y sin póliza a Proveedores', async () => {
    const { service, prisma, polizas } = armar({ id: 8, monto: 1450 });
    await service.guardarCfdi(1, xml('I', '6f1c2b8e-3d4a-4c1e-9b7f-2a5d8e0c9c1e'));
    expect(prisma.invoice.update.mock.calls[0][0].data).toMatchObject({ status: 'PAID' });
    expect(polizas.proponerParaInvoice).not.toHaveBeenCalled();
  });

  it('un ticket que nadie ha revisado no queda facturado por la llegada de su factura', async () => {
    const { service, prisma, polizas } = armar({ id: 8, monto: 1450, estado: 'PENDIENTE' });
    await service.guardarCfdi(1, xml('I', '6f1c2b8e-3d4a-4c1e-9b7f-2a5d8e0c9c1e'));
    expect(prisma.viaticoTicket.update).not.toHaveBeenCalled();
    expect(prisma.invoice.update).not.toHaveBeenCalled();
    expect(polizas.proponerParaInvoice).toHaveBeenCalledWith(1, 31);
  });

  it('un ingreso sin ticket va a la cuenta por pagar con su póliza propuesta', async () => {
    const { service, prisma, polizas } = armar(null);
    await service.guardarCfdi(1, xml('I', '6f1c2b8e-3d4a-4c1e-9b7f-2a5d8e0c9c1e'));
    expect(prisma.invoice.update).not.toHaveBeenCalled();
    expect(polizas.proponerParaInvoice).toHaveBeenCalledWith(1, 31);
  });
});
