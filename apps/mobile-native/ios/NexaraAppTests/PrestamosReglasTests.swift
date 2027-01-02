import XCTest
@testable import NexaraApp

/// Los mismos casos que `PrestamosRulesTest.kt`. Jueves 24-dic-2026, 10:10 en México.
final class PrestamosReglasTests: XCTestCase {
    typealias R = PrestamosReglas

    private let ahora = R.instante("2026-12-24T16:10:00Z")!

    private func en(_ iso: String) -> Date { R.instante(iso)! }

    private func json<T: Decodable>(_ tipo: T.Type, _ campos: [String: Any]) throws -> T {
        try JSONDecoder().decode(tipo, from: JSONSerialization.data(withJSONObject: campos))
    }

    private func s(_ estatus: String, _ entrega: String = "Pendiente", id: Int = 5, espera: String? = nil, puede: Bool? = nil) throws -> SolicitudResumen {
        var c: [String: Any] = ["id": id, "estatusAprobacion": estatus, "entregaEstatus": entrega]
        if let espera { c["espera"] = espera }
        if let puede { c["puedeCancelar"] = puede }
        return try json(SolicitudResumen.self, c)
    }

    func testAQuienPidioLeDiceQueSuHoraYaPaso() throws {
        func linea(_ estatus: String, _ inicio: String, _ fin: String) throws -> String? {
            let c: [String: Any] = ["id": 5, "estatusAprobacion": estatus, "fechaInicioSolicitada": inicio, "fechaFinSolicitada": fin]
            let x = try json(SolicitudResumen.self, c)
            return R.horaVencida(x, ahora: try XCTUnwrap(R.instante("2026-12-18T18:00:00Z")))
        }
        XCTAssertEqual(try linea("Pendiente", "2026-12-18T17:00:00Z", "2026-12-18T20:00:00Z"), "ya pasó tu hora de salida")
        XCTAssertEqual(try linea("Pendiente", "2026-12-18T15:00:00Z", "2026-12-18T17:00:00Z"), "ya pasó hasta el regreso: cámbiale la hora")
        XCTAssertNil(try linea("Pendiente", "2026-12-18T19:00:00Z", "2026-12-18T20:00:00Z"))
        XCTAssertNil(try linea("Aprobado", "2026-12-18T17:00:00Z", "2026-12-18T20:00:00Z"))
    }

    func testCadaSolicitudDiceEnQueVaYDeQuienEsperaFirma() throws {
        XCTAssertEqual(R.estado(try s("Pendiente", espera: "Lizeth")).texto, "En espera de Lizeth")
        XCTAssertEqual(R.estado(try s("Pendiente")).texto, "Por aprobar")
        XCTAssertEqual(R.estado(try s("Aprobado")), R.Estado(texto: "Aprobada", tono: .success, viva: true))
        XCTAssertEqual(R.estado(try s("Aprobado", "En uso")).texto, "Lo traes")
        XCTAssertFalse(R.estado(try s("Aprobado", "Devuelto")).viva)
        XCTAssertFalse(R.estado(try s("Rechazado")).viva)
        XCTAssertFalse(R.estado(try s("Cancelado")).viva)
    }

    func testSeCancelaLoPendienteYSeSueltaLoAprobadoQueNoHaSalido() throws {
        XCTAssertTrue(R.puedeCancelar(try s("Pendiente")))
        XCTAssertFalse(R.puedeCancelar(try s("Pendiente", puede: false)))
        XCTAssertFalse(R.puedeCancelar(try s("Aprobado")))
        XCTAssertTrue(R.seSuelta(try s("Aprobado")))
        XCTAssertFalse(R.seSuelta(try s("Aprobado", "En uso")))
        XCTAssertFalse(R.seSuelta(try s("Aprobado", id: 0)))
    }

