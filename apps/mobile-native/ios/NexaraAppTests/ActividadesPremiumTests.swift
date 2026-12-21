import XCTest
@testable import NexaraApp

// MARK: - Actividades «Obra» (21-12-2026): filtros, protagonista, ruta del día y textos de la tarjeta
//
// Reglas puras de `ActividadesPremiumReglas`: no dependen de la pantalla ni de la red. Escritas sin Mac; las corre el
// trabajo «iOS · pruebas unitarias» del CI. El viernes 18-dic-2026 es el «hoy» de las pruebas de fecha (semana del lunes
// 14 al domingo 20, hora de México, UTC-6 todo el año).

final class ActividadesPremiumTests: XCTestCase {

    private typealias Reglas = ActividadesPremiumReglas

    private func actividad(_ id: Int, _ campos: [String: Any] = [:]) throws -> MyActivityItem {
        var d: [String: Any] = ["id": id]
        for (clave, valor) in campos { d[clave] = valor }
        let data = try JSONSerialization.data(withJSONObject: d)
        return try JSONDecoder().decode(MyActivityItem.self, from: data)
    }

    /// Viernes 18-dic-2026, 15:00 en México.
    private var viernes: Date {
        ActivityDetailFormat.parse("2026-12-18T21:00:00.000Z") ?? Date(timeIntervalSince1970: 0)
    }

    private func punto(_ lat: Double, _ lng: Double) -> InicioMapaReglas.Punto {
        InicioMapaReglas.Punto(lat: lat, lng: lng)
    }

    private func destino(_ lat: Double, _ lng: Double, _ direccion: String? = nil) -> InicioMapaReglas.Destino {
        InicioMapaReglas.Destino(punto: punto(lat, lng), direccion: direccion)
    }

    // MARK: Filtros: cuántos hay puestos

    func testSinCriteriosNoHayFiltros() {
        let filtros = Reglas.Filtros()
        XCTAssertEqual(filtros.cantidad, 0)
        XCTAssertFalse(filtros.hayFiltros)
    }

    func testCadaCriterioPuestoSuma() {
        var filtros = Reglas.Filtros()
        filtros.estado = .enCurso
        XCTAssertEqual(filtros.cantidad, 1)
        filtros.prioridad = .urgente
        filtros.tipo = "Servicio"
        filtros.fecha = .hoy
        XCTAssertEqual(filtros.cantidad, 4)
        // Un cliente de puros espacios no cuenta.
        filtros.cliente = "   "
        XCTAssertEqual(filtros.cantidad, 4)
        filtros.cliente = "Clínica"
        XCTAssertEqual(filtros.cantidad, 5)
        XCTAssertTrue(filtros.hayFiltros)
    }

    func testSinFiltrosLaListaPasaIgual() throws {
        let lista = [try actividad(1), try actividad(2)]
        XCTAssertEqual(Reglas.filtrar(lista, de: .cola, filtros: Reglas.Filtros(), ahora: viernes).map { $0.id }, [1, 2])
    }

    // MARK: Estado

    func testEnCursoSoloConElRelojCorriendo() throws {
        let corriendo = try actividad(1, ["enCurso": true])
        let pausada = try actividad(2, ["enPausa": true])
        let quieta = try actividad(3)
        let filtros = Reglas.Filtros(estado: .enCurso)
        XCTAssertTrue(Reglas.coincide(corriendo, de: .cola, filtros: filtros, ahora: viernes))
        XCTAssertFalse(Reglas.coincide(pausada, de: .cola, filtros: filtros, ahora: viernes))
        XCTAssertFalse(Reglas.coincide(quieta, de: .cola, filtros: filtros, ahora: viernes))
    }

    func testEnPausaYPendientes() throws {
        let corriendo = try actividad(1, ["enCurso": true])
        let pausada = try actividad(2, ["enPausa": true])
        let quieta = try actividad(3)
        let enPausa = Reglas.Filtros(estado: .enPausa)
        XCTAssertEqual(Reglas.filtrar([corriendo, pausada, quieta], de: .cola, filtros: enPausa, ahora: viernes).map { $0.id }, [2])
        let pendientes = Reglas.Filtros(estado: .pendientes)
        XCTAssertEqual(Reglas.filtrar([corriendo, pausada, quieta], de: .cola, filtros: pendientes, ahora: viernes).map { $0.id }, [3])
    }

    func testHechasSoloSonLasDeHechasHoy() throws {
        let a = try actividad(1)
        let filtros = Reglas.Filtros(estado: .hechas)
        XCTAssertTrue(Reglas.coincide(a, de: .hechas, filtros: filtros, ahora: viernes))
        XCTAssertFalse(Reglas.coincide(a, de: .cola, filtros: filtros, ahora: viernes))
        // Lo que reparte otra persona no es «hecha» mía.
        XCTAssertFalse(Reglas.coincide(a, de: .seguimiento, filtros: filtros, ahora: viernes))
    }

