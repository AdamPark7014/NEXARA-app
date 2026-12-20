import XCTest
@testable import NexaraApp

// MARK: - Atajos al chat (tanda 1 de «funciones que faltan», 20-12-2026)
//
// «Escribir» a una persona, «Pedir más información» en una aprobación y «Copiar» / «Eliminar» en un mensaje: quién
// los ve y qué texto llevan. «Eliminar» (tanda 2): el CEO cualquiera; los demás el suyo en 24 h. Son reglas puras: no dependen de la pantalla ni de la red. Escritas sin Mac; las corre el
// trabajo «iOS · pruebas unitarias» del CI.

final class ChatAtajosTests: XCTestCase {

    // MARK: Eliminar mensajes: el CEO cualquiera; los demás el suyo en 24 h (tanda 2, 20-12-2026)

    /// Un mensaje con lo mínimo que lee `ChatMessageRow(raw:)`. `autor` es el `authorId` que manda el API.
    private func mensaje(
        id: Int = 10,
        autor: Int,
        creado: String,
        asistente: Bool = false,
        portal: String = ""
    ) -> ChatMessageRow {
        var raw: [String: Any] = ["id": id, "channelId": 1, "authorId": autor, "body": "Hola", "createdAt": creado]
        if asistente { raw["asistente"] = true }
        if !portal.isEmpty { raw["portalAutor"] = portal }
        return ChatMessageRow(raw: raw)
    }

    /// «Ahora» de las pruebas: 20-dic-2026 12:00 UTC.
    private var ahora: Date { Date(timeIntervalSince1970: 1_797_768_000) }

    func testElCEOEliminaCualquierMensajeSinVentana() {
        let viejoAjeno = mensaje(autor: 7, creado: "2026-01-02T10:00:00Z")
        XCTAssertTrue(ChatAtajos.puedeEliminar(viejoAjeno, miId: 1, ahora: ahora))
        XCTAssertTrue(ChatAtajos.puedeEliminar(mensaje(autor: 1, creado: "2026-01-02T10:00:00Z"), miId: 1, ahora: ahora))
        // El API deja pasar al CEO también en lo del asistente y lo del portal.
        XCTAssertTrue(ChatAtajos.puedeEliminar(mensaje(autor: -1, creado: "2026-12-20T11:00:00Z", portal: "Laura"), miId: 1, ahora: ahora))
    }

    func testCadaQuienEliminaSuMensajeDentroDeLas24Horas() {
        let hace12h = mensaje(autor: 5, creado: "2026-12-20T00:00:00Z")
        XCTAssertTrue(ChatAtajos.puedeEliminar(hace12h, miId: 5, ahora: ahora))
        // Justo a las 24 h todavía cuenta (`ahora - enviado > plazo` del API es falso).
        let hace24h = mensaje(autor: 5, creado: "2026-12-19T12:00:00Z")
        XCTAssertTrue(ChatAtajos.puedeEliminar(hace24h, miId: 5, ahora: ahora))
        // Un minuto después de las 24 h ya no.
        let hace24h01 = mensaje(autor: 5, creado: "2026-12-19T11:59:00Z")
        XCTAssertFalse(ChatAtajos.puedeEliminar(hace24h01, miId: 5, ahora: ahora))
    }

    func testNadieMasEliminaElMensajeDeOtro() {
        let deOtro = mensaje(autor: 7, creado: "2026-12-20T11:00:00Z")
        XCTAssertFalse(ChatAtajos.puedeEliminar(deOtro, miId: 5, ahora: ahora))
    }

    func testElAsistenteYElClienteDelPortalNoSeEliminan() {
        let delAsistente = mensaje(autor: 5, creado: "2026-12-20T11:00:00Z", asistente: true)
        XCTAssertFalse(ChatAtajos.puedeEliminar(delAsistente, miId: 5, ahora: ahora))
        // El portal guarda el mensaje a nombre del encargado de la cuenta (`portalAutor`), pero no lo escribió él.
        let delPortal = mensaje(autor: 5, creado: "2026-12-20T11:00:00Z", portal: "Laura Gómez")
        XCTAssertFalse(ChatAtajos.puedeEliminar(delPortal, miId: 5, ahora: ahora))
    }

