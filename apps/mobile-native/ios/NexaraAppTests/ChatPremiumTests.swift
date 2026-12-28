import XCTest
@testable import NexaraApp

// MARK: - Chat premium (maqueta aprobada 19-12-2026)
//
// Las reglas puras de la franja «Fijado · 1 de N», el glifo por canal, Reenviar, Compartir ubicación, los filtros de la
// búsqueda (en el cliente) y el menú del mensaje. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.

final class ChatPremiumTests: XCTestCase {

    // MARK: Ayudas

    private func mensaje(
        id: Int = 10,
        canal: Int = 1,
        autor: Int = 2,
        nombre: String = "Fernanda",
        cuerpo: String = "Hola equipo",
        adjuntoUrl: String = "",
        adjuntoNombre: String = "",
        duracionMs: Int? = nil,
        fijado: String = "",
        respuestas: Int = 0
    ) -> ChatMessageRow {
        var raw: [String: Any] = [
            "id": id, "channelId": canal, "authorId": autor, "authorName": nombre, "body": cuerpo,
            "createdAt": "2026-12-20T10:00:00Z", "replyCount": respuestas,
        ]
        if !adjuntoUrl.isEmpty { raw["attachmentUrl"] = adjuntoUrl }
        if !adjuntoNombre.isEmpty { raw["attachmentName"] = adjuntoNombre }
        if let duracionMs { raw["duracionMs"] = duracionMs }
        if !fijado.isEmpty { raw["pinnedAt"] = fijado }
        return ChatMessageRow(raw: raw)
    }

    private func canal(
        id: Int = 1,
        nombre: String = "operaciones",
        tipo: String = "PUBLIC",
        slug: String = "",
        icono: String = "",
        soloLectura: Bool = false,
        supervisado: Bool = false
    ) -> ChatChannelRow {
        ChatChannelRow(raw: [
            "id": id, "name": nombre, "kind": tipo, "slug": slug, "icono": icono,
            "readOnly": soloLectura, "supervised": supervisado,
        ])
    }

    private func hit(
        id: Int,
        cuerpo: String = "texto",
        adjunto: String = "",
        autor: String = "Javier"
    ) -> ChatSearchHit {
        ChatSearchHit(raw: [
            "id": id, "body": cuerpo, "attachmentName": adjunto, "createdAt": "2026-12-20T10:00:00Z",
            "author": ["nombre": autor], "channel": ["id": 1, "name": "operaciones", "kind": "PUBLIC"],
        ])
    }

    // MARK: Franja «Fijado · 1 de N»

    func testElFijadoMasNuevoSeVePrimero() {
        let viejo = mensaje(id: 1, fijado: "2026-12-18T10:00:00Z")
        let nuevo = mensaje(id: 2, fijado: "2026-12-19T10:00:00Z")
        let sinFecha = mensaje(id: 3)
        let orden = ChatFijadoRules.ordenar([viejo, sinFecha, nuevo]).map { $0.id }
        XCTAssertEqual(orden, [2, 1, 3])
    }

    func testEmpateDeFechaPorIdMayor() {
        let a = mensaje(id: 4, fijado: "2026-12-19T10:00:00Z")
        let b = mensaje(id: 9, fijado: "2026-12-19T10:00:00Z")
        XCTAssertEqual(ChatFijadoRules.ordenar([a, b]).map { $0.id }, [9, 4])
    }

    func testElIndiceDeLaFranjaSeMantieneDentroDeLaLista() {
        XCTAssertEqual(ChatFijadoRules.indiceValido(0, total: 0), 0)
        XCTAssertEqual(ChatFijadoRules.indiceValido(5, total: 2), 1)
        XCTAssertEqual(ChatFijadoRules.indiceValido(-3, total: 2), 0)
        XCTAssertEqual(ChatFijadoRules.indiceValido(1, total: 2), 1)
    }

    func testElSiguienteDaLaVueltaAlTerminar() {
        XCTAssertEqual(ChatFijadoRules.siguiente(0, total: 3), 1)
        XCTAssertEqual(ChatFijadoRules.siguiente(2, total: 3), 0)
        XCTAssertEqual(ChatFijadoRules.siguiente(0, total: 1), 0)
        XCTAssertEqual(ChatFijadoRules.siguiente(0, total: 0), 0)
    }

    func testElContadorSoloSaleConMasDeUnFijado() {
        XCTAssertEqual(ChatFijadoRules.contador(indice: 0, total: 2), "1 de 2")
        XCTAssertEqual(ChatFijadoRules.contador(indice: 1, total: 2), "2 de 2")
        XCTAssertEqual(ChatFijadoRules.contador(indice: 0, total: 1), "")
        XCTAssertEqual(ChatFijadoRules.contador(indice: 9, total: 3), "3 de 3")
    }

    func testElResumenDelFijadoEsUnaLineaLegible() {
        XCTAssertEqual(ChatFijadoRules.resumen(mensaje(cuerpo: "Junta   a las\n10")), "Junta a las 10")
        XCTAssertEqual(ChatFijadoRules.resumen(mensaje(cuerpo: "[@Ana](user:3) revisa el plano")), "@Ana revisa el plano")
        XCTAssertEqual(
            ChatFijadoRules.resumen(mensaje(cuerpo: "Archivo: plano.pdf", adjuntoUrl: "/uploads/chat/p.pdf", adjuntoNombre: "plano.pdf")),
            "Archivo adjunto"
        )
        XCTAssertEqual(
            ChatFijadoRules.resumen(mensaje(
                cuerpo: "Archivo: nota-de-voz-1-12s.m4a", adjuntoUrl: "/uploads/chat/n.m4a", adjuntoNombre: "nota-de-voz-1-12s.m4a"
            )),
            "Nota de voz"
        )
        XCTAssertEqual(ChatFijadoRules.resumen(mensaje(cuerpo: "")), "Mensaje")
    }