    func testUnEstadoConcretoDejaFueraElSeguimiento() throws {
        let a = try actividad(1, ["enCurso": true])
        XCTAssertFalse(Reglas.coincide(a, de: .seguimiento, filtros: Reglas.Filtros(estado: .enCurso), ahora: viernes))
        XCTAssertTrue(Reglas.coincide(a, de: .seguimiento, filtros: Reglas.Filtros(estado: .todas, prioridad: .normal), ahora: viernes))
    }

    // MARK: Prioridad y tipo

    func testPrioridadUrgenteYNormal() throws {
        let urgente = try actividad(1, ["prioridad": "URGENTE"])
        let alta = try actividad(2, ["prioridad": "alta"])
        let normal = try actividad(3, ["prioridad": "media"])
        let sinPrioridad = try actividad(4)
        let soloUrgentes = Reglas.filtrar([urgente, alta, normal, sinPrioridad], de: .cola, filtros: Reglas.Filtros(prioridad: .urgente), ahora: viernes)
        XCTAssertEqual(soloUrgentes.map { $0.id }, [1, 2])
        let soloNormales = Reglas.filtrar([urgente, alta, normal, sinPrioridad], de: .cola, filtros: Reglas.Filtros(prioridad: .normal), ahora: viernes)
        XCTAssertEqual(soloNormales.map { $0.id }, [3, 4])
    }

    func testTipoSeLeeComoEnLaLista() throws {
        let servicio = try actividad(1, ["coreKind": "servicio"])
        let obra = try actividad(2, ["coreKind": "obra"])
        XCTAssertEqual(Reglas.tipoDe(servicio), "Servicio")
        let filtros = Reglas.Filtros(tipo: "Obra")
        XCTAssertEqual(Reglas.filtrar([servicio, obra], de: .cola, filtros: filtros, ahora: viernes).map { $0.id }, [2])
    }

    func testLosTiposOfrecidosSonLosQueHayYSinRepetir() throws {
        let lista = [
            try actividad(1, ["coreKind": "servicio"]),
            try actividad(2, ["coreKind": "obra"]),
            try actividad(3, ["coreKind": "servicio"]),
        ]
        XCTAssertEqual(Reglas.tipos(en: lista), ["Obra", "Servicio"])
        XCTAssertEqual(Reglas.tipos(en: []), [])
    }

    func testElNombrePropioDeUnaTareaNoCreaOtroTipo() throws {
        let lista = [
            try actividad(1, ["coreKind": "tarea", "ticketTypeCustom": "Otro: Pintar rack"]),
            try actividad(2, ["coreKind": "tarea"]),
        ]
        XCTAssertEqual(Reglas.tipos(en: lista), ["Tarea"])
    }

    // MARK: Cliente

    func testClienteSinAcentosNiMayusculasTambienBuscaEnElProyecto() throws {
        let clinica = try actividad(1, ["cliente": "Clínica Santa Elena"])
        let proyecto = try actividad(2, ["proyecto": "Santa Elena etapa 2"])
        let otra = try actividad(3, ["cliente": "Hotel Real"])
        var filtros = Reglas.Filtros()
        filtros.cliente = "CLINICA santa"
        XCTAssertEqual(Reglas.filtrar([clinica, proyecto, otra], de: .cola, filtros: filtros, ahora: viernes).map { $0.id }, [1])
        filtros.cliente = "santa elena"
        XCTAssertEqual(Reglas.filtrar([clinica, proyecto, otra], de: .cola, filtros: filtros, ahora: viernes).map { $0.id }, [1, 2])
    }

    // MARK: Fecha (hora de México)

    func testHoyEsElDiaDeMexicoNoElDeUtc() {
        // 23:00 del viernes en México ya es sábado en UTC.
        let tardeDelViernes = ActivityDetailFormat.parse("2026-12-19T05:00:00.000Z") ?? Date()
        XCTAssertTrue(Reglas.esHoy(tardeDelViernes, ahora: viernes))
        let tardeDelJueves = ActivityDetailFormat.parse("2026-12-18T05:00:00.000Z") ?? Date()
        XCTAssertFalse(Reglas.esHoy(tardeDelJueves, ahora: viernes))
    }

    func testLaSemanaVaDeLunesADomingo() {
        let lunes = ActivityDetailFormat.parse("2026-12-14T12:00:00.000Z") ?? Date()
        let domingoAnterior = ActivityDetailFormat.parse("2026-12-13T20:00:00.000Z") ?? Date()
        let domingo = ActivityDetailFormat.parse("2026-12-20T20:00:00.000Z") ?? Date()
        // Domingo 23:00 en México = lunes 05:00 UTC: todavía es esta semana.
        let domingoNoche = ActivityDetailFormat.parse("2026-12-21T05:00:00.000Z") ?? Date()
        let lunesSiguiente = ActivityDetailFormat.parse("2026-12-21T07:00:00.000Z") ?? Date()
        XCTAssertTrue(Reglas.esDeEstaSemana(lunes, ahora: viernes))
        XCTAssertFalse(Reglas.esDeEstaSemana(domingoAnterior, ahora: viernes))
        XCTAssertTrue(Reglas.esDeEstaSemana(domingo, ahora: viernes))
        XCTAssertTrue(Reglas.esDeEstaSemana(domingoNoche, ahora: viernes))
        XCTAssertFalse(Reglas.esDeEstaSemana(lunesSiguiente, ahora: viernes))
    }

