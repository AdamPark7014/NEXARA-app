import XCTest
@testable import NexaraApp

// MARK: - Pruebas de las reglas de texto de Actividades (ronda 1 del capataz, 03-12-2026)
//
// Cubren lo que cambió en «Mis actividades» y «Mi equipo»: las cuatro cifras del equipo (cada una con
// su concepto y su concordancia), las duraciones con el formato único, el aviso de celebraciones sin
// emojis y los tonos de los chips. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.

final class ActividadesRulesTests: XCTestCase {

    /// Una persona de la pizarra tal como la manda la API. Con `conJornada` la clave `entradaHoyAt`
    /// viene (aunque sea nula), que es lo que separa «sin entrada» de «sin nada asignado».
    private func usuario(
        _ id: Int,
        _ status: String,
        entrada: String? = nil,
        salida: String? = nil,
        idle: String? = nil,
        conJornada: Bool = true
    ) throws -> TeamBoardUser {
        var d: [String: Any] = ["id": id, "nombre": "Persona \(id)", "status": status]
        if conJornada {
            d["entradaHoyAt"] = entrada ?? NSNull()
            d["salidaHoyAt"] = salida ?? NSNull()
        }
        if let idle { d["idleSinceAt"] = idle }
        let data = try JSONSerialization.data(withJSONObject: d)
        return try JSONDecoder().decode(TeamBoardUser.self, from: data)
    }

    private let entrada = "2026-12-02T00:51:00.000Z" // 18:51 en México
    private let salida = "2026-12-02T02:00:00.000Z"

    // MARK: Aros y cifras del equipo

    func testCuatroArosUnoPorConcepto() {
        XCTAssertEqual(ActividadesEquipo.aro("activo"), .trabajando)
        XCTAssertEqual(ActividadesEquipo.aro("atrasado"), .atrasado)
        XCTAssertEqual(ActividadesEquipo.aro("sin_actividad"), .sinActividad)
        XCTAssertEqual(ActividadesEquipo.aro("libre"), .libre)
        // Lo que la app no conoce cae en «Sin actividad»: es lo que hay que ir a mirar.
        XCTAssertEqual(ActividadesEquipo.aro("raro"), .sinActividad)
        XCTAssertEqual(ActividadesEquipo.aro(nil), .sinActividad)
        XCTAssertEqual(ActividadesAro.allCases.map(\.etiqueta), ["Trabajando", "Atrasados", "Sin actividad", "Libres"])
    }

    func testLasCifrasDelEquipoSumanElTotalYCadaUnaDiceSuConcepto() throws {
        let equipo = [
            try usuario(1, "activo", entrada: entrada),
            try usuario(2, "activo", entrada: entrada),
            try usuario(3, "atrasado", entrada: entrada),
            try usuario(4, "sin_actividad", entrada: entrada, idle: entrada), // en jornada, sin nada
            try usuario(5, "sin_actividad"),                                  // sin entrada
            try usuario(6, "sin_actividad", entrada: entrada, salida: salida), // ya salió
        ]
        let r = ActividadesEquipo.resumen(equipo)
        XCTAssertEqual(r.total, 6)
        XCTAssertEqual(r.trabajando + r.atrasados + r.sinActividad + r.libres, r.total)
        XCTAssertEqual(r.atrasados, 1)
        XCTAssertEqual(r.sinActividad, 3)
        XCTAssertEqual(r.sinNada, 1)
        XCTAssertEqual(r.sinEntrada, 1)
        XCTAssertEqual(r.yaSalieron, 1)

        let m = ActividadesEquipo.metricas(equipo)
        XCTAssertEqual(m.map(\.clave), ["trabajando", "atrasado", "sinActividad", "libre"])
        XCTAssertEqual(m.map(\.valor), ["2", "1", "3", "0"])
        XCTAssertEqual(m[0].pista, "de 6 en el equipo")
        XCTAssertEqual(m[1].pista, "con actividad atrasada")
        // 3 sin actividad: uno en jornada (el que sale en «Por atender hoy») y dos fuera.
        XCTAssertEqual(m[2].pista, "1 en jornada · 2 fuera")
        XCTAssertEqual(m[3].pista, "nadie por ahora")
        // Color solo cuando pide acción: trabajando y libres, neutros.
        XCTAssertNil(m[0].color)
        XCTAssertNotNil(m[1].color)
        XCTAssertNotNil(m[2].color)
        XCTAssertNil(m[3].color)
        // Ninguna pista es un párrafo: una frase corta (dos renglones como máximo en la celda).
        XCTAssertTrue(m.allSatisfy { ($0.pista ?? "").count <= 30 && $0.pistaLineas <= 2 })
    }