    func testElResumenSeCortaYNoPasaDelMaximo() {
        let largo = String(repeating: "a", count: 200)
        let resumen = ChatFijadoRules.resumen(mensaje(cuerpo: largo))
        XCTAssertEqual(resumen.count, 90)
        XCTAssertTrue(resumen.hasSuffix("…"))
        XCTAssertEqual(ChatFijadoRules.resumen(mensaje(cuerpo: largo), maximo: 40).count, 40)
    }

    func testElResumenDeUnaUbicacionYDeUnReenvioNoMuestranLaLiga() {
        let ubicacion = mensaje(cuerpo: ChatUbicacion.cuerpo(ChatUbicacion.Punto(latitud: 19.04321, longitud: -98.20619)))
        XCTAssertEqual(ChatFijadoRules.resumen(ubicacion), "Ubicación compartida")
        let reenviado = mensaje(cuerpo: "↪ Reenviado de Ana · #ops\nLlevar casco")
        XCTAssertEqual(ChatFijadoRules.resumen(reenviado), "Llevar casco")
    }

    func testLaEtiquetaDeVoiceOverDiceCuantosFijadosHay() {
        XCTAssertEqual(
            ChatFijadoRules.etiquetaAccesible(indice: 0, total: 2, resumen: "Junta"),
            "Mensaje fijado 1 de 2. Junta"
        )
        XCTAssertEqual(ChatFijadoRules.etiquetaAccesible(indice: 0, total: 1, resumen: "Junta"), "Mensaje fijado. Junta")
    }

    // MARK: Glifo por canal

    func testElGlifoPorTipoDeCanal() {
        XCTAssertEqual(ChatGlifoRules.tipo(kind: "PRIVATE", slug: "", nombre: "dirección"), .candado)
        XCTAssertEqual(ChatGlifoRules.tipo(kind: "PRIVATE", slug: "", nombre: "operaciones"), .herramienta)
        XCTAssertEqual(ChatGlifoRules.tipo(kind: "PUBLIC", slug: "anuncios", nombre: "x"), .megafono)
        XCTAssertEqual(ChatGlifoRules.tipo(kind: "PUBLIC", slug: "", nombre: "Anuncios generales"), .megafono)
        XCTAssertEqual(ChatGlifoRules.tipo(kind: "PUBLIC", slug: "general", nombre: "general"), .general)
        XCTAssertEqual(ChatGlifoRules.tipo(kind: "PUBLIC", slug: "", nombre: "#General"), .general)
        XCTAssertEqual(ChatGlifoRules.tipo(kind: "PUBLIC", slug: "", nombre: "operaciones"), .herramienta)
        XCTAssertEqual(ChatGlifoRules.tipo(kind: "PUBLIC", slug: "", nombre: "Instalación Sur"), .herramienta)
        XCTAssertEqual(ChatGlifoRules.tipo(kind: "PUBLIC", slug: "", nombre: "Ventas"), .iniciales)
        XCTAssertEqual(ChatGlifoRules.tipo(kind: "DIRECT", slug: "", nombre: "Operaciones"), .iniciales)
    }

    func testLosGlifosTienenDibujoYTinteSalvoLasIniciales() {
        for tipo in [ChatGlifoRules.Tipo.herramienta, .general, .candado, .megafono] {
            XCTAssertTrue(NxIconoColor.tiene(ChatGlifoRules.dibujo(tipo)), "El dibujo debe existir en NxIconoColor")
            XCTAssertNotNil(ChatGlifoRules.tinte(tipo))
        }
        XCTAssertNil(ChatGlifoRules.dibujo(.iniciales))
        XCTAssertNil(ChatGlifoRules.tinte(.iniciales))
        XCTAssertEqual(ChatGlifoRules.dibujo(.megafono), "reuniones")
        XCTAssertEqual(ChatGlifoRules.dibujo(.candado), "aprobaciones")
    }

    func testElCuadroDelCanalSigueElOrdenFotoIconoGlifoIniciales() {
        let conIcono = canal(nombre: "operaciones", icono: "🛠️")
        XCTAssertEqual(ChatGlifoRules.contenido(canal: conIcono, hayFoto: true), .foto)
        XCTAssertEqual(ChatGlifoRules.contenido(canal: conIcono, hayFoto: false), .iconoApi)
        XCTAssertEqual(ChatGlifoRules.contenido(canal: canal(nombre: "operaciones"), hayFoto: false), .glifo(.herramienta))
        XCTAssertEqual(ChatGlifoRules.contenido(canal: canal(nombre: "Ventas"), hayFoto: false), .iniciales)
        XCTAssertEqual(ChatGlifoRules.contenido(canal: canal(nombre: "Dirección", tipo: "PRIVATE"), hayFoto: false), .glifo(.candado))
    }

    // MARK: Reenviar

    func testElEncabezadoDelReenvio() {
        XCTAssertEqual(
            ChatReenvio.encabezado(autor: "Fernanda", canal: "#operaciones"),
            "↪ Reenviado de Fernanda · #operaciones"
        )
        // Sin corchetes ni saltos de línea: no se confunde con el marcado de menciones.
        XCTAssertEqual(ChatReenvio.encabezado(autor: "Ana [x]\n(y)", canal: ""), "↪ Reenviado de Ana x y · otro chat")
    }

    func testDeDondeVieneLoReenviado() {
        XCTAssertEqual(ChatReenvio.etiquetaCanal(canal(nombre: "operaciones")), "#operaciones")
        XCTAssertEqual(ChatReenvio.etiquetaCanal(canal(nombre: "#operaciones")), "#operaciones")
        XCTAssertEqual(ChatReenvio.etiquetaCanal(canal(nombre: "Dirección", tipo: "PRIVATE")), "Dirección")
        XCTAssertEqual(ChatReenvio.etiquetaCanal(canal(nombre: "Ana", tipo: "DIRECT")), "chat directo")
        XCTAssertEqual(ChatReenvio.etiquetaCanal(nil), "otro chat")
    }