    func testFiltroDeFechaUsaElInicioDeLaActividad() throws {
        let hoy = try actividad(1, ["fechaInicio": "2026-12-18T16:30:00.000Z"])
        let lunes = try actividad(2, ["fechaInicio": "2026-12-14T15:00:00.000Z"])
        let proxima = try actividad(3, ["fechaInicio": "2026-12-22T15:00:00.000Z"])
        let sinFecha = try actividad(4)
        let lista = [hoy, lunes, proxima, sinFecha]
        XCTAssertEqual(Reglas.filtrar(lista, de: .cola, filtros: Reglas.Filtros(fecha: .hoy), ahora: viernes).map { $0.id }, [1])
        XCTAssertEqual(Reglas.filtrar(lista, de: .cola, filtros: Reglas.Filtros(fecha: .estaSemana), ahora: viernes).map { $0.id }, [1, 2])
    }

    func testSinInicioSeUsaElPlazo() throws {
        let conPlazo = try actividad(1, ["fechaMaxima": "2026-12-18T20:00:00.000Z"])
        XCTAssertTrue(Reglas.coincide(conPlazo, de: .cola, filtros: Reglas.Filtros(fecha: .hoy), ahora: viernes))
    }

    func testLasDeVariosDiasSiguenVivasTodaLaSemana() throws {
        let periodo: [String: Any] = ["etiqueta": "Día 2 de 5 · termina mié 23 dic", "multiDia": true]
        let larga = try actividad(1, ["fechaInicio": "2026-12-10T15:00:00.000Z", "periodo": periodo])
        XCTAssertTrue(Reglas.coincide(larga, de: .cola, filtros: Reglas.Filtros(fecha: .hoy), ahora: viernes))
    }

    func testLasHechasCuentanPorSuCierre() throws {
        let cerradaHoy = try actividad(1, ["fechaInicio": "2026-12-10T15:00:00.000Z", "fechaFinalizacion": "2026-12-18T19:00:00.000Z"])
        XCTAssertTrue(Reglas.coincide(cerradaHoy, de: .hechas, filtros: Reglas.Filtros(fecha: .hoy), ahora: viernes))
        // Como pendiente, la misma fecha de inicio no es de hoy.
        XCTAssertFalse(Reglas.coincide(cerradaHoy, de: .cola, filtros: Reglas.Filtros(fecha: .hoy), ahora: viernes))
    }

    // MARK: «Ver N actividades»

    func testContarSumaLasTresListasYAplicaTodosLosFiltros() throws {
        let cola = [
            try actividad(1, ["prioridad": "urgente"]),
            try actividad(2),
        ]
        let seguimiento = [try actividad(3, ["prioridad": "alta"])]
        let hechas = [try actividad(4), try actividad(5, ["prioridad": "urgente"])]
        XCTAssertEqual(
            Reglas.contar(cola: cola, seguimiento: seguimiento, hechas: hechas, filtros: Reglas.Filtros(), ahora: viernes),
            5
        )
        XCTAssertEqual(
            Reglas.contar(cola: cola, seguimiento: seguimiento, hechas: hechas, filtros: Reglas.Filtros(prioridad: .urgente), ahora: viernes),
            3
        )
        XCTAssertEqual(
            Reglas.contar(cola: cola, seguimiento: seguimiento, hechas: hechas, filtros: Reglas.Filtros(estado: .hechas, prioridad: .urgente), ahora: viernes),
            1
        )
    }

    func testElBotonDiceUnaOVarias() {
        XCTAssertEqual(Reglas.textoVerActividades(1), "Ver 1 actividad")
        XCTAssertEqual(Reglas.textoVerActividades(2), "Ver 2 actividades")
        XCTAssertEqual(Reglas.textoVerActividades(0), "Ver 0 actividades")
    }

    // MARK: La protagonista

    func testLaProtagonistaEsLaDelRelojCorriendo() throws {
        let primera = try actividad(1)
        let corriendo = try actividad(2, ["enCurso": true])
        let cola = [primera, corriendo]
        XCTAssertEqual(Reglas.protagonista(cola: cola, visibles: cola)?.id, 2)
    }

    func testSinNadaEmpezadaLaProtagonistaEsLaPrimera() throws {
        let cola = [try actividad(7), try actividad(8)]
        XCTAssertEqual(Reglas.protagonista(cola: cola, visibles: cola)?.id, 7)
    }

