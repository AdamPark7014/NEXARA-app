import XCTest
@testable import NexaraApp

// MARK: - Duración de la nota de voz (API v2, pieza 4: `duracionMs`)
//
// El API guarda la duración de una nota de voz y la devuelve en cada mensaje; la app la manda al subir el audio
// (`chat/upload`, campo de texto del multipart) y al crear el mensaje (`chat/channels/:id/messages`), la lee de
// cada mensaje (número, texto, `null` o ausente) y, si viene vacía, cae a leerla del nombre del archivo
// (`nota-de-voz-<ms>-<N>s.m4a`). Todo son reglas puras: no hay red ni pantalla. Escritas sin Mac; las corre el
// trabajo «iOS · pruebas unitarias» del CI.

final class NotaDeVozDuracionTests: XCTestCase {

    private let nombreConSegundos = "nota-de-voz-1733300000000-7s.m4a"

    /// Un mensaje tal como lo decodifica la app: JSON real, para que los números sean `NSNumber` y el `null` sea `NSNull`.
    private func mensaje(duracion: String?) throws -> ChatMessageRow {
        let url = "/uploads/chat/1733300000000-ab12cd-" + nombreConSegundos
        var json = "{\"id\":10,\"channelId\":3,\"authorId\":5,"
        json += "\"body\":\"Archivo: " + nombreConSegundos + "\","
        json += "\"attachmentUrl\":\"" + url + "\","
        json += "\"attachmentName\":\"" + nombreConSegundos + "\""
        if let duracion { json += ",\"duracionMs\":" + duracion }
        json += "}"
        let objeto = try JSONSerialization.jsonObject(with: Data(json.utf8))
        let raw = try XCTUnwrap(objeto as? [String: Any])
        return ChatMessageRow(raw: raw)
    }

    private func cuerpoComoMapa(_ cuerpo: ChatMensajeCuerpo) throws -> [String: Any] {
        let datos = try JSONEncoder().encode(cuerpo)
        let objeto = try JSONSerialization.jsonObject(with: datos)
        return try XCTUnwrap(objeto as? [String: Any])
    }

    // MARK: Lectura de cada mensaje

    func testElMensajeTraeLaDuracionComoNumero() throws {
        XCTAssertEqual(try mensaje(duracion: "7300").duracionMs, 7300)
    }

    func testElMensajeTraeLaDuracionComoTexto() throws {
        XCTAssertEqual(try mensaje(duracion: "\"7300\"").duracionMs, 7300)
        XCTAssertEqual(try mensaje(duracion: "\" 7300 \"").duracionMs, 7300)
    }

    func testUnNullOUnaAusenciaSonSinDuracion() throws {
        XCTAssertNil(try mensaje(duracion: "null").duracionMs)
        XCTAssertNil(try mensaje(duracion: nil).duracionMs)
    }

    func testUnaDuracionQueElApiNoAceptariaNoSeLee() throws {
        for invalida in ["0", "-5", "7.5", "\"abc\"", "\"\"", "3600001", "\"7.5\""] {
            XCTAssertNil(try mensaje(duracion: invalida).duracionMs, "«\(invalida)» no es una duración válida")
        }
    }

    func testLosLimitesDelApiSonUnoYUnaHora() throws {
        XCTAssertEqual(try mensaje(duracion: "1").duracionMs, 1)
        XCTAssertEqual(try mensaje(duracion: "3600000").duracionMs, 3_600_000)
        XCTAssertNil(try mensaje(duracion: "3600001").duracionMs)
        XCTAssertNil(try mensaje(duracion: "0").duracionMs)
    }

    func testLaLecturaTolerantePorSiSolaTragaNumeroTextoYNulo() {
        XCTAssertEqual(ChatJSON.duracionMs(7300), 7300)
        XCTAssertEqual(ChatJSON.duracionMs("7300"), 7300)
        XCTAssertEqual(ChatJSON.duracionMs(NSNumber(value: 7300.0)), 7300)
        XCTAssertNil(ChatJSON.duracionMs(NSNull()))
        XCTAssertNil(ChatJSON.duracionMs(nil))
        XCTAssertNil(ChatJSON.duracionMs(7.5))
        XCTAssertNil(ChatJSON.duracionMs(["duracionMs": 1]))
    }

    // MARK: Respaldo por el nombre del archivo

    func testSinDuracionDelApiSeLeeDelNombreDelArchivo() {
        XCTAssertEqual(ChatV2Rules.duracionDeNota(duracionMs: nil, nombre: nombreConSegundos), 7000)
        // Una duración inválida tampoco cuenta: cae al nombre.
        XCTAssertEqual(ChatV2Rules.duracionDeNota(duracionMs: 0, nombre: nombreConSegundos), 7000)
        XCTAssertEqual(ChatV2Rules.duracionDeNota(duracionMs: 3_600_001, nombre: nombreConSegundos), 7000)
    }