    func testLoQueYaEstaEnLaTarjetaNoSeRepiteEnLaLista() throws {
        let filas = [try s("Aprobado", id: 1), try s("Pendiente", id: 2), try s("Rechazado", id: 3)]
        let solicitud = try json(AsignacionActiva.self, ["id": 1, "origen": "solicitud"])
        // Con una unidad del inventario el id es de otra cosa: no esconde la solicitud que se llame igual.
        let inventario = try json(AsignacionActiva.self, ["id": 1, "origen": "inventario"])
        XCTAssertEqual(R.pendientes(filas, activa: solicitud).map(\.id), [2])
        XCTAssertEqual(R.pendientes(filas, activa: inventario).map(\.id), [1, 2])
        XCTAssertEqual(R.anteriores(filas).map(\.id), [3])
    }

    func testLasFechasSeDicenComoSeHablan() {
        XCTAssertEqual(R.momento(en("2026-12-25T00:00:00Z"), ahora: ahora), "hoy, 18:00")
        XCTAssertEqual(R.periodo("2026-12-25T13:00:00Z", "2026-12-26T00:00:00Z", ahora: ahora), "mañana, de 07:00 a 18:00")
        XCTAssertEqual(
            R.periodo("2026-12-24T17:00:00.000Z", "2026-12-29T00:00:00.000Z", ahora: ahora), "de hoy, 11:00 a lun 28 dic, 18:00"
        )
        XCTAssertEqual(R.periodo(nil, "", ahora: ahora), "sin fecha")
    }

    func testLasSugerenciasNuncaCaenEnElPasado() {
        XCTAssertEqual(R.salidaSugerida(ahora: ahora), en("2026-12-24T16:30:00Z"))
        XCTAssertEqual(R.salidaSugerida(ahora: en("2026-12-24T16:30:00Z")), en("2026-12-24T17:00:00Z"))
        XCTAssertEqual(R.regresoSugerido(ahora: ahora), en("2026-12-25T00:00:00Z"))
        XCTAssertEqual(R.regresoSugerido(ahora: en("2026-12-24T23:30:00Z")), en("2026-12-26T00:00:00Z"))
    }

    func testLosAtajosPartenDelRegresoAcordadoODeAhoraSiYaSePaso() {
        XCTAssertEqual(R.atajos(hasta: "2026-12-25T00:00:00Z", ahora: ahora).first?.valor, en("2026-12-25T03:00:00Z"))
        XCTAssertEqual(R.atajos(hasta: "2026-12-24T12:00:00Z", ahora: ahora).first?.valor, en("2026-12-24T19:10:00Z"))
    }

    func testMoverElRegresoPideUnaHoraFuturaYPosteriorALaDeHoy() {
        let hasta = "2026-12-25T00:00:00Z"
        XCTAssertEqual(R.fallaDeExtension(en("2026-12-24T15:00:00Z"), hasta: hasta, ahora: ahora), "Esa hora ya pasó.")
        XCTAssertEqual(R.fallaDeExtension(en("2026-12-24T23:00:00Z"), hasta: hasta, ahora: ahora), "Tiene que ser después del regreso de hoy.")
        XCTAssertNil(R.fallaDeExtension(en("2026-12-25T02:00:00Z"), hasta: hasta, ahora: ahora))
    }

    func testDiceParaCuandoLaPidioOtraPersona() {
        let desde = "2026-12-25T13:00:00Z", hasta = "2026-12-26T00:00:00Z"
        XCTAssertEqual(
            R.pedidaPorOtro(true, desde: desde, hasta: hasta, ahora: ahora),
            "Otra persona lo pidió: mañana, de 07:00 a 18:00"
        )
        XCTAssertEqual(
            R.pedidaPorOtro(true, desde: desde, hasta: hasta, ahora: ahora, quien: "Pablo Nieto", firmada: true),
            "Pablo Nieto lo pidió: mañana, de 07:00 a 18:00 · falta la firma final"
        )
        XCTAssertNil(R.pedidaPorOtro(false, desde: desde, hasta: hasta, ahora: ahora))
        // Un servidor anterior no manda las fechas; una que ya pasó no estorba.
        XCTAssertNil(R.pedidaPorOtro(true, desde: nil, hasta: nil, ahora: ahora))
        XCTAssertNil(R.pedidaPorOtro(true, desde: "2026-12-20T13:00:00Z", hasta: "2026-12-20T20:00:00Z", ahora: ahora))
    }