    func testSinSaberQuienSoyOSinFechaLegibleNoSeOfreceEliminar() {
        let mio = mensaje(autor: 5, creado: "2026-12-20T11:00:00Z")
        XCTAssertFalse(ChatAtajos.puedeEliminar(mio, miId: nil, ahora: ahora))
        XCTAssertFalse(ChatAtajos.puedeEliminar(mio, miId: 0, ahora: ahora))
        XCTAssertFalse(ChatAtajos.puedeEliminar(mensaje(autor: 5, creado: "ayer"), miId: 5, ahora: ahora))
        // Un mensaje que todavía no tiene id (se está enviando) no se elimina.
        XCTAssertFalse(ChatAtajos.puedeEliminar(mensaje(id: 0, autor: 5, creado: "2026-12-20T11:00:00Z"), miId: 5, ahora: ahora))
    }

    func testLaConfirmacionDiceDeQuienEsElMensaje() {
        let mio = mensaje(autor: 5, creado: "2026-12-20T11:00:00Z")
        let ajeno = mensaje(autor: 7, creado: "2026-12-20T11:00:00Z")
        XCTAssertEqual(ChatAtajos.textoConfirmarEliminar(miId: 5, mensaje: mio), "Tu mensaje se quita para todos y no se puede deshacer.")
        XCTAssertEqual(ChatAtajos.textoConfirmarEliminar(miId: 1, mensaje: ajeno), "Se quita para todos y no se puede deshacer.")
    }

    func testElMensajeLeeElAutorDelPortal() {
        XCTAssertEqual(mensaje(autor: -1, creado: "2026-12-20T11:00:00Z", portal: "Laura").portalAutor, "Laura")
        XCTAssertEqual(mensaje(autor: 5, creado: "2026-12-20T11:00:00Z").portalAutor, "")
    }

    // MARK: Escribir

    func testEscribirSoloAOtraPersonaYConChat() {
        XCTAssertTrue(ChatAtajos.puedeEscribir(a: 7, miId: 3, tieneChat: true))
        XCTAssertFalse(ChatAtajos.puedeEscribir(a: 3, miId: 3, tieneChat: true), "no se escribe uno a sí mismo")
        XCTAssertFalse(ChatAtajos.puedeEscribir(a: 7, miId: 3, tieneChat: false), "sin módulo Chat el atajo no sale")
        XCTAssertFalse(ChatAtajos.puedeEscribir(a: nil, miId: 3, tieneChat: true))
        XCTAssertFalse(ChatAtajos.puedeEscribir(a: 0, miId: 3, tieneChat: true))
        // Sin saber quién soy igual se puede escribir a alguien conocido.
        XCTAssertTrue(ChatAtajos.puedeEscribir(a: 7, miId: nil, tieneChat: true))
    }

    // MARK: Pedir más información

    func testElBorradorDicePorQueSolicitudPregunta() {
        let texto = ChatAtajos.borradorPedirInformacion(solicitud: "Gasto · Folio 482", concepto: "OC-1187 · Distribuidora")
        XCTAssertEqual(
            texto,
            "Hola, sobre «Gasto · Folio 482» (OC-1187 · Distribuidora): necesito más información antes de decidir. "
        )
        // Sin concepto no queda un paréntesis vacío.
        XCTAssertEqual(
            ChatAtajos.borradorPedirInformacion(solicitud: "Gasto · Folio 482", concepto: "  "),
            "Hola, sobre «Gasto · Folio 482»: necesito más información antes de decidir. "
        )
        XCTAssertTrue(ChatAtajos.borradorPedirInformacion(solicitud: "", concepto: nil).hasPrefix("Hola, sobre tu solicitud"))
    }

