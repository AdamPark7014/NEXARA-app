import XCTest
@testable import NexaraApp

/// Gemela de `ServiciosGestionRulesTest.kt`: mismos casos, mismos textos que la web.
final class ServiciosGestionRulesTests: XCTestCase {
    private typealias R = ServiciosGestionRules
    /// Jueves 24 de diciembre de 2026, 12:00 en México.
    private let ahora = ServiciosGestionRules.instante("2026-12-24T18:00:00Z")!

    func testElPlazoDicePrimeroLoQueUrge() {
        func p(_ estado: String, _ limite: String?, _ vencido: Bool = false) -> R.Plazo? {
            R.plazo(estado: estado, limite: limite, vencido: vencido, ahora: ahora)
        }
        XCTAssertEqual(p("ASIGNADO", "2026-12-24T15:50:00.000Z", true), R.Plazo(texto: "Va tarde 2 h", tono: .danger))
        XCTAssertEqual(p("ASIGNADO", "2026-12-24T17:30:00Z", true)?.texto, "Va tarde")
        XCTAssertEqual(p("ABIERTO", "2026-12-24T19:00:00Z"), R.Plazo(texto: "Sin asignar", tono: .warning))
        XCTAssertEqual(p("ASIGNADO", "2026-12-24T18:30:00Z")?.texto, "Vence en 30 min")
        XCTAssertEqual(p("EN_SITIO", "2026-12-24T22:00:00Z")?.texto, "Vence en 4 h")
        XCTAssertEqual(p("ASIGNADO", "2026-12-25T01:00:00Z")?.texto, "Vence hoy 19:00")
        XCTAssertEqual(p("ASIGNADO", "2026-12-25T18:00:00Z")?.texto, "Vence mañana")
        XCTAssertEqual(p("ASIGNADO", "2026-12-28T18:00:00Z")?.texto, "Vence lun 28")
        XCTAssertEqual(p("RESUELTO", nil)?.texto, "Espera visto bueno")
        XCTAssertNil(p("ASIGNADO", nil))
    }

    func testCadaEstadoOfreceSoloSusPasosYAlTecnicoNinguno() {
        func pasos(_ estado: String, gestiona: Bool = true) -> Set<R.Paso> {
            R.pasos(ServicioTicket(id: 1, estado: estado, puedeGestionar: gestiona))
        }
        XCTAssertEqual(pasos("ABIERTO"), [.asignar, .cancelar])
        XCTAssertEqual(pasos("ASIGNADO"), [.asignar, .cancelar])
        XCTAssertEqual(pasos("EN_SITIO"), [])
        XCTAssertEqual(pasos("RESUELTO"), [.cerrar, .reabrir])
        XCTAssertEqual(pasos("CERRADO"), [.reabrir])
        XCTAssertEqual(pasos("CANCELADO"), [])
        XCTAssertEqual(pasos("ABIERTO", gestiona: false), [])
    }

    func testQuienLoAtendioNoDaSuPropioVistoBueno() {
        XCTAssertTrue(R.notaDeCierre(ServicioTicket(id: 1, puedeCerrar: false)).hasPrefix("Tú lo atendiste"))
        XCTAssertTrue(R.notaDeCierre(ServicioTicket(id: 1, puedeCerrar: true)).hasPrefix("También lo puede cerrar el cliente"))
    }

    func testLasCifrasFiltranLaListaQueCuentan() {
        let tarde = ServicioTicketFila(id: 1, estado: "ASIGNADO", limite: "2026-12-24T10:00:00Z", vencido: true)
        let hoy = ServicioTicketFila(id: 2, estado: "EN_SITIO", limite: "2026-12-24T23:00:00Z")
        XCTAssertTrue(R.cumple(.vencidos, tarde, ahora: ahora))
        XCTAssertFalse(R.cumple(.vencenHoy, tarde, ahora: ahora))
        XCTAssertTrue(R.cumple(.vencenHoy, hoy, ahora: ahora))
        XCTAssertTrue(R.cumple(.enSitio, hoy, ahora: ahora))
    }