    func testPedirAvisaSiLaUnidadEstaApartadaEnEseRato() {
        // Apartada el 24 de 16:00 a 20:00 (hora de México).
        let v = VehiculoPedible(id: 1, nombre: "Frontier", disponible: false, apartadoDesde: "2026-12-24T22:00:00Z", apartadoHasta: "2026-12-25T02:00:00Z")
        let aviso = "Frontier está apartado hoy, de 16:00 a 20:00. Mueve las fechas o elige otro."
        XCTAssertEqual(R.aviso(v, sale: en("2026-12-24T23:00:00Z"), ahora: ahora, regresa: en("2026-12-25T00:00:00Z")), aviso)
        XCTAssertEqual(R.aviso(v, sale: en("2026-12-24T21:00:00Z"), ahora: ahora, regresa: en("2026-12-24T23:00:00Z")), aviso)
        // Antes de que salga o después de que vuelva no estorba.
        XCTAssertNil(R.aviso(v, sale: en("2026-12-24T19:00:00Z"), ahora: ahora, regresa: en("2026-12-24T21:30:00Z")))
        XCTAssertNil(R.aviso(v, sale: en("2026-12-25T14:00:00Z"), ahora: ahora, regresa: en("2026-12-26T00:00:00Z")))
    }

    func testElVehiculoSeEligeDeUnaListaConLoLibreAparte() {
        let libre = VehiculoPedible(id: 2, nombre: "Tornado", placas: "TSK-77", disponible: true)
        let afuera = VehiculoPedible(id: 1, nombre: "Frontier", placas: "TXA", disponible: false, ocupadoHasta: "2026-12-25T00:00:00Z")
        let taller = VehiculoPedible(id: 3, nombre: "Aveo", disponible: true, enRevision: true)
        let grupos = R.paraElegir([afuera, taller, libre], "")
        XCTAssertEqual(grupos.libres.map(\.id), [2])
        // En revisión no cuenta como libre aunque nadie la traiga.
        XCTAssertEqual(grupos.otros.map(\.id), [3, 1])
        // Se busca por nombre o por placas, sin importar mayúsculas.
        XCTAssertEqual(R.paraElegir([afuera, taller, libre], " txa ").otros.map(\.id), [1])
        XCTAssertTrue(R.paraElegir([afuera, libre], "torn").otros.isEmpty)
        // Sin elegir, la fila dice en qué va la lista.
        XCTAssertEqual(R.sinVehiculo(nil, fallo: false), "Cargando…")
        XCTAssertEqual(R.sinVehiculo(nil, fallo: true), "No cargaron")
        XCTAssertEqual(R.sinVehiculo([], fallo: false), "Sin vehículos")
        XCTAssertEqual(R.sinVehiculo([libre], fallo: false), "Elige el vehículo")
    }

