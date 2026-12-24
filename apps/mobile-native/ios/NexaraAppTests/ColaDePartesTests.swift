import XCTest
@testable import NexaraApp

/// La cola que sube el audio de una reunión: en orden, sin perder nada por falta de señal y sin atorarse con un rechazo.
final class ColaDePartesTests: XCTestCase {
    private var carpeta: URL!

    override func setUpWithError() throws {
        carpeta = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws { try FileManager.default.removeItem(at: carpeta) }

    @MainActor
    private func parte(_ n: Int) throws -> ColaDePartes.Parte {
        let datos = GrabacionReglas.DatosDeParte(numero: n, inicioMs: n * 20_000, duracionMs: 20_000)
        let archivo = carpeta.appendingPathComponent(GrabacionReglas.nombreDeParte(numero: n, inicioMs: datos.inicioMs, duracionMs: datos.duracionMs))
        try Data([1]).write(to: archivo)
        return .init(datos: datos, archivo: archivo)
    }

    @MainActor
    func testSubeEnOrdenYBorraLoQueYaSubio() async throws {
        var subidas: [Int] = []
        let cola = ColaDePartes(subir: { p, _ in subidas.append(p.datos.numero) }, hayRed: { true }, esperarUnSegundo: {})
        cola.agregar([try parte(2), try parte(1)])
        await cola.esperar()
        XCTAssertEqual(subidas, [1, 2])
        XCTAssertEqual(cola.porSubir, 0)
        XCTAssertEqual(PartesEnDisco.cuantas(carpeta: carpeta), 0)
    }

    @MainActor
    func testSinSenalReintentaLaMismaParteHastaQueSube() async throws {
        var intentos = 0
        let cola = ColaDePartes(subir: { _, _ in
            intentos += 1
            if intentos < 3 { throw ApiError.transport(URLError(.notConnectedToInternet)) }
        }, hayRed: { true }, esperarUnSegundo: {})
        cola.agregar([try parte(1)])
        await cola.esperar()
        XCTAssertEqual(intentos, 3)
        XCTAssertFalse(cola.sinRed)
        XCTAssertNil(cola.aviso)
    }

    @MainActor
    func testUnRechazoSeDiceYNoAtoraLoDemas() async throws {
        var subidas: [Int] = []
        let cola = ColaDePartes(subir: { p, _ in
            if p.datos.numero == 1 { throw ApiError.http(409, nil) }
            subidas.append(p.datos.numero)
        }, hayRed: { true }, esperarUnSegundo: {})
        cola.agregar([try parte(1), try parte(2)])
        await cola.esperar()
        XCTAssertEqual(subidas, [2])
        XCTAssertEqual(cola.aviso, "La grabación ya estaba cerrada: una parte del audio no se pudo agregar.")
    }

    @MainActor
    func testAlDetenerlaLoQueFaltaSigueEnElTelefono() async throws {
        let cola = ColaDePartes(subir: { _, _ in throw ApiError.transport(URLError(.notConnectedToInternet)) }, hayRed: { false }, esperarUnSegundo: { await Task.yield() })
        cola.agregar([try parte(1)])
        await Task.yield()
        cola.detener()
        XCTAssertEqual(PartesEnDisco.cuantas(carpeta: carpeta), 1)
        XCTAssertEqual(cola.porSubir, 0)
    }
}