    func testBuscarSucursalesPorNumeroNombreOCiudadYLaExactaPrimero() {
        let lista = [
            ServicioSucursalFicha(id: 1, clave: "1229", nombre: "Norte", ciudad: "CDMX"),
            ServicioSucursalFicha(id: 2, clave: "4100", nombre: "Estación Sur", ciudad: "CDMX"),
            ServicioSucursalFicha(id: 3, clave: "229", nombre: "Jardines", ciudad: "CDMX"),
            ServicioSucursalFicha(id: 4, clave: "902", nombre: "Mercado", ciudad: "Iztacalco"),
        ]
        func ids(_ q: String) -> [Int] { R.buscarSucursales(lista, q).map(\.id) }
        XCTAssertEqual(ids("229"), [3, 1])
        XCTAssertEqual(ids("estacion"), [2])
        XCTAssertEqual(ids("mercado 902"), [4])
        XCTAssertEqual(ids("iztacalco"), [4])
        XCTAssertEqual(ids(" ").count, 4)
        XCTAssertEqual(ids("nada"), [])
        XCTAssertEqual(R.nombre(lista[2]), "229 · Jardines")
    }

    func testBuscarIgnoraAcentosYAceptaPalabrasSueltas() {
        let t = ServicioTicketFila(id: 1, folio: "TUS-0012", titulo: "Cámara caída", cliente: ServicioRef(nombre: "Task US"))
        XCTAssertEqual(R.buscar([t], "camara task").count, 1)
        XCTAssertEqual(R.buscar([t], "").count, 1)
        XCTAssertEqual(R.buscar([t], "router").count, 0)
        XCTAssertEqual(R.resumen(ServiciosPanel.ClienteDelPanel(abiertos: 1, id: 1, sucursales: 2)), "2 sucursales · 1 abierto")
    }

    func testLosTerminadosEmpiezanPorLoQueEsperaVistoBueno() {
        let lista = [
            ServicioTicketFila(id: 1, estado: "CANCELADO", creado: "2026-12-23"), ServicioTicketFila(id: 2, estado: "CERRADO", creado: "2026-12-20"),
            ServicioTicketFila(id: 3, estado: "CERRADO", creado: "2026-12-22"), ServicioTicketFila(id: 4, estado: "RESUELTO", creado: "2026-12-01"),
        ]
        XCTAssertEqual(R.ordenarTerminados(lista).map(\.id), [4, 3, 2, 1])
    }

    func testElPrefijoSeSugiereIgualQueEnElServidor() {
        XCTAssertEqual(R.prefijoSugerido("TASK US"), "TUS")
        XCTAssertEqual(R.prefijoSugerido("IPADE"), "IPA")
        XCTAssertEqual(R.prefijoSugerido("Grupo Médico del Norte"), "GMN")
        XCTAssertEqual(R.prefijoSugerido("  "), "")
        XCTAssertEqual(R.limpiarPrefijo("ab-12 "), "AB12")
    }

    func testElClientePideNombreYPrefijoYMandaVacioLoQueSeBorro() {
        XCTAssertEqual(R.falta(R.ClienteForm()), "Escribe el nombre del cliente.")
        var f = R.ClienteForm(nombre: " Task US ")
        XCTAssertNil(R.falta(f))
        let cuerpo = R.cuerpo(f)
        XCTAssertEqual(cuerpo.nombre, "Task US")
        XCTAssertEqual(cuerpo.prefijo, "TUS")
        XCTAssertEqual(cuerpo.encargadoId, "")
        XCTAssertEqual(cuerpo.rfc, "")
        f.contactoCorreo = "ana@"
        XCTAssertEqual(R.falta(f), "Revisa el correo del contacto.")
    }

    func testElAccesoPideCorreoYContrasenaConLetrasYNumeros() {
        XCTAssertEqual(R.faltaAcceso(correo: "ana", contrasena: "valor-de-prueba-1"), "Escribe un correo válido.")
        XCTAssertEqual(R.faltaAcceso(correo: "ana@ejemplo.com", contrasena: "prueba1"), "La contraseña lleva al menos 10 caracteres.")
        XCTAssertEqual(R.faltaAcceso(correo: "ana@ejemplo.com", contrasena: "solo-letras-aqui"), "La contraseña lleva letras y números.")
        XCTAssertNil(R.faltaAcceso(correo: "ana@ejemplo.com", contrasena: "valor-de-prueba-1"))
        XCTAssertEqual(R.estadoDeAcceso(nil, ahora: ahora), "Sin acceso al portal")
    }

