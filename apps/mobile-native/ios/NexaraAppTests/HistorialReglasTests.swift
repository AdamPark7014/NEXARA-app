import XCTest
@testable import NexaraApp

// MARK: - Pruebas del Historial (reglas, lectura del API y notas sin señal)
//
// ESTADO (29-11-2026): escritas sin un Mac y todavía sin haber corrido nunca. Las compila y corre el
// trabajo «iOS · pruebas unitarias» de `.github/workflows/ci.yml` (objetivo `NexaraAppTests` y esquema
// `NexaraAppPruebas`, de `project-tests.yml`, que incluye `project.yml` sin tocarlo). Ese trabajo no
// bloquea el CI hasta que salgan en verde (ver su comentario en `ci.yml` y `ios/README.md`).
//
// Si una prueba falla, primero revisar si la regla de la app cambió a propósito; las expectativas de
// aquí salen de leer `HistorialReglas.swift` y `ExpedienteModels.swift`.
//
// Lo que NO cubren (hace falta inyectar el repositorio en `HistorialStore` para probarlo): el doble toque
// en «Agregar» y el envío real. Hoy eso lo sostiene `HistorialStore.enviando` y se comprobó leyendo.
// Tampoco cubren que la clave del primer intento sea la que queda en la cola (`ApiClient.enqueueOffline`
// es privado y necesita red): `ColaSinConexionTests` prueba las piezas, no el recorrido completo.
//
// Este archivo y `ColaSinConexionTests.swift` (misma carpeta) corren juntos, en el mismo objetivo.

final class HistorialReglasTests: XCTestCase {

    // MARK: Datos de prueba

    /// Cuatro movimientos: tres cambios y una nota; uno repetido, uno sin id ni contenido y un campo roto,
    /// que la lectura tolerante tiene que descartar sin tumbar el resto.
    private let historialJson = """
    {"tipo":"Activity","registroId":5,"puedeComentar":true,"entradas":[
      {"id":12,"at":"2026-11-28T22:12:00.000Z","clase":"cambio","origen":"web","autor":{"id":3,"nombre":"Luis García"},"titulo":"cambió la entrega","campos":[{"campo":"entrega","etiqueta":"Entrega","antes":"sáb 28 nov, 6:00 p.m.","despues":"lun 30 nov, 6:00 p.m."}]},
      {"id":11,"at":"2026-11-28T21:40:00.000Z","clase":"comentario","origen":"app","autor":{"id":4,"nombre":"Marco Antonio Rosales"},"titulo":"comentó","campos":[],"nota":"Faltan 6 de las 14 cámaras."},
      {"id":11,"at":"2026-11-28T21:41:00.000Z","clase":"comentario","titulo":"repetida","campos":[]},
      {"at":"2026-11-27T18:00:00.000Z","clase":"clase-nueva","autor":null,"titulo":"","campos":[]},
      {"id":10,"at":"2026-11-27T18:00:00.000Z","clase":"cambio","origen":"regla","autor":null,"titulo":"la reasignó sola","campos":[{"campo":"responsable","etiqueta":"Responsable","antes":"Rubén Ortega","despues":"Marco Antonio Rosales"},"suelto"],"nota":"aprobó Luis García","motor":"R7"},
      {"id":9,"at":"2026-11-26T18:00:00.000Z","clase":"otra","titulo":"algo","campos":[]}
    ]}
    """

    private func leerHistorial() throws -> ExpedienteHistorial {
        try ExpedienteHistorial.leer(Data(historialJson.utf8))
    }

    private func mutacion(
        _ id: String,
        metodo: String = "POST",
        ruta: String,
        cuerpo: String?,
        dueno: String? = nil
    ) -> QueuedMutation {
        QueuedMutation(
            id: id,
            method: metodo,
            url: "https://api.nexara.com.mx/api/" + ruta,
            body: cuerpo,
            contentType: "application/json",
            ownerKey: dueno
        )
    }

    /// Un instante ISO del API, ya leído.
    private func fecha(_ iso: String) throws -> Date {
        try XCTUnwrap(NxFormat.parseISO(iso))
    }

