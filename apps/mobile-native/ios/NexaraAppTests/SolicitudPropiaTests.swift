import XCTest
@testable import NexaraApp

// Cancelar y corregir lo propio (tanda 2 de «funciones que faltan», 20-12-2026): quién ve «Editar» y «Cancelar
// solicitud» en un gasto, un viático y una solicitud de vehículo; los mensajes de 400 / 403; y que esas llamadas nunca
// entren a la cola sin conexión. Son funciones puras: no tocan red ni pantalla. Escritas sin Mac; las corre el trabajo
// «iOS · pruebas unitarias» del CI (objetivo `NexaraAppTests`).

final class SolicitudPropiaTests: XCTestCase {

    // MARK: Gastos: solo quien lo CREÓ

    private func gasto(
        id: Int? = 7,
        estatus: String = "Pendiente",
        creador: Int? = 5,
        cargadoA: Int? = 9
    ) -> Gasto {
        Gasto(
            idServidor: id,
            concepto: "Casetas",
            montoSolicitado: "350.00",
            estatusPago: estatus,
            createdById: creador,
            usuarioId: cargadoA
        )
    }

    func testElCreadorDelGastoPendienteLoCorrigeYLoCancela() {
        XCTAssertTrue(SolicitudPropiaRules.puedeCorregirGasto(gasto(), miId: 5))
    }

