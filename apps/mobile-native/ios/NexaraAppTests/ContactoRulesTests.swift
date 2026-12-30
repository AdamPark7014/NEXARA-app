import XCTest
@testable import NexaraApp

// MARK: - Contacto con un cliente (tanda 1 de «funciones que faltan», 20-12-2026)
//
// Qué acciones se ofrecen según el dato que se tenga (Llamar, WhatsApp, Correo, Cómo llegar) y a dónde lleva cada una.
// Son reglas puras: no dependen de la pantalla ni de la red. Escritas sin Mac; las corre el trabajo «iOS · pruebas
// unitarias» del CI.

final class ContactoRulesTests: XCTestCase {

    func testBorradorSinEntrada() {
        XCTAssertEqual(ContactoRules.borradorSinEntrada("Ana María Pérez"), "Hola Ana, hoy no veo tu entrada registrada. ¿Todo bien?")
        XCTAssertEqual(ContactoRules.borradorSinEntrada(nil), "Hola, hoy no veo tu entrada registrada. ¿Todo bien?")
    }

    func testDiceAQuienBuscarOQueFaltaElTelefono() {
        XCTAssertEqual(ContactoRules.enSitio(nombre: " Laura Ríos ", conTelefono: true), "Laura Ríos")
        XCTAssertNil(ContactoRules.enSitio(nombre: nil, conTelefono: true))
        XCTAssertEqual(ContactoRules.enSitio(nombre: "Laura Ríos", conTelefono: false), "Laura Ríos · sin teléfono registrado")
        XCTAssertEqual(ContactoRules.enSitio(nombre: "", conTelefono: false), "Sin teléfono registrado")
    }

    func testSinDatosNoSeOfreceNada() {
        XCTAssertEqual(ContactoRules.acciones(ContactoDatos()), [])
        XCTAssertFalse(ContactoRules.hayAcciones(ContactoDatos()))
        // Datos en blanco cuentan como ausentes.
        XCTAssertEqual(ContactoRules.acciones(ContactoDatos(telefono: "  ", correo: "", direccion: " ")), [])
    }

    func testConTelefonoSaleLlamarYWhatsAppEnEseOrden() {
        let datos = ContactoDatos(telefono: "222 123 4567")
        XCTAssertEqual(ContactoRules.acciones(datos), [.llamar, .whatsapp])
        XCTAssertEqual(ContactoRules.url(.llamar, datos)?.absoluteString, "tel:2221234567")
        XCTAssertEqual(ContactoRules.url(.whatsapp, datos)?.absoluteString, "https://wa.me/522221234567")
    }

    func testUnTelefonoCortoLlamaPeroNoSeEscribePorWhatsApp() {
        // 7 dígitos alcanzan para marcar (extensión o línea local); WhatsApp pide 10.
        let datos = ContactoDatos(telefono: "123-4567")
        XCTAssertEqual(ContactoRules.acciones(datos), [.llamar])
        XCTAssertNil(ContactoRules.url(.whatsapp, datos))
        XCTAssertEqual(ContactoRules.acciones(ContactoDatos(telefono: "12")), [])
    }

    func testElCorreoSoloSaleSiPareceCorreo() {
        XCTAssertEqual(ContactoRules.urlCorreo("compras@clinica.mx")?.absoluteString, "mailto:compras@clinica.mx")
        XCTAssertEqual(ContactoRules.urlCorreo("  compras@clinica.mx ")?.absoluteString, "mailto:compras@clinica.mx")
        XCTAssertNil(ContactoRules.urlCorreo("compras"))
        XCTAssertNil(ContactoRules.urlCorreo("compras@"))
        XCTAssertNil(ContactoRules.urlCorreo("@clinica.mx"))
        XCTAssertNil(ContactoRules.urlCorreo("compras@clinica"))
        XCTAssertNil(ContactoRules.urlCorreo("compras @clinica.mx"))
        XCTAssertNil(ContactoRules.urlCorreo("a@b@clinica.mx"))
        XCTAssertNil(ContactoRules.urlCorreo(nil))
    }

    func testLaDireccionAbreAppleMaps() {
        let url = ContactoRules.urlMapa("Av. Juárez 12, Puebla")
        XCTAssertEqual(url?.host, "maps.apple.com")
        XCTAssertEqual(url?.scheme, "https")
        XCTAssertNil(ContactoRules.urlMapa(nil))
        XCTAssertNil(ContactoRules.urlMapa("   "))
    }

    func testConTodoSalenLasCuatroEnSuOrden() {
        let datos = ContactoDatos(telefono: "2221234567", correo: "a@b.mx", direccion: "Calle 5 de Mayo 3")
        XCTAssertEqual(ContactoRules.acciones(datos), [.llamar, .whatsapp, .correo, .mapa])
        XCTAssertEqual(ContactoAccion.mapa.titulo, "Cómo llegar")
        XCTAssertEqual(ContactoAccion.allCases.map(\.titulo), ["Llamar", "WhatsApp", "Correo", "Cómo llegar"])
    }

    func testElLugarParaElMapaPrefiereLaDireccionYSumaCiudadYEstado() {
        XCTAssertEqual(
            ContactoRules.lugarParaMapa(
                direccion: "Av. Reforma 100", sucursal: "Matriz", ciudad: "Puebla", estado: "Puebla", cliente: "Clínica Santa Elena"
            ),
            "Av. Reforma 100, Puebla, Puebla"
        )
        // Sin dirección: el cliente y la sucursal.
        XCTAssertEqual(
            ContactoRules.lugarParaMapa(
                direccion: nil, sucursal: "Matriz", ciudad: "Atlixco", estado: nil, cliente: "Clínica Santa Elena"
            ),
            "Clínica Santa Elena, Matriz, Atlixco"
        )
        XCTAssertEqual(
            ContactoRules.lugarParaMapa(direccion: " ", sucursal: nil, ciudad: nil, estado: nil, cliente: "Hotel Real"),
            "Hotel Real"
        )
        XCTAssertNil(ContactoRules.lugarParaMapa(direccion: nil, sucursal: " ", ciudad: "Puebla", estado: nil, cliente: nil))
    }
}
