import UIKit

// Facturación de la demostración (`accounting/invoices/*`). Nada es real ni se timbra: lo que se manda solo contesta que quedó
// hecho y las facturas no cambian.

extension DemoStore {
    private func facturaDemo(
        _ id: Int, _ folio: String, _ cliente: String, _ total: Double, pagado: Double = 0, _ estado: String, dia: Int, cfdi: Bool = true,
        metodo: String = "PUE", egreso: Bool = false, enviada: Bool = false
    ) -> DemoJSON {
        let subtotal = (total / 1.16 * 100).rounded() / 100
        var f = dj([
            "id": id,
            "invoiceNumber": folio,
            "type": egreso ? "ACCOUNTS_PAYABLE" : "ACCOUNTS_RECEIVABLE",
            "status": estado,
            "issueDate": isoPlan(dia * 24 * 60),
            "dueDate": isoPlan((dia + 30) * 24 * 60),
            "totalAmount": total,
            "paidAmount": pagado,
            "currency": "MXN",
            "cfdiUsage": "G03",
            "satPaymentMethod": metodo,
            "satPaymentForm": metodo == "PPD" ? "99" : "03",
            "receptorName": egreso ? "Empresa de demostración" : cliente,
            "receptorRfc": "XAXX010101000",
            "receptorZipCode": "72000",
            "receptorRegime": "601",
            "emisorName": egreso ? cliente : "Empresa de demostración",
            "tieneXml": cfdi,
            "tienePdf": cfdi,
            "correoSugerido": "pagos@demo.invalid",
            "items": [dj([
                "id": id * 10, "description": "Servicio de mantenimiento", "quantity": 1, "unitPrice": subtotal, "subtotal": subtotal,
                "taxRate": 16, "satProductKey": "72151600", "satUnitKey": "E48", "unitName": "Servicio",
            ])],
        ])
        if cfdi { f["cfdiUuid"] = String(format: "00000000-0000-4000-8000-%012d", id) }
        if enviada {
            f["emailSentAt"] = isoPlan(dia * 24 * 60)
            f["emailSentTo"] = "pagos@demo.invalid"
        }
        if pagado > 0 {
            f["payments"] = [dj(["id": id * 100, "amount": pagado, "paymentDate": isoPlan((dia + 1) * 24 * 60), "method": "SPEI", "reference": "Demo 001"])]
        }
        return f
    }

    private var facturasDemo: [DemoJSON] {
        [
            facturaDemo(9101, "FAC-0018", "Corporativo Norte", 48_720, "DRAFT", dia: 0, cfdi: false),
            facturaDemo(9102, "A-17", "Plaza del Valle", 92_800, pagado: 46_400, "PARTIALLY_PAID", dia: -6, metodo: "PPD", enviada: true),
            facturaDemo(9103, "A-16", "Hospital San Rafael", 31_320, "SENT", dia: -9),
            facturaDemo(9104, "A-15", "Corporativo Norte", 17_400, pagado: 17_400, "PAID", dia: -20, enviada: true),
            facturaDemo(9105, "EGR-0007", "Distribuidora de Redes", 12_180, "SENT", dia: -4, cfdi: false, egreso: true),
        ]
    }

    func routeFacturas(method: String, parts: [String]) -> DemoReply {
        func json(_ valor: Any, _ status: Int = 200) -> DemoReply {
            DemoReply(status: status, data: (try? JSONSerialization.data(withJSONObject: valor)) ?? Data("{}".utf8))
        }
        guard parts.count > 1, parts[1] == "invoices" else { return json([DemoJSON]()) }
        let facturas = facturasDemo
        guard parts.count > 2 else {
            if method != "GET" { return json(dj(["id": 9101, "invoiceNumber": "FAC-0018"])) }
            return json(dj(["data": facturas, "meta": dj(["total": facturas.count, "page": 1])]))
        }
        switch parts[2] {
        case "resumen":
            return json(dj(["facturado": 190_240, "cobrado": 63_800, "porCobrar": 126_440]))
        case "pac-conexion", "pac-series":
            return json(dj([
                "estado": "conectado", "mensaje": "Timbrado de prueba", "ambiente": "pruebas", "proveedor": "mock",
                "seriesFaltantes": [String](), "puedeCrearSeries": false,
            ]))
        case "issuer-profile":
            return json(dj(["emisorRfc": "XAXX010101000", "emisorName": "Empresa de demostración"]))
        case "sat":
            return json(dj(["valid": true]))
        default:
            break
        }
        let ultimo = parts.last ?? ""
        if method == "GET", ultimo == "pdf" { return DemoReply(status: 200, data: pdfDeFacturaDemo()) }
        if method == "GET", ultimo == "xml" { return DemoReply(status: 200, data: Data("<?xml version=\"1.0\"?><Demo sinValidezFiscal=\"true\"/>".utf8)) }
        if ultimo == "sat-status" { return json(dj(["estado": "Vigente", "esCancelable": "Cancelable sin aceptación"])) }
        if method != "GET" {
            return json(dj(["ok": true, "id": 9101, "invoiceNumber": "FAC-0018", "enviadaA": "pagos@demo.invalid", "resultado": "en_espera"]))
        }
        guard let id = Int(parts[2]), let f = facturas.first(where: { ($0["id"] as? Int) == id }) else {
            return json(dj(["statusCode": 404, "message": "Factura no encontrada"]), 404)
        }
        return json(f)
    }

    private func pdfDeFacturaDemo() -> Data {
        UIGraphicsPDFRenderer(bounds: CGRect(x: 0, y: 0, width: 612, height: 792)).pdfData { contexto in
            contexto.beginPage()
            NSString(string: "Factura de demostración, sin validez fiscal").draw(
                at: CGPoint(x: 48, y: 48), withAttributes: [.font: UIFont.systemFont(ofSize: 18, weight: .semibold)]
            )
        }
    }
}