    func testPizarraVaciaNoPintaCifras() {
        XCTAssertTrue(ActividadesEquipo.metricas([]).isEmpty)
    }

    func testPistaDeLibresConConcordancia() {
        XCTAssertEqual(ActividadesEquipo.pistaLibres(0), "nadie por ahora")
        XCTAssertEqual(ActividadesEquipo.pistaLibres(1), "terminó hace poco")
        XCTAssertEqual(ActividadesEquipo.pistaLibres(3), "terminaron hace poco")
        XCTAssertEqual(ActividadesEquipo.pistaAtrasados(0), "nadie va tarde")
        XCTAssertEqual(ActividadesEquipo.pistaAtrasados(2), "con actividad atrasada")
    }

    // MARK: «Para atender hoy»

    func testSinNadaSeDiceEnUnaSolaLineaConDuracionUnica() throws {
        let ahora = ISO8601DateFormatter().date(from: "2026-12-02T03:41:00Z")! // 21:41 en México
        let ricardo = try usuario(7, "sin_actividad", entrada: entrada, idle: entrada)
        let a = ActividadesEquipo.atencion([ricardo], ahora: ahora)
        XCTAssertEqual(a.sinNada.count, 1)
        XCTAssertEqual(ActividadesEquipo.lineaSinNada(a.sinNada[0]), "Entró 18:51 · lleva 2 h 50 min sin actividad")
    }

    func testUnRenglonPorDatoSeVuelveUnaLinea() {
        XCTAssertEqual(
            ActividadesEquipo.enUnaLinea("Última: AN-0101\nayer 17:06, con 40 min de atraso"),
            "Última: AN-0101 · ayer 17:06, con 40 min de atraso"
        )
        XCTAssertEqual(ActividadesEquipo.enUnaLinea("AN-0145\n\nCableado estructurado"), "AN-0145 · Cableado estructurado")
        XCTAssertEqual(ActividadesEquipo.enUnaLinea(""), "")
    }

    // MARK: Duraciones (formato único de NxFormat)

    func testDuracionesSinCerosDeRelleno() {
        XCTAssertEqual(ActividadesTexto.minutos(170), "2 h 50 min")
        XCTAssertEqual(ActividadesTexto.minutos(125), "2 h 5 min")
        XCTAssertEqual(ActividadesTexto.minutos(120), "2 h")
        XCTAssertEqual(ActividadesTexto.minutos(45), "45 min")
        XCTAssertEqual(ActividadesTexto.minutos(nil), "—")
        XCTAssertEqual(ActividadesTexto.minutosPizarra(Int(125)), "2 h 5 min")
        XCTAssertEqual(ActividadesTexto.minutosPizarra(Int(5)), "5 min")
        XCTAssertEqual(ActividadesTexto.hace(170), "hace 2 h 50 min")
        XCTAssertEqual(ActividadesTexto.hace(0), "hace un momento")
        XCTAssertEqual(ActividadesKpis.pct(75), NxFormat.percent(75))
        // Con menos de una hora de jornada no se califica.
        XCTAssertNil(ActividadesKpis.productividad(100, asistidos: 7))
        XCTAssertEqual(ActividadesKpis.productividad(100, asistidos: 60), 100)
        XCTAssertEqual(ActividadesTexto.leTocaA("Diego Santillán"), "Le toca a Diego Santillán. Si la apruebas, lo haces en su lugar.")
        XCTAssertNil(ActividadesTexto.leTocaA(" "))
    }