    func testPedirAvisaSiLaUnidadNoHabraVuelto() {
        let v = VehiculoPedible(id: 1, nombre: "Frontier", placas: "TXA", disponible: false, ocupadoHasta: "2026-12-25T00:00:00Z")
        XCTAssertEqual(R.opcion(v, ahora: ahora), "Frontier · TXA · afuera hasta hoy, 18:00")
        XCTAssertEqual(R.porQueNo(v, ahora: ahora), "TXA · afuera hasta hoy, 18:00")
        // La que traigo y las libres no se repiten abajo; la que anda con otro sí se ve.
        let libre = VehiculoPedible(id: 2, nombre: "Tornado", disponible: true)
        let mia = VehiculoPedible(id: 3, nombre: "Hilux", disponible: false)
        XCTAssertEqual(R.noDisponibles([libre, mia, v], disponibles: [2], activa: 3).map(\.id), [1])
        // Quien gestiona ya la ve arriba con quién la trae: no sale dos veces.
        XCTAssertTrue(R.noDisponibles([libre, mia, v], disponibles: [2], activa: 3, yaArriba: [1]).isEmpty)
        let sale = en("2026-12-24T18:00:00Z")
        XCTAssertEqual(R.aviso(v, sale: sale, ahora: ahora), "Frontier anda afuera hasta hoy, 18:00. Mueve la salida o elige otro.")
        XCTAssertNil(R.aviso(v, sale: en("2026-12-25T14:00:00Z"), ahora: ahora))
        XCTAssertEqual(R.fallaDePeriodo(sale: sale, regresa: sale, ahora: ahora), "El regreso tiene que ser después de la salida.")
        XCTAssertNil(R.fallaDePeriodo(sale: sale, regresa: en("2026-12-25T00:00:00Z"), ahora: ahora))
    }

    func testQuienGestionaVePrimeroLoQuePideAtencion() {
        let filas = [
            FilaVehiculo(id: 1, nombre: "A", estado: "DISPONIBLE", revision: RevisionDeUnidad(motivo: "Frenos")),
            FilaVehiculo(id: 2, nombre: "B", estado: "PRESTADO"),
            FilaVehiculo(id: 3, nombre: "C", estado: "PRESTADO", extension: ExtensionPedida(hasta: "2026-12-26T00:00:00Z")),
            FilaVehiculo(id: 4, nombre: "D", estado: "PRESTADO", atrasado: true),
            FilaVehiculo(id: 5, nombre: "E", estado: "DISPONIBLE"),
            FilaVehiculo(id: 6, nombre: "F", estado: "APARTADO"),
            FilaVehiculo(id: 7, nombre: "G", estado: "INACTIVO"),
        ]
        XCTAssertEqual(R.prestados(filas).map(\.id), [4, 3, 2, 6])
        XCTAssertEqual(R.estado(filas[2]).texto, "Pide más tiempo")
        XCTAssertEqual(R.libres(filas)?.titulo, "1 de 6 libre ahora")
        XCTAssertEqual(R.libres(filas)?.cuales, "E · 1 en revisión")
        // La que alguien ya pidió no es libre: abajo «Disponibles» tampoco la cuenta.
        XCTAssertEqual(R.libres(filas, pedidas: [5])?.titulo, "Ninguna libre ahora")
        XCTAssertEqual(R.libres(filas, pedidas: [5])?.cuales, "1 pedida · 1 en revisión")
        XCTAssertEqual(R.libres([filas[1]])?.titulo, "Ninguna libre ahora")
        XCTAssertNil(R.libres([filas[6]]))
        // Al pie de «Prestados y apartados» va en una línea.
        XCTAssertEqual(R.pieDeLibres(filas), "1 de 6 libre ahora: E · 1 en revisión")
        XCTAssertEqual(R.pieDeLibres([filas[1]]), "Ninguna libre ahora")
        XCTAssertNil(R.pieDeLibres([filas[6]]))
    }

    func testSeAsignaCualquierUnidadActivaTambienLaQueAndaAfuera() {
        let filas = [
            FilaVehiculo(id: 1, nombre: "A", estado: "DISPONIBLE", revision: RevisionDeUnidad(motivo: "Frenos")),
            FilaVehiculo(id: 2, nombre: "B", estado: "PRESTADO", hasta: "2026-12-25T00:00:00Z"),
            FilaVehiculo(id: 3, nombre: "C", estado: "APARTADO", desde: "2026-12-25T15:00:00Z", hasta: "2026-12-26T00:00:00Z"),
            FilaVehiculo(id: 4, nombre: "D", estado: "DISPONIBLE"),
            FilaVehiculo(id: 5, nombre: "E", estado: "INACTIVO"),
        ]
        let unidades = R.ordenar(R.asignables(filas))
        XCTAssertEqual(
            unidades.map { R.opcion($0, ahora: ahora) },
            ["D", "A · en revisión", "B · afuera hasta hoy, 18:00", "C · apartado mañana, de 09:00 a 18:00"]
        )
        XCTAssertEqual(
            R.aviso(unidades[1], sale: ahora, ahora: ahora, asigna: true), "A está en revisión. Asígnalo solo si ya se puede manejar."
        )
    }