    func testLaPausadaGanaALaPrimeraSinEmpezar() throws {
        let cola = [try actividad(1), try actividad(2, ["enPausa": true])]
        XCTAssertEqual(Reglas.protagonista(cola: cola, visibles: cola)?.id, 2)
    }

    func testSiLaBusquedaLaEscondeNoHayProtagonista() throws {
        let cola = [try actividad(1), try actividad(2)]
        XCTAssertNil(Reglas.protagonista(cola: cola, visibles: [cola[1]]))
        XCTAssertNil(Reglas.protagonista(cola: [], visibles: []))
    }

    // MARK: Textos de la tarjeta

    func testClienteYFolioVanJuntosYElProyectoSuplealCliente() throws {
        let completa = try actividad(1, ["cliente": "Clínica Santa Elena", "anNumber": "AN-0156"])
        XCTAssertEqual(Reglas.clienteYFolio(completa), "Clínica Santa Elena · AN-0156")
        let soloProyecto = try actividad(2, ["proyecto": "Torre Norte", "anNumber": "AN-0200"])
        XCTAssertEqual(Reglas.clienteYFolio(soloProyecto), "Torre Norte · AN-0200")
        let soloFolio = try actividad(3, ["anNumber": "AN-0300"])
        XCTAssertEqual(Reglas.clienteYFolio(soloFolio), "AN-0300")
        XCTAssertEqual(Reglas.clienteYFolio(try actividad(4)), "")
        XCTAssertNil(Reglas.lugar(try actividad(5, ["cliente": "   "])))
    }

    func testCuandoSinFechasDiceSinFecha() throws {
        XCTAssertEqual(Reglas.cuando(try actividad(1), ahora: viernes), "Sin fecha")
    }

    func testCuandoDeVariosDiasUsaLaFraseDelServidor() throws {
        let periodo: [String: Any] = ["etiqueta": "Día 3 de 10 · termina vie 25 dic"]
        let a = try actividad(1, ["periodo": periodo, "fechaInicio": "2026-12-18T16:30:00.000Z"])
        XCTAssertEqual(Reglas.cuando(a, ahora: viernes), "Día 3 de 10 · termina vie 25 dic")
    }

    func testCuandoEmpiezaHoyDiceLaHora() throws {
        let a = try actividad(1, ["fechaInicio": "2026-12-18T16:30:00.000Z"])
        XCTAssertEqual(Reglas.cuando(a, ahora: viernes), "Inicia hoy 10:30")
    }

    func testTiempoConPlanYRealOSoloElEstimado() throws {
        let conReal = try actividad(1, ["minutosPlan": 120, "minutosReales": 37])
        XCTAssertEqual(Reglas.tiempo(conReal), ActividadesSemaforo.planRealTexto(plan: 120, real: 37))
        XCTAssertTrue((Reglas.tiempo(conReal) ?? "").hasPrefix("Plan"))
        let estimada = try actividad(2, ["tiempoEstimadoMin": 90, "tiempoMaximoMin": 180])
        XCTAssertEqual(
            Reglas.tiempo(estimada),
            ActividadesTexto.minutos(90) + " · tope " + ActividadesTexto.minutos(180)
        )
        XCTAssertNil(Reglas.tiempo(try actividad(3)))
    }

    func testCuandoYTiempoSeUnenConPunto() throws {
        let a = try actividad(1, ["fechaInicio": "2026-12-18T16:30:00.000Z", "tiempoEstimadoMin": 90])
        XCTAssertEqual(
            Reglas.cuandoYTiempo(a, ahora: viernes),
            "Inicia hoy 10:30 · " + ActividadesTexto.minutos(90)
        )
    }

    // MARK: La palabra de color

    func testLaAlertaSigueElOrdenDeSiempre() throws {
        XCTAssertNil(Reglas.alerta(try actividad(1)))
        XCTAssertEqual(
            Reglas.alerta(try actividad(2, ["prioridad": "urgente"])),
            Reglas.Alerta(texto: "Urgente", gravedad: .peligro)
        )
        XCTAssertEqual(
            Reglas.alerta(try actividad(3, ["semaforo": "amarillo"])),
            Reglas.Alerta(texto: "Por vencer", gravedad: .aviso)
        )
        // El semáforo en rojo le gana a la urgencia.
        XCTAssertEqual(
            Reglas.alerta(try actividad(4, ["semaforo": "rojo", "prioridad": "urgente"])),
            Reglas.Alerta(texto: "Atrasada", gravedad: .peligro)
        )
        // En verde («En tiempo») no se dice nada.
        XCTAssertNil(Reglas.alerta(try actividad(5, ["semaforo": "verde"])))
        XCTAssertEqual(
            Reglas.alerta(try actividad(6, ["porRepartir": true, "semaforo": "rojo"])),
            Reglas.Alerta(texto: "Por repartir", gravedad: .aviso)
        )
        XCTAssertEqual(
            Reglas.alerta(try actividad(7, ["estatus": "Rechazada", "porRepartir": true])),
            Reglas.Alerta(texto: "Te la regresaron", gravedad: .peligro)
        )
    }