    // MARK: Cifras de «Mis actividades»

    func testPorHacerVaNeutroYLasUrgentesSeDicenEnLaPista() {
        let m = ActividadesUx.metricas(porHacer: 4, urgentes: 2, hechasHoy: 1, seguimiento: 1)
        XCTAssertEqual(m.map(\.etiqueta), ["Por atender", "Hechas hoy", "En seguimiento"])
        XCTAssertEqual(m.map(\.valor), ["4", "1", "1"])
        XCTAssertEqual(m[0].pista, "2 urgentes")
        XCTAssertNil(m[0].color, "el conteo no va en rojo: el rojo es la alarma de cada tarjeta")
        XCTAssertEqual(m[2].pista, "la repartiste tú")
        XCTAssertEqual(ActividadesUx.metricas(porHacer: 1, urgentes: 1, hechasHoy: 0, seguimiento: 2)[0].pista, "1 urgente")
        XCTAssertEqual(ActividadesUx.metricas(porHacer: 1, urgentes: 0, hechasHoy: 0, seguimiento: 2)[2].pista, "las repartiste tú")
        XCTAssertTrue(ActividadesUx.metricas(porHacer: 0, urgentes: 0, hechasHoy: 0, seguimiento: 0).isEmpty)
    }

    func testTonosDeChipConVocabularioUnico() {
        // «En curso» es SIEMPRE el verde de marca (Inicio, lista, detalle y pizarra).
        XCTAssertEqual(ActividadesUx.tonoEstatus("En Proceso"), .brand)
        XCTAssertEqual(ActividadesUx.tonoEstatus("Finalizada"), .success)
        XCTAssertEqual(ActividadesUx.tonoEstatus("Por Validar"), .warning)
        XCTAssertEqual(ActividadesUx.tonoEstatus("Asignada"), .neutral)
        XCTAssertEqual(ActividadesUx.tonoPrioridad("alta"), .danger)
        XCTAssertEqual(ActividadesUx.tonoPrioridad("media"), .neutral)
        XCTAssertEqual(CoreStatusUI.estatus("En Proceso").label, "En curso")
        // El verde «En tiempo» es lo normal: no pide acción.
        XCTAssertEqual(ActividadesSemaforo.luz("verde")?.pideAccion, false)
        XCTAssertEqual(ActividadesSemaforo.luz("rojo")?.pideAccion, true)
        XCTAssertEqual(ActividadesSemaforo.luz("amarillo")?.tono, .warning)
    }

    // MARK: Una actividad empezada: la misma palabra en todas partes y lo que falta para terminarla

    /// Una actividad tal como la manda la API (`GET me/activities`): solo `id` es obligatorio.
    private func actividad(_ campos: [String: Any] = [:]) throws -> MyActivityItem {
        var d: [String: Any] = ["id": 1]
        for (clave, valor) in campos { d[clave] = valor }
        let data = try JSONSerialization.data(withJSONObject: d)
        return try JSONDecoder().decode(MyActivityItem.self, from: data)
    }

    private func empezada(_ paso: String, tipo: String = "obra") throws -> MyActivityItem {
        try actividad([
            "estatus": "En Proceso", "coreKind": tipo, "evidenceStatus": paso,
            "aceptacion": "ACEPTADA", "inicioRealAt": "2026-12-04T15:00:00.000Z",
        ])
    }

