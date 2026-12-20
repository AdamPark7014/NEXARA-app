import XCTest
@testable import NexaraApp

// MARK: - Editar el contacto de un cliente (tanda 2 de «funciones que faltan», 20-12-2026)
//
// El API deja corregir SOLO el teléfono, el correo y la dirección fiscal (`PATCH ventas/clientes/:id`): a quien edita el
// padrón en cualquier cliente y al vendedor en los de su cartera. Aquí se prueba lo que se decide sin red: si se ofrece el
// botón, qué falta para guardar y qué campos viajan. Son reglas puras; escritas sin Mac, las corre el trabajo «iOS ·
// pruebas unitarias» del CI.

final class ClienteContactoEdicionTests: XCTestCase {

    private let original = ContactoDatos(
        telefono: "222 123 4567",
        correo: "compras@clinica.mx",
        direccion: "Av. Juárez 100, Puebla"
    )

    private func json(_ cambios: ClienteContactoCambios) throws -> String {
        let codificador = JSONEncoder()
        codificador.outputFormatting = [.sortedKeys]
        return String(decoding: try codificador.encode(cambios), as: UTF8.self)
    }

    // MARK: Permisos

    func testElPermisoNuevoLlegaDelApi() throws {
        let vendedor = try JSONDecoder().decode(
            CoreClientPermissions.self,
            from: Data(#"{"puedeAgregar":false,"puedeEditar":false,"puedeEditarContacto":true,"puedeDesactivar":false,"puedeEliminar":false}"#.utf8)
        )
        XCTAssertFalse(vendedor.puedeEditar)
        XCTAssertTrue(vendedor.puedeEditarContacto)
    }

    func testSinElCampoNuevoValeLoMismoQuePuedeEditar() throws {
        // API anterior: quien edita el padrón también corrige el contacto; los demás, no.
        let gestor = try JSONDecoder().decode(
            CoreClientPermissions.self,
            from: Data(#"{"puedeAgregar":true,"puedeEditar":true,"puedeDesactivar":false,"puedeEliminar":false}"#.utf8)
        )
        XCTAssertTrue(gestor.puedeEditarContacto)
        let operativo = try JSONDecoder().decode(
            CoreClientPermissions.self,
            from: Data(#"{"puedeAgregar":false,"puedeEditar":false}"#.utf8)
        )
        XCTAssertFalse(operativo.puedeEditarContacto)
        XCTAssertFalse(CoreClientPermissions.ninguno.puedeEditarContacto)
    }

    func testElBotonSoloSaleSiElApiLoPermite() {
        XCTAssertFalse(ClienteContactoRules.puedeOfrecer(puedeEditarContacto: false, puedeEditarPadron: false, encargadoId: nil, miId: 5))
        // Quien edita el padrón corrige cualquier cliente, sea de quien sea.
        XCTAssertTrue(ClienteContactoRules.puedeOfrecer(puedeEditarContacto: true, puedeEditarPadron: true, encargadoId: 9, miId: 5))
    }

    func testElVendedorSoloCorrigeLosClientesDeSuCartera() {
        // Suyo.
        XCTAssertTrue(ClienteContactoRules.puedeOfrecer(puedeEditarContacto: true, puedeEditarPadron: false, encargadoId: 5, miId: 5))
        // Sin encargado: también es de su cartera.
        XCTAssertTrue(ClienteContactoRules.puedeOfrecer(puedeEditarContacto: true, puedeEditarPadron: false, encargadoId: nil, miId: 5))
        // De otro encargado: el API contestaría 403.
        XCTAssertFalse(ClienteContactoRules.puedeOfrecer(puedeEditarContacto: true, puedeEditarPadron: false, encargadoId: 9, miId: 5))
        // Sin saber quién soy no se arriesga un 403.
        XCTAssertFalse(ClienteContactoRules.puedeOfrecer(puedeEditarContacto: true, puedeEditarPadron: false, encargadoId: 9, miId: nil))
    }

    // MARK: Validación

    func testElTelefonoPideSieteDigitosOVacio() {
        XCTAssertNil(ClienteContactoRules.errorTelefono(""))
        XCTAssertNil(ClienteContactoRules.errorTelefono("   "))
        XCTAssertNil(ClienteContactoRules.errorTelefono("222 123 4567"))
        XCTAssertNil(ClienteContactoRules.errorTelefono("+52 222 123 4567"))
        XCTAssertNil(ClienteContactoRules.errorTelefono("123-4567"))
        XCTAssertNotNil(ClienteContactoRules.errorTelefono("12345"))
        XCTAssertNotNil(ClienteContactoRules.errorTelefono("sin telefono"))
    }

    func testElCorreoPideSerCorreoOVacio() {
        XCTAssertNil(ClienteContactoRules.errorCorreo(""))
        XCTAssertNil(ClienteContactoRules.errorCorreo("  "))
        XCTAssertNil(ClienteContactoRules.errorCorreo("compras@clinica.mx"))
        XCTAssertNil(ClienteContactoRules.errorCorreo("  compras@clinica.mx "))
        XCTAssertNotNil(ClienteContactoRules.errorCorreo("compras"))
        XCTAssertNotNil(ClienteContactoRules.errorCorreo("compras@clinica"))
        XCTAssertNotNil(ClienteContactoRules.errorCorreo("a b@clinica.mx"))
    }

    // MARK: Qué viaja

    func testSinCambiosNoHayNadaQueMandar() {
        let cambios = ClienteContactoRules.cambios(
            original: original,
            telefono: "222 123 4567",
            correo: "compras@clinica.mx",
            direccion: "Av. Juárez 100, Puebla"
        )
        XCTAssertTrue(cambios.estaVacio)
        XCTAssertEqual(cambios, ClienteContactoCambios())
    }

    func testLosEspaciosDeSobraYLasMayusculasDelCorreoNoCuentanComoCambio() {
        let cambios = ClienteContactoRules.cambios(
            original: original,
            telefono: "  222 123 4567  ",
            correo: " Compras@Clinica.MX ",
            direccion: "  Av. Juárez 100, Puebla\n"
        )
        XCTAssertTrue(cambios.estaVacio)
    }

    func testSoloViajaLoQueCambio() throws {
        let telefono = ClienteContactoRules.cambios(
            original: original, telefono: "222 999 8888", correo: "compras@clinica.mx", direccion: "Av. Juárez 100, Puebla"
        )
        XCTAssertEqual(telefono, ClienteContactoCambios(billingPhone: "222 999 8888"))
        XCTAssertEqual(try json(telefono), #"{"billingPhone":"222 999 8888"}"#)

        let dos = ClienteContactoRules.cambios(
            original: original, telefono: "222 123 4567", correo: "Nuevo@Clinica.mx", direccion: "Calle 5 de Mayo 20, Puebla"
        )
        XCTAssertEqual(dos.billingEmail, "nuevo@clinica.mx", "el correo viaja en minúsculas")
        XCTAssertEqual(dos.fiscalAddress, "Calle 5 de Mayo 20, Puebla")
        XCTAssertNil(dos.billingPhone)
        XCTAssertEqual(
            try json(dos),
            #"{"billingEmail":"nuevo@clinica.mx","fiscalAddress":"Calle 5 de Mayo 20, Puebla"}"#
        )
    }

    func testNuncaViajaOtroCampoQueElContacto() throws {
        let todo = ClienteContactoRules.cambios(original: original, telefono: "111 222 3333", correo: "x@y.mx", direccion: "Otra")
        let texto = try json(todo)
        for prohibido in ["name", "legalName", "taxId", "fiscalRegime", "fiscalZipCode", "status", "notes", "ownerId"] {
            XCTAssertFalse(texto.contains("\"\(prohibido)\""), "no debe viajar \(prohibido)")
        }
        XCTAssertTrue(texto.contains("\"billingPhone\""))
        XCTAssertTrue(texto.contains("\"billingEmail\""))
        XCTAssertTrue(texto.contains("\"fiscalAddress\""))
    }

    func testDejarUnDatoVacioLoBorraYViajaComoCadenaVacia() throws {
        let cambios = ClienteContactoRules.cambios(original: original, telefono: "", correo: "compras@clinica.mx", direccion: "Av. Juárez 100, Puebla")
        XCTAssertEqual(cambios.billingPhone, "")
        XCTAssertEqual(try json(cambios), #"{"billingPhone":""}"#)
        // Vaciar lo que ya estaba vacío no es un cambio.
        let vacio = ContactoDatos()
        XCTAssertTrue(ClienteContactoRules.cambios(original: vacio, telefono: "", correo: " ", direccion: "").estaVacio)
    }

    func testAgregarUnDatoQueNoTeniaViaja() {
        let sinDatos = ContactoDatos(telefono: nil, correo: nil, direccion: nil)
        let cambios = ClienteContactoRules.cambios(original: sinDatos, telefono: "222 123 4567", correo: "", direccion: "")
        XCTAssertEqual(cambios, ClienteContactoCambios(billingPhone: "222 123 4567"))
    }

    // MARK: Guardar

    func testGuardarDiceQueFaltaMientrasEstaApagado() {
        // Sin cambios.
        XCTAssertEqual(
            ClienteContactoRules.falta(original: original, telefono: "222 123 4567", correo: "compras@clinica.mx", direccion: "Av. Juárez 100, Puebla"),
            "Cambia algún dato para guardar"
        )
        // Un teléfono inválido gana sobre «sin cambios».
        XCTAssertEqual(
            ClienteContactoRules.falta(original: original, telefono: "12", correo: "compras@clinica.mx", direccion: "Av. Juárez 100, Puebla"),
            "Escribe un teléfono de 7 dígitos o más"
        )
        XCTAssertEqual(
            ClienteContactoRules.falta(original: original, telefono: "222 123 4567", correo: "compras", direccion: "Av. Juárez 100, Puebla"),
            "Escribe un correo como nombre@empresa.com"
        )
    }

    func testGuardarSeHabilitaConUnCambioValido() {
        XCTAssertNil(
            ClienteContactoRules.falta(original: original, telefono: "222 999 8888", correo: "compras@clinica.mx", direccion: "Av. Juárez 100, Puebla")
        )
        // Borrar un dato también es un cambio válido.
        XCTAssertNil(ClienteContactoRules.falta(original: original, telefono: "", correo: "compras@clinica.mx", direccion: "Av. Juárez 100, Puebla"))
    }
}