    /// Sábado 28 de noviembre de 2026, 5:00 p.m. en México.
    private func ahoraDePrueba() throws -> Date {
        try fecha("2026-11-28T23:00:00.000Z")
    }

    // MARK: Lectura del API

    func testLecturaTolerante_descartaLoRotoYConservaElResto() throws {
        let historial = try leerHistorial()
        XCTAssertEqual(historial.tipo, "Activity")
        XCTAssertEqual(historial.registroId, 5)
        XCTAssertTrue(historial.puedeComentar)
        // Se van: el id repetido (11) y la entrada sin id ni contenido. Se quedan 12, 11, 10 y 9, en ese orden.
        XCTAssertEqual(historial.entradas.map(\.id), [12, 11, 10, 9])

        let regla = historial.entradas[2]
        XCTAssertNil(regla.autor)
        XCTAssertEqual(regla.origen, .regla)
        XCTAssertEqual(regla.motor, "R7")
        // El campo que no era un objeto se descarta; el otro se queda.
        XCTAssertEqual(regla.campos.count, 1)
        XCTAssertEqual(regla.campos.first?.etiqueta, "Responsable")

        // Una clase que esta versión no conoce cuenta como cambio.
        XCTAssertEqual(historial.entradas[3].clase, .cambio)
        XCTAssertNotNil(historial.entradas[0].fecha)
    }

    func testLecturaTolerante_objetoVacioNoTumba_yUnArregloSi() throws {
        let vacio = try ExpedienteHistorial.leer(Data("{}".utf8))
        XCTAssertEqual(vacio.entradas.count, 0)
        XCTAssertFalse(vacio.puedeComentar)
        XCTAssertThrowsError(try ExpedienteHistorial.leer(Data("[]".utf8)))
    }

    func testRespuestaDeNota() throws {
        XCTAssertEqual(
            ExpedienteHistorial.leerRespuestaDeNota(Data("{\"queued\":true,\"offline\":true}".utf8)),
            .enCola
        )
        let nota = #"{"id":31,"at":"2026-11-28T22:30:00.000Z","clase":"comentario","origen":"app","autor":{"id":4,"nombre":"Marco"},"titulo":"comentó","campos":[],"nota":"Hola"}"#
        guard case .creada(let entrada) = ExpedienteHistorial.leerRespuestaDeNota(Data(nota.utf8)) else {
            return XCTFail("Una nota creada tenía que leerse como creada")
        }
        XCTAssertEqual(entrada.id, 31)
        XCTAssertEqual(entrada.nota, "Hola")
        // Si el servidor contestó algo que no es una nota, la nota quedó guardada pero hay que volver a pedir.
        XCTAssertEqual(ExpedienteHistorial.leerRespuestaDeNota(Data("{}".utf8)), .sinEco)
        let cambio = #"{"id":32,"at":"2026-11-28T22:30:00.000Z","clase":"cambio","titulo":"cambió","campos":[]}"#
        XCTAssertEqual(ExpedienteHistorial.leerRespuestaDeNota(Data(cambio.utf8)), .sinEco)
    }

    func testRutaDelRepositorio() {
        XCTAssertEqual(ExpedienteRepository.ruta(tipo: "Activity", registroId: 5), "expediente/Activity/5")
        XCTAssertEqual(ExpedienteRepository.ruta(tipo: "OperationalProject", registroId: 12), "expediente/OperationalProject/12")
    }

    // MARK: Notas que esperan señal