    func testQuienSoloEsAQuienSeLeCargaNoLoCorrige() {
        // Se le cargó a 9, pero lo creó 5: 9 no puede (el API contesta 403).
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirGasto(gasto(creador: 5, cargadoA: 9), miId: 9))
    }

    func testSinSaberQuienLoCreoNoSeOfreceNada() {
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirGasto(gasto(creador: nil, cargadoA: 5), miId: 5))
    }

    func testElCreadorTambienSeLeeDeCreatedBy() {
        var g = gasto(creador: nil)
        g.createdBy = GastoPersona(id: 5, nombre: "Ana")
        XCTAssertEqual(SolicitudPropiaRules.creadorDelGasto(g), 5)
        XCTAssertTrue(SolicitudPropiaRules.puedeCorregirGasto(g, miId: 5))
    }

    func testUnGastoYaRevisadoONoGuardadoNoSeCorrige() {
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirGasto(gasto(estatus: "Aprobado"), miId: 5))
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirGasto(gasto(estatus: "Pagado"), miId: 5))
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirGasto(gasto(estatus: "Rechazado"), miId: 5))
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirGasto(gasto(id: nil), miId: 5))
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirGasto(gasto(), miId: nil))
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirGasto(gasto(), miId: 0))
    }

    func testElGastoLeeCreatedByIdDelApi() throws {
        let json = #"{"id":7,"concepto":"Casetas","montoSolicitado":"350.00","estatusPago":"Pendiente","usuarioId":9,"createdById":5}"#
        let g = try JSONDecoder().decode(Gasto.self, from: Data(json.utf8))
        XCTAssertEqual(g.createdById, 5)
        XCTAssertEqual(g.usuarioId, 9)
        XCTAssertTrue(SolicitudPropiaRules.puedeCorregirGasto(g, miId: 5))
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirGasto(g, miId: 9))
    }

    // MARK: Viáticos: lo pedí yo, pendiente, sin firmas ni póliza

    private func viatico(_ json: String) throws -> Viatico {
        try JSONDecoder().decode(Viatico.self, from: Data(json.utf8))
    }

    func testMiViaticoPendienteSinTocarSeCorrige() throws {
        let v = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente","approvalStep":0,"origen":"SOLICITUD"}"#)
        XCTAssertTrue(SolicitudPropiaRules.puedeCorregirViatico(v, miId: 5))
        // Sin `origen` ni `approvalStep` (una API anterior) también: manda el 400 del servidor.
        let viejo = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente"}"#)
        XCTAssertTrue(SolicitudPropiaRules.puedeCorregirViatico(viejo, miId: 5))
    }

    func testElViaticoDeOtroONoPendienteNoSeCorrige() throws {
        let v = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente","approvalStep":0}"#)
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirViatico(v, miId: 6))
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirViatico(v, miId: nil))
        let aprobado = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Aprobado","approvalStep":2}"#)
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirViatico(aprobado, miId: 5))
        let rechazado = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Rechazado"}"#)
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirViatico(rechazado, miId: 5))
    }

    func testUnViaticoYaFirmadoOConFolioNoSeCorrige() throws {
        let paso = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente","approvalStep":1}"#)
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirViatico(paso, miId: 5))
        let firmado = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente","approvalStep":0,"approvalTrail":[{"action":"aprobado_coordinador","userName":"Lizeth"}]}"#)
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirViatico(firmado, miId: 5))
        let conFolio = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente","approvalStep":0,"contabilidadRef":"PD-1"}"#)
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirViatico(conFolio, miId: 5))
    }

    func testUnViaticoAsignadoNoSeCancelaNiSeCorrige() throws {
        let asignado = try viatico(#"{"id":3,"usuarioId":5,"estatus":"Pendiente","approvalStep":0,"origen":"ASIGNACION"}"#)
        XCTAssertFalse(SolicitudPropiaRules.puedeCorregirViatico(asignado, miId: 5))
    }

    // MARK: Vehículos: solo las pendientes se cancelan

    private func solicitud(_ estatus: String, id: Int = 12) throws -> SolicitudResumen {
        let json = #"{"id":\#(id),"nombreVehiculo":"Nissan NP300","placasVehiculo":"ABC-123","estatusAprobacion":"\#(estatus)"}"#
        return try JSONDecoder().decode(SolicitudResumen.self, from: Data(json.utf8))
    }

    func testSoloLaSolicitudPendienteSeCancela() throws {
        XCTAssertTrue(SolicitudPropiaRules.puedeCancelarVehiculo(try solicitud("Pendiente")))
        XCTAssertTrue(SolicitudPropiaRules.puedeCancelarVehiculo(try solicitud("pendiente")))
        XCTAssertFalse(SolicitudPropiaRules.puedeCancelarVehiculo(try solicitud("Aprobado")))
        XCTAssertFalse(SolicitudPropiaRules.puedeCancelarVehiculo(try solicitud("Rechazado")))
        XCTAssertFalse(SolicitudPropiaRules.puedeCancelarVehiculo(try solicitud("Cancelado")))
        XCTAssertFalse(SolicitudPropiaRules.puedeCancelarVehiculo(try solicitud("Pendiente", id: 0)))
    }

    func testLaSolicitudCanceladaSeReconoceYNoCuentaComoPendiente() throws {
        let cancelada = try solicitud("Cancelado")
        XCTAssertTrue(cancelada.cancelada)
        XCTAssertFalse(cancelada.pendiente)
        XCTAssertFalse(cancelada.aprobada)
        XCTAssertFalse(cancelada.rechazada)
        XCTAssertTrue(try solicitud("cancelada").cancelada)
        XCTAssertFalse(try solicitud("Pendiente").cancelada)
    }

    // MARK: Motivo opcional

    func testElMotivoSeLimpiaYSeRecorta() {
        XCTAssertNil(SolicitudPropiaRules.motivoLimpio(nil))
        XCTAssertNil(SolicitudPropiaRules.motivoLimpio("   \n "))
        XCTAssertEqual(SolicitudPropiaRules.motivoLimpio("  Ya no voy  "), "Ya no voy")
        let largo = String(repeating: "a", count: 500)
        XCTAssertEqual(SolicitudPropiaRules.motivoLimpio(largo)?.count, SolicitudPropiaRules.motivoMaximo)
    }

    // MARK: Errores: las palabras del servidor mandan

    func testElMensajeDelServidorSeEnseñaEnLos400Y403() {
        let servidor = #"{"message":"Este viático ya fue revisado: ya no se puede cancelar."}"#
        XCTAssertEqual(
            SolicitudPropiaRules.mensajeDeError(ApiError.http(400, servidor), fallback: "x"),
            "Este viático ya fue revisado: ya no se puede cancelar."
        )
        let prohibido = #"{"message":"Solo quien lo creó puede cancelarlo."}"#
        XCTAssertEqual(
            SolicitudPropiaRules.mensajeDeError(ApiError.http(403, prohibido), fallback: "x"),
            "Solo quien lo creó puede cancelarlo."
        )
    }

    func testSinMensajeDelServidorHayUnoClaroPorCadaCodigo() {
        XCTAssertEqual(
            SolicitudPropiaRules.mensajeDeError(ApiError.http(400, nil), fallback: "x"),
            "Ya la revisaron: ya no se puede cancelar ni corregir desde aquí."
        )
        XCTAssertEqual(
            SolicitudPropiaRules.mensajeDeError(ApiError.http(403, "<html>Forbidden</html>"), fallback: "x"),
            "Solo quien la creó puede cancelarla o corregirla."
        )
        XCTAssertEqual(SolicitudPropiaRules.mensajeDeError(ApiError.http(404, nil), fallback: "x"), "Esa solicitud ya no existe.")
        XCTAssertEqual(
            SolicitudPropiaRules.mensajeDeError(ApiError.http(409, nil), fallback: "x"),
            "La solicitud cambió mientras la mirabas. Ábrela de nuevo."
        )
    }

    func testUnFalloDeRedNuncaSeEnseñaComoHTTPCrudo() {
        let texto = SolicitudPropiaRules.mensajeDeError(ApiError.http(502, nil), fallback: "No se pudo cancelar")
        XCTAssertFalse(texto.contains("502"))
        XCTAssertFalse(texto.isEmpty)
    }

    // MARK: Nunca a la cola sin conexión

    func testCancelarYCorregirLoPropioNoEntranALaCola() {
        XCTAssertTrue(ApiClient.isNeverQueued(path: "expenses/7/cancelar"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "viatics/3/cancelar"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "vehicles/12/cancelar"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "/viatics/3/cancelar"))
        // La corrección (`PATCH expenses/:id` y `PATCH viatics/:id`) tampoco.
        XCTAssertTrue(ApiClient.isNeverQueued(path: "expenses/7"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "viatics/3"))
    }

    func testLoDemasDeEstosModulosSigueIgual() {
        // Autorizar un gasto y repartir un viático ya tenían su regla; no se tocan.
        XCTAssertFalse(ApiClient.isNeverQueued(path: "expenses/7/approve"))
        XCTAssertFalse(ApiClient.isNeverQueued(path: "viatics/3/reparto"))
    }
}