    func testLosDiasDeLaEstanciaCuentanElPrimeroYElUltimo() {
        var f = R.EstanciaForm(desde: "2026-12-28", hasta: "2027-01-01", monto: "500", personas: [1, 2])
        XCTAssertEqual(R.cuenta(f), "5 días · $2,500 por persona · $5,000 en total")
        XCTAssertNil(R.falta(f))
        f.personas = []
        XCTAssertEqual(R.falta(f), "Elige quién va.")
        f.semanal = true
        f.hasta = "2027-01-04"
        XCTAssertEqual(R.porPersona(f), 1000)
        f.hasta = "2026-12-20"
        XCTAssertEqual(R.falta(f), "La fecha final va después de la inicial.")
        XCTAssertEqual(R.rango("2026-12-28T00:00:00.000Z", "2027-01-01T00:00:00.000Z"), "28 dic al 1 ene")
    }

    func testElMontoAceptaComasYRechazaLoQueNoEsDinero() {
        XCTAssertEqual(R.monto("$1,250.50"), 1250.5)
        XCTAssertNil(R.monto("0"))
        XCTAssertNil(R.monto("NaN"))
        XCTAssertNotNil(R.faltaViatico("100001"))
        XCTAssertNil(R.faltaViatico("350"))
        XCTAssertEqual(R.pesos(1_234_567), "$1,234,567")
    }

    func testSoloSeBorraUnClienteSinHistoria() {
        let nada = ServicioViaticos(viaticos: [], estancias: [])
        XCTAssertTrue(R.sePuedeBorrar(ServicioClienteFicha(id: 1), nada))
        XCTAssertFalse(R.sePuedeBorrar(ServicioClienteFicha(id: 1), nil))
        XCTAssertFalse(R.sePuedeBorrar(ServicioClienteFicha(id: 1, tickets: ["CERRADO": 1]), nada))
        XCTAssertFalse(R.sePuedeBorrar(ServicioClienteFicha(id: 1), ServicioViaticos(viaticos: [ServicioViatico(id: 1)])))
    }

    func testLaHistoriaYLaSucursalSeLeenEnPalabras() {
        XCTAssertEqual(R.evento("REASIGNADO", detalle: "Diego"), "Reasignado a Diego")
        XCTAssertEqual(R.evento("SALIDA", detalle: "x"), "Salió del sitio")
        XCTAssertEqual(R.evento("PASO_NUEVO", detalle: nil), "Paso nuevo")
        XCTAssertEqual(R.cuando("2026-12-23T15:05:00Z", ahora: ahora), "ayer 09:05")
        XCTAssertEqual(R.datos(ServicioSucursalFicha(id: 1, direccion: " ")), "Sin dirección")
        XCTAssertEqual(R.datos(ServicioSucursalFicha(id: 1, direccion: "Reforma 1", ciudad: "Puebla", estado: "PUEBLA")), "Reforma 1, Puebla")
        XCTAssertEqual(R.datos(ServicioSucursalFicha(id: 1, direccion: "Reforma 1", ciudad: "Puebla", contactoNombre: "Ana")), "Reforma 1, Puebla · Ana")
    }

    func testComoLlegarSoloConCalle() {
        XCTAssertEqual(R.paraMapa(ServicioSucursalFicha(id: 1, direccion: "Reforma 1", ciudad: "Puebla", estado: "")), "Reforma 1, Puebla")
        XCTAssertNil(R.paraMapa(ServicioSucursalFicha(id: 1, direccion: " ", ciudad: "Puebla")))
    }

    func testTodoViaticoLlevaLaActividadALaQueSeCarga() {
        XCTAssertEqual(R.faltaActividad(0), "Elige la actividad a la que se carga.")
        XCTAssertNil(R.faltaActividad(1))
    }
}
