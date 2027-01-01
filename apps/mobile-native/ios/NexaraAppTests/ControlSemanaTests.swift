import XCTest
@testable import NexaraApp

final class ControlSemanaTests: XCTestCase {
    private typealias Reglas = ControlSemanaReglas

    private let sugerido = DescuentoControl(id: "sugerido-2026-12-14", concepto: "Falta", monto: 285.71, sugerido: true, aceptado: false)
    private let dia = DiaControl(fecha: "2026-12-14", entrada: "10:00", salida: "18:30", horas: 8.5, lugar: "Oficina", lugarOrigen: "auto")

    func testElDiaDiceSusHorasYQuienLoCambio() {
        XCTAssertEqual(Reglas.detalleDia(dia), "10:00 a 18:30 · 8 h 30 min")
        var sinSalida = dia
        sinSalida.salida = nil
        XCTAssertEqual(Reglas.detalleDia(sinSalida), "Entró 10:00, sin salida")
        let manual = DiaControl(fecha: "2026-12-14", lugar: "Permiso", lugarOrigen: "manual", ajuste: DiaControl.Ajuste(por: "Tere"))
        XCTAssertEqual(Reglas.detalleDia(manual), "Sin registro · Lo cambió Tere")
        XCTAssertEqual(Reglas.detalleDia(DiaControl(fecha: "2026-12-19", lugar: "Descanso")), "No le tocaba trabajar")
        XCTAssertEqual(Reglas.detalleDia(DiaControl(fecha: "2026-12-14", lugar: "Falta", falta: true)), "Sin registro")
    }

    func testLaSemanaDelEquipoCabeEnUnaLinea() {
        let ana = FilaControl(userId: 1, nombre: "Ana", dias: [dia], horasTotales: 32, faltas: 2, descuentos: [sugerido])
        let luis = FilaControl(userId: 2, nombre: "Luis", dias: [dia], horasTotales: 8.5, faltas: 0)
        XCTAssertEqual(Reglas.resumenEquipo([ana, luis]), "2 personas · 2 faltas · 40 h 30 min trabajadas · 1 descuento por aceptar")
        XCTAssertEqual(Reglas.resumenEquipo([FilaControl(userId: 3, faltas: 0)]), "1 persona · sin faltas")
    }

    func testUnaFaltaSinDecidirNoSeDaPorFaltaYUnFestivoSeDice() {
        let martes = DiaControl(fecha: "2026-12-22", lugar: "Falta", falta: true, porDecidir: true)
        XCTAssertEqual(Reglas.resumenPersona(FilaControl(userId: 1, dias: [martes], faltas: 1)), "Sin checada mar, por decidir")
        XCTAssertEqual(Reglas.lugar(martes), "Por decidir")
        XCTAssertEqual(Reglas.detalleDia(martes), "Sin checada · RH decide si es falta")
        let lunes = DiaControl(fecha: "2026-12-21", lugar: "Falta", falta: true)
        let fila = FilaControl(userId: 1, dias: [lunes, martes], faltas: 2)
        XCTAssertEqual(Reglas.resumenPersona(fila), "Faltó lun · sin checada mar, por decidir")
        XCTAssertTrue(Reglas.textoCierre([fila]).hasPrefix("Hay 1 falta por decidir."))
        // Arriba tampoco: se cuenta aparte y en su propio grupo.
        let soloMartes = FilaControl(userId: 2, dias: [martes], faltas: 1)
        XCTAssertEqual(Reglas.resumenEquipo([fila, soloMartes]), "2 personas · 1 falta · 2 por decidir")
        XCTAssertEqual(Reglas.resumenEquipo([soloMartes]), "1 persona · 1 por decidir")
        XCTAssertEqual(Reglas.porDecidirPrimero([FilaControl(userId: 3, faltas: 0), soloMartes]).map { $0.userId }, [2, 3])
        let grupos = Reglas.porFaltas([FilaControl(userId: 4, faltas: 0, noRegistraEntrada: true), FilaControl(userId: 3, faltas: 0), soloMartes, fila])
        XCTAssertEqual(grupos.map(\.titulo), ["Con faltas", "Por decidir", "Sin faltas", "No checan entrada"])
        XCTAssertEqual(grupos.map { $0.filas.map(\.userId) }, [[1], [2], [3], [4]])
        let navidad = DiaControl(fecha: "2026-12-25", lugar: "Descanso", festivo: DiaControl.Festivo(nombre: "Navidad"))
        XCTAssertEqual(Reglas.lugar(navidad), "Festivo")
        XCTAssertEqual(Reglas.detalleDia(navidad), "Festivo: Navidad")
    }