    func testLaDuracionDelApiGanaSobreLaDelNombre() {
        XCTAssertEqual(ChatV2Rules.duracionDeNota(duracionMs: 7300, nombre: nombreConSegundos), 7300)
    }

    func testUnaNotaSinDuracionNiSegundosEnElNombreNoInventaNada() {
        XCTAssertNil(ChatV2Rules.duracionDeNota(duracionMs: nil, nombre: "nota-de-voz-1733300000000.m4a"))
        XCTAssertEqual(ChatV2Rules.textoDeNotaSinReproducir(duracionMs: nil, nombre: "nota-de-voz-1733300000000.m4a"), "Nota de voz")
    }

    func testElNombreQueMandaLaAppSigueLeyendoseDeVuelta() {
        let nombre = ChatV2Rules.nombreDeArchivo(ahoraMs: 1_733_300_000_000, duracionMs: 7_300)
        XCTAssertEqual(nombre, nombreConSegundos)
        XCTAssertEqual(ChatV2Rules.duracionDeNombre(nombre), 7000)
    }

    // MARK: El texto antes de reproducir

    func testLaNotaDiceSuDuracionAntesDeReproducirse() {
        XCTAssertEqual(ChatV2Rules.textoDeNotaSinReproducir(duracionMs: 7300, nombre: "audio.m4a"), "0:07")
        XCTAssertEqual(ChatV2Rules.textoDeNotaSinReproducir(duracionMs: 65_000, nombre: "audio.m4a"), "1:05")
        XCTAssertEqual(ChatV2Rules.textoDeNotaSinReproducir(duracionMs: nil, nombre: nombreConSegundos), "0:07")
        XCTAssertEqual(ChatV2Rules.textoDeNotaSinReproducir(duracionMs: 1, nombre: "audio.m4a"), "0:00")
    }

    func testElMensajeDelApiPintaSuDuracionAunqueElNombreNoLaTraiga() throws {
        let m = try mensaje(duracion: "12400")
        XCTAssertEqual(ChatV2Rules.textoDeNotaSinReproducir(duracionMs: m.duracionMs, nombre: "audio-sin-segundos.m4a"), "0:12")
    }

    // MARK: Lo que sale hacia el API

    func testLaDuracionSoloSaleSiEsUnEnteroDeUnoAUnaHora() {
        XCTAssertEqual(ChatV2Rules.duracionParaApi(1), 1)
        XCTAssertEqual(ChatV2Rules.duracionParaApi(7300), 7300)
        XCTAssertEqual(ChatV2Rules.duracionParaApi(3_600_000), 3_600_000)
        XCTAssertNil(ChatV2Rules.duracionParaApi(0))
        XCTAssertNil(ChatV2Rules.duracionParaApi(-1))
        XCTAssertNil(ChatV2Rules.duracionParaApi(3_600_001))
        XCTAssertNil(ChatV2Rules.duracionParaApi(nil))
    }

    func testElMultipartDeLaSubidaLlevaDuracionMsComoTexto() {
        XCTAssertEqual(ChatV2Rules.camposDeSubida(duracionMs: 7300), ["duracionMs": "7300"])
        XCTAssertEqual(ChatV2Rules.camposDeSubida(duracionMs: 1), ["duracionMs": "1"])
        XCTAssertEqual(ChatV2Rules.camposDeSubida(duracionMs: 3_600_000), ["duracionMs": "3600000"])
        XCTAssertTrue(ChatV2Rules.camposDeSubida(duracionMs: nil).isEmpty)
        XCTAssertTrue(ChatV2Rules.camposDeSubida(duracionMs: 0).isEmpty)
        XCTAssertTrue(ChatV2Rules.camposDeSubida(duracionMs: 3_600_001).isEmpty)
    }

    func testElCuerpoDelMensajeDeUnaNotaLlevaDuracionMs() throws {
        let cuerpo = ChatMensajeCuerpo(
            body: "  ",
            parentId: 44,
            attachmentUrl: "/uploads/chat/1733300000000-ab12cd-\(nombreConSegundos)",
            attachmentName: nombreConSegundos,
            duracionMs: 7300
        )
        let mapa = try cuerpoComoMapa(cuerpo)
        XCTAssertEqual(mapa["duracionMs"] as? Int, 7300)
        XCTAssertEqual(mapa["body"] as? String, "")
        XCTAssertEqual(mapa["parentId"] as? Int, 44)
        XCTAssertEqual(mapa["attachmentName"] as? String, nombreConSegundos)
    }

