import XCTest
@testable import NexaraApp

// MARK: - Mesa de clientes en el chat (16-12-2026)
//
// Mismas reglas que la web (`lib/mesa-clientes.ts`) y Android (`ChatMesaTest`).

final class ChatMesaTests: XCTestCase {

    private let christian = ChatMesaPersona(id: 1, nombre: "Christian Ruiz", puesto: "Director General", gerencia: true)
    private let daniela = ChatMesaPersona(id: 9, nombre: "Daniela Soto Marín", puesto: "Ventas")
    private let luis = ChatMesaPersona(id: 10, nombre: "Luis Aguilar", puesto: "Operaciones")
    private let monica = ChatMesaPersona(id: 11, nombre: "Mónica Reyes", puesto: "Administración")

    private func hilo(
        leadId: Int64 = 41,
        personas: [ChatMesaPersona] = [],
        telefono: String? = "222 123 4567",
        correo: String? = nil,
        whatsapp: String? = "https://wa.me/522221234567",
        ultimo: ChatMesaUltimo? = nil
    ) -> ChatMesaHilo {
        ChatMesaHilo(
            leadId: leadId, audienciaId: 500, nombre: "Ana López", telefono: telefono, correo: correo,
            whatsapp: whatsapp, personas: personas, ultimo: ultimo
        )
    }

    private func nota(_ id: Int64, _ cuando: String, autorId: Int64? = 9, asistente: Bool = false) -> ChatMesaMensaje {
        ChatMesaMensaje(id: id, texto: "nota \(id)", cuando: cuando, asistente: asistente, autorId: autorId, autorNombre: "Daniela Soto")
    }

    func testElCanalDeProspectosSeReconocePorSuSlug() {
        XCTAssertTrue(ChatMesa.esMesa("mesa-clientes"))
        XCTAssertFalse(ChatMesa.esMesa("servicio-12"))
        XCTAssertFalse(ChatMesa.esMesa("general"))
        XCTAssertFalse(ChatMesa.esMesa(nil))
    }

    func testQuienAtiende_nadieMientrasSoloEstaGerenciaDespuesPorNombreDePila() {
        XCTAssertEqual(ChatMesa.quienAtiende([christian]), ChatMesa.Atiende(texto: "Sin asignar", asignado: false))
        XCTAssertEqual(ChatMesa.quienAtiende([christian, daniela]), ChatMesa.Atiende(texto: "Atiende Daniela", asignado: true))
        XCTAssertEqual(
            ChatMesa.quienAtiende([christian, daniela, luis]),
            ChatMesa.Atiende(texto: "Atienden Daniela y Luis", asignado: true)
        )
        XCTAssertEqual(
            ChatMesa.quienAtiende([christian, daniela, luis, monica]),
            ChatMesa.Atiende(texto: "Atienden Daniela y 2 más", asignado: true)
        )
        XCTAssertEqual(ChatMesa.quienAtiende([ChatMesaPersona(id: 5)]), ChatMesa.Atiende(texto: "Atiende Alguien", asignado: true))
    }

    func testElDatoDeContactoQueSeEnsena() {
        XCTAssertEqual(ChatMesa.contacto(hilo()), "222 123 4567")
        XCTAssertEqual(ChatMesa.contacto(hilo(telefono: nil, correo: "ana@empresa.mx")), "ana@empresa.mx")
        XCTAssertEqual(ChatMesa.contacto(hilo(telefono: nil, correo: nil)), "Sin datos de contacto")
        XCTAssertEqual(ChatMesa.contacto(hilo(telefono: "  ", correo: "")), "Sin datos de contacto")
    }

    func testLoUltimoDelHiloEnUnaLinea() {
        func de(_ ultimo: ChatMesaUltimo?) -> String { ChatMesa.resumenDeUltimo(hilo(ultimo: ultimo)) }
        XCTAssertEqual(
            de(ChatMesaUltimo(texto: "Ya le escribí.\nMañana le marco.", cuando: "2026-12-16T15:00:00.000Z", de: "Mariana Estrada Robles")),
            "Mariana: Ya le escribí."
        )
        // La ficha repite el nombre que la fila ya trae: se queda en de dónde llegó.
        XCTAssertEqual(
            de(ChatMesaUltimo(texto: "Prospecto nuevo desde el sitio: Luis Pérez\nCorreo: luis@empresa.mx", cuando: "t", de: "Asistente NEXARA")),
            "Nuevo, llegó del sitio"
        )
        XCTAssertEqual(
            de(ChatMesaUltimo(texto: "Luis Pérez volvió a escribir desde el sitio.\n\nLo que preguntó", cuando: "t", de: "Asistente NEXARA")),
            "Volvió a escribir desde el sitio"
        )
        let entra = "Mariana Estrada entra a este hilo para atender a Luis Pérez. Solo lo ven quienes están en él."
        XCTAssertEqual(de(ChatMesaUltimo(texto: entra, cuando: "t", de: "Asistente NEXARA")), entra)
        XCTAssertEqual(de(nil), "Sin notas todavía")
    }

