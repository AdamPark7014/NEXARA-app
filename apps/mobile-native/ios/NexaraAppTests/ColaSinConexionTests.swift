import XCTest
@testable import NexaraApp

// MARK: - Pruebas de la cola sin conexión (qué se hace con cada respuesta al reenviar, y la clave de cada envío)
//
// ESTADO (29-11-2026): escritas sin un Mac y todavía sin haber corrido nunca. Igual que
// `HistorialReglasTests.swift`, las compila y corre el trabajo «iOS · pruebas unitarias» de CI (objetivo
// `NexaraAppTests` de `project-tests.yml`); ver el encabezado de ese archivo.

final class ColaSinConexionTests: XCTestCase {

    // MARK: Qué se hace con cada respuesta

    func testVeredicto_loQueElServidorRecibioSale() {
        for estado in [200, 201, 202, 204] {
            XCTAssertEqual(
                OfflineSyncCoordinator.veredicto(estado: estado, renovacion: .noHizoFalta),
                .enviada,
                "HTTP \(estado)"
            )
        }
    }

    /// El caso que se perdía: la nota esperó en la cola, el token venció, vuelve la señal, el reenvío da 401
    /// y la renovación de sesión no sale por un corte breve. Antes se descartaba como error permanente.
    func testVeredicto_401ConLaRenovacionCaida_seReintenta() {
        XCTAssertEqual(OfflineSyncCoordinator.veredicto(estado: 401, renovacion: .fallida), .reintentar)
    }

    /// Con la sesión revocada se deja de reenviar y no se borra nada: lo de esa cuenta espera a que vuelva a
    /// entrar (antes se vaciaba la cola entera, de todas las cuentas).
    func testVeredicto_401ConLaSesionRevocada_detieneSinBorrar() {
        XCTAssertEqual(OfflineSyncCoordinator.veredicto(estado: 401, renovacion: .revocada), .detener)
    }

    /// Si ya se renovó y el token nuevo tampoco sirve, el 401 es definitivo.
    func testVeredicto_401ConElTokenYaRenovado_esDefinitivo() {
        XCTAssertEqual(OfflineSyncCoordinator.veredicto(estado: 401, renovacion: .renovada), .rechazada)
    }

    func testVeredicto_losRechazosDelServidorSonDefinitivos() {
        for estado in [400, 403, 404, 409, 410, 422] {
            XCTAssertEqual(
                OfflineSyncCoordinator.veredicto(estado: estado, renovacion: .noHizoFalta),
                .rechazada,
                "HTTP \(estado)"
            )
        }
    }

    func testVeredicto_lasFallasPasajerasSeReintentan() {
        for estado in [408, 429, 500, 502, 503, 504] {
            XCTAssertEqual(
                OfflineSyncCoordinator.veredicto(estado: estado, renovacion: .noHizoFalta),
                .reintentar,
                "HTTP \(estado)"
            )
        }
    }

    // MARK: Lo que se guarda con cada mutación

    func testCola_guardaDuenoYClave_yLoViejoSigueLeyendose() throws {
        let nueva = QueuedMutation(
            id: "a",
            method: "POST",
            url: "https://api.nexara.com.mx/api/expediente/Activity/5/notas",
            body: #"{"nota":"Hola"}"#,
            contentType: "application/json",
            ownerKey: "u11",
            idempotencyKey: "k-1"
        )
        let datos = try JSONEncoder().encode([nueva])
        let leidas = try JSONDecoder().decode([QueuedMutation].self, from: datos)
        XCTAssertEqual(leidas.first?.ownerKey, "u11")
        XCTAssertEqual(leidas.first?.idempotencyKey, "k-1")

        // Un intento más (lo que hace el reenvío con `var updated = item`) no pierde ni el dueño ni la clave.
        var reintento = nueva
        reintento.attempts = 3
        XCTAssertEqual(reintento.ownerKey, "u11")
        XCTAssertEqual(reintento.idempotencyKey, "k-1")

        // Un archivo guardado antes de que existieran los dos campos se lee igual, sin dueño y sin clave.
        let vieja = #"[{"id":"v","method":"POST","url":"https://api.nexara.com.mx/api/a","body":null,"contentType":"application/json","attempts":2}]"#
        let leidaVieja = try JSONDecoder().decode([QueuedMutation].self, from: Data(vieja.utf8))
        XCTAssertEqual(leidaVieja.count, 1)
        XCTAssertEqual(leidaVieja.first?.attempts, 2)
        XCTAssertNil(leidaVieja.first?.ownerKey)
        XCTAssertNil(leidaVieja.first?.idempotencyKey)
        XCTAssertNil(leidaVieja.first?.rechazo)

        // Lo que el servidor negó conserva su motivo al cerrar y abrir la app.
        var negada = nueva
        negada.rechazo = "Ya se decidió."
        let otraVez = try JSONDecoder().decode([QueuedMutation].self, from: JSONEncoder().encode([negada]))
        XCTAssertEqual(otraVez.first?.rechazo, "Ya se decidió.")
    }