    func testReenviarUnTextoLlevaLaCita() {
        let plan = ChatReenvio.plan(para: mensaje(cuerpo: "Hola equipo"), canal: canal(nombre: "operaciones"))
        XCTAssertEqual(plan.cuerpo, "↪ Reenviado de Fernanda · #operaciones\nHola equipo")
        XCTAssertNil(plan.adjuntoUrl)
        XCTAssertNil(plan.adjuntoNombre)
        XCTAssertNil(plan.duracionMs)
        XCTAssertFalse(plan.adjuntoComoTexto)
    }

    func testReenviarUnAdjuntoYaSubidoLoReusa() {
        let pdf = mensaje(
            cuerpo: "Archivo: plano.pdf", adjuntoUrl: "/uploads/chat/p.pdf", adjuntoNombre: "plano.pdf"
        )
        let plan = ChatReenvio.plan(para: pdf, canal: canal(nombre: "operaciones"))
        XCTAssertEqual(plan.adjuntoUrl, "/uploads/chat/p.pdf")
        XCTAssertEqual(plan.adjuntoNombre, "plano.pdf")
        XCTAssertNil(plan.duracionMs)
        // «Archivo: plano.pdf» es el texto automático del adjunto: no se repite en el cuerpo.
        XCTAssertEqual(plan.cuerpo, "↪ Reenviado de Fernanda · #operaciones")
    }

    func testReenviarUnaNotaDeVozConservaSuDuracion() {
        let nota = mensaje(
            cuerpo: "Archivo: nota-de-voz-1-12s.m4a", adjuntoUrl: "/uploads/chat/n.m4a",
            adjuntoNombre: "nota-de-voz-1-12s.m4a", duracionMs: 12_000
        )
        let plan = ChatReenvio.plan(para: nota, canal: canal())
        XCTAssertEqual(plan.duracionMs, 12_000)
        XCTAssertEqual(plan.adjuntoUrl, "/uploads/chat/n.m4a")
        let foto = mensaje(cuerpo: "Archivo: a.jpg", adjuntoUrl: "/uploads/chat/a.jpg", adjuntoNombre: "a.jpg", duracionMs: 5_000)
        XCTAssertNil(ChatReenvio.plan(para: foto, canal: canal()).duracionMs)
    }

    func testUnArchivoSinLigaViajaComoTexto() {
        let sinLiga = mensaje(cuerpo: "Revisa", adjuntoNombre: "plano.pdf")
        let plan = ChatReenvio.plan(para: sinLiga, canal: canal())
        XCTAssertTrue(plan.adjuntoComoTexto)
        XCTAssertNil(plan.adjuntoUrl)
        XCTAssertTrue(plan.cuerpo.hasSuffix("Revisa\nArchivo: plano.pdf"))
    }

    func testReenviarNoVuelveAMencionarANadie() {
        let texto = ChatReenvio.sinMenciones("[@Ana](user:3) revisa [AN-0142 · Cámaras](/erp/actividades/142)")
        XCTAssertEqual(texto, "@Ana revisa [AN-0142 · Cámaras](/erp/actividades/142)")
    }

    func testUnReenvioNoSeAnidaYConservaSuOrigen() {
        let original = mensaje(nombre: "Luis", cuerpo: "↪ Reenviado de Fernanda · #operaciones\nHola equipo")
        let plan = ChatReenvio.plan(para: original, canal: canal(nombre: "general", slug: "general"))
        XCTAssertEqual(plan.cuerpo, "↪ Reenviado de Fernanda · #operaciones\nHola equipo")
    }

    func testLeerElEncabezadoDeUnReenvio() {
        guard let leido = ChatReenvio.leer("↪ Reenviado de Fernanda · #operaciones\nHola · equipo") else {
            return XCTFail("debía leerse")
        }
        XCTAssertEqual(leido.encabezado, ChatReenvio.Encabezado(autor: "Fernanda", canal: "#operaciones"))
        XCTAssertEqual(leido.resto, "Hola · equipo")
        XCTAssertNil(ChatReenvio.leer("Hola equipo"))
        XCTAssertEqual(ChatReenvio.sinEncabezado("↪ Reenviado de Ana · chat directo\nOk"), "Ok")
        XCTAssertEqual(ChatReenvio.sinEncabezado("Texto normal"), "Texto normal")
        // Un reenvío de solo adjunto no trae texto debajo.
        XCTAssertEqual(ChatReenvio.leer("↪ Reenviado de Ana · #ops")?.resto, "")
    }

    func testElAutorDeUnReenvioSaleDeQuienEscribio() {
        XCTAssertEqual(ChatReenvio.autor(mensaje(nombre: "Fernanda")), "Fernanda")
        XCTAssertEqual(ChatReenvio.autor(mensaje(nombre: "")), "Usuario")
        let asistente = ChatMessageRow(raw: ["id": 1, "channelId": 1, "authorId": -1, "body": "Hola", "asistente": true])
        XCTAssertEqual(ChatReenvio.autor(asistente), "Nexi")
        let portal = ChatMessageRow(raw: ["id": 2, "channelId": 1, "authorId": 3, "authorName": "Encargado", "body": "Hola", "portalAutor": "Laura"])
        XCTAssertEqual(ChatReenvio.autor(portal), "Laura")
    }