    func testElBotonDeUnaActividadEmpezadaDiceLoMismoQueInicio() throws {
        XCTAssertEqual(ActividadesUx.etiquetaContinuar("EVIDENCE_PHOTOS"), "Tomar fotos")
        XCTAssertEqual(ActividadesUx.etiquetaContinuar("SERVICE_SHEET_DATA"), "Terminar actividad")
        XCTAssertEqual(ActividadesUx.etiquetaContinuar("EXIT_PHOTO"), "Terminar actividad")
        XCTAssertEqual(ActividadesUx.etiquetaContinuar("ENTRY_PHOTO"), "Tomar foto de entrada")
        XCTAssertEqual(ActividadesUx.etiquetaContinuar("ENTRY_PHOTO", comercial: true), "Tomar foto de inicio")
        XCTAssertEqual(ActividadesUx.etiquetaContinuar(nil), "Tomar foto de entrada")
        XCTAssertEqual(ActividadesUx.etiquetaContinuar("SERVICE_SHEET_PDF"), "Continuar evidencia")

        // La lista (`primaryAction`) y Inicio (`InicioRules.accion`) usan la misma palabra para el mismo paso.
        for paso in ["EVIDENCE_PHOTOS", "SERVICE_SHEET_DATA", "EXIT_PHOTO", "ENTRY_PHOTO"] {
            let a = try empezada(paso)
            let lista = ActividadesUx.primaryAction(a)
            XCTAssertEqual(lista.kind, .continuar, paso)
            XCTAssertEqual(lista.label, InicioRules.accion(a).label, "paso \(paso)")
        }
        XCTAssertEqual(ActividadesUx.primaryAction(try empezada("EVIDENCE_PHOTOS")).label, "Tomar fotos")
        XCTAssertNotEqual(ActividadesUx.primaryAction(try empezada("EXIT_PHOTO")).label, "Continuar evidencias")
    }

    func testDeEscritorioNoSeAnunciaNingunaFotoDeInicioNiDeSalida() throws {
        func oficina(_ paso: String) throws -> MyActivityItem {
            try actividad([
                "estatus": "En Proceso", "coreKind": "tarea", "evidenceStatus": paso, "deEscritorio": true,
                "aceptacion": "ACEPTADA", "inicioRealAt": "2026-12-04T15:00:00.000Z",
            ])
        }
        XCTAssertEqual(InicioRules.accion(try oficina("ENTRY_PHOTO")).label, "Continuar")
        XCTAssertEqual(InicioRules.accion(try oficina("EVIDENCE_PHOTOS")).label, "Adjuntar evidencia")
        XCTAssertEqual(
            ActividadesUx.pasosQueFaltan(try oficina("ENTRY_PHOTO")),
            ["empezar", "evidencia de lo que hiciste", "formulario", "terminar"]
        )
        let salida = try oficina("EXIT_PHOTO")
        XCTAssertEqual(InicioRules.notaAccion(InicioRules.accion(salida), actividad: salida), "Solo falta «Terminar», sin foto.")
        let formulario = try oficina("SERVICE_SHEET_DATA")
        XCTAssertEqual(
            InicioRules.notaAccion(InicioRules.accion(formulario), actividad: formulario),
            "Falta el formulario. Terminas sin foto."
        )
        // Una actividad de campo (o una API vieja, sin el dato) sigue igual.
        let campo = try empezada("EXIT_PHOTO")
        XCTAssertEqual(InicioRules.notaAccion(InicioRules.accion(campo), actividad: campo), "Te pide la foto final. No toca tu jornada.")
    }

    func testLaQueYaSalioARevisionLoDice() {
        let ver = InicioRules.Accion(kind: .ver, label: "Ver evidencias", tab: "evidencias")
        XCTAssertEqual(InicioRules.notaAccion(ver), "Ya la mandaste a revisión. Te avisamos cuando tu jefe la valide.")
    }

    func testTerminarSinLaEvidenciaCompletaDiceCuantoFalta() throws {
        XCTAssertEqual(
            ActividadesUx.motivoNoTerminar(try empezada("EVIDENCE_PHOTOS")),
            "Faltan 3 de 4 pasos: fotos en sitio, formulario y foto de salida."
        )
        XCTAssertEqual(
            ActividadesUx.motivoNoTerminar(try empezada("SERVICE_SHEET_PDF", tipo: "servicio")),
            "Faltan 3 de 5 pasos: hoja de servicio, formulario y foto de salida."
        )
        XCTAssertEqual(
            ActividadesUx.motivoNoTerminar(try empezada("EXIT_PHOTO")),
            "Falta 1 de 4 pasos: foto de salida."
        )
        // Sin saber en qué paso va, o con todo hecho, no hay nada que decir.
        XCTAssertNil(ActividadesUx.motivoNoTerminar(try actividad([:])))
        XCTAssertNil(ActividadesUx.motivoNoTerminar(try empezada("COMPLETED")))
    }