    // MARK: Evidencia

    func testEvidenciaDiceLosPasosHechos() throws {
        let total = CoreEvidence.steps(for: "servicio").count
        let sinEmpezar = try actividad(1, ["coreKind": "servicio", "evidenceStatus": CoreEvidence.entryPhoto])
        XCTAssertEqual(Reglas.evidenciaTexto(sinEmpezar), "0 de \(total) pasos")
        XCTAssertEqual(Reglas.avanceEvidencia(sinEmpezar), 0)
        XCTAssertNotNil(Reglas.sigueTexto(sinEmpezar))
        XCTAssertTrue((Reglas.sigueTexto(sinEmpezar) ?? "").hasPrefix("Sigue: "))
    }

    func testEvidenciaCompletaYSinEmpezar() throws {
        let total = CoreEvidence.steps(for: "servicio").count
        let lista = try actividad(1, ["coreKind": "servicio", "evidenceStatus": CoreEvidence.completed])
        XCTAssertEqual(Reglas.evidenciaTexto(lista), "\(total) de \(total) pasos")
        XCTAssertEqual(Reglas.avanceEvidencia(lista), 1)
        XCTAssertNil(Reglas.sigueTexto(lista))
        let sinDato = try actividad(2)
        XCTAssertNil(Reglas.evidenciaTexto(sinDato))
        XCTAssertNil(Reglas.avanceEvidencia(sinDato))
        XCTAssertNil(Reglas.sigueTexto(sinDato))
    }

    func testElTituloDeLaColaLlevaLaCuenta() {
        XCTAssertEqual(Reglas.tituloCola(3), "En cola · 3")
    }

    func testLaNumeroUnoConservaSuBotonSiOtraEsLaProtagonista() {
        // La protagonista es la #1: su botón ya va en la tarjeta grande.
        XCTAssertFalse(Reglas.muestraAccionEnFila(index: 0, id: 7, protagonistaId: 7))
        // Otra va corriendo: la #1 (fila 0) sigue con su botón lleno.
        XCTAssertTrue(Reglas.muestraAccionEnFila(index: 0, id: 7, protagonistaId: 9))
        // Sin protagonista a la vista (búsqueda, filtros): la #1 visible lo lleva.
        XCTAssertTrue(Reglas.muestraAccionEnFila(index: 0, id: 7, protagonistaId: nil))
        // Las demás filas nunca llevan botón.
        XCTAssertFalse(Reglas.muestraAccionEnFila(index: 1, id: 8, protagonistaId: 9))
        XCTAssertFalse(Reglas.muestraAccionEnFila(index: 3, id: 8, protagonistaId: nil))
    }

    func testLaLineaDeTiempoSinEmpezarDiceCuandoToca() throws {
        let hoy = try actividad(1, ["fechaInicio": "2026-12-18T16:30:00.000Z"])
        XCTAssertEqual(Reglas.lineaTiempo(hoy, corre: false, ahora: viernes).valor, "Inicia hoy 10:30")
        // De otro día no dice «hoy» a ciegas.
        let otroDia = try actividad(2, ["fechaInicio": "2026-12-22T16:30:00.000Z"])
        let valor = Reglas.lineaTiempo(otroDia, corre: false, ahora: viernes).valor
        XCTAssertTrue(valor.hasPrefix("Inicia"))
        XCTAssertFalse(valor.contains("hoy"))
        XCTAssertNotEqual(valor, "Programada para hoy")
    }

    func testCorriendoLaLineaDeTiempoEsElPlan() throws {
        let sinPlan = try actividad(1, ["enCurso": true])
        let linea = Reglas.lineaTiempo(sinPlan, corre: true, ahora: viernes)
        XCTAssertFalse(linea.valor.hasPrefix("Inicia"))
        XCTAssertNil(linea.apoyo)
    }

    func testCadaAccionTieneSuIcono() {
        XCTAssertEqual(Reglas.iconoDeAccion(.iniciar), "play.fill")
        XCTAssertEqual(Reglas.iconoDeAccion(.continuar), "camera")
        XCTAssertEqual(Reglas.iconoDeAccion(.corregir), "camera")
        XCTAssertEqual(Reglas.iconoDeAccion(.repartir), "paperplane")
        XCTAssertEqual(Reglas.iconoDeAccion(.ver), "info.circle")
        XCTAssertEqual(Reglas.iconoDeAccion(.abrir), "info.circle")
    }

    func testElMenuDeOrdenSoloSaleSiHayAdondeMover() {
        XCTAssertFalse(Reglas.hayMovimientos(index: 0, total: 1))
        XCTAssertTrue(Reglas.hayMovimientos(index: 0, total: 2))
        XCTAssertTrue(Reglas.hayMovimientos(index: 1, total: 2))
        XCTAssertTrue(Reglas.hayMovimientos(index: 2, total: 5))
    }