    func testQuePuedeReenviarse() {
        XCTAssertTrue(ChatReenvio.puedeReenviar(mensaje(cuerpo: "Hola")))
        XCTAssertTrue(ChatReenvio.puedeReenviar(mensaje(cuerpo: "", adjuntoUrl: "/uploads/chat/a.jpg", adjuntoNombre: "a.jpg")))
        XCTAssertFalse(ChatReenvio.puedeReenviar(mensaje(cuerpo: "")))
        XCTAssertFalse(ChatReenvio.puedeReenviar(mensaje(id: 0, cuerpo: "Hola")))
    }

    func testElReenvioNoPasaDeLoQueGuardaElApi() {
        let enorme = String(repeating: "x", count: 9_000)
        let plan = ChatReenvio.plan(para: mensaje(cuerpo: enorme), canal: canal())
        XCTAssertEqual(plan.cuerpo.count, ChatReenvio.maximo)
        XCTAssertTrue(plan.cuerpo.hasSuffix("…"))
    }

    func testLosDestinosDelReenvio() {
        let lista = [
            canal(id: 1, nombre: "operaciones"),
            canal(id: 2, nombre: "Anuncios", soloLectura: true),
            canal(id: 3, nombre: "Supervisión", supervisado: true),
            canal(id: 4, nombre: "Dirección", tipo: "PRIVATE"),
            canal(id: 5, nombre: "Manual", tipo: "DOCUMENT"),
            canal(id: 6, nombre: "Ana Pérez", tipo: "DIRECT"),
        ]
        XCTAssertEqual(ChatReenvio.destinos(lista, busqueda: "").map { $0.id }, [1, 4, 6])
        XCTAssertEqual(ChatReenvio.destinos(lista, busqueda: "perez").map { $0.id }, [6])
        XCTAssertEqual(ChatReenvio.destinos(lista, busqueda: "  DIRECCION ").map { $0.id }, [4])
        XCTAssertTrue(ChatReenvio.destinos(lista, busqueda: "zzz").isEmpty)
    }

    func testLaConfirmacionDelReenvio() {
        XCTAssertEqual(ChatReenvio.confirmacion(canal(nombre: "operaciones")), "Reenviado a #operaciones")
        XCTAssertEqual(ChatReenvio.confirmacion(canal(nombre: "Ana", tipo: "DIRECT")), "Reenviado a chat directo")
    }

    // MARK: Compartir ubicación

    private let puebla = ChatUbicacion.Punto(latitud: 19.04321, longitud: -98.20619)

    func testElMensajeDeUbicacionLlevaElEnlaceDeMaps() {
        XCTAssertEqual(ChatUbicacion.enlace(puebla), "https://maps.google.com/?q=19.043210,-98.206190")
        // El mismo cuerpo que manda Android: «📍 Mi ubicación: <liga>».
        XCTAssertEqual(ChatUbicacion.cuerpo(puebla), "📍 Mi ubicación: https://maps.google.com/?q=19.043210,-98.206190")
        XCTAssertEqual(ChatUbicacion.coordenadasLegibles(puebla), "19.04321, -98.20619")
        XCTAssertTrue(ChatUbicacion.enlaceApple(puebla).hasPrefix("https://maps.apple.com/?ll=19.043210,-98.206190"))
    }

    func testLasCoordenadasSiempreLlevanPuntoDecimal() {
        // Aunque el teléfono esté en un idioma que escribe coma, el enlace usa punto.
        XCTAssertFalse(ChatUbicacion.coordenadas(puebla).contains(".,"))
        XCTAssertEqual(ChatUbicacion.coordenadas(ChatUbicacion.Punto(latitud: -0.5, longitud: 120)), "-0.500000,120.000000")
    }

    func testLeerLaUbicacionDeUnMensaje() {
        XCTAssertEqual(ChatUbicacion.leer(ChatUbicacion.cuerpo(puebla)), puebla)
        // Lo que escribe Android u otra persona: variantes de Google Maps, Apple Mapas y geo:.
        XCTAssertEqual(
            ChatUbicacion.leer("Aquí: https://www.google.com/maps?q=19.04321,-98.20619"),
            puebla
        )
        XCTAssertEqual(
            ChatUbicacion.leer("https://www.google.com/maps/search/?api=1&query=19.04321%2C-98.20619"),
            puebla
        )
        XCTAssertEqual(ChatUbicacion.leer("https://maps.apple.com/?ll=19.04321,-98.20619&q=Ubicaci%C3%B3n"), puebla)
        XCTAssertEqual(ChatUbicacion.leer("geo:19.04321,-98.20619?z=17"), puebla)
        XCTAssertEqual(ChatUbicacion.leer("Mira https://maps.google.com/?q=19.04321,-98.20619."), puebla)
        // Lo que manda Android.
        XCTAssertEqual(
            ChatUbicacion.leer("📍 Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200"),
            ChatUbicacion.Punto(latitud: 19.0436, longitud: -98.1982)
        )
    }

    func testLoQueNoEsUnaUbicacionNoSeLee() {
        XCTAssertNil(ChatUbicacion.leer("Hola equipo"))
        XCTAssertNil(ChatUbicacion.leer("https://example.com/?q=19.04321,-98.20619"))
        XCTAssertNil(ChatUbicacion.leer("https://maps.google.com/?q=Puebla"))
        XCTAssertNil(ChatUbicacion.leer("https://maps.google.com/?q=91.5,10"))
        XCTAssertNil(ChatUbicacion.leer("https://maps.google.com/?q=10,181"))
        XCTAssertFalse(ChatUbicacion.esValida(latitud: .nan, longitud: 0))
        XCTAssertTrue(ChatUbicacion.esValida(latitud: -90, longitud: 180))
    }

