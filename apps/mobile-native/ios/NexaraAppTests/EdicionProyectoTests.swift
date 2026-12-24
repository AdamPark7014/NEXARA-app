import XCTest
@testable import NexaraApp

/// Editar el plan de un proyecto. Mismas expectativas que `EdicionProyectoRulesTest.kt` de Android.
final class EdicionProyectoTests: XCTestCase {
    private typealias R = EdicionProyectoReglas

    private let etapa = ProyectoEtapa(
        id: 4, name: "Cableado", orden: 1, plannedDate: "2026-12-20T00:00:00.000Z", actualDate: "2026-12-21T00:00:00.000Z",
        status: "CUMPLIDO", responsable: ProyectoRefPersona(id: 7, nombre: "Luis")
    )

    private func forma(_ s: R.Seccion, _ cambio: (inout R.Forma) -> Void) -> R.Forma {
        var f = R.nueva(s)
        cambio(&f)
        return f
    }

    func testDiceQueFaltaAntesDeMandar() {
        XCTAssertEqual(R.falta(forma(.etapas) { $0.titulo = " ab " }), "Escribe al menos 3 letras.")
        XCTAssertNil(R.falta(forma(.alcance) { $0.titulo = "Planos" }))
        XCTAssertEqual(R.falta(R.nueva(.equipo)), "Elige a la persona.")
        XCTAssertEqual(R.falta(forma(.equipo) { $0.persona = 3 })?.hasPrefix("Di qué hará"), true)
        XCTAssertNil(R.falta(forma(.equipo) { $0.persona = 3; $0.detalle = "Cableado" }))
    }

    func testElAltaMandaSoloLoEscrito() {
        XCTAssertEqual(
            R.agregar(forma(.etapas) { $0.titulo = " Entrega " }),
            R.Cambio(metodo: .agregar, ruta: "hitos", cuerpo: ["name": .texto("Entrega")])
        )
        XCTAssertEqual(
            R.agregar(forma(.equipo) { $0.persona = 3; $0.detalle = "Cableado" }, moverDe: [9]),
            R.Cambio(metodo: .agregar, ruta: "equipo", cuerpo: [
                "userId": .numero(3), "role": .texto("INGENIERO"), "notas": .texto("Cableado"), "moverDe": .numeros([9]),
            ])
        )
    }

    func testEditarMandaSoloLoQueCambioYSinCambiosNoMandaNada() {
        let antes = R.de(etapa)
        XCTAssertNil(R.cambiar(antes, antes))
        var f = antes
        f.titulo = "Cableado norte"
        f.persona = nil
        XCTAssertEqual(
            R.cambiar(antes, f),
            R.Cambio(metodo: .cambiar, ruta: "hitos/4", cuerpo: ["name": .texto("Cableado norte"), "responsableId": .nulo])
        )
    }

    func testBorrarUnDatoViajaComoNull() throws {
        let json = try JSONEncoder().encode(["detalle": R.Valor.nulo])
        XCTAssertEqual(String(data: json, encoding: .utf8), "{\"detalle\":null}")
    }

    func testQuitarLaFechaRealRegresaLaEtapaAPendiente() {
        let antes = R.de(etapa)
        var f = antes
        f.diaReal = ""
        XCTAssertEqual(R.cambiar(antes, f)?.cuerpo, ["actualDate": .nulo, "status": .texto("PENDIENTE")])
    }

    func testCumplirUnaEtapaSinFechaPoneLaDeHoyYNoPisaLaQueYaTiene() {
        XCTAssertEqual(R.conEstado(R.nueva(.etapas), "CUMPLIDO", hoy: "2026-12-24").diaReal, "2026-12-24")
        XCTAssertEqual(R.conEstado(R.de(etapa), "CUMPLIDO", hoy: "2026-12-24").diaReal, "2026-12-21")
    }

    func testEnElEquipoSeCambiaPorPersonaYAlResponsableNoSeLeSaca() {
        let luis = R.de(ProyectoMiembro(id: 50, rolEtiqueta: nil, role: "RESPONSABLE", user: nil, userId: 7))
        let ana = R.de(ProyectoMiembro(
            id: 51, rolEtiqueta: nil, role: "APOYO", user: ProyectoRefPersona(id: 8, nombre: "Ana"), notas: "Planos"
        ))
        XCTAssertTrue(R.esResponsable(7, luis))
        XCTAssertFalse(R.esResponsable(7, ana))
        XCTAssertEqual(R.quitar(ana).ruta, "equipo/8")
        var f = ana
        f.detalle = "Pruebas"
        f.opcion = "INSTALADOR"
        XCTAssertEqual(
            R.cambiar(ana, f),
            R.Cambio(metodo: .cambiar, ruta: "equipo/8", cuerpo: ["notas": .texto("Pruebas"), "role": .texto("INSTALADOR")])
        )
    }

