import XCTest
@testable import NexaraApp

// MARK: - Chat privado y `@asistente` en grupos (16-12-2026)
//
// Mismo contrato que la web (`send` de `WorkspaceChat.tsx`) y Android (`ChatAsistenteModosTest`): un API anterior no
// trae `grupos` en el estado y entonces queda lo de siempre.

final class ChatAsistenteModosTests: XCTestCase {

    private let todo = ChatEstadoAsistente(privado: true, grupos: true, ia: true, tope: 20, restantes: 20)
    private var soloPrivado: ChatEstadoAsistente {
        var estado = todo
        estado.grupos = false
        return estado
    }

    private func con(restantes: Int) -> ChatEstadoAsistente {
        var estado = todo
        estado.restantes = restantes
        return estado
    }

    func testSinGruposEnElEstadoEsUnApiAnteriorYNoSeSabeNada() {
        XCTAssertNil(ChatAsistente.estadoDe(privado: nil, grupos: nil, ia: true, tope: 0, restantes: 0))
        XCTAssertNil(ChatAsistente.estadoDe(privado: true, grupos: nil, ia: true, tope: 20, restantes: 3))
        XCTAssertNil(ChatAsistente.estadoDe(raw: ["disponible": true, "ia": true]))
    }

    func testElEstadoLlegaConLoQueEstaEncendidoYNuncaConCuposNegativos() {
        XCTAssertEqual(
            ChatAsistente.estadoDe(privado: true, grupos: false, ia: false, tope: 20, restantes: -2),
            ChatEstadoAsistente(privado: true, grupos: false, ia: false, tope: 20, restantes: 0)
        )
        XCTAssertEqual(
            ChatAsistente.estadoDe(privado: nil, grupos: true, ia: true, tope: 20, restantes: 7),
            ChatEstadoAsistente(privado: false, grupos: true, ia: true, tope: 20, restantes: 7)
        )
        XCTAssertEqual(
            ChatAsistente.estadoDe(raw: ["disponible": true, "ia": true, "privado": true, "grupos": false, "tope": 20, "restantes": 5]),
            ChatEstadoAsistente(privado: true, grupos: false, ia: true, tope: 20, restantes: 5)
        )
    }

    func testLasPreguntasParaEmpezarYElSaludoSonLosDelPerfilQueMandaElApi() {
        let delCeo = ChatAsistente.estadoDe(raw: [
            "privado": true, "grupos": true, "ia": true, "tope": 20, "restantes": 20,
            "paraEmpezar": ["¿Quién está en jornada?", " ", 7, "¿Cómo reviso evidencias?"] as [Any],
            "bienvenida": "  Pregúntame quién está en jornada.  ",
        ])
        XCTAssertEqual(ChatAsistente.preguntasParaEmpezar(delCeo), ["¿Quién está en jornada?", "¿Cómo reviso evidencias?"])
        XCTAssertEqual(ChatAsistente.textoDeBienvenida(delCeo), "Pregúntame quién está en jornada.")
    }

    func testUnApiAnteriorOUnaListaVaciaDejanLasPreguntasYElSaludoDeSiempre() {
        XCTAssertEqual(ChatAsistente.preguntasParaEmpezar(nil), ChatAsistente.paraEmpezar)
        let anterior = ChatAsistente.estadoDe(raw: ["privado": true, "grupos": true, "ia": true, "tope": 20, "restantes": 20])
        XCTAssertEqual(ChatAsistente.preguntasParaEmpezar(anterior), ChatAsistente.paraEmpezar)
        XCTAssertEqual(ChatAsistente.textoDeBienvenida(anterior), ChatAsistente.bienvenidaTexto)
        let enBlanco = ChatAsistente.estadoDe(privado: true, grupos: true, ia: true, tope: 20, restantes: 20, paraEmpezar: [], bienvenida: "  ")
        XCTAssertEqual(ChatAsistente.textoDeBienvenida(enBlanco), ChatAsistente.bienvenidaTexto)
        let muchas = ChatAsistente.estadoDe(
            privado: true, grupos: true, ia: true, tope: 20, restantes: 20, paraEmpezar: (1...6).map { "Pregunta \($0)" }
        )
        XCTAssertEqual(ChatAsistente.preguntasParaEmpezar(muchas).count, 4)
    }