    func testElTextoQueAcompanaALaTarjeta() {
        XCTAssertEqual(ChatUbicacion.sinEnlace(ChatUbicacion.cuerpo(puebla)), "📍 Mi ubicación:")
        XCTAssertEqual(ChatUbicacion.textoAparte(ChatUbicacion.cuerpo(puebla)), "")
        // El rótulo y el título solos no se repiten junto a la tarjeta; lo que escribió la persona sí.
        XCTAssertEqual(ChatUbicacion.textoAparte("Ubicación compartida\nhttps://maps.google.com/?q=19.04321,-98.20619"), "")
        XCTAssertEqual(
            ChatUbicacion.textoAparte("📍 Mi ubicación: https://maps.google.com/?q=19.04321,-98.20619\nLlego en 10 minutos"),
            "Llego en 10 minutos"
        )
        XCTAssertEqual(
            ChatUbicacion.textoAparte("Estoy aquí https://maps.google.com/?q=19.04321,-98.20619 llega por la derecha"),
            "Estoy aquí  llega por la derecha"
        )
        XCTAssertEqual(ChatUbicacion.sinEnlace("sin enlace"), "sin enlace")
        // Otro enlace cualquiera no se toca.
        XCTAssertEqual(ChatUbicacion.sinEnlace("https://example.com/a"), "https://example.com/a")
    }

    func testLaListaDiceUbicacionCompartidaSinLaLigaLarga() {
        XCTAssertEqual(
            ChatV2Rules.vistaPrevia(ChatUbicacion.cuerpo(puebla)),
            .texto("Ubicación compartida")
        )
        XCTAssertEqual(
            ChatV2Rules.vistaPrevia("Mariana: " + ChatUbicacion.cuerpo(puebla)),
            .texto("Mariana: Ubicación compartida")
        )
        XCTAssertEqual(ChatV2Rules.vistaPrevia("↪ Reenviado de Ana · #ops\nHola"), .texto("↪ Hola"))
        XCTAssertEqual(
            ChatV2Rules.vistaPrevia("↪ Reenviado de Ana · #ops\n" + ChatUbicacion.cuerpo(puebla)),
            .texto("↪ Ubicación compartida")
        )
        XCTAssertEqual(ChatV2Rules.vistaPrevia("Hola"), .texto("Hola"))
    }

    func testSinPermisoOSinUbicacionHayUnAvisoClaro() {
        XCTAssertNil(ChatUbicacion.aviso(falla: nil))
        XCTAssertNil(ChatUbicacion.aviso(falla: ""))
        XCTAssertTrue(ChatUbicacion.aviso(falla: UbicacionFalla.permisoNegado)?.contains("Ajustes") == true)
        XCTAssertTrue(ChatUbicacion.aviso(falla: UbicacionFalla.ubicacionApagada)?.contains("apagada") == true)
        XCTAssertTrue(ChatUbicacion.aviso(falla: UbicacionFalla.sinSenal)?.contains("señal") == true)
        XCTAssertNotNil(ChatUbicacion.aviso(falla: UbicacionFalla.errorDeLectura))
    }

    func testDelProveedorDeUbicacionAlPunto() {
        XCTAssertNil(ChatUbicacion.punto(de: nil))
        XCTAssertEqual(ChatUbicacion.punto(de: DeviceCoords(latitude: 19.04321, longitude: -98.20619)), puebla)
        XCTAssertNil(ChatUbicacion.punto(de: DeviceCoords(latitude: 200, longitude: 0)))
    }

    func testLaAlertaDeUbicacionPreguntaAntesDeEnviar() {
        let confirmar = ChatUbicacionAlerta.confirmar(puebla)
        XCTAssertEqual(confirmar.titulo, "¿Compartir tu ubicación?")
        XCTAssertTrue(confirmar.mensaje(canal: "#operaciones").contains("#operaciones"))
        XCTAssertTrue(confirmar.mensaje(canal: "").contains("este chat"))
        XCTAssertTrue(confirmar.mensaje(canal: "x").contains("19.04321, -98.20619"))
        XCTAssertEqual(ChatUbicacionAlerta.aviso("Sin permiso").mensaje(canal: "x"), "Sin permiso")
    }

    func testElMosaicoDeUbicacionSeOfreceMenosEnElHilo() {
        let conCamara = ChatV2Rules.mosaicos(camaraDisponible: true)
        XCTAssertEqual(conCamara.map { $0.rawValue }, ["camara", "fotos", "archivo", "ubicacion", "video", "stickers", "cotizacion", "actividad", "evidencia", "otrasLigas"])
        XCTAssertFalse(ChatV2Rules.mosaicos(camaraDisponible: false).contains(.camara))
        XCTAssertFalse(ChatV2Rules.mosaicos(camaraDisponible: true, conUbicacion: false).contains(.ubicacion))
        XCTAssertEqual(ChatV2Rules.Mosaico.ubicacion.titulo, "Ubicación")
        XCTAssertFalse(ChatV2Rules.Mosaico.ubicacion.esLiga)
        XCTAssertTrue(ChatV2Rules.Mosaico.cotizacion.esLiga)
        XCTAssertTrue(ChatV2Rules.Mosaico.evidencia.esLiga)
    }

    // MARK: Búsqueda con filtros (en el cliente)

    private var resultados: [ChatSearchHit] {
        [
            hit(id: 1, cuerpo: "Junta a las 10", autor: "Javier"),
            hit(id: 2, cuerpo: "Archivo: plano.pdf", adjunto: "plano.pdf", autor: "Ana"),
            hit(id: 3, cuerpo: "Archivo: obra.jpg", adjunto: "obra.JPG", autor: "Javier"),
            hit(id: 4, cuerpo: "Archivo: nota-de-voz-1-12s.m4a", adjunto: "nota-de-voz-1-12s.m4a", autor: "ana"),
            hit(id: 5, cuerpo: "[@Javier](user:7) revisa esto", autor: "Luis"),
        ]
    }