    func testLaFichaLlevaLaVersionYRevisaLasFechas() {
        let antes = R.Ficha(titulo: "IPADE", objetivo: "x", inicio: "2026-12-01", fin: "2026-12-30")
        XCTAssertNil(R.cambiarFicha(antes, antes, version: "v1"))
        var f = antes
        f.objetivo = " "
        f.fin = "2027-01-05"
        XCTAssertEqual(
            R.cambiarFicha(antes, f, version: "v1"),
            ["objective": .nulo, "endDate": .texto("2027-01-05"), "versionEsperada": .texto("v1")]
        )
        f.fin = "2026-11-30"
        XCTAssertEqual(R.faltaEnFicha(f), "El fin no puede ser antes del inicio.")
    }

    func testAlCambiarDeResponsableElAnteriorQuedaDeCoordinador() {
        let miembros = [7, 8].map { ProyectoMiembro(id: $0, rolEtiqueta: nil, role: "RESPONSABLE", user: nil, userId: $0) }
        XCTAssertEqual(
            R.anteriorACoordinador(7, responsable: 8, miembros: miembros),
            R.Cambio(metodo: .cambiar, ruta: "equipo/7", cuerpo: ["role": .texto("COORDINADOR")])
        )
        XCTAssertNil(R.anteriorACoordinador(8, responsable: 8, miembros: miembros))
        XCTAssertNil(R.anteriorACoordinador(nil, responsable: 8, miembros: miembros))
    }

    func testAvisaEnQueOtrosProyectosEstaYDeCualesSale() {
        let cruza = OtroProyecto(
            proyectoId: 9, titulo: "IPADE", cliente: "IPADE", inicioPlaneado: "2027-01-15T00:00:00.000Z",
            finPlaneado: "2027-02-10T00:00:00.000Z", seCruza: true, actividadesAbiertas: 3, enEquipo: true, esResponsable: false,
            diasDeAtrasoSiSale: 5
        )
        XCTAssertEqual(
            R.fraseDeOtroProyecto("Ana", cruza),
            "Ana está en «IPADE» (IPADE) del 15 ene al 10 feb: se cruza con las fechas de este, con 3 actividades abiertas allá. Si sale, ese proyecto se atrasa 5 días."
        )
        let aparte = OtroProyecto(proyectoId: 10, titulo: "JOI", seCruza: false, enEquipo: true)
        XCTAssertTrue(R.fraseDeOtroProyecto("Ana", aparte).hasSuffix("no se cruza con este, puede estar en los dos."))
        let suyo = OtroProyecto(proyectoId: 11, titulo: "Suyo", seCruza: true, enEquipo: true, esResponsable: true)
        let todos = [cruza, aparte, suyo]
        XCTAssertEqual(R.movibles(OcupacionDePersona(puedesTraerla: true, proyectos: todos)), [cruza, aparte])
        XCTAssertEqual(R.movibles(OcupacionDePersona(puedesTraerla: false, proyectos: todos)), [])
        XCTAssertEqual(R.saleDe([cruza, aparte]), [9])
    }

    func testLaDemostracionContestaElProyectoAlEditarlo() throws {
        let respuesta = DemoStore.shared.route(method: "POST", path: "proyectos/7001/hitos", query: [:], body: Data("{\"name\":\"Entrega\"}".utf8))
        let p: ProyectoDetalle = try ApiClient.decodeOne(respuesta.data)
        XCTAssertEqual(p.id, 7001)
    }

    func testLigarMandaCadaActividadUnaVezYDicePorQueNoSePuede() {
        let c = R.ligar([9, 4])
        XCTAssertEqual(c.ruta, "ligar-actividades")
        XCTAssertEqual(c.cuerpo, ["activityIds": .numeros([4, 9])])
        XCTAssertNil(R.noSePuedeLigar(estado: "ACTIVE", inicio: "2027-01-01", fin: "2027-02-01"))
        XCTAssertEqual(
            R.noSePuedeLigar(estado: "COMPLETED", inicio: "2027-01-01", fin: "2027-02-01"),
            "Reabre el proyecto antes de ligar actividades."
        )
        XCTAssertEqual(
            R.noSePuedeLigar(estado: "PLANNING", inicio: "2027-01-01", fin: nil),
            "Completa las fechas del proyecto para buscar actividades."
        )
    }

    func testLaDemostracionTraeActividadesPorLigar() throws {
        let r = DemoStore.shared.route(method: "GET", path: "proyectos/7001/actividades-sin-proyecto", query: [:], body: nil)
        let lista: [ProyectoActividad] = try ApiClient.decodeList(r.data)
        XCTAssertEqual(lista.count, 2)
    }
}