    func testConUnApiAnteriorArrobaAsistenteEnGeneralSePreguntaSinPublicar() {
        XCTAssertEqual(
            ChatAsistente.destino("@asistente mis pendientes", slug: "general", parentId: nil, conAdjunto: false, estado: nil),
            .preguntarSinPublicar
        )
        XCTAssertEqual(
            ChatAsistente.destino("@asistente hola", slug: "operaciones", parentId: nil, conAdjunto: false, estado: nil),
            .publicar
        )
        XCTAssertTrue(ChatAsistente.debePreguntar("@asistente hola", slug: "general", parentId: nil, conAdjunto: false))
    }

    func testConLosGruposEncendidosElMensajeSePublicaEnCualquierCanalYLuegoSePregunta() {
        for canal in ["general", "operaciones", "servicio-4", nil] as [String?] {
            XCTAssertEqual(
                ChatAsistente.destino(
                    "Oye @asistente, ¿quién está en jornada?", slug: canal, parentId: nil, conAdjunto: false, estado: todo
                ),
                .publicarYPreguntar
            )
        }
        XCTAssertEqual(
            ChatAsistente.destino(
                "[@Nexi](user:0) ¿cómo subo evidencias?", slug: "operaciones", parentId: nil, conAdjunto: false, estado: todo
            ),
            .publicarYPreguntar
        )
    }

    func testConLosGruposApagadosLaMencionEsUnMensajeComoCualquiera() {
        XCTAssertEqual(
            ChatAsistente.destino("@asistente hola", slug: "general", parentId: nil, conAdjunto: false, estado: soloPrivado),
            .publicar
        )
        XCTAssertEqual(
            ChatAsistente.destino("@asistente hola", slug: "operaciones", parentId: nil, conAdjunto: false, estado: soloPrivado),
            .publicar
        )
    }

    func testUnaRespuestaDeHiloUnAdjuntoOUnTextoSinMencionNuncaVanAlAsistente() {
        for estado in [nil, todo, soloPrivado] as [ChatEstadoAsistente?] {
            XCTAssertEqual(ChatAsistente.destino("@asistente hola", slug: "general", parentId: 15, conAdjunto: false, estado: estado), .publicar)
            XCTAssertEqual(ChatAsistente.destino("@asistente hola", slug: "general", parentId: nil, conAdjunto: true, estado: estado), .publicar)
            XCTAssertEqual(ChatAsistente.destino("hola equipo", slug: "general", parentId: nil, conAdjunto: false, estado: estado), .publicar)
            XCTAssertEqual(
                ChatAsistente.destino("escribe a soporte@asistente.mx", slug: "general", parentId: nil, conAdjunto: false, estado: estado),
                .publicar
            )
            XCTAssertEqual(ChatAsistente.destino("   ", slug: "general", parentId: nil, conAdjunto: false, estado: estado), .publicar)
        }
    }

    func testDondeSeLePuedeArrobar() {
        XCTAssertTrue(ChatAsistente.sePuedeArrobar(slug: "general", estado: nil))
        XCTAssertFalse(ChatAsistente.sePuedeArrobar(slug: "operaciones", estado: nil))
        XCTAssertTrue(ChatAsistente.sePuedeArrobar(slug: "operaciones", estado: todo))
        XCTAssertFalse(ChatAsistente.sePuedeArrobar(slug: "general", estado: soloPrivado))
    }

    func testDeDondeSalioLaRespuestaConLasMismasPalabrasQueLaWeb() {
        XCTAssertEqual(ChatAsistente.fuenteEnPalabras("codigo", base: nil), "Respondido con datos de NEXARA")
        XCTAssertEqual(ChatAsistente.fuenteEnPalabras(nil, base: "empresa"), "Respondido con datos de NEXARA")
        XCTAssertEqual(ChatAsistente.fuenteEnPalabras("ia", base: nil), "Respondido con IA")
        XCTAssertEqual(ChatAsistente.fuenteEnPalabras("ia", base: "empresa"), "Respondido con IA, con los textos de la empresa")
        XCTAssertEqual(ChatAsistente.fuenteEnPalabras("ia", base: "plataforma"), "Respondido con IA, con la guía de la plataforma")
        XCTAssertEqual(ChatAsistente.fuenteEnPalabras("ia", base: "datos"), "Respondido con IA, con tus datos de NEXARA")
        XCTAssertEqual(ChatAsistente.fuenteEnPalabras("ia", base: "oficio"), "Respondido con IA, con conocimiento general del oficio")
        XCTAssertEqual(ChatAsistente.etiquetaFuente("ia"), "Respondido con IA")
    }

