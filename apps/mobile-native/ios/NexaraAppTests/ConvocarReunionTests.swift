import XCTest
@testable import NexaraApp

/// «Nueva reunión» y «Editar» en el iPhone (24-12-2026). Mismas reglas que Android (`ConvocarRulesTest`) y la web.
final class ConvocarReunionTests: XCTestCase {
    private typealias Reglas = ReunionesAccionesRules
    private func instante(_ iso: String) -> Date { ISO8601DateFormatter().date(from: iso)! }

    private var valido: Reglas.Borrador {
        var b = Reglas.Borrador(tipo: "DIARIA", fecha: "2026-12-21")
        b.hora = "10:00"
        return b
    }

    private func json(_ cuerpo: some Encodable) throws -> [String: Any] {
        try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(cuerpo)) as? [String: Any])
    }

    func testUnaVideollamadaNecesitaHoraPorqueAEsaHoraLesSuena() {
        var b = valido
        b.video = true
        b.hora = ""
        XCTAssertEqual(Reglas.motivoSinGuardar(b, esNueva: true), "Una videollamada necesita hora: a esa hora les suena.")
        b.hora = "16:00"
        XCTAssertNil(Reglas.motivoSinGuardar(b, esNueva: true))
        b.video = false
        b.hora = ""
        XCTAssertNil(Reglas.motivoSinGuardar(b, esNueva: true))
    }

    func testElPrimerErrorSaleConPalabrasSencillas() {
        func error(_ esNueva: Bool = true, _ cambiar: (inout Reglas.Borrador) -> Void) -> String? {
            var b = valido
            cambiar(&b)
            return Reglas.motivoSinGuardar(b, esNueva: esNueva)
        }
        XCTAssertNil(error { _ in })
        XCTAssertEqual(error { $0.tipo = "OTRA" }, "Elige el tipo de reunión.")
        XCTAssertEqual(error { $0.fecha = "" }, "Elige el día de la reunión.")
        XCTAssertEqual(error { $0.hora = "25:00" }, "La hora no es válida. Usa el formato 24 horas, por ejemplo 16:30.")
        XCTAssertEqual(error { $0.titulo = String(repeating: "t", count: 201) }, "El título es muy largo.")
        XCTAssertEqual(error { $0.destino = "PROYECTO" }, "Elige de cuál proyecto es, o déjala interna.")
        XCTAssertEqual(error { $0.destino = "SERVICIO" }, "Elige de cuál cliente es, o déjala interna.")
        XCTAssertNil(error { $0.destino = "COMERCIAL"; $0.destinoId = 4 })
        // Al editar el título no puede quedar vacío; al convocar lo pone el servidor.
        XCTAssertEqual(error(false) { $0.titulo = "  " }, "Ponle un título.")
        XCTAssertNil(error { $0.titulo = "  " })
    }

    func testSeAvisaEnSuTelefonoSalvoQueSeApague() throws {
        XCTAssertEqual(try json(Reglas.cuerpoNueva(valido))["avisar"] as? Bool, true)
        var b = valido
        b.avisar = false
        XCTAssertEqual(try json(Reglas.cuerpoNueva(b))["avisar"] as? Bool, false)
    }

    func testAbreEnUnaHoraQueTodaviaNoPasa() {
        // México va seis horas detrás de UTC.
        func cuando(_ utc: String) -> String {
            let b = Reglas.borradorNuevo(ahora: instante(utc))
            return "\(b.fecha) \(b.hora)"
        }
        XCTAssertEqual(cuando("2026-12-18T15:45:00Z"), "2026-12-18 10:00")
        XCTAssertEqual(cuando("2026-12-18T15:46:00Z"), "2026-12-18 11:00")
        XCTAssertEqual(cuando("2026-12-18T19:20:00Z"), "2026-12-18 14:00")
        XCTAssertEqual(cuando("2026-12-18T23:45:00Z"), "2026-12-18 18:00")
        // Viernes por la noche: el lunes.
        XCTAssertEqual(cuando("2026-12-18T23:50:00Z"), "2026-12-21 10:00")
        XCTAssertEqual(cuando("2026-12-19T05:55:00Z"), "2026-12-21 10:00")
        let ahora = instante("2026-12-18T19:20:30Z")
        XCTAssertTrue(Reglas.esDeHoraPasada("2026-12-18", "10:00", ahora: ahora))
        XCTAssertFalse(Reglas.esDeHoraPasada("2026-12-18", "13:20", ahora: ahora))
        XCTAssertFalse(Reglas.esDeHoraPasada("2026-12-19", "10:00", ahora: ahora))
        XCTAssertFalse(Reglas.esDeHoraPasada("2026-12-18", "", ahora: ahora))
    }

    func testUnBorradorNuevoArrancaALasDiezDeHoy() {
        let b = Reglas.borradorNuevo(ahora: instante("2026-12-18T15:00:00Z"))
        XCTAssertEqual(b.tipo, "CIERRE_SEMANAL")
        XCTAssertEqual(b.fecha, "2026-12-18")
        XCTAssertEqual(b.hora, "10:00")
        XCTAssertTrue(b.avisar)
        XCTAssertFalse(b.video)
    }

    func testGrabarLaQueEstaPasandoCreaLaReunionDeHoyAEstaHoraConQuienesEstan() throws {
        let c = Reglas.paraGrabar(presentes: [7, 3], ahora: instante("2026-12-18T15:05:42Z"))
        XCTAssertEqual(c.tipo, "CIERRE_SEMANAL")
        XCTAssertEqual(c.fecha, "2026-12-18")
        XCTAssertEqual(c.horaInicio, "09:05")
        XCTAssertEqual(c.asistentes, [3, 7])
        // Ya están ahí: no se les avisa de una junta que ya empezó.
        XCTAssertNil(try json(c)["avisar"])
    }

    func testSeAvisaDeUnDiaQueYaPaso() {
        XCTAssertTrue(Reglas.esDeDiaPasado("2026-12-19", hoy: "2026-12-20"))
        XCTAssertFalse(Reglas.esDeDiaPasado("2026-12-20", hoy: "2026-12-20"))
        XCTAssertFalse(Reglas.esDeDiaPasado("basura", hoy: "2026-12-20"))
    }

    // MARK: Editar una que ya existe

    private var guardada: ReunionDetalle {
        var r = ReunionDetalle(
            id: 5, tipo: "REVISION_AVANCES", titulo: "Avance Biblioteca", fecha: "2026-12-18T00:00:00.000Z", horaInicio: "16:00",
            estado: "PROGRAMADA", agenda: "Puntos",
            asistentes: [
                AsistenteReunion(id: 1, userId: 3, asistio: true, user: nil),
                AsistenteReunion(id: 2, userId: 4, asistio: false, user: nil),
            ],
            deQueEs: DeQueEsReunion(destino: "PROYECTO", id: 9, nombre: "P", etiqueta: "Proyecto · P")
        )
        r.videollamada = true
        return r
    }

    func testEditarSabeSiEsVideollamada() {
        let b = Reglas.borrador(de: guardada)
        XCTAssertTrue(b.video)
        XCTAssertEqual(b.convocados, [3, 4])
        XCTAssertNil(Reglas.motivoSinGuardar(b, esNueva: false))
    }

    func testAlEditarSoloSeAvisaSiEstaPorVenirYLoVacioBorra() throws {
        var b = Reglas.borrador(de: guardada)
        b.hora = ""
        b.agenda = ""
        let porVenir = try json(Reglas.cuerpoEdicion(b, porVenir: true))
        XCTAssertEqual(porVenir["titulo"] as? String, "Avance Biblioteca")
        XCTAssertEqual(porVenir["horaInicio"] as? String, "")
        XCTAssertEqual(porVenir["agenda"] as? String, "")
        XCTAssertEqual((porVenir["deQueEs"] as? [String: Any])?["destino"] as? String, "PROYECTO")
        XCTAssertEqual(porVenir["avisar"] as? Bool, true)
        XCTAssertNil(porVenir["estado"])
        XCTAssertEqual(try json(Reglas.cuerpoEdicion(b, porVenir: false))["avisar"] as? Bool, false)
        b.avisar = false
        XCTAssertEqual(try json(Reglas.cuerpoEdicion(b, porVenir: true))["avisar"] as? Bool, false)
    }

    func testCambiarQuienesVanConservaQuienYaEstabaPalomeado() {
        XCTAssertNil(Reglas.nuevaLista(guardada, elegidos: [3, 4], porVenir: true))
        XCTAssertEqual(Reglas.nuevaLista(guardada, elegidos: [3, 8], porVenir: true), [
            ReunionAsistenciaCuerpo(userId: 3, asistio: true), ReunionAsistenciaCuerpo(userId: 8, asistio: false),
        ])
        // A quien se suma a una que ya pasó se le cuenta que estuvo.
        XCTAssertEqual(Reglas.nuevaLista(guardada, elegidos: [3, 8], porVenir: false), [
            ReunionAsistenciaCuerpo(userId: 3, asistio: true), ReunionAsistenciaCuerpo(userId: 8, asistio: true),
        ])
    }

    // MARK: Invitados de fuera, editados en su lugar

    func testUnInvitadoSinNombreOConMalCorreoDiceQueLeFalta() {
        typealias I = ReunionesAccionesRules.InvitadoEditable
        XCTAssertEqual(ReunionesAccionesRules.errorDeInvitado(I(empresa: "Arta")), "Escribe el nombre de quien viene.")
        XCTAssertEqual(ReunionesAccionesRules.errorDeInvitado(I(nombre: "Arturo", correo: "arturo@")), "El correo de Arturo no es válido.")
        XCTAssertNil(ReunionesAccionesRules.errorDeInvitado(I(nombre: "Arturo", correo: " arturo@arta.mx ")))
        XCTAssertTrue(I(nombre: "  ").vacio)
    }

    func testLosInvitadosVaciosYRepetidosNoSeMandan() {
        typealias I = ReunionesAccionesRules.InvitadoEditable
        let lista = ReunionesAccionesRules.invitadosParaEnviar([
            I(nombre: " Arturo   Peña ", empresa: "Arta", correo: "Arturo@Arta.mx"), I(), I(nombre: "arturo peña", empresa: "ARTA"), I(nombre: "Sofía"),
        ])
        XCTAssertEqual(lista.map(\.nombre), ["Arturo Peña", "Sofía"])
        XCTAssertEqual(lista.first?.correo, "arturo@arta.mx")
        XCTAssertNil(lista.last?.empresa)
    }
}