    func testInicialesDelProspecto() {
        XCTAssertEqual(ChatMesa.iniciales("Ana López Herrera"), "AL")
        XCTAssertEqual(ChatMesa.iniciales("  luis "), "L")
        XCTAssertEqual(ChatMesa.iniciales(nil), "?")
        XCTAssertEqual(ChatMesa.iniciales("   "), "?")
    }

    func testAQuienSePuedeAgregar_elPersonalQueTodaviaNoEstaEnElHilo() {
        let personal = [
            ChatMesaPersonal(id: 1, nombre: "Christian Ruiz"),
            ChatMesaPersonal(id: 9, nombre: "Daniela Soto", puesto: "Ventas"),
            ChatMesaPersonal(id: 10, nombre: "Luis Aguilar"),
        ]
        XCTAssertEqual(ChatMesa.porAgregar(personal, hilo: hilo(personas: [christian, daniela])).map(\.id), [10])
        XCTAssertTrue(ChatMesa.porAgregar([], hilo: hilo(personas: [christian])).isEmpty)
    }

    func testSoloQuienLlevaLaMesaQuitaGenteYAGerenciaNoSeLeQuita() {
        XCTAssertTrue(ChatMesa.sePuedeQuitar(lleva: true, persona: daniela))
        XCTAssertFalse(ChatMesa.sePuedeQuitar(lleva: true, persona: christian))
        XCTAssertFalse(ChatMesa.sePuedeQuitar(lleva: false, persona: daniela))
    }

    func testElAvisoDeQueElProspectoNoLeeElHiloUsaSuNombreDePila() {
        XCTAssertEqual(
            ChatMesa.avisoInterno(hilo()),
            "Ana no lee este hilo. Contéstale por WhatsApp y anota aquí en qué quedaron."
        )
        XCTAssertEqual(
            ChatMesa.avisoInterno(hilo(telefono: nil, correo: "ana@empresa.mx", whatsapp: nil)),
            "Ana no lee este hilo. Contéstale por correo y anota aquí en qué quedaron."
        )
        XCTAssertEqual(
            ChatMesa.avisoInterno(hilo(telefono: nil, correo: nil, whatsapp: nil)),
            "Ana no lee este hilo. Anota aquí lo que se vaya sabiendo."
        )
    }

    func testElHiloAbiertoSeConservaCuandoLaListaSeRefrescaYSeSueltaSiYaNoEsta() {
        let a = hilo(leadId: 6)
        let b = hilo(leadId: 7)
        XCTAssertEqual(ChatMesa.hiloVigente([a, b], elegido: 7)?.leadId, 7)
        XCTAssertNil(ChatMesa.hiloVigente([a], elegido: 7))
        XCTAssertNil(ChatMesa.hiloVigente([a, b], elegido: nil))
    }

    func testLasNotasDelHiloLlevanUnSeparadorAlEmpezarCadaDia() {
        let notas = [
            nota(1, "2026-12-15T18:00:00.000Z", autorId: nil, asistente: true),
            nota(2, "2026-12-15T18:05:00.000Z"),
            nota(3, "2026-12-16T09:00:00.000Z"),
        ]
        let filas = ChatMesa.conDias(notas) { String($0.prefix(10)) }
        XCTAssertEqual(
            filas.map { fila in fila.dia.map { "dia:\($0)" } ?? fila.nota.map { String($0.id) } ?? "" },
            ["dia:2026-12-15", "1", "2", "dia:2026-12-16", "3"]
        )
        XCTAssertEqual(filas[0].fecha, "2026-12-15T18:00:00.000Z")
        XCTAssertEqual(filas[3].fecha, "2026-12-16T09:00:00.000Z")
        XCTAssertTrue(ChatMesa.conDias([]) { $0 }.isEmpty)
    }