    func testElCuerpoDeUnMensajeSinNotaNoLlevaDuracionMs() throws {
        let texto = ChatMensajeCuerpo(body: "hola", parentId: nil, attachmentUrl: nil, attachmentName: nil, duracionMs: 5000)
        let mapa = try cuerpoComoMapa(texto)
        XCTAssertNil(mapa["duracionMs"])
        XCTAssertNil(mapa["parentId"])
        XCTAssertEqual(mapa["body"] as? String, "hola")

        let sinDuracion = ChatMensajeCuerpo(body: "", parentId: nil, attachmentUrl: "/uploads/chat/a.m4a", attachmentName: "a.m4a", duracionMs: nil)
        XCTAssertNil(try cuerpoComoMapa(sinDuracion)["duracionMs"])
    }

    func testElCuerpoRespetaLosLimitesDelApi() throws {
        func cuerpo(_ ms: Int) -> ChatMensajeCuerpo {
            ChatMensajeCuerpo(body: "", parentId: nil, attachmentUrl: "/uploads/chat/a.m4a", attachmentName: "a.m4a", duracionMs: ms)
        }
        XCTAssertEqual(try cuerpoComoMapa(cuerpo(1))["duracionMs"] as? Int, 1)
        XCTAssertEqual(try cuerpoComoMapa(cuerpo(3_600_000))["duracionMs"] as? Int, 3_600_000)
        XCTAssertNil(try cuerpoComoMapa(cuerpo(0))["duracionMs"])
        XCTAssertNil(try cuerpoComoMapa(cuerpo(3_600_001))["duracionMs"])
    }

    // MARK: Cola sin conexión

    func testUnaNotaEncoladaSinSenalSaleConSuDuracion() throws {
        // `ApiClient` guarda en la cola el cuerpo JSON tal cual; al volver la señal se reenvía igual.
        let cuerpo = ChatMensajeCuerpo(
            body: "",
            parentId: nil,
            attachmentUrl: "/uploads/chat/1733300000000-ab12cd-\(nombreConSegundos)",
            attachmentName: nombreConSegundos,
            duracionMs: 7300
        )
        let texto = try XCTUnwrap(String(data: try JSONEncoder().encode(cuerpo), encoding: .utf8))
        let encolada = QueuedMutation(
            id: "nota-1",
            method: "POST",
            url: "https://api.nexara.com.mx/api/chat/channels/3/messages",
            body: texto,
            contentType: "application/json"
        )
        // Lo que escribe y lee la cola en el teléfono.
        let guardado = try JSONEncoder().encode([encolada])
        let leida = try JSONDecoder().decode([QueuedMutation].self, from: guardado)
        let cuerpoLeido = try XCTUnwrap(leida.first?.body)
        let objeto = try JSONSerialization.jsonObject(with: Data(cuerpoLeido.utf8))
        let mapa = try XCTUnwrap(objeto as? [String: Any])
        XCTAssertEqual(mapa["duracionMs"] as? Int, 7300)
    }

    // MARK: Demo

    func testElDemoMandaLaDuracionDeSusNotasDeVoz() throws {
        let respuesta = DemoStore.shared.route(method: "GET", path: "chat/channels/201/messages", query: [:], body: nil)
        XCTAssertEqual(respuesta.status, 200)
        let objeto = try JSONSerialization.jsonObject(with: respuesta.data)
        let mapa = try XCTUnwrap(objeto as? [String: Any])
        let lista = try XCTUnwrap(mapa["messages"] as? [[String: Any]])
        let nota = try XCTUnwrap(lista.first { ($0["id"] as? Int) == 7005 }, "el demo trae la nota de voz 7005")
        XCTAssertEqual(ChatMessageRow(raw: nota).duracionMs, 9000)
        let textoPlano = try XCTUnwrap(lista.first { ($0["id"] as? Int) == 7001 }, "el demo trae el mensaje 7001")
        XCTAssertNil(ChatMessageRow(raw: textoPlano).duracionMs, "un mensaje de texto no trae duración")
    }

    func testLaSubidaDeUnaNotaEnElDemoDevuelveLaDuracionQueSeMando() throws {
        let frontera = "NexaraBoundaryPrueba"
        let audio = Data([0x00, 0x01, 0x02, 0x03])
        var cuerpo = Data()
        func texto(_ valor: String) { cuerpo.append(Data(valor.utf8)) }
        texto("--\(frontera)\r\nContent-Disposition: form-data; name=\"duracionMs\"\r\n\r\n7300\r\n")
        texto("--\(frontera)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"\(nombreConSegundos)\"\r\n")
        texto("Content-Type: audio/mp4\r\n\r\n")
        cuerpo.append(audio)
        texto("\r\n--\(frontera)--\r\n")

        let respuesta = DemoStore.shared.route(method: "POST", path: "chat/upload", query: [:], body: cuerpo)
        XCTAssertEqual(respuesta.status, 200)
        let objeto = try JSONSerialization.jsonObject(with: respuesta.data)
        let mapa = try XCTUnwrap(objeto as? [String: Any])
        XCTAssertEqual(mapa["name"] as? String, nombreConSegundos)
        XCTAssertEqual(ChatJSON.duracionMs(mapa["duracionMs"]), 7300)
    }
}