    // MARK: Ruta del día: qué se consulta y qué se pinta

    func testSoloSeConsultanLasPrimerasOchoDeLaCola() throws {
        let cola = try (1...10).map { try actividad($0) }
        XCTAssertEqual(Reglas.idsParaDestino(cola), [1, 2, 3, 4, 5, 6, 7, 8])
        XCTAssertEqual(Reglas.idsParaDestino([]), [])
    }

    func testLasParadasSonLasQueTienenCoordenadasEnElOrdenDeLaCola() throws {
        let cola = [try actividad(10), try actividad(20), try actividad(30), try actividad(40)]
        let destinos: [Int: InicioMapaReglas.Destino] = [
            30: destino(19.05, -98.20, "Av. Juárez 12"),
            10: destino(19.04, -98.19),
        ]
        let paradas = Reglas.paradas(cola: cola, destinos: destinos)
        XCTAssertEqual(paradas.map { $0.id }, [10, 30])
        // El número es el lugar en la cola, el mismo de la lista.
        XCTAssertEqual(paradas.map { $0.numero }, [1, 3])
        XCTAssertEqual(paradas[1].direccion, "Av. Juárez 12")
        XCTAssertNil(paradas[0].direccion)
        XCTAssertEqual(paradas[0].punto, punto(19.04, -98.19))
    }

    func testNingunaParadaSinDestinos() throws {
        let cola = [try actividad(1), try actividad(2)]
        XCTAssertEqual(Reglas.paradas(cola: cola, destinos: [:]), [])
    }

    func testLaNovenaActividadNoEntraAlMapa() throws {
        let cola = try (1...9).map { try actividad($0) }
        let destinos: [Int: InicioMapaReglas.Destino] = [9: destino(19.0, -98.0), 1: destino(19.1, -98.1)]
        XCTAssertEqual(Reglas.paradas(cola: cola, destinos: destinos).map { $0.id }, [1])
    }

    func testSinUbicacionSoloLasYaConsultadasQueNoTienenLugar() throws {
        let cola = [try actividad(1), try actividad(2), try actividad(3)]
        let destinos: [Int: InicioMapaReglas.Destino] = [1: destino(19.0, -98.0)]
        XCTAssertEqual(
            Reglas.sinUbicacion(cola: cola, destinos: destinos, consultadas: [1, 2, 3]).map { $0.id },
            [2, 3]
        )
        // La 3 todavía se está consultando: no se dice que no tiene lugar.
        XCTAssertEqual(
            Reglas.sinUbicacion(cola: cola, destinos: destinos, consultadas: [1, 2]).map { $0.id },
            [2]
        )
        XCTAssertEqual(Reglas.sinUbicacion(cola: cola, destinos: destinos, consultadas: []), [])
    }

    func testTerminadaLaConsultaLoQueNoSePudoPreguntarTambienSeListaAparte() throws {
        let cola = [try actividad(1), try actividad(2), try actividad(3)]
        let destinos: [Int: InicioMapaReglas.Destino] = [1: destino(19.0, -98.0)]
        // La 3 falló y no está en `consultadas`: con la consulta terminada no desaparece, va en «Sin ubicación».
        XCTAssertEqual(
            Reglas.sinUbicacion(cola: cola, destinos: destinos, consultadas: [1, 2], consultaTerminada: true).map { $0.id },
            [2, 3]
        )
        // Mientras se consulta todavía no se dice nada de las que faltan.
        XCTAssertEqual(
            Reglas.sinUbicacion(cola: cola, destinos: destinos, consultadas: [1, 2], consultaTerminada: false).map { $0.id },
            [2]
        )
    }

    func testLosTextosDeLaRuta() {
        XCTAssertEqual(Reglas.textoParadas(1), "1 parada")
        XCTAssertEqual(Reglas.textoParadas(4), "4 paradas")
        XCTAssertEqual(Reglas.tituloRuta, "Ruta del día")
        XCTAssertEqual(Reglas.textoSinUbicacion(2), "Sin ubicación · 2")
        XCTAssertFalse(Reglas.vacioDeRuta.titulo.isEmpty)
        XCTAssertFalse(Reglas.vacioDeFiltros.detalle.isEmpty)
    }

    func testVozDeUnaParada() throws {
        let cola = [try actividad(1, ["titulo": "Cableado de nodos", "cliente": "Clínica Santa Elena"]), try actividad(2)]
        let paradas = Reglas.paradas(cola: cola, destinos: [1: destino(19.0, -98.0), 2: destino(19.1, -98.1)])
        XCTAssertEqual(Reglas.vozParada(paradas[0], cola: cola), "Parada 1: Cableado de nodos, Clínica Santa Elena")
        XCTAssertEqual(Reglas.vozParada(paradas[1], cola: cola), "Parada 2: Actividad")
    }