    func testCadaFiltroSeQuedaConSuTipo() {
        func ids(_ filtro: ChatBusquedaFiltro) -> [Int64] {
            ChatBusquedaFiltro.filtrar(resultados, filtro: filtro, autor: nil).map { $0.id }
        }
        XCTAssertEqual(ids(.todo), [1, 2, 3, 4, 5])
        XCTAssertEqual(ids(.mensajes), [1, 5])
        XCTAssertEqual(ids(.archivos), [2])
        XCTAssertEqual(ids(.fotos), [3])
        XCTAssertEqual(ids(.voz), [4])
        XCTAssertEqual(ids(.menciones), [5])
    }

    func testElFiltroDePersonaNoDistingueMayusculas() {
        let deAna = ChatBusquedaFiltro.filtrar(resultados, filtro: .todo, autor: "Ana").map { $0.id }
        XCTAssertEqual(deAna, [2, 4])
        let deJavierConFotos = ChatBusquedaFiltro.filtrar(resultados, filtro: .fotos, autor: "javier").map { $0.id }
        XCTAssertEqual(deJavierConFotos, [3])
        XCTAssertEqual(ChatBusquedaFiltro.filtrar(resultados, filtro: .voz, autor: "Javier").count, 0)
        // Autor vacío = sin filtro de persona.
        XCTAssertEqual(ChatBusquedaFiltro.filtrar(resultados, filtro: .todo, autor: "  ").count, 5)
    }

    func testLasCifrasDeCadaFiltro() {
        XCTAssertEqual(ChatBusquedaFiltro.conteo(resultados, filtro: .mensajes, autor: nil), 2)
        XCTAssertEqual(ChatBusquedaFiltro.conteo(resultados, filtro: .archivos, autor: "Luis"), 0)
    }

    func testQuienEscribioSinRepetirYEnOrden() {
        XCTAssertEqual(ChatBusquedaFiltro.autores(resultados), ["Ana", "Javier", "Luis"])
        XCTAssertEqual(ChatBusquedaFiltro.autores([]), [])
    }

    func testElTitularDeLosResultados() {
        XCTAssertEqual(ChatBusquedaFiltro.titular(total: 3, canal: "#operaciones"), "3 resultados en #operaciones")
        XCTAssertEqual(ChatBusquedaFiltro.titular(total: 1, canal: nil), "1 resultado")
        XCTAssertEqual(ChatBusquedaFiltro.titular(total: 0, canal: ""), "Sin resultados")
    }

    func testElAvisoDelTopeDeLaBusquedaSoloSaleFiltrando() {
        XCTAssertNil(ChatBusquedaFiltro.avisoDeLimite(total: 30, filtro: .todo, autor: nil))
        XCTAssertNil(ChatBusquedaFiltro.avisoDeLimite(total: 12, filtro: .fotos, autor: nil))
        XCTAssertNotNil(ChatBusquedaFiltro.avisoDeLimite(total: 30, filtro: .fotos, autor: nil))
        XCTAssertNotNil(ChatBusquedaFiltro.avisoDeLimite(total: 30, filtro: .todo, autor: "Ana"))
    }

    func testLasPildorasDeLaBusqueda() {
        XCTAssertEqual(ChatBusquedaFiltro.allCases.map { $0.etiqueta }, ["Todo", "Mensajes", "Archivos", "Fotos", "Voz", "@"])
        XCTAssertEqual(ChatBusquedaFiltro.menciones.etiquetaAccesible, "Menciones")
    }

    // MARK: Menú del mensaje

    func testLasSeisReaccionesDeLaMaqueta() {
        XCTAssertEqual(ChatMenuRules.reaccionesRapidas, ["👍", "❤️", "😂", "🔥", "🙌", "✅"])
        XCTAssertTrue(ChatMenuRules.reaccionesExtra.contains("🎉"))
        // Ninguna se repite entre la barra y «más».
        XCTAssertTrue(Set(ChatMenuRules.reaccionesRapidas).isDisjoint(with: Set(ChatMenuRules.reaccionesExtra)))
    }

    func testLasAccionesDeUnMensajeAjenoEnElOrdenDeLaMaqueta() {
        let acciones = ChatMenuRules.acciones(
            esPropio: false, esNota: false, esRaiz: true, fijado: false, respuestas: 3,
            tieneTextoCopiable: true, puedeCrearActividad: true, puedeEliminar: false,
            tieneReacciones: false, puedeReenviar: true
        )
        XCTAssertEqual(acciones, [.responder, .reenviar, .copiar, .fijar, .verHilo, .crearActividad, .info])
    }

    func testLasAccionesDeUnMensajePropioYFijado() {
        let acciones = ChatMenuRules.acciones(
            esPropio: true, esNota: false, esRaiz: true, fijado: true, respuestas: 0,
            tieneTextoCopiable: true, puedeCrearActividad: false, puedeEliminar: true,
            tieneReacciones: true, puedeReenviar: true
        )
        XCTAssertEqual(acciones, [.responder, .reenviar, .copiar, .desfijar, .info, .editar, .verReacciones, .eliminar])
        XCTAssertEqual(acciones.last, .eliminar)
    }

    func testUnaNotaDeVozNoSeEditaYUnaRespuestaNoSeFija() {
        let nota = ChatMenuRules.acciones(
            esPropio: true, esNota: true, esRaiz: false, fijado: false, respuestas: 2,
            tieneTextoCopiable: false, puedeCrearActividad: false, puedeEliminar: false,
            tieneReacciones: false, puedeReenviar: true
        )
        XCTAssertEqual(nota, [.responder, .reenviar, .info])
    }