    func testElAvisoDeCupoSoloApareceCuandoHayAlgoQueDecir() {
        XCTAssertNil(ChatAsistente.notaDeCupo(nil))
        XCTAssertNil(ChatAsistente.notaDeCupo(todo))
        XCTAssertNil(ChatAsistente.notaDeCupo(con(restantes: 4)))
        XCTAssertEqual(
            ChatAsistente.notaDeCupo(con(restantes: 3)),
            "Te quedan 3 preguntas abiertas hoy. Lo que está en la plataforma no cuenta."
        )
        XCTAssertEqual(
            ChatAsistente.notaDeCupo(con(restantes: 1)),
            "Te queda 1 pregunta abierta hoy. Lo que está en la plataforma no cuenta."
        )
        XCTAssertEqual(ChatAsistente.notaDeCupo(con(restantes: 0))?.hasPrefix("Hoy ya usaste tus 20 preguntas abiertas."), true)
        var sinIa = todo
        sinIa.ia = false
        XCTAssertEqual(
            ChatAsistente.notaDeCupo(sinIa)?.hasPrefix("Por ahora contesto solo con lo que está en la plataforma"), true
        )
    }

    func testLaFilaFijadaSaleConElChatPrivadoEncendidoYSinNadaQueLaEsconda() {
        var sinPrivado = soloPrivado
        sinPrivado.privado = false
        XCTAssertFalse(ChatAsistente.filaFijada(estado: nil, busqueda: "", sinFiltro: true))
        XCTAssertFalse(ChatAsistente.filaFijada(estado: sinPrivado, busqueda: "", sinFiltro: true))
        XCTAssertTrue(ChatAsistente.filaFijada(estado: soloPrivado, busqueda: "", sinFiltro: true))
        XCTAssertTrue(ChatAsistente.filaFijada(estado: todo, busqueda: "  asis ", sinFiltro: true))
        XCTAssertTrue(ChatAsistente.filaFijada(estado: todo, busqueda: "NEXI", sinFiltro: true))
        XCTAssertFalse(ChatAsistente.filaFijada(estado: todo, busqueda: "almacén", sinFiltro: true))
        // Con «No leídos» o «Fijados» elegido la lista es solo de conversaciones con gente.
        XCTAssertFalse(ChatAsistente.filaFijada(estado: todo, busqueda: "", sinFiltro: false))
    }

    func testLaPistaDelRedactorSaleDondeSeLePuedeArrobar() {
        XCTAssertEqual(ChatAsistente.placeholderDelCanal(slug: "general", estado: nil), "Escribe o pídele algo a @Nexi…")
        XCTAssertEqual(ChatAsistente.placeholderDelCanal(slug: "ventas", estado: nil), "Escribe un mensaje…")
        XCTAssertEqual(ChatAsistente.placeholderDelCanal(slug: "ventas", estado: todo), "Escribe o pídele algo a @Nexi…")
        XCTAssertEqual(ChatAsistente.placeholderDelCanal(slug: "general", estado: soloPrivado), "Escribe un mensaje…")
    }

    func testUnaRespuestaPublicadaEnElGrupoDiceQuienLaPidioYQueLaVeTodoElGrupo() {
        XCTAssertNil(ChatAsistente.pieDePedido(pedidoPorId: nil, pedidoPorNombre: nil, yoId: 7))
        XCTAssertEqual(
            ChatAsistente.pieDePedido(pedidoPorId: 7, pedidoPorNombre: "Dana Ruiz", yoId: 7),
            "Lo pediste tú · lo ve todo el grupo"
        )
        XCTAssertEqual(
            ChatAsistente.pieDePedido(pedidoPorId: 9, pedidoPorNombre: " Dana Ruiz ", yoId: 7),
            "Lo pidió Dana Ruiz · lo ve todo el grupo"
        )
        // Sin el nombre (cuenta dada de baja) no queda un hueco a media frase.
        XCTAssertEqual(
            ChatAsistente.pieDePedido(pedidoPorId: 9, pedidoPorNombre: "  ", yoId: 7),
            "Lo pidió alguien del grupo · lo ve todo el grupo"
        )
    }