    func testTerminarActividadSeOfreceApagadaSoloConLaEvidenciaAMedias() throws {
        XCTAssertTrue(ActividadesUx.terminarAparte(try empezada("EVIDENCE_PHOTOS")))
        XCTAssertTrue(ActividadesUx.terminarAparte(try empezada("SERVICE_SHEET_PDF", tipo: "servicio")))
        // Cuando la principal YA es «Terminar actividad» no se repite; antes de la foto de inicio no hay nada que terminar.
        XCTAssertFalse(ActividadesUx.terminarAparte(try empezada("SERVICE_SHEET_DATA")))
        XCTAssertFalse(ActividadesUx.terminarAparte(try empezada("EXIT_PHOTO")))
        XCTAssertFalse(ActividadesUx.terminarAparte(try empezada("ENTRY_PHOTO")))
        let sinIniciar = try actividad(["estatus": "Asignada", "aceptacion": "ACEPTADA", "coreKind": "obra"])
        XCTAssertFalse(ActividadesUx.terminarAparte(sinIniciar))
        XCTAssertEqual(ActividadesUx.accionTerminar, "Terminar actividad")
    }

    func testElDetalleTambienPintaEnCursoConElVerdeDeMarca() {
        XCTAssertEqual(ActivityDetailRules.estadoTono("En curso"), .brand)
        XCTAssertEqual(ActivityDetailRules.estado(estatus: "En Proceso", sesion: nil).label, "En curso")
        XCTAssertEqual(ActivityDetailRules.estadoTono(ActivityDetailRules.estado(estatus: "En Proceso", sesion: nil).label), .brand)
    }

    // MARK: «En tiempo» solo si el plazo no ha pasado (ronda 2)

    func testEnTiempoNoSeDiceConEntregaDeAyer() {
        let ahora = ISO8601DateFormatter().date(from: "2026-12-04T15:41:00Z")! // 09:41 en México
        // Entrega de ayer con luz verde: se contradice, no se pinta nada.
        XCTAssertNil(ActividadesSemaforo.luz("verde", fechaMaxima: "2026-12-04T05:59:00Z", ahora: ahora))
        // Entrega de hoy, de mañana o sin plazo: «En tiempo» vale.
        XCTAssertEqual(ActividadesSemaforo.luz("verde", fechaMaxima: "2026-12-05T01:00:00Z", ahora: ahora)?.etiqueta, "En tiempo")
        XCTAssertEqual(ActividadesSemaforo.luz("verde", fechaMaxima: "2026-12-06T01:00:00Z", ahora: ahora)?.etiqueta, "En tiempo")
        XCTAssertEqual(ActividadesSemaforo.luz("verde", fechaMaxima: nil, ahora: ahora)?.etiqueta, "En tiempo")
        // Las alertas salen siempre.
        XCTAssertEqual(ActividadesSemaforo.luz("rojo", fechaMaxima: "2026-12-01T00:00:00Z", ahora: ahora)?.etiqueta, "Atrasada")
        XCTAssertEqual(ActividadesSemaforo.luz("amarillo", fechaMaxima: "2026-12-01T00:00:00Z", ahora: ahora)?.etiqueta, "Por vencer")
    }

    // MARK: Sin palabras sueltas al final del renglón (ronda 2, T10)