    // MARK: Ruta del día: el encuadre

    func testElEncuadreDejaVerTodasLasParadas() {
        let paradas = [
            Reglas.Parada(numero: 1, id: 1, punto: punto(19.00, -98.20), direccion: nil),
            Reglas.Parada(numero: 2, id: 2, punto: punto(19.10, -98.10), direccion: nil),
        ]
        let encuadre = Reglas.encuadreRuta(paradas, propia: nil)
        XCTAssertNotNil(encuadre)
        XCTAssertEqual(encuadre?.centroLat ?? 0, 19.05, accuracy: 0.0001)
        XCTAssertEqual(encuadre?.centroLng ?? 0, -98.15, accuracy: 0.0001)
        // Con un margen: el cuadro es más grande que la separación entre las paradas.
        XCTAssertGreaterThan(encuadre?.deltaLat ?? 0, 0.10)
        XCTAssertGreaterThan(encuadre?.deltaLng ?? 0, 0.10)
    }

    func testElEncuadreIncluyeDondeEstaQuienMira() {
        let paradas = [Reglas.Parada(numero: 1, id: 1, punto: punto(19.00, -98.20), direccion: nil)]
        let solo = Reglas.encuadreRuta(paradas, propia: nil)
        let conPropia = Reglas.encuadreRuta(paradas, propia: punto(19.20, -98.20))
        XCTAssertGreaterThan(conPropia?.deltaLat ?? 0, solo?.deltaLat ?? 0)
    }

    func testSinParadasNoHayEncuadre() {
        XCTAssertNil(Reglas.encuadreRuta([], propia: nil))
    }

    // MARK: Distancia

    func testDistanciaEnMetrosDe10En10() {
        XCTAssertEqual(Reglas.textoDistancia(metros: 350), "A 350 m")
        XCTAssertEqual(Reglas.textoDistancia(metros: 347), "A 350 m")
        XCTAssertEqual(Reglas.textoDistancia(metros: 84), "A 80 m")
        XCTAssertEqual(Reglas.textoDistancia(metros: 2), "A 10 m")
    }

    func testDistanciaEnKilometrosConComaDecimal() {
        XCTAssertEqual(Reglas.textoDistancia(metros: 1234), "A 1,2 km")
        XCTAssertEqual(Reglas.textoDistancia(metros: 18_400), "A 18,4 km")
        // 996 m no se dice «1000 m».
        XCTAssertEqual(Reglas.textoDistancia(metros: 996), "A 1,0 km")
    }

    func testDistanciaRaraNoDiceNada() {
        XCTAssertEqual(Reglas.textoDistancia(metros: -1), "")
        XCTAssertEqual(Reglas.textoDistancia(metros: .nan), "")
        XCTAssertEqual(Reglas.textoDistancia(metros: .infinity), "")
    }

    func testCercaniaDelLugar() {
        let lugar = punto(19.0432, -98.1981)
        XCTAssertNil(Reglas.textoCercania(lugar: lugar, propia: nil))
        XCTAssertEqual(Reglas.textoCercania(lugar: lugar, propia: lugar), "Ya estás en el sitio")
        let lejos = Reglas.textoCercania(lugar: lugar, propia: punto(19.1432, -98.1981))
        XCTAssertTrue((lejos ?? "").hasPrefix("A "))
        XCTAssertTrue((lejos ?? "").hasSuffix(" km"))
    }

    // MARK: Ficha de la actividad: anillos de tiempo y evidencia

    private func medidor(plan: Double?, real: Double?, tope: Double? = nil) -> ActividadTiempoRules.Medidor {
        ActividadTiempoRules.medidor(minutosPlan: plan, minutosReales: real, tiempoMaximoMin: tope)
    }

    private func paso(_ id: String, _ estado: ActivityDockRules.PasoEstado) -> ActivityDockRules.Paso {
        ActivityDockRules.Paso(step: id, label: "Paso \(id)", estado: estado, detalle: "")
    }

    func testLaCifraDelAnilloPartePorUnidad() {
        let m = medidor(plan: 120, real: 36)
        XCTAssertEqual(ActividadFichaReglas.tiempoCentro(m).cifra, "36")
        XCTAssertEqual(ActividadFichaReglas.tiempoCentro(m).unidad, "min")
        let largo = medidor(plan: 240, real: 65)
        XCTAssertEqual(ActividadFichaReglas.tiempoCentro(largo).cifra, "1:05")
        XCTAssertEqual(ActividadFichaReglas.tiempoCentro(largo).unidad, "h")
        let nada = medidor(plan: nil, real: nil)
        XCTAssertEqual(ActividadFichaReglas.tiempoCentro(nada).cifra, "0")
    }

