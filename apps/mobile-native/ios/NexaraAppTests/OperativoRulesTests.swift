import XCTest
@testable import NexaraApp

final class OperativoRulesTests: XCTestCase {
    func testFechasIdaYVuelta() {
        XCTAssertEqual(OperativoRules.dia(de: "1970-01-01"), 0)
        XCTAssertEqual(OperativoRules.iso(dia: OperativoRules.dia(de: "2026-12-31")! + 1), "2027-01-01")
        XCTAssertEqual(OperativoRules.iso(dia: OperativoRules.dia(de: "2028-02-28")! + 1), "2028-02-29")
        XCTAssertNil(OperativoRules.dia(de: "ayer"))
        // Con hora, el día es el de México; la medianoche UTC es una fecha sola.
        XCTAssertEqual(OperativoRules.fechaMexico("2026-12-28T05:59:00.000Z"), "2026-12-27")
        XCTAssertEqual(OperativoRules.fechaMexico("2026-12-28T00:00:00.000Z"), "2026-12-28")
    }

    func testEntregaContraHoy() {
        let hoy = "2026-12-14"
        XCTAssertEqual(OperativoRules.entrega("2026-12-12T18:00:00.000Z", hoy: hoy)?.texto, "Venció hace 2 días")
        XCTAssertEqual(OperativoRules.entrega("2026-12-13", hoy: hoy)?.texto, "Venció ayer")
        XCTAssertEqual(OperativoRules.entrega("2026-12-14", hoy: hoy)?.texto, "Para hoy")
        XCTAssertEqual(OperativoRules.entrega("2026-12-15", hoy: hoy)?.texto, "Para mañana")
        XCTAssertEqual(OperativoRules.entrega("2027-01-02", hoy: hoy)?.texto, "Para el 2 ene")
        XCTAssertNil(OperativoRules.entrega(nil, hoy: hoy))
    }

    func testVencidoPrimeroYSinFechaAlFinal() {
        let l = [
            OperativoActividad(id: 1, entrega: nil),
            OperativoActividad(id: 2, entrega: "2026-12-20"),
            OperativoActividad(id: 3, entrega: "2026-12-01"),
        ]
        XCTAssertEqual(OperativoRules.ordenar(l).map(\.id), [3, 2, 1])
    }

    func testClientesYContacto() {
        let l = [ClienteFinalFila(id: 1, nombre: "Ferretería Juárez", telefono: "222 123 4567", rfc: "FJU010101AB1"), ClienteFinalFila(id: 2, nombre: "Hotel Real")]
        XCTAssertEqual(OperativoRules.filtrar(l, "juárez").map(\.id), [1])
        XCTAssertEqual(OperativoRules.filtrar(l, "JUAREZ ferreteria").map(\.id), [1])
        XCTAssertEqual(OperativoRules.filtrar(l, "221234").map(\.id), [1])
        XCTAssertEqual(OperativoRules.filtrar(l, "fju01").map(\.id), [1])
        XCTAssertEqual(OperativoRules.conteo(ventas: 3, cotizaciones: 1), "3 ventas · 1 cotización")
        XCTAssertNil(OperativoRules.conteo(ventas: 0, cotizaciones: nil))
        XCTAssertEqual(OperativoRules.marcar("222 123 4567"), "tel:2221234567")
        XCTAssertNil(OperativoRules.marcar("12"))
        XCTAssertEqual(OperativoRules.whatsapp("(222) 123-4567"), "https://wa.me/522221234567")
        XCTAssertEqual(OperativoRules.pesos(12500), "$12,500")
        XCTAssertEqual(OperativoRules.pesos(1234.5), "$1,234.50")
    }

    func testLoUltimoConCadaCliente() {
        // Ya es 13 en Londres; en México sigue siendo 12.
        let venta = UltimoMovimiento(que: "venta", fecha: "2026-12-13T03:00:00.000Z", estado: "Finalizada")
        XCTAssertEqual(OperativoRules.loUltimo(venta), "última venta 12 dic")
        let enviada = UltimoMovimiento(que: "cotizacion", fecha: "2026-12-10T18:00:00.000Z", estado: "SENT")
        XCTAssertEqual(OperativoRules.loUltimo(enviada), "cotización enviada 10 dic")
        let borrador = UltimoMovimiento(que: "cotizacion", fecha: "2026-12-10T18:00:00.000Z", estado: "DRAFT")
        XCTAssertEqual(OperativoRules.loUltimo(borrador), "cotización en borrador 10 dic")
        XCTAssertEqual(OperativoRules.detalle(ClienteFinalFila(id: 1)), "Sin contacto ni ventas todavía")
        XCTAssertEqual(OperativoRules.desdeCuando("2026-10-03T18:00:00.000Z", hoy: "2026-12-14"), "Cliente final desde octubre")
        XCTAssertEqual(OperativoRules.desdeCuando("2025-10-03T18:00:00.000Z", hoy: "2026-12-14"), "Cliente final desde octubre de 2025")
        XCTAssertEqual(OperativoRules.desdeCuando(nil, hoy: "2026-12-14"), "Cliente final")
    }