    func testUnaActividadDeOtroDiaProponeEseDia() {
        let otroDia = R.fechasSugeridas(fechaDeActividad: "2026-12-28T20:00:00.000Z", ahora: ahora)
        XCTAssertEqual(otroDia.sale, en("2026-12-28T15:00:00Z"))
        XCTAssertEqual(otroDia.regresa, en("2026-12-29T00:00:00Z"))
        for fecha in ["2026-12-24T20:00:00.000Z", nil] {
            let hoy = R.fechasSugeridas(fechaDeActividad: fecha, ahora: ahora)
            XCTAssertEqual(hoy.sale, en("2026-12-24T16:30:00Z"))
            XCTAssertEqual(hoy.regresa, en("2026-12-25T00:00:00Z"))
        }
        // De noche, con la entrega hoy mismo, regresa hoy y no mañana a las seis.
        let noche = en("2026-12-25T02:10:00Z")
        XCTAssertEqual(R.fechasSugeridas(fechaDeActividad: "2026-12-25T04:50:00.000Z", ahora: noche).regresa, en("2026-12-25T05:00:00Z"))
        XCTAssertEqual(R.fechasSugeridas(fechaDeActividad: "2026-12-25T02:30:00.000Z", ahora: noche).regresa, en("2026-12-26T00:00:00Z"))
        XCTAssertEqual(R.fechasSugeridas(fechaDeActividad: nil, ahora: noche).sale, en("2026-12-25T15:00:00Z"))
        // De madrugada no propone salir a la una: la mañana de ese mismo día.
        XCTAssertEqual(R.fechasSugeridas(fechaDeActividad: nil, ahora: en("2026-12-24T07:10:00Z")).sale, en("2026-12-24T15:00:00Z"))
    }

    func testLoAsignadoDiceQuienLoMando() {
        XCTAssertEqual(R.quienLoAsigno("Lizeth", nota: " Lleva la escalera "), "Te lo asignó Lizeth · «Lleva la escalera»")
        XCTAssertNil(R.quienLoAsigno(" ", nota: "algo"))
    }

    func testElResumenDiceQuienLaTraeYCuandoVuelve() {
        var v = FilaVehiculo(
            id: 2, estado: "PRESTADO", conQuien: PersonaDeVehiculo(id: 9, nombre: "Oscar"), hasta: "2026-12-24T14:00:00Z", atrasado: true
        )
        XCTAssertEqual(R.resumen(v, ahora: ahora), "Oscar · debía regresar hoy, 08:00")
        XCTAssertEqual(R.yaTrae([v], vehiculoId: 8, personaId: 9), "Vehículo 2")
        XCTAssertNil(R.yaTrae([v], vehiculoId: 2, personaId: 9))
        v.hasta = nil
        v.atrasado = false
        XCTAssertEqual(R.resumen(v, ahora: ahora), "Oscar · sin fecha de regreso")
    }

    func testRecibirUnaSalidaDirectaVaContraLaUnidad() {
        var v = FilaVehiculo(id: 2, nombre: "B", estado: "PRESTADO")
        XCTAssertEqual(R.accion(v, devolucion: true), .devolucion(asignacion: 2, inventario: true))
        v.prestamoId = 40
        XCTAssertEqual(R.accion(v, devolucion: true), .devolucion(asignacion: 40, inventario: false))
        XCTAssertNil(R.accion(v, devolucion: false))
        v.estado = "APARTADO"
        XCTAssertEqual(R.accion(v, devolucion: false), .salida(asignacion: 40, inventario: false))
    }
}