    func testElPlanSeDiceEnPalabras() {
        XCTAssertEqual(ActividadFichaReglas.tiempoValor(medidor(plan: 120, real: 10)), "Plan 2 h")
        XCTAssertEqual(ActividadFichaReglas.tiempoValor(medidor(plan: nil, real: 10)), "Sin plan")
    }

    func testElApoyoDelTiempoEmpiezaConMayuscula() {
        XCTAssertEqual(ActividadFichaReglas.tiempoApoyo(medidor(plan: 120, real: 30)), "Va en tiempo")
    }

    func testPasadoDelPlanSoloSiYaSePaso() {
        XCTAssertFalse(ActividadFichaReglas.pasadoDelPlan(medidor(plan: 120, real: 30)))
        XCTAssertTrue(ActividadFichaReglas.pasadoDelPlan(medidor(plan: 120, real: 130)))
        XCTAssertTrue(ActividadFichaReglas.pasadoDelPlan(medidor(plan: 120, real: 400)))
    }

    func testLaEvidenciaCuentaLosPasosHechos() {
        let pasos = [paso("a", .hecho), paso("b", .hecho), paso("c", .actual), paso("d", .pendiente)]
        XCTAssertEqual(ActividadFichaReglas.evidenciaAvance(pasos), 0.5)
        XCTAssertEqual(ActividadFichaReglas.evidenciaValor(pasos), "2 de 4 pasos")
        XCTAssertEqual(ActividadFichaReglas.evidenciaApoyo(pasos), "Sigue: Paso c")
    }

    func testSinPasosNoHayDatosDeEvidencia() {
        XCTAssertNil(ActividadFichaReglas.evidenciaAvance([]))
        XCTAssertNil(ActividadFichaReglas.evidenciaValor([]))
        XCTAssertNil(ActividadFichaReglas.evidenciaApoyo([]))
    }

    func testConTodoHechoYaNoHayQueSeguir() {
        let pasos = [paso("a", .hecho), paso("b", .hecho)]
        XCTAssertEqual(ActividadFichaReglas.evidenciaAvance(pasos), 1)
        XCTAssertNil(ActividadFichaReglas.evidenciaApoyo(pasos))
    }

    func testVozDeLosAnillos() {
        let pasos = [paso("a", .hecho), paso("b", .actual)]
        let voz = ActividadFichaReglas.voz(medidor: medidor(plan: 120, real: 36), pasos: pasos)
        XCTAssertTrue(voz.contains("Tiempo 36 min"))
        XCTAssertTrue(voz.contains("Plan 2 h"))
        XCTAssertTrue(voz.contains("Evidencia 1 de 2 pasos"))
        XCTAssertTrue(voz.contains("Sigue: Paso b"))
        let sinPasos = ActividadFichaReglas.voz(medidor: medidor(plan: nil, real: nil), pasos: [])
        XCTAssertFalse(sinPasos.contains("Evidencia"))
    }

    func testDibujoDeLaFilaSegunVertiente() throws {
        XCTAssertEqual(Reglas.dibujo(try actividad(1, ["titulo": "Traslado a bodega", "proyecto": "IPADE"])), "operativo")
        XCTAssertEqual(Reglas.dibujo(try actividad(2, ["titulo": "Cableado", "proyecto": "IPADE"])), "barras")
        XCTAssertEqual(Reglas.dibujo(try actividad(3, ["titulo": "NVR", "cliente": "Hotel Casa Azul"])), "servicios")
        XCTAssertEqual(Reglas.dibujo(try actividad(4, ["titulo": "Inventario"])), "actividades")
    }

    // MARK: Tarjeta «Ahora» compacta (maqueta v4)

    func testLineaAhoraCorriendoDiceAhoraTiempoYSemaforo() throws {
        let a = try actividad(1, ["titulo": "Cableado", "enCurso": true, "semaforo": "verde"])
        let linea = Reglas.lineaAhora(a, segundos: 37 * 60)
        XCTAssertTrue(linea.hasPrefix("Ahora · "), linea)
        XCTAssertTrue(linea.contains("37"), linea)
        XCTAssertTrue(linea.hasSuffix(" · en tiempo"), linea)
    }

    func testLineaAhoraEnPausa() throws {
        let a = try actividad(1, ["titulo": "Cableado", "enPausa": true])
        XCTAssertTrue(Reglas.lineaAhora(a, segundos: nil).hasPrefix("En pausa"))
    }

    func testPausaEnTarjetaSoloConMiRelojCorriendo() throws {
        XCTAssertTrue(Reglas.pausaEnTarjeta(try actividad(1, ["enCurso": true, "estatus": "En proceso"])))
        XCTAssertFalse(Reglas.pausaEnTarjeta(try actividad(2, ["enCurso": false])))
        XCTAssertFalse(Reglas.pausaEnTarjeta(try actividad(3, ["enCurso": true, "despachador": true])))
        XCTAssertFalse(Reglas.pausaEnTarjeta(try actividad(4, ["enCurso": true, "enPausa": true])))
    }
}