    private let jsonFila = """
    {"id":8812,"createdAt":"2026-12-03T12:41:00Z",
     "step":{"id":88121,"stepNumber":1,"name":"Dirección"},
     "instance":{"id":512,"entityId":904,"entityType":"VIATIC","currentStep":1,
       "workflow":{"name":"Autorización de viáticos","entityType":"VIATIC",
         "steps":[{"id":88121,"stepNumber":1,"name":"Dirección"}]},
       "startedBy":{"id":102,"nombre":"Diego Ramírez Soto","role":{"nombre":"Ingeniero de campo"}}},
     "resumen":{"titulo":"Viáticos · Hotel Casa Azul","monto":3950,"moneda":"MXN"}}
    """

    func testPedirInformacionSoloAQuienPidioYNoSoyYo() throws {
        let dto = try JSONDecoder().decode(AprobacionPendiente.self, from: Data(jsonFila.utf8))
        let fila = AprobacionesRules.aPendiente(dto)
        XCTAssertEqual(fila.solicitaId, 102)
        XCTAssertTrue(AprobacionesRules.puedePedirInformacion(fila, miUsuarioId: 1))
        XCTAssertTrue(AprobacionesRules.puedePedirInformacion(fila, miUsuarioId: nil))
        XCTAssertFalse(AprobacionesRules.puedePedirInformacion(fila, miUsuarioId: 102), "es mi propia solicitud")
        // El mensaje lleva lo que la identifica: qué es, su folio y de qué se trata.
        let mensaje = AprobacionesRules.mensajeParaPedirInformacion(fila)
        XCTAssertTrue(mensaje.contains(fila.tituloCompleto))
        XCTAssertTrue(mensaje.contains("Viáticos · Hotel Casa Azul"))
        XCTAssertTrue(mensaje.hasSuffix("necesito más información antes de decidir. "))
    }

    func testSinSolicitanteConocidoNoSeOfrecePedirInformacion() throws {
        let sinDueno = try JSONDecoder().decode(AprobacionPendiente.self, from: Data("""
        {"id":7,"createdAt":"2026-12-04T10:41:00Z","step":{"id":71,"stepNumber":1,"name":"Dirección"}}
        """.utf8))
        let fila = AprobacionesRules.aPendiente(sinDueno)
        XCTAssertNil(fila.solicitaId)
        XCTAssertFalse(AprobacionesRules.puedePedirInformacion(fila, miUsuarioId: 1))
    }

    // MARK: Copiar un mensaje

    func testCopiarDejaElTextoLegibleYSinMarcado() {
        XCTAssertEqual(
            ChatAtajos.textoParaCopiar(cuerpo: "Hola [@Ana](user:2), revisa [AN-0156](/erp/actividades/156)"),
            "Hola @Ana, revisa AN-0156"
        )
        XCTAssertEqual(ChatAtajos.textoParaCopiar(cuerpo: "  línea 1\nlínea 2  "), "línea 1\nlínea 2")
        // Los emojis se copian (las vistas previas los quitan, la copia no).
        XCTAssertEqual(ChatAtajos.textoParaCopiar(cuerpo: "Gracias 👍 [@Ana](user:2)"), "Gracias 👍 @Ana")
    }

    func testUnMensajeSoloConAdjuntoNoTieneTextoParaCopiar() {
        XCTAssertNil(ChatAtajos.textoParaCopiar(cuerpo: "", nombreAdjunto: ""))
        XCTAssertNil(ChatAtajos.textoParaCopiar(cuerpo: "Archivo: plano.pdf", nombreAdjunto: "plano.pdf"))
        XCTAssertEqual(ChatAtajos.textoParaCopiar(cuerpo: "Aquí va el plano", nombreAdjunto: "plano.pdf"), "Aquí va el plano")
    }
}