    func testLaPersonaResumeFaltasHorasYLoQueFaltaAceptar() {
        let f = FilaControl(userId: 1, nombre: "Ana", dias: [dia], horasTotales: 32, faltas: 1, descuentos: [sugerido])
        XCTAssertEqual(Reglas.resumenPersona(f), "1 falta · 32 h trabajadas · 1 descuento por aceptar")
        let falto = [DiaControl(fecha: "2026-12-14", falta: true), DiaControl(fecha: "2026-12-16", falta: true)]
        XCTAssertEqual(Reglas.resumenPersona(FilaControl(userId: 1, dias: falto, faltas: 2)), "Faltó lun y mié")
        XCTAssertEqual(Reglas.resumenPersona(FilaControl(userId: 1, horasTotales: 0, faltas: 0)), "Sin faltas")
        XCTAssertEqual(Reglas.resumenPersona(FilaControl(userId: 1, faltas: 0, noRegistraEntrada: true)), "No registra entrada")
    }

    func testElEstadoDiceQuienCerroOReabrio() {
        let cerrada = ControlSemana(semana: SemanaControl(estado: "CERRADA", cerradaPor: SemanaControl.Persona(nombre: "Paulina")))
        XCTAssertTrue(Reglas.cerrada(cerrada))
        XCTAssertEqual(Reglas.estado(cerrada), "Cerrada por Paulina")
        let reabierta = ControlSemana(
            semana: SemanaControl(estado: "BORRADOR", reabiertaPor: SemanaControl.Persona(nombre: "Christian"), reabiertaMotivo: "Falta mal puesta")
        )
        XCTAssertEqual(Reglas.estado(reabierta), "Reabierta por Christian: Falta mal puesta")
    }

    func testCadaFormularioDiceQueLeFalta() {
        XCTAssertEqual(Reglas.faltaDescuento(concepto: "ab", importe: "50"), "Escribe de qué es el descuento")
        XCTAssertEqual(Reglas.faltaDescuento(concepto: "Uniforme", importe: ""), "Escribe cuánto se descuenta")
        XCTAssertNil(Reglas.faltaDescuento(concepto: "Uniforme", importe: "50"))
        XCTAssertNotNil(Reglas.faltaAjuste(importe: "50", motivo: "abc"))
        XCTAssertNil(Reglas.faltaAjuste(importe: "50", motivo: "Apoyo"))
        XCTAssertNotNil(Reglas.faltaReabrir("corto"))
        XCTAssertNil(Reglas.faltaReabrir("Falta mal puesta"))
    }

    func testAntesDeCerrarSeDiceQueVaAPasar() {
        let filas = [
            FilaControl(userId: 1, extrasMinutosPendientes: 90, descuentos: [sugerido], total: 2000),
            FilaControl(userId: 2, total: 1500, pago: FilaControl.Pago(id: 9)),
            FilaControl(userId: 3, total: 0),
        ]
        XCTAssertEqual(
            Reglas.textoCierre(filas),
            "Se crea 1 pago en borrador por $2,000.00. 1 persona ya tiene su pago: no se duplica. 1 persona sin monto a pagar. "
                + "1 h 30 min extra sin aprobar no entran. 1 descuento sugerido sin aceptar no se aplica. "
                + "Después ya no se puede corregir, salvo que se reabra con un motivo."
        )
    }

    func testElCierreCuentaLoQueHizo() {
        XCTAssertEqual(
            Reglas.resultadoCierre(CierreSemana(creados: 2, actualizados: 1, omitidos: 3, errores: 0)),
            "Semana cerrada: se crearon 2 pagos en borrador. 1 borrador que ya existía se actualizó."
        )
    }

    func testElDescuentoLeeIdDeNumeroODeTexto() throws {
        let json = Data(#"[{"id":7,"concepto":"Uniforme","monto":50},{"id":"sugerido-2026-12-14","sugerido":true,"aceptado":false}]"#.utf8)
        XCTAssertEqual(try JSONDecoder().decode([DescuentoControl].self, from: json).map(\.id), ["7", "sugerido-2026-12-14"])
    }
}