    func testUnaNotaEsMiaSiLaEscribiYoNuncaLaFichaDelAsistente() {
        XCTAssertTrue(ChatMesa.esMia(nota(2, "t", autorId: 9), yoId: 9))
        XCTAssertFalse(ChatMesa.esMia(nota(2, "t", autorId: 10), yoId: 9))
        XCTAssertFalse(ChatMesa.esMia(nota(1, "t", autorId: nil, asistente: true), yoId: 9))
        // La ficha la publica el asistente a nombre de alguien: aunque traiga mi id, no es mía.
        XCTAssertFalse(ChatMesa.esMia(nota(1, "t", autorId: 9, asistente: true), yoId: 9))
    }

    func testLaNotaRecienGuardadaEntraAlFinalYNoSeRepiteSiElRefrescoYaLaTrajo() {
        let antes = [nota(1, "t"), nota(2, "t")]
        XCTAssertEqual(ChatMesa.trasGuardar(antes, nueva: nota(3, "t")).map(\.id), [1, 2, 3])
        XCTAssertEqual(ChatMesa.trasGuardar(antes, nueva: nota(2, "t")).map(\.id), [1, 2])
        XCTAssertEqual(ChatMesa.trasGuardar(nil, nueva: nota(5, "t")).map(\.id), [5])
    }

    func testQuitarAAlguienSeConfirmaConSuNombreYSeAvisaConSuNombreDePila() {
        XCTAssertEqual(ChatMesa.tituloQuitar(daniela), "¿Quitar a Daniela Soto Marín del hilo?")
        XCTAssertEqual(ChatMesa.tituloQuitar(ChatMesaPersona(id: 12)), "¿Quitar a esta persona del hilo?")
        XCTAssertEqual(ChatMesa.textoQuitar(daniela), "Daniela dejará de ver este hilo. Lo que ya escribió se queda.")
        XCTAssertEqual(ChatMesa.yaNoVe(daniela.nombre), "Daniela ya no ve este hilo.")
        XCTAssertEqual(ChatMesa.yaVe(luis.nombre), "Luis ya ve este hilo.")
        XCTAssertEqual(
            ChatMesa.renglonDePersonal(ChatMesaPersonal(id: 11, nombre: "Mónica Reyes", puesto: "Administración")),
            "Mónica Reyes · Administración"
        )
        XCTAssertEqual(ChatMesa.renglonDePersonal(ChatMesaPersonal(id: 12)), "Persona 12")
    }

    func testLaListaDeProspectosSeLeeDelJsonDeLaApi() {
        let lista = ChatMesaLista(raw: [
            "canalId": 30, "lleva": true,
            "hilos": [
                [
                    "leadId": 41, "audienciaId": 500, "nombre": "Ana López", "telefono": "222 123 4567",
                    "whatsapp": "https://wa.me/522221234567", "estado": "NEW",
                    "personas": [["id": 1, "nombre": "Christian Ruiz", "gerencia": true] as [String: Any]],
                    "ultimo": ["texto": "Ya le escribí.", "cuando": "2026-12-16T15:00:00.000Z", "de": "Daniela Soto"],
                ] as [String: Any],
            ],
        ])
        XCTAssertEqual(lista.canalId, 30)
        XCTAssertTrue(lista.lleva)
        XCTAssertEqual(lista.hilos.count, 1)
        XCTAssertEqual(lista.hilos.first?.leadId, 41)
        XCTAssertEqual(lista.hilos.first?.personas, [ChatMesaPersona(id: 1, nombre: "Christian Ruiz", gerencia: true)])
        XCTAssertEqual(lista.hilos.first?.ultimo?.de, "Daniela Soto")
        XCTAssertNil(lista.hilos.first?.correo)

        let ficha = ChatMesaMensaje(raw: [
            "id": 70, "texto": "Prospecto nuevo desde el sitio: Ana López", "cuando": "2026-12-16T14:00:00.000Z",
            "asistente": true, "autor": ["id": 1, "nombre": "Christian Ruiz"] as [String: Any],
        ])
        XCTAssertTrue(ficha.asistente)
        XCTAssertEqual(ficha.autorId, 1)
        XCTAssertEqual(ficha.autorNombre, "Christian Ruiz")
    }
}
