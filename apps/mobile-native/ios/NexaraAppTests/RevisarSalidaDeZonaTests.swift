import XCTest
@testable import NexaraApp

/// Mismos casos que Android `ActivityGeofenceTest`.
final class RevisarSalidaDeZonaTests: XCTestCase {
    func testElChipDiceEnQueVaLaRevision() {
        XCTAssertEqual(ActivityGeofence.estadoAlerta(status: "ABIERTA", revision: nil), "Sin justificar")
        XCTAssertEqual(ActivityGeofence.estadoAlerta(status: "JUSTIFICADA", revision: nil), "Justificada")
        XCTAssertEqual(ActivityGeofence.estadoAlerta(status: "JUSTIFICADA", revision: "pendiente"), "Justificada · por revisar")
        XCTAssertEqual(ActivityGeofence.estadoAlerta(status: "JUSTIFICADA", revision: "aceptada"), "Justificada · aceptada")
        // Objetar la regresa a ABIERTA: manda la revisión, no el estatus.
        XCTAssertEqual(ActivityGeofence.estadoAlerta(status: "ABIERTA", revision: "objetada"), "Objetada")
    }

    func testSoloSeRevisaUnaJustificadaQueNadieHaDecidido() {
        XCTAssertTrue(ActivityGeofence.porRevisar(status: "JUSTIFICADA", revision: nil))
        XCTAssertTrue(ActivityGeofence.porRevisar(status: "JUSTIFICADA", revision: "pendiente"))
        XCTAssertFalse(ActivityGeofence.porRevisar(status: "JUSTIFICADA", revision: "aceptada"))
        XCTAssertFalse(ActivityGeofence.porRevisar(status: "ABIERTA", revision: "objetada"))
        XCTAssertFalse(ActivityGeofence.porRevisar(status: "ABIERTA", revision: nil))
        XCTAssertFalse(ActivityGeofence.notaObjecionLista("  no  "))
        XCTAssertTrue(ActivityGeofence.notaObjecionLista("no fue"))
    }

    func testLaObjecionTraeLaNota() throws {
        let json = #"{"id":3,"status":"ABIERTA","revision":"objetada","notaRevision":"No había montaje"}"#
        let alerta = try JSONDecoder().decode(ActivityGeofenceAlert.self, from: Data(json.utf8))
        XCTAssertEqual(alerta.textoObjecion, "Objetada: «No había montaje». Hay que volver a justificar o regresar al punto.")
        XCTAssertFalse(alerta.isJustified)
        let vieja = try JSONDecoder().decode(ActivityGeofenceAlert.self, from: Data(#"{"id":4,"status":"JUSTIFICADA"}"#.utf8))
        XCTAssertNil(vieja.textoObjecion)
        XCTAssertTrue(vieja.porRevisar)
    }
}