    func testElMensajeDelAsistenteEnUnGrupoTraeSuMarcaYQuienLoPidio() {
        let fila = ChatMessageRow(raw: [
            "id": 80, "channelId": 4, "authorId": 0, "body": "Hoy están 6 en jornada.",
            "author": ["id": 0, "nombre": "Nexi"] as [String: Any],
            "asistente": true, "pedidoPor": ["id": 9, "nombre": "Dana Ruiz"] as [String: Any],
        ])
        XCTAssertTrue(fila.asistente)
        XCTAssertEqual(fila.pedidoPorId, 9)
        XCTAssertEqual(fila.pedidoPorNombre, "Dana Ruiz")
        let normal = ChatMessageRow(raw: ["id": 81, "authorId": 9, "body": "hola"])
        XCTAssertFalse(normal.asistente)
        XCTAssertNil(normal.pedidoPorId)
    }

    func testLaRespuestaConModoTraeLoQueSePublicoYAQuienPreguntarle() {
        let publicada = ChatRespuestaAsistente(raw: [
            "intencion": "jornada", "fuente": "codigo", "texto": "Hoy están 6 en jornada.", "publicado": true,
            "mensaje": ["id": 80, "channelId": 4, "body": "Hoy están 6 en jornada.", "asistente": true] as [String: Any],
        ])
        XCTAssertTrue(publicada.publicado)
        XCTAssertEqual(publicada.mensaje?.id, 80)
        XCTAssertNil(publicada.id)

        let privada = ChatRespuestaAsistente(raw: [
            "fuente": "ia", "texto": "Eso lo ve Recursos Humanos.", "id": 31, "privado": true, "base": "empresa",
            "aviso": "Te contesto en privado porque son tus datos.",
            "contacto": ["id": 12, "nombre": "Tere García", "motivo": "rh"] as [String: Any],
        ])
        XCTAssertEqual(privada.id, 31)
        XCTAssertTrue(privada.privado)
        XCTAssertEqual(privada.aviso, "Te contesto en privado porque son tus datos.")
        XCTAssertEqual(privada.contacto, ChatContactoAsistente(id: 12, nombre: "Tere García", motivo: "rh"))
        XCTAssertEqual(privada.base, "empresa")
        XCTAssertNil(privada.mensaje)
    }

    func testElChatPrivadoDelAsistenteYLaMesaDeClientesSoloEnLinea() {
        XCTAssertTrue(ApiClient.isNeverQueued(path: "chat/asistente"))
        // Borrar la conversación con el asistente: encolado, se borraría también lo que se pregunte después.
        XCTAssertTrue(ApiClient.isNeverQueued(path: "chat/asistente/conversacion"))
        // Una nota en el hilo de un prospecto y meter o sacar gente del hilo: sin señal se dice, no se da por hecho.
        XCTAssertTrue(ApiClient.isNeverQueued(path: "chat/mesa-clientes/6/mensajes"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "chat/mesa-clientes/6/personas"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "chat/mesa-clientes/6/personas/18"))
        // Un mensaje normal del chat sí se guarda para cuando vuelva la señal.
        XCTAssertFalse(ApiClient.isNeverQueued(path: "chat/channels/3/messages"))
    }

    func testLoQueSeSubeAlChatNoSeEncola() {
        XCTAssertTrue(ApiClient.isNeverQueued(path: "chat/upload"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "chat/stickers"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "chat/stickers/4"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "chat/messages/9/sticker"))
        XCTAssertFalse(ApiClient.isNeverQueued(path: "chat/messages/9/reactions"))
    }

    func testMarcarLeidaUnaConversacionNoSeEncola() {
        // Encolada, daría por leído lo que llegó mientras no había señal.
        XCTAssertTrue(ApiClient.isNeverQueued(path: "chat/channels/3/read"))
        XCTAssertFalse(ApiClient.isNeverQueued(path: "chat/channels/3/messages"))
    }

    func testNexiSeArrobaYSuPdfSeSeparaDelTexto() {
        XCTAssertTrue(ChatAsistente.debePreguntar("@Nexi mis pendientes", slug: "general", parentId: nil, conAdjunto: false))
        let partes = ChatAsistente.separarArchivo("Listo.\n[Informe-IPADE-2026-12-19.pdf](/uploads/chat/1-a-Informe.pdf)")
        XCTAssertEqual(partes.texto, "Listo.")
        XCTAssertEqual(partes.archivo, ArchivoNexi(nombre: "Informe-IPADE-2026-12-19.pdf", url: "/uploads/chat/1-a-Informe.pdf"))
        XCTAssertNil(ChatAsistente.separarArchivo("sin archivo").archivo)
    }
}