    func testNotasEnCola_soloLasDeEsteRegistro() {
        let cola = [
            mutacion("a", ruta: "expediente/Activity/5/notas", cuerpo: #"{"nota":"  Llega el lunes  "}"#),
            mutacion("b", ruta: "expediente/Activity/6/notas", cuerpo: #"{"nota":"Otra actividad"}"#),
            mutacion("c", ruta: "expediente/OperationalProject/5/notas", cuerpo: #"{"nota":"Otro tipo"}"#),
            mutacion("d", metodo: "PUT", ruta: "expediente/Activity/5/notas", cuerpo: #"{"nota":"No es POST"}"#),
            mutacion("e", ruta: "expediente/Activity/5/notas", cuerpo: nil),
            mutacion("f", ruta: "expediente/Activity/5/notas", cuerpo: #"{"nota":"   "}"#),
            mutacion("g", ruta: "activities/5", cuerpo: #"{"nota":"Otra ruta"}"#),
            mutacion("h", ruta: "expediente/activity/5/notas", cuerpo: #"{"nota":"Segunda"}"#),
            mutacion("i", ruta: "expediente/Activity/15/notas", cuerpo: #"{"nota":"Id que termina igual"}"#),
        ]
        XCTAssertEqual(
            HistorialReglas.notasEnCola(cola, tipo: "Activity", registroId: 5),
            [NotaEnCola(id: "a", texto: "Llega el lunes"), NotaEnCola(id: "h", texto: "Segunda")]
        )
    }

    /// La cola es del teléfono y no se vacía al cerrar sesión: la nota que dejó Ana sin señal no se le
    /// enseña a Luis como suya (ni se le manda con su token: eso lo cubre `ColaSinConexionTests`).
    func testNotasEnCola_soloLasDeQuienTieneLaSesion() {
        let cola = [
            mutacion("ana", ruta: "expediente/Activity/5/notas", cuerpo: #"{"nota":"De Ana"}"#, dueno: "u10"),
            mutacion("luis", ruta: "expediente/Activity/5/notas", cuerpo: #"{"nota":"De Luis"}"#, dueno: "u11"),
            mutacion("vieja", ruta: "expediente/Activity/5/notas", cuerpo: #"{"nota":"Sin dueño"}"#),
        ]
        XCTAssertEqual(
            HistorialReglas.notasEnCola(cola, tipo: "Activity", registroId: 5, dueno: "u11"),
            [NotaEnCola(id: "luis", texto: "De Luis"), NotaEnCola(id: "vieja", texto: "Sin dueño")]
        )
        XCTAssertEqual(
            HistorialReglas.notasEnCola(cola, tipo: "Activity", registroId: 5, dueno: "u10"),
            [NotaEnCola(id: "ana", texto: "De Ana"), NotaEnCola(id: "vieja", texto: "Sin dueño")]
        )
        // Un cliente del portal con el mismo número de id que Luis no es Luis.
        XCTAssertEqual(
            HistorialReglas.notasEnCola(cola, tipo: "Activity", registroId: 5, dueno: "p11"),
            [NotaEnCola(id: "vieja", texto: "Sin dueño")]
        )
        // Sin saber quién mira, la cola se porta como siempre (igual que en Android).
        XCTAssertEqual(
            HistorialReglas.notasEnCola(cola, tipo: "Activity", registroId: 5, dueno: nil).map(\.id),
            ["ana", "luis", "vieja"]
        )
    }

    func testNotaEnCola_sePintaComoNotaDeQuienLaEscribio() {
        let fila = HistorialReglas.fila(enCola: NotaEnCola(id: "q1", texto: "Llega el lunes."), autor: "Marco Antonio Rosales")
        XCTAssertTrue(fila.enCola)
        XCTAssertEqual(fila.id, "cola-q1")
        XCTAssertEqual(fila.iniciales, "MR")
        XCTAssertEqual(fila.titulo, "comentó")
        XCTAssertEqual(fila.comentario, "Llega el lunes.")
        XCTAssertNil(fila.hora)
        XCTAssertEqual(
            fila.hablado,
            "Marco Antonio Rosales comentó: Llega el lunes, guardado en el teléfono, se enviará al volver la señal"
        )
    }

    // MARK: Secciones, filtros y cuentas

    func testSecciones_agrupaPorDia_yLoQueEsperaVaPrimero() throws {
        let historial = try leerHistorial()
        let ahora = try ahoraDePrueba()
        let secciones = HistorialReglas.secciones(
            entradas: historial.entradas,
            enCola: [NotaEnCola(id: "q1", texto: "Guardada sin señal")],
            filtro: .todo,
            autorActual: "Marco Antonio Rosales",
            ahora: ahora
        )
        XCTAssertEqual(secciones.map(\.titulo), [
            "Por enviar",
            "Hoy, sábado 28 de noviembre",
            "Viernes 27 de noviembre",
            "Jueves 26 de noviembre",
        ])
        XCTAssertEqual(secciones[0].id, "por-enviar")
        // Del más reciente al más viejo dentro del día: 16:12 antes que 15:40 (24 h, sin «p. m.»).
        XCTAssertEqual(secciones[1].filas.map(\.id), ["e12", "e11"])
        XCTAssertEqual(secciones[1].filas.map(\.hora), ["16:12", "15:40"])
        XCTAssertEqual(secciones[2].filas.first?.quien, "Nexara")
        XCTAssertEqual(secciones[2].filas.first?.iniciales, "N")
        XCTAssertEqual(secciones[2].filas.first?.origen, "Regla R7 · aprobó Luis García")
    }

    func testFiltros_cambiosYNotasSumanLoMismoQueTodo() throws {
        let historial = try leerHistorial()
        let ahora = try ahoraDePrueba()
        let cola = [NotaEnCola(id: "q1", texto: "Guardada sin señal")]
        let todo = HistorialReglas.cuantos(entradas: historial.entradas, enCola: cola, filtro: .todo)
        let cambios = HistorialReglas.cuantos(entradas: historial.entradas, enCola: cola, filtro: .cambios)
        let notas = HistorialReglas.cuantos(entradas: historial.entradas, enCola: cola, filtro: .notas)
        XCTAssertEqual(todo, 5)
        XCTAssertEqual(cambios, 3)
        XCTAssertEqual(notas, 2)
        XCTAssertEqual(cambios + notas, todo)

        // «Cambios» no enseña lo que espera envío; «Notas» sí, y solo notas.
        let soloCambios = HistorialReglas.secciones(
            entradas: historial.entradas, enCola: cola, filtro: .cambios, autorActual: "Marco", ahora: ahora
        )
        XCTAssertFalse(soloCambios.contains { $0.id == "por-enviar" })
        let soloNotas = HistorialReglas.secciones(
            entradas: historial.entradas, enCola: cola, filtro: .notas, autorActual: "Marco", ahora: ahora
        )
        XCTAssertEqual(soloNotas.first?.id, "por-enviar")
        XCTAssertEqual(soloNotas.flatMap(\.filas).count, 2)
    }

    func testContador() {
        XCTAssertEqual(HistorialReglas.contador(visibles: 6, total: 6), "6 movimientos")
        XCTAssertEqual(HistorialReglas.contador(visibles: 1, total: 1), "1 movimiento")
        XCTAssertEqual(HistorialReglas.contador(visibles: 3, total: 6), "3 de 6 movimientos")
    }

    // MARK: La nota que se escribe

    func testErrorDeNota() {
        XCTAssertEqual(HistorialReglas.errorDeNota("   "), "Escribe la nota.")
        XCTAssertNil(HistorialReglas.errorDeNota("Hola"))
        XCTAssertNil(HistorialReglas.errorDeNota(String(repeating: "a", count: 500)))
        XCTAssertEqual(
            HistorialReglas.errorDeNota(String(repeating: "a", count: 501)),
            "Máximo 500 caracteres: llevas 501."
        )
        // El servidor cuenta en UTF-16: cada emoji de estos vale 2.
        XCTAssertNil(HistorialReglas.errorDeNota(String(repeating: "😀", count: 250)))
        XCTAssertEqual(
            HistorialReglas.errorDeNota(String(repeating: "😀", count: 251)),
            "Máximo 500 caracteres: llevas 502."
        )
    }

    /// El contador del campo y el error de «Agregar» miden igual que el servidor: en UTF-16, un emoji vale 2.
    func testLargoDeNota_esLaMismaMedidaParaElContadorYParaElError() {
        XCTAssertEqual(HistorialReglas.largoDeNota("  Hola  "), 4)
        let emojis = String(repeating: "😀", count: 300)
        XCTAssertEqual(emojis.count, 300)
        XCTAssertEqual(HistorialReglas.largoDeNota(emojis), 600)

        XCTAssertNil(HistorialReglas.ayudaDeLargo("Hola"))
        XCTAssertNil(HistorialReglas.ayudaDeLargo(String(repeating: "a", count: 449)))
        XCTAssertEqual(HistorialReglas.ayudaDeLargo(String(repeating: "a", count: 450)), "450 de 500")
        // 300 emojis son 300 caracteres pero 600 para el servidor: el contador tiene que avisar.
        XCTAssertEqual(HistorialReglas.ayudaDeLargo(emojis), "600 de 500")

        // 480 letras y 40 emojis: el contador y el error dicen lo mismo (560), no 520 contra 480.
        let mezcla = String(repeating: "a", count: 480) + String(repeating: "😀", count: 40)
        XCTAssertEqual(HistorialReglas.ayudaDeLargo(mezcla), "560 de 500")
        XCTAssertEqual(HistorialReglas.errorDeNota(mezcla), "Máximo 500 caracteres: llevas 560.")
    }

    func testFalloDe() {
        XCTAssertEqual(HistorialReglas.fallo(de: ApiError.http(401, nil)), .sesionVencida)
        XCTAssertEqual(HistorialReglas.fallo(de: ApiError.http(403, nil)), .sinPermiso)
        XCTAssertEqual(HistorialReglas.fallo(de: ApiError.http(404, nil)), .sinPermiso)
        XCTAssertEqual(HistorialReglas.fallo(de: ApiError.http(400, nil)), .otro("Este registro todavía no tiene historial."))
        XCTAssertEqual(HistorialReglas.fallo(de: ApiError.http(500, nil)), .otro("Error del servidor, intenta más tarde."))
        XCTAssertEqual(HistorialReglas.fallo(de: ApiError.transport(URLError(.notConnectedToInternet))), .sinConexion)
        XCTAssertEqual(HistorialReglas.fallo(de: URLError(.timedOut)), .sinConexion)
    }

    func testMensajeDeNota_siempreDiceQueElTextoSigueAhi() {
        XCTAssertEqual(
            HistorialReglas.mensajeDeNota(ApiError.http(429, nil)),
            "Mandaste muchas notas seguidas. Espera un minuto. Tu nota sigue aquí."
        )
        XCTAssertEqual(
            HistorialReglas.mensajeDeNota(ApiError.http(401, nil)),
            "Tu sesión venció. Inicia sesión de nuevo. Tu nota sigue aquí."
        )
        XCTAssertEqual(
            HistorialReglas.mensajeDeNota(ApiError.transport(URLError(.notConnectedToInternet))),
            "Sin conexión con el servidor, revisa tu internet e inténtalo de nuevo. Tu nota sigue aquí."
        )
    }

    // MARK: Notas que el teléfono deja de intentar

    func testAlDescartarse_laNotaNoSePierdeEnSilencio() {
        // Campo vacío: la nota vuelve al campo.
        let enElCampo = HistorialReglas.alDescartarse(nota: "Llega el lunes.", campo: "  ")
        XCTAssertEqual(enElCampo.campo, "Llega el lunes.")
        XCTAssertEqual(enElCampo.aviso, "No se pudo enviar una nota guardada. Quedó en el campo para que la revises.")

        // Había otra cosa escrita y caben las dos: la nota queda debajo.
        let debajo = HistorialReglas.alDescartarse(nota: "Llega el lunes.", campo: "Pasé a la obra")
        XCTAssertEqual(debajo.campo, "Pasé a la obra\n\nLlega el lunes.")
        XCTAssertEqual(debajo.aviso, "No se pudo enviar una nota guardada. Quedó debajo de lo que escribías.")

        // No caben juntas: el campo no se toca y el aviso cita la nota (80 letras y puntos suspensivos).
        let larga = String(repeating: "b", count: 300)
        let citada = HistorialReglas.alDescartarse(nota: larga, campo: String(repeating: "a", count: 300))
        XCTAssertEqual(citada.campo, String(repeating: "a", count: 300))
        XCTAssertEqual(
            citada.aviso,
            "No se pudo enviar esta nota: «" + String(repeating: "b", count: 80) + "…». Escríbela de nuevo."
        )
    }

    // MARK: La clave de cada envío

    func testClaveDeEnvio_mismoTextoMismaClave_yUnaNotaNuevaClaveNueva() {
        var claves = ClaveDeEnvio()
        var generadas = 0
        let nueva: () -> String = {
            generadas += 1
            return "k\(generadas)"
        }
        let primera = claves.clave(para: "Hola", nueva: nueva)
        // El mismo texto reintentado (falló o se cortó): la misma clave, para que el servidor no la cree otra vez.
        let repetida = claves.clave(para: "Hola", nueva: nueva)
        // Otro texto: clave nueva.
        let distinta = claves.clave(para: "Hola a todos", nueva: nueva)
        // Ya se resolvió (llegó o quedó en la cola con su clave): la siguiente, aunque sea igual, es otra nota.
        claves.olvidar()
        let siguiente = claves.clave(para: "Hola a todos", nueva: nueva)
        XCTAssertEqual(primera, "k1")
        XCTAssertEqual(repetida, "k1")
        XCTAssertEqual(distinta, "k2")
        XCTAssertEqual(siguiente, "k3")
        XCTAssertEqual(generadas, 3)

        // Sin generador propio sale un UUID, y se conserva mientras no se olvide.
        var otras = ClaveDeEnvio()
        let uuid = otras.clave(para: "x")
        let mismo = otras.clave(para: "x")
        XCTAssertNotNil(UUID(uuidString: uuid))
        XCTAssertEqual(mismo, uuid)
    }

    // MARK: Nombres y voz

    func testIniciales() {
        XCTAssertEqual(HistorialReglas.iniciales("Luis García"), "LG")
        XCTAssertEqual(HistorialReglas.iniciales("Marco Antonio Rosales"), "MR")
        XCTAssertEqual(HistorialReglas.iniciales("Nexara"), "NE")
        XCTAssertEqual(HistorialReglas.iniciales("   "), "?")
        XCTAssertEqual(HistorialReglas.iniciales(nil), "?")
    }

    func testRotuloDeOrigen() {
        XCTAssertEqual(HistorialReglas.rotuloDeOrigen(origen: .regla, motor: "R7"), "Regla R7")
        XCTAssertEqual(HistorialReglas.rotuloDeOrigen(origen: .regla, motor: nil), "Regla automática")
        XCTAssertEqual(HistorialReglas.rotuloDeOrigen(origen: .ia, motor: nil), "Asistente de Nexara")
        XCTAssertNil(HistorialReglas.rotuloDeOrigen(origen: .sistema, motor: nil))
        XCTAssertNil(HistorialReglas.rotuloDeOrigen(origen: .web, motor: "X"))
        XCTAssertNil(HistorialReglas.rotuloDeOrigen(origen: .app, motor: nil))
    }

    func testVozDeUnaFecha() {
        XCTAssertEqual(
            HistorialReglas.habladoDeValor("sáb 28 nov, 18:00"),
            "sábado 28 de noviembre, 18:00"
        )
        // Si el servidor deja la hora en 12 h, también se lee en 24 h.
        XCTAssertEqual(
            HistorialReglas.habladoDeValor("sáb 28 nov, 6:00 p.m."),
            "sábado 28 de noviembre, 18:00"
        )
        // Lo que no tiene forma de fecha se lee tal cual.
        XCTAssertEqual(HistorialReglas.habladoDeValor("Rubén Ortega"), "Rubén Ortega")
        XCTAssertEqual(HistorialReglas.fraseDeCambio(antes: "A", despues: "B"), "de A a B")
        XCTAssertEqual(HistorialReglas.fraseDeCambio(antes: nil, despues: "B"), "ahora B")
        XCTAssertEqual(HistorialReglas.fraseDeCambio(antes: "A", despues: nil), "antes A, ahora sin dato")
        XCTAssertEqual(HistorialReglas.fraseDeCambio(antes: nil, despues: nil), "sin dato")
    }

    func testHora() throws {
        let tarde = try fecha("2026-11-28T22:12:00.000Z")
        // Medianoche y mediodía de México (UTC-6 en noviembre).
        let pasadaLaMedianoche = try fecha("2026-11-28T06:05:00.000Z")
        let mediodia = try fecha("2026-11-28T18:00:00.000Z")
        XCTAssertEqual(HistorialReglas.hora(tarde), "16:12")
        XCTAssertEqual(HistorialReglas.hora(pasadaLaMedianoche), "00:05")
        XCTAssertEqual(HistorialReglas.hora(mediodia), "12:00")
        // Nunca «a. m.» ni «p. m.» en pantalla.
        for fecha in [tarde, pasadaLaMedianoche, mediodia] {
            let texto = HistorialReglas.hora(fecha).lowercased()
            XCTAssertFalse(texto.contains("m."), texto)
            XCTAssertFalse(texto.contains(" m"), texto)
        }
    }

    // MARK: Horas de 12 h que deja escritas el servidor

    func testA24Horas_conviertePmYAm() {
        XCTAssertEqual(HistorialReglas.a24Horas("6:00 p.m."), "18:00")
        XCTAssertEqual(HistorialReglas.a24Horas("6:00 p. m."), "18:00")
        XCTAssertEqual(HistorialReglas.a24Horas("9:30 AM"), "09:30")
        XCTAssertEqual(HistorialReglas.a24Horas("12:05 a.m."), "00:05")
        XCTAssertEqual(HistorialReglas.a24Horas("12:00 p.m."), "12:00")
        // El espacio puede ser no separable (así lo escribe ICU).
        XCTAssertEqual(HistorialReglas.a24Horas("6:00\u{202F}p.m."), "18:00")
        XCTAssertEqual(HistorialReglas.a24Horas("6:00\u{00A0}p. m."), "18:00")
        // Dentro de una fecha y con dos horas.
        XCTAssertEqual(HistorialReglas.a24Horas("sáb 28 nov, 6:00 p.m."), "sáb 28 nov, 18:00")
        XCTAssertEqual(HistorialReglas.a24Horas("de 9:00 a.m. a 5:30 p.m."), "de 09:00 a 17:30")
    }

    func testA24Horas_dejaTalCualLoQueNoEsUnaHoraDe12() {
        XCTAssertEqual(HistorialReglas.a24Horas("18:00"), "18:00")
        XCTAssertEqual(HistorialReglas.a24Horas("Rubén Ortega"), "Rubén Ortega")
        XCTAssertEqual(HistorialReglas.a24Horas("5:30 amarillo"), "5:30 amarillo")
        // 13:30 con «p.m.» no es una hora de 12 h válida.
        XCTAssertEqual(HistorialReglas.a24Horas("13:30 p.m."), "13:30 p.m.")
        XCTAssertEqual(HistorialReglas.a24Horas(""), "")
    }

    /// Lo que el servidor escribió en 12 h («6:00 p.m.») se pinta y se lee en 24 h.
    func testFila_ensenaLosValoresEn24Horas() throws {
        let historial = try leerHistorial()
        let fila = HistorialReglas.fila(de: historial.entradas[0], posicion: 0)
        XCTAssertEqual(fila.hora, "16:12")
        XCTAssertEqual(fila.campos.first?.antes, "sáb 28 nov, 18:00")
        XCTAssertEqual(fila.campos.first?.despues, "lun 30 nov, 18:00")
        XCTAssertEqual(
            fila.hablado,
            "Luis García cambió la entrega, de sábado 28 de noviembre, 18:00 a lunes 30 de noviembre, 18:00, 16:12"
        )
    }
}