    func testElFinalDelTextoSeUneConEspaciosDuros() {
        let nbsp = "\u{00A0}"
        XCTAssertEqual("Hoy es cumpleaños de Ana Pérez".nxSinHuerfano(), "Hoy es cumpleaños de Ana\(nbsp)Pérez")
        XCTAssertEqual("Ana Pérez · y 1 más".nxSinHuerfano(palabras: 3), "Ana Pérez · y\(nbsp)1\(nbsp)más")
        XCTAssertEqual("Una".nxSinHuerfano(), "Una")
        XCTAssertEqual("".nxSinHuerfano(), "")
    }

    // MARK: Textos del equipo con el glosario (ronda 2, T9)

    func testLaPersonaAtrasadaSeDiceAtrasada() {
        XCTAssertEqual(ActividadesTexto.estadoPizarra("atrasado"), "Atrasada")
        XCTAssertEqual(
            ActividadesTexto.estadoTexto(status: "atrasado", lateMinutes: 80, idleSinceAt: nil),
            "Atrasada · 1 h 20 min"
        )
    }

    func testLaCifraDeSinActividadExplicaDeDondeSale() throws {
        var r = ActividadesEquipo.Resumen()
        XCTAssertEqual(ActividadesEquipo.pistaSinActividad(r), "nadie sin actividad")
        r.sinActividad = 1
        r.sinNada = 1
        XCTAssertEqual(ActividadesEquipo.pistaSinActividad(r), "con jornada abierta")
        r.sinActividad = 3
        XCTAssertEqual(ActividadesEquipo.pistaSinActividad(r), "1 en jornada · 2 fuera")
    }

    // MARK: Aviso de celebraciones

    func testElAvisoDeCelebracionesNoLlevaEmojis() {
        XCTAssertEqual(CelebracionesTexto.sinEmoji("Hoy es cumpleaños de Ana 🎂"), "Hoy es cumpleaños de Ana")
        XCTAssertEqual(CelebracionesTexto.sinEmoji("Sofía cumple 3 años en NEXARA 🎉"), "Sofía cumple 3 años en NEXARA")
        XCTAssertEqual(
            CelebracionesTexto.sinEmoji("¡Feliz cumpleaños, Valeria: todo el equipo te desea un gran día! 🎂"),
            "¡Feliz cumpleaños, Valeria: todo el equipo te desea un gran día!"
        )
        XCTAssertEqual(CelebracionesTexto.sinEmoji("Sin adornos"), "Sin adornos")
    }

    private func celebracion(_ id: Int, _ nombre: String, tipo: String = "cumpleanos", anios: Int? = nil, yo: Bool = false) throws -> CelebracionHoy {
        var json: [String: Any] = ["userId": id, "nombre": nombre, "tipo": tipo, "soyYo": yo]
        if let anios { json["anios"] = anios }
        return try JSONDecoder().decode(CelebracionHoy.self, from: JSONSerialization.data(withJSONObject: json))
    }

    func testElAvisoDiceUnaOCuantasSonComoAndroid() throws {
        let ana = try celebracion(1, "Ana López")
        let luis = try celebracion(2, "Luis Pérez", tipo: "aniversario", anios: 3)
        let yo = try celebracion(3, "Valeria Ruiz", yo: true)
        XCTAssertTrue(CelebracionesTexto.titulo([ana]).hasPrefix("Hoy es cumpleaños de Ana"))
        XCTAssertTrue(CelebracionesTexto.enFila([ana]).isEmpty)
        XCTAssertEqual(CelebracionesTexto.titulo([ana, luis]), "2 celebraciones hoy")
        XCTAssertEqual(CelebracionesTexto.enFila([ana, luis]).map(\.userId), [1, 2])
        // La mía manda: el título me felicita y la fila deja a los demás.
        XCTAssertTrue(CelebracionesTexto.titulo([yo, ana]).contains("Valeria"))
        XCTAssertEqual(CelebracionesTexto.enFila([yo, ana]).map(\.userId), [1])
        XCTAssertEqual(CelebracionesTexto.titulo([]), "")
        XCTAssertTrue(CelebracionesTexto.etiqueta(luis).hasSuffix("· 3 años"))
        XCTAssertEqual(CelebracionesTexto.etiqueta(yo), "Tú")
    }
}