    // MARK: De quién es lo que espera en la cola

    private func sesion(id: String, deCliente: Bool = false) -> SessionUser {
        SessionUser(
            id: id,
            nombre: "Prueba",
            email: "prueba@nexara.test",
            role: nil,
            department: nil,
            token: "token-de-prueba",
            permissions: [],
            isSuperAdmin: false,
            isClient: deCliente,
            isBranchUser: false,
            clientId: nil,
            branchId: nil
        )
    }

    private func mutacion(_ id: String, dueno: String?) -> QueuedMutation {
        QueuedMutation(
            id: id,
            method: "POST",
            url: "https://api.nexara.com.mx/api/expediente/Activity/5/notas",
            body: #"{"nota":"Hola"}"#,
            contentType: "application/json",
            ownerKey: dueno
        )
    }

    /// Paridad con `DuenoDeCola` de Android: una persona del personal y un cliente del portal pueden
    /// compartir número de id y no son la misma persona.
    func testDuenoDeCola_clave() {
        XCTAssertEqual(DuenoDeCola.clave(sesion(id: "11")), "u11")
        XCTAssertEqual(DuenoDeCola.clave(sesion(id: "11", deCliente: true)), "p11")
        XCTAssertNil(DuenoDeCola.clave(sesion(id: "")))
        XCTAssertNil(DuenoDeCola.clave(nil))
    }

    /// La cola es del teléfono y no se vacía al cerrar sesión. Lo que escribió Ana sin señal no se reenvía con
    /// el token de Luis (saldría a nombre de Luis); espera a que Ana vuelva a entrar.
    func testDuenoDeCola_loDeOtraCuentaNoSeReenviaConEstaSesion() {
        let deAna = mutacion("ana", dueno: "u10")
        let deLuis = mutacion("luis", dueno: "u11")
        let vieja = mutacion("vieja", dueno: nil)

        XCTAssertFalse(DuenoDeCola.esDe(deAna, clave: "u11"))
        XCTAssertTrue(DuenoDeCola.esDe(deLuis, clave: "u11"))
        // Un cliente del portal con el mismo id que Ana tampoco es Ana.
        XCTAssertFalse(DuenoDeCola.esDe(deAna, clave: "p10"))
        // Lo guardado antes de que existiera el dato, o sin saber quién mira, se porta como siempre.
        XCTAssertTrue(DuenoDeCola.esDe(vieja, clave: "u11"))
        XCTAssertTrue(DuenoDeCola.esDe(deAna, clave: nil))
    }

    // MARK: La clave en la petición

    func testAplicarClave_poneLaCabeceraSoloSiLaClaveSirve() {
        let url = URL(string: "https://api.nexara.com.mx/api/expediente/Activity/5/notas")!

        var conClave = URLRequest(url: url)
        ApiClient.aplicarClave("  3f2c-a1  ", a: &conClave)
        XCTAssertEqual(conClave.value(forHTTPHeaderField: "Idempotency-Key"), "3f2c-a1")

        // Sin clave, vacía o de más de 120 caracteres (el API la rechazaría): la petición sale como siempre.
        var sinClave = URLRequest(url: url)
        ApiClient.aplicarClave(nil, a: &sinClave)
        ApiClient.aplicarClave("   ", a: &sinClave)
        ApiClient.aplicarClave(String(repeating: "k", count: 121), a: &sinClave)
        XCTAssertNil(sinClave.value(forHTTPHeaderField: "Idempotency-Key"))

        let justa = String(repeating: "k", count: 120)
        XCTAssertEqual(ApiClient.claveDeIdempotencia(justa), justa)
    }
}