    func testLasAccionesDeUnMensajeConcreto() {
        let ajeno = mensaje(id: 21, autor: 2, cuerpo: "Revisa el plano", respuestas: 2)
        let acciones = ChatMenuRules.acciones(
            para: ajeno, miId: 1, conActividad: true, conEliminar: false, conReenviar: true
        )
        XCTAssertTrue(acciones.contains(.reenviar))
        XCTAssertTrue(acciones.contains(.verHilo))
        XCTAssertTrue(acciones.contains(.crearActividad))
        XCTAssertFalse(acciones.contains(.editar))
        XCTAssertFalse(acciones.contains(.eliminar))
        // Si la pantalla no ofrece Reenviar (el hilo), no sale.
        let sinReenviar = ChatMenuRules.acciones(para: ajeno, miId: 1, conActividad: false, conEliminar: false, conReenviar: false)
        XCTAssertFalse(sinReenviar.contains(.reenviar))
        XCTAssertFalse(sinReenviar.contains(.crearActividad))
        let propio = mensaje(id: 22, autor: 1, cuerpo: "Mi mensaje")
        XCTAssertTrue(ChatMenuRules.acciones(para: propio, miId: 1, conActividad: false, conEliminar: false, conReenviar: true).contains(.editar))
    }

    func testLosTitulosDelMenu() {
        XCTAssertEqual(ChatMenuRules.titulo(.fijar), "Fijar en el chat")
        XCTAssertEqual(ChatMenuRules.titulo(.desfijar), "Desfijar")
        XCTAssertEqual(ChatMenuRules.titulo(.verHilo, respuestas: 3), "Ver hilo (3)")
        XCTAssertEqual(ChatMenuRules.titulo(.verHilo), "Ver hilo")
        XCTAssertEqual(ChatMenuRules.titulo(.reenviar), "Reenviar")
        XCTAssertEqual(ChatMenuRules.titulo(.crearActividad), "Crear actividad desde este mensaje")
        // Cada acción tiene su símbolo y un identificador distinto.
        let todas: [ChatMenuRules.Accion] = [
            .responder, .reenviar, .copiar, .fijar, .desfijar, .verHilo, .crearActividad, .pasarCarril, .info, .editar, .verReacciones, .eliminar,
        ]
        XCTAssertEqual(Set(todas.map { ChatMenuRules.identificador($0) }).count, todas.count)
        for accion in todas { XCTAssertFalse(ChatMenuRules.simbolo(accion).isEmpty) }
    }

    // MARK: Lista: Fijados y Recientes

    func testLaListaSeDivideEnFijadosYRecientesSinCambiarElOrden() {
        let lista = [canal(id: 1), canal(id: 2), canal(id: 3), canal(id: 4)]
        let grupos = ChatListaSecciones.dividir(lista, favoritos: [3, 1])
        XCTAssertEqual(grupos.fijados.map { $0.id }, [1, 3])
        XCTAssertEqual(grupos.recientes.map { $0.id }, [2, 4])
        let sinFijados = ChatListaSecciones.dividir(lista, favoritos: [])
        XCTAssertTrue(sinFijados.fijados.isEmpty)
        XCTAssertEqual(sinFijados.recientes.count, 4)
    }

    func testElConteoDeConversaciones() {
        XCTAssertEqual(ChatListaSecciones.conteo(0), "")
        XCTAssertEqual(ChatListaSecciones.conteo(1), "1 conversación")
        XCTAssertEqual(ChatListaSecciones.conteo(12), "12 conversaciones")
    }

    // MARK: Correcciones de la revisión (20-12-2026)

    func testLaVistaPreviaComoLaDejaElServidor() {
        // `chat.service.ts` (`preview`) quita los emojis (también «↪» y «📍») y junta los saltos de línea en un espacio.
        XCTAssertEqual(
            ChatV2Rules.vistaPrevia("Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200"),
            .texto("Ubicación compartida")
        )
        XCTAssertEqual(
            ChatV2Rules.vistaPrevia("Reenviado de Ana · #ops Hola"),
            .texto("↪ Reenviado de Ana · #ops Hola")
        )
        XCTAssertEqual(
            ChatV2Rules.vistaPrevia("Reenviado de Ana · #ops Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200"),
            .texto("↪ Reenviado de Ana · #ops Ubicación compartida")
        )
        // Lo que escribió la persona antes de la liga se conserva.
        XCTAssertEqual(
            ChatV2Rules.vistaPrevia("Mariana: Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200"),
            .texto("Mariana: Ubicación compartida")
        )
    }

    func testLosDestinosSinElChatActualNiSalasNiMesa() {
        let lista = [
            canal(id: 1, nombre: "operaciones"),
            canal(id: 2, nombre: "Sala Cliente", slug: "servicio-12"),
            canal(id: 3, nombre: "Prospectos", slug: ChatMesa.slug),
            canal(id: 4, nombre: "general", slug: "general"),
            canal(id: 5, nombre: "servicios", slug: "servicios-generales"),
        ]
        XCTAssertEqual(ChatReenvio.destinos(lista, busqueda: "").map { $0.id }, [1, 4, 5])
        XCTAssertEqual(ChatReenvio.destinos(lista, busqueda: "", excluirId: 1).map { $0.id }, [4, 5])
        XCTAssertEqual(ChatReenvio.destinos(lista, busqueda: "cliente").count, 0)
        XCTAssertEqual(ChatReenvio.destinos(lista, busqueda: "", excluirId: 99).count, 3)
    }