    func testVentasYCotizacionesDeLaFicha() {
        let hoy = "2026-12-14"
        XCTAssertEqual(OperativoRules.marcaDeVenta(abierta: true, estatus: "En progreso", entrega: "2026-12-13", hoy: hoy)?.texto, "Venció ayer")
        XCTAssertEqual(OperativoRules.marcaDeVenta(abierta: false, estatus: "Finalizada", entrega: "2026-12-13", hoy: hoy)?.texto, "Finalizada")
        XCTAssertEqual(OperativoRules.marcaDeVenta(abierta: false, estatus: "Cancelada", entrega: nil, hoy: hoy)?.texto, "Cancelada")
        let entregada = ClienteFinalActividad(id: 1, anNumber: "AN-1", abierta: false, cuenta: true, fechaFinalizacion: "2026-12-12T18:00:00.000Z")
        var cancelada = entregada
        cancelada.cuenta = false
        XCTAssertEqual(OperativoRules.detalleVenta(entregada), "AN-1 · Entregada el 12 dic")
        XCTAssertEqual(OperativoRules.detalleVenta(cancelada), "AN-1")
        XCTAssertEqual(OperativoRules.ventasQueCuentan(ClienteFinal(id: 1, actividades: [entregada, cancelada])), 1)
        let q = ClienteFinalCotizacion(id: 1, total: 48720, sentAt: "2026-12-03T18:00:00.000Z")
        XCTAssertEqual(OperativoRules.detalleCotizacion(q), "$48,720 · enviada el 3 dic")
    }

    func testUnClienteNoSeRepiteNiSeGuardaMal() {
        XCTAssertEqual(OperativoRules.faltaCliente(DatosDeClienteFinal()), "Escribe el nombre del cliente")
        let bien = DatosDeClienteFinal(nombre: "Hotel Real", telefono: "222 123 4567", correo: "a@b.mx", rfc: "hre010101ab1")
        XCTAssertNil(OperativoRules.faltaCliente(bien))
        var mal = bien
        mal.telefono = "123"
        XCTAssertEqual(OperativoRules.faltaCliente(mal), "El teléfono lleva al menos 7 dígitos")
        mal = bien
        mal.correo = "a@b"
        XCTAssertEqual(OperativoRules.faltaCliente(mal), "El correo no se ve bien escrito")
        mal = bien
        mal.rfc = "123"
        XCTAssertEqual(OperativoRules.faltaCliente(mal), "El RFC no tiene la forma de un RFC")
        let otro = ClienteFinalParecido(id: 1, nombre: "Hotel Real", archivado: true, porque: "Tiene el mismo RFC")
        let mismo = ClienteFinalParecido(id: 2, nombre: "Hotel Real", porque: "Es el mismo nombre")
        XCTAssertEqual(OperativoRules.detalle(parecido: otro), "archivado · Tiene el mismo RFC")
        XCTAssertFalse(OperativoRules.esElMismo([otro]))
        XCTAssertTrue(OperativoRules.esElMismo([otro, mismo]))
    }

    func testVentaOTareaNueva() {
        let gente = [PersonaAsignable(id: 7, nombre: "Ana"), PersonaAsignable(id: 8, nombre: "Beto")]
        var n = OperativoRules.Nueva(comercial: true, fecha: "2026-12-14")
        XCTAssertEqual(OperativoRules.falta(en: n, gente: gente), "Escribe qué se vende")
        n.titulo = "Laptop"
        XCTAssertEqual(OperativoRules.falta(en: n, gente: gente), "Elige el cliente final")
        n.clienteId = 3
        XCTAssertEqual(OperativoRules.falta(en: n, gente: nil), "Espera a que cargue quién la puede llevar")
        XCTAssertEqual(OperativoRules.falta(en: n, gente: gente), "Elige quién la lleva")
        n.responsableId = 7
        XCTAssertNil(OperativoRules.falta(en: n, gente: gente))
        // Una tarea no lleva cliente.
        let tarea = OperativoRules.Nueva(comercial: false, fecha: "2026-12-14", titulo: "Llamar al proveedor", responsableId: 7)
        XCTAssertNil(OperativoRules.falta(en: tarea, gente: gente))
        XCTAssertEqual(OperativoRules.responsableInicial(gente, yo: 7), 7)
        // Quien no lleva actividades propias tiene que elegir a alguien; quien no gestiona, solo se la da a sí mismo.
        XCTAssertNil(OperativoRules.responsableInicial(gente, yo: 9))
        XCTAssertEqual(OperativoRules.responsableInicial([], yo: 9), 9)
        XCTAssertEqual(OperativoRules.quienLaLleva(gente, yo: 7).map(\.nombre), ["Ana (yo)", "Beto"])
        XCTAssertEqual(OperativoRules.avisoCreada(comercial: true, folio: "AN-9"), "Venta AN-9 creada.")
        XCTAssertEqual(OperativoRules.avisoCreada(comercial: false, folio: nil), "Tarea guardada. Se manda cuando haya señal.")
    }

    func testDosAreasComoLaWeb() {
        XCTAssertEqual(OperativoRules.area(de: .tareas), .interna)
        // El área interna se rotula «Operativo», como su tarjeta del Inicio.
        XCTAssertEqual(OperativoRules.Area.interna.rawValue, "Operativo")
        XCTAssertEqual(OperativoRules.area(de: .comercial), .comercial)
        XCTAssertEqual(OperativoRules.Area.comercial.vistas.map(\.rawValue), ["Clientes", "Ventas", "Prospectos"])
        for v in OperativoRules.Vista.allCases {
            XCTAssertEqual(OperativoRules.Area.allCases.filter { $0.vistas.contains(v) }.count, 1)
        }
    }
}
