import XCTest
@testable import NexaraApp

final class ChatMediosTests: XCTestCase {
    func testSeReconocenPorSuCarpeta() {
        XCTAssertTrue(ChatMedios.esVideo(url: "/uploads/chat/videos/1.mp4"))
        XCTAssertFalse(ChatMedios.esVideo(url: "/uploads/chat/1.mp4"))
        XCTAssertTrue(ChatMedios.esSticker(url: "/uploads/chat/stickers/1.webp"))
        XCTAssertFalse(ChatMedios.esSticker(url: "/uploads/chat/sticker.webp", nombre: "sticker.webp"))
        XCTAssertTrue(ChatMedios.esVideo(url: "data:video/mp4;base64,AA", nombre: "mensaje-de-video.mp4"))
    }

    func testEnLaListaSeLeenPorLoQueSon() {
        XCTAssertEqual(ChatV2Rules.vistaPrevia("Archivo: sticker.webp"), .texto("Sticker"))
        XCTAssertEqual(ChatV2Rules.vistaPrevia("Ana: Archivo: mensaje-de-video.webm"), .texto("Ana: Mensaje de video"))
        XCTAssertNil(ChatMedios.etiqueta("plano.webp"))
    }

    func testLoGrabadoSigueAhiAunqueSeCierreLaApp() throws {
        let raiz = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: raiz, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: raiz) }
        let temporal = raiz.appendingPathComponent("mensaje-1.mp4")
        try Data("video".utf8).write(to: temporal)
        let antes = ChatGrabacionesGuardadas(usuarioId: 7, raiz: raiz)
        // Ya subió y se cerró la app: al volver se manda con la misma dirección.
        let subida = ChatPendiente.Subida(url: "/uploads/chat/videos/1.mp4", nombre: "mensaje-de-video.mp4", duracionMs: 6_000)
        antes.guardar([ChatPendiente(
            id: UUID(), channelId: 3, parentId: 50, tipo: .video, texto: "", archivo: antes.mudar(temporal),
            nombreArchivo: "mensaje-de-video.mp4", duracionMs: 6_000, estado: .enviando, creadoEn: Date(), subida: subida
        )])
        XCTAssertFalse(FileManager.default.fileExists(atPath: temporal.path))
        let vuelta = try XCTUnwrap(ChatGrabacionesGuardadas(usuarioId: 7, raiz: raiz).leer().first)
        XCTAssertEqual(vuelta.subida, subida)
        XCTAssertEqual(vuelta.parentId, 50)
        XCTAssertEqual(vuelta.estado, .fallo("La app se cerró antes de mandarlo."))
        // Otra persona en el mismo teléfono no la ve.
        XCTAssertTrue(ChatGrabacionesGuardadas(usuarioId: 8, raiz: raiz).leer().isEmpty)
        antes.guardar([])
        XCTAssertTrue(antes.leer().isEmpty)
    }

    func testElRecorteNuncaSaleDeLaFoto() {
        // Foto de 1000 x 500 en un cuadro de 250: sin mover, el centro.
        XCTAssertEqual(ChatMedios.recorte(ancho: 1000, alto: 500, zoom: 1, x: 0, y: 0, cuadro: 250), CGRect(x: 250, y: 0, width: 500, height: 500))
        let tope = ChatMedios.limitar(9_999, ladoFoto: 500, zoom: 1, cuadro: 250)
        XCTAssertEqual(tope, 125)
        XCTAssertEqual(ChatMedios.recorte(ancho: 1000, alto: 500, zoom: 1, x: tope, y: 0, cuadro: 250).minX, 0)
        XCTAssertEqual(ChatMedios.recorte(ancho: 1000, alto: 500, zoom: 2, x: 0, y: 0, cuadro: 250), CGRect(x: 375, y: 125, width: 250, height: 250))
    }

    func testElStickerSaleDe512YConSusTransparencias() throws {
        let formato = UIGraphicsImageRendererFormat()
        formato.scale = 1
        let foto = UIGraphicsImageRenderer(size: CGSize(width: 600, height: 300), format: formato).image { lienzo in
            UIColor.red.setFill()
            lienzo.fill(CGRect(x: 0, y: 0, width: 600, height: 300))
        }
        var recorte = ChatRecorte()
        recorte.cuadro = 280
        let png = try XCTUnwrap(recorte.png(de: foto))
        let sticker = try XCTUnwrap(UIImage(data: png)?.cgImage)
        XCTAssertEqual(sticker.width, 512)
        XCTAssertEqual(sticker.height, 512)
    }

    /// La sesión va con lo de nuestro servidor y con nada más (gemela de `ProtectedAssetsTest` de Android).
    func testLaSesionSoloViajaANuestroServidor() throws {
        func lleva(_ url: String, _ origen: String = "https://api.ejemplo.test") throws -> Bool {
            AuthenticatedAssetLoader.isOwnOrigin(try XCTUnwrap(URL(string: url)), origin: origen)
        }
        XCTAssertTrue(try lleva("https://api.ejemplo.test/uploads/chat/a.jpg"))
        XCTAssertTrue(try lleva("https://API.ejemplo.test:443/uploads/chat/a.jpg"))
        XCTAssertTrue(try lleva("http://localhost:3001/uploads/a.jpg", "http://localhost:3001"))
        for fuera in ["https://otro.test/a.jpg", "https://api.ejemplo.test.otro.test/a.jpg", "https://api.ejemplo.test@otro.test/a.jpg",
                      "http://api.ejemplo.test/a.jpg", "https://api.ejemplo.test:8443/a.jpg"] {
            XCTAssertFalse(try lleva(fuera), fuera)
        }
        XCTAssertFalse(try lleva("https://otro.test/a.jpg", ""))
    }

    func testGuardarEnMisStickersSoloEnUnSticker() {
        func acciones(_ sticker: Bool) -> [ChatMenuRules.Accion] {
            ChatMenuRules.acciones(
                esPropio: true, esNota: true, esRaiz: true, fijado: false, respuestas: 0, tieneTextoCopiable: false,
                puedeCrearActividad: false, puedeEliminar: false, tieneReacciones: false, puedeReenviar: true, esSticker: sticker
            )
        }
        XCTAssertTrue(acciones(true).contains(.guardarSticker))
        XCTAssertFalse(acciones(false).contains(.guardarSticker))
        XCTAssertFalse(acciones(true).contains(.editar))
    }
}