    func testElReenvioSeCortaPorUtf16SinPartirUnEmoji() {
        // 4,500 emojis = 9,000 unidades UTF-16: contados como caracteres «cabrían» y el API (JavaScript) los rechazaría.
        let emojis = String(repeating: "😀", count: 4_500)
        let plan = ChatReenvio.plan(para: mensaje(cuerpo: emojis), canal: canal())
        XCTAssertLessThanOrEqual(plan.cuerpo.utf16.count, ChatReenvio.maximo)
        XCTAssertTrue(plan.cuerpo.hasSuffix("…"))
        XCTAssertTrue(plan.cuerpo.dropLast().hasSuffix("😀"))
        // Justo en el límite no se toca; uno más y se corta.
        let justo = ChatReenvio.recortar(String(repeating: "😀", count: 3_950), utf16: 7_900)
        XCTAssertEqual(justo.utf16.count, 7_900)
        XCTAssertFalse(justo.hasSuffix("…"))
        let pasado = ChatReenvio.recortar(String(repeating: "😀", count: 3_951), utf16: 7_900)
        XCTAssertEqual(pasado.utf16.count, 7_899)
        XCTAssertTrue(pasado.hasSuffix("…"))
        // Un texto corto queda igual.
        XCTAssertEqual(ChatReenvio.recortar("Hola", utf16: 10), "Hola")
    }

    func testCopiarYCrearActividadNoLlevanElEncabezadoDelReenvio() {
        let reenviado = "↪ Reenviado de Ana · #ops\nLlevar casco"
        XCTAssertEqual(ChatAtajos.textoParaCopiar(cuerpo: reenviado), "Llevar casco")
        XCTAssertEqual(ChatV2Rules.textoParaActividad(cuerpo: reenviado), "Llevar casco")
        // Un reenvío de solo archivo no tiene texto que copiar.
        XCTAssertNil(ChatAtajos.textoParaCopiar(cuerpo: "↪ Reenviado de Ana · #ops", nombreAdjunto: "plano.pdf"))
        XCTAssertEqual(ChatV2Rules.textoParaActividad(cuerpo: "↪ Reenviado de Ana · #ops", nombreAdjunto: "plano.pdf"), "")
    }

    // MARK: Segunda revisión (20-12-2026)

    func testElMenuAbiertoBloqueaSoloLosToquesDeSuBurbuja() {
        XCTAssertTrue(ChatMenuGuarda.bloquea(mensajeId: 7, menuAbiertoId: 7))
        XCTAssertFalse(ChatMenuGuarda.bloquea(mensajeId: 7, menuAbiertoId: 8))
        XCTAssertFalse(ChatMenuGuarda.bloquea(mensajeId: 7, menuAbiertoId: nil))
        // Sin ventana de tiempo: sigue bloqueando mientras el menú esté abierto, aunque el dedo tarde en soltarse.
        for _ in 0..<3 { XCTAssertTrue(ChatMenuGuarda.bloquea(mensajeId: 7, menuAbiertoId: 7)) }
    }

    func testLaVistaPreviaDelServidorConElAutorDelante() {
        // En un canal el servidor deja «<Nombre>: » delante y sin «↪».
        XCTAssertEqual(
            ChatV2Rules.vistaPrevia("Ana: Reenviado de Ana · #ops Hola"),
            .texto("Ana: ↪ Reenviado de Ana · #ops Hola")
        )
        XCTAssertEqual(
            ChatV2Rules.vistaPrevia("Ana: Reenviado de Ana · #ops Mi ubicación: https://maps.google.com/?q=19.043600,-98.198200"),
            .texto("Ana: ↪ Reenviado de Ana · #ops Ubicación compartida")
        )
        XCTAssertEqual(
            ChatReenvio.vistaPreviaDelServidor("Reenviado de Ana · #ops Hola"),
            "↪ Reenviado de Ana · #ops Hola"
        )
        XCTAssertNil(ChatReenvio.vistaPreviaDelServidor("Hola equipo"))
        XCTAssertNil(ChatReenvio.vistaPreviaDelServidor("Ana: Hola"))
        // Un texto que solo empieza parecido («Reenviado de nuevo…») no es un reenvío: sin « · <canal>» no lleva «↪».
        XCTAssertNil(ChatReenvio.vistaPreviaDelServidor("Reenviado de nuevo el pedido"))
        XCTAssertNil(ChatReenvio.vistaPreviaDelServidor("Juan: Reenviado de nuevo el pedido"))
        XCTAssertEqual(ChatV2Rules.vistaPrevia("Reenviado de nuevo el pedido"), .texto("Reenviado de nuevo el pedido"))
        XCTAssertEqual(
            ChatV2Rules.vistaPrevia("Juan: Reenviado de nuevo el pedido"),
            .texto("Juan: Reenviado de nuevo el pedido")
        )
        // Un nombre larguísimo antes de los dos puntos no es el autor de una vista previa.
        let largo = String(repeating: "a", count: 80) + ": Reenviado de Ana · #ops Hola"
        XCTAssertNil(ChatReenvio.vistaPreviaDelServidor(largo))
    }

    func testLaUbicacionNoRestauraLaRespuestaSiElGuardiaLaDetuvo() {
        // No salió, nadie tomó la respuesta y no hay guardia: vuelve el «Respondiendo a…».
        XCTAssertTrue(ChatUbicacion.debeRestaurarRespuesta(salio: false, yaHayRespuesta: false, hayGuardiaPendiente: false))
        // Salió: no hay nada que restaurar.
        XCTAssertFalse(ChatUbicacion.debeRestaurarRespuesta(salio: true, yaHayRespuesta: false, hayGuardiaPendiente: false))
        // La persona ya eligió otra respuesta mientras tanto.
        XCTAssertFalse(ChatUbicacion.debeRestaurarRespuesta(salio: false, yaHayRespuesta: true, hayGuardiaPendiente: false))
        // El guardia de sala detuvo el envío: «Enviar así» lo mandaría como respuesta.
        XCTAssertFalse(ChatUbicacion.debeRestaurarRespuesta(salio: false, yaHayRespuesta: false, hayGuardiaPendiente: true))
    }
}
