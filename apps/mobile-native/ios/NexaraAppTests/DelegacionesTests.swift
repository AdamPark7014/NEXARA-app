import XCTest
@testable import NexaraApp

// MARK: - Pruebas de «Cuando no esté» (dirección v2, punto 6)
//
// El JSON del contrato (`direccion-v2/API-v2.md` §1) se lee con el mismo DTO de la app; los textos («del 7 al
// 14 dic», «Cubres a Luis · hasta el 14 dic»), la validación del formulario con las palabras de la API, el filtro de
// personas, los errores 403/404 y el demo (delegar, cancelar, repetir sin duplicar). Son reglas puras: no dependen de
// la pantalla, de la zona del simulador ni de la hora (las fechas se pasan como `AAAA-MM-DD`). Escritas sin Mac; las
// corre el trabajo «iOS · pruebas unitarias».

final class DelegacionesTests: XCTestCase {

    // MARK: Datos

    private let delegacionDelContrato = """
    {
      "id": 101,
      "delegador": { "id": 1, "nombre": "Luis" },
      "delegado": { "id": 3, "nombre": "Sofía" },
      "desde": "2026-12-07",
      "hasta": "2026-12-14",
      "motivo": "Viaje a Monterrey",
      "estado": "programada",
      "canceladaAt": null,
      "canceladaPorId": null,
      "creadaAt": "2026-12-04T18:00:00.000Z"
    }
    """

    private func persona(_ id: Int, _ nombre: String) -> DelegacionPersona {
        DelegacionPersona(id: id, nombre: nombre)
    }

    /// Valeria delegó en Luis Fernando del 7 al 14 de diciembre.
    private func dada(estado: DelegacionEstado = .programada) -> Delegacion {
        Delegacion(
            id: 101,
            delegador: persona(1, "Valeria Montes Rivera"),
            delegado: persona(108, "Luis Fernando Torres"),
            desde: "2026-12-07",
            hasta: "2026-12-14",
            motivo: "Viaje a Monterrey",
            estado: estado
        )
    }

    /// Luis Fernando le delegó a Valeria del 7 al 14 de diciembre.
    private func recibida(estado: DelegacionEstado) -> Delegacion {
        Delegacion(
            id: 102,
            delegador: persona(108, "Luis Fernando Torres"),
            delegado: persona(1, "Valeria Montes Rivera"),
            desde: "2026-12-07",
            hasta: "2026-12-14",
            motivo: "",
            estado: estado
        )
    }

    // MARK: El JSON del contrato

    func testLeeLaDelegacionDelContratoConTodosSusCampos() throws {
        let leida = try JSONDecoder().decode(Delegacion.self, from: Data(delegacionDelContrato.utf8))
        XCTAssertEqual(leida.id, 101)
        XCTAssertEqual(leida.delegador, persona(1, "Luis"))
        XCTAssertEqual(leida.delegado, persona(3, "Sofía"))
        XCTAssertEqual(leida.desde, "2026-12-07")
        XCTAssertEqual(leida.hasta, "2026-12-14")
        XCTAssertEqual(leida.motivo, "Viaje a Monterrey")
        XCTAssertEqual(leida.estado, .programada)
        XCTAssertNil(leida.canceladaAt)
        XCTAssertNil(leida.canceladaPorId)
        XCTAssertEqual(leida.creadaAt, "2026-12-04T18:00:00.000Z")
    }

    func testLeeUnaCanceladaConQuienYCuandoLaCancelo() throws {
        let json = """
        {"id": 9, "delegador": {"id": 1, "nombre": "Luis"}, "delegado": {"id": 3, "nombre": "Sofía"},
         "desde": "2026-12-07", "hasta": "2026-12-14", "motivo": "Viaje", "estado": "cancelada",
         "canceladaAt": "2026-12-05T10:00:00.000Z", "canceladaPorId": 1, "creadaAt": "2026-12-04T18:00:00.000Z"}
        """
        let leida = try JSONDecoder().decode(Delegacion.self, from: Data(json.utf8))
        XCTAssertEqual(leida.estado, .cancelada)
        XCTAssertEqual(leida.canceladaAt, "2026-12-05T10:00:00.000Z")
        XCTAssertEqual(leida.canceladaPorId, 1)
    }

    func testLeeMiasConLasDadasYLasRecibidas() throws {
        let json = """
        {"hoy": "2026-12-04",
         "dadas": [\(delegacionDelContrato)],
         "recibidas": [{"id": 102, "delegador": {"id": 8, "nombre": "Mariana"}, "delegado": {"id": 1, "nombre": "Valeria"},
                        "desde": "2026-12-03", "hasta": "2026-12-06", "motivo": "Capacitación", "estado": "vigente"}]}
        """
        let mias = try DelegacionesRepository.leerMias(Data(json.utf8))
        XCTAssertEqual(mias.hoy, "2026-12-04")
        XCTAssertEqual(mias.dadas.map { $0.id }, [101])
        XCTAssertEqual(mias.recibidas.map { $0.id }, [102])
        XCTAssertEqual(mias.recibidas.first?.estado, .vigente)
        XCTAssertEqual(mias.recibidas.first?.delegador?.nombre, "Mariana")
    }

    func testUnaFilaMalaNoTumbaLaListaNiUnEstadoRaroLaMuestra() throws {
        let json = """
        {"hoy": "2026-12-04",
         "dadas": [\(delegacionDelContrato),
                   {"nombre": "esta no trae id"},
                   {"id": 102, "estado": "rara", "desde": "2026-12-01", "hasta": "2026-12-02"}],
         "recibidas": []}
        """
        let mias = try DelegacionesRepository.leerMias(Data(json.utf8))
        XCTAssertEqual(mias.dadas.map { $0.id }, [101, 102])
        // Lo que la app no conoce se trata como vencida: no sale en la tarjeta ni se puede cancelar.
        XCTAssertEqual(mias.dadas[1].estado, .vencida)
        XCTAssertNil(mias.dadas[1].delegador)
        XCTAssertEqual(mias.dadas[1].motivo, "")
        XCTAssertEqual(CuandoNoEsteRules.activas(mias.dadas).map { $0.id }, [101])
    }

    func testTolerasNumerosComoTextoYFechasConHora() throws {
        let json = """
        {"id": "103", "delegador": {"id": "1", "nombre": "Luis"}, "delegado": {"id": 3, "nombre": "Sofía"},
         "desde": "2026-12-07T00:00:00.000Z", "hasta": "2026-12-14T00:00:00.000Z", "motivo": "Viaje", "estado": "VIGENTE"}
        """
        let leida = try JSONDecoder().decode(Delegacion.self, from: Data(json.utf8))
        XCTAssertEqual(leida.id, 103)
        XCTAssertEqual(leida.delegador?.id, 1)
        XCTAssertEqual(leida.desde, "2026-12-07")
        XCTAssertEqual(leida.hasta, "2026-12-14")
        XCTAssertEqual(leida.estado, .vigente)
    }

    func testUnaRespuestaVaciaSeLeeComoSinNada() throws {
        let mias = try DelegacionesRepository.leerMias(Data("{}".utf8))
        XCTAssertNil(mias.hoy)
        XCTAssertTrue(mias.dadas.isEmpty)
        XCTAssertTrue(mias.recibidas.isEmpty)
        XCTAssertThrowsError(try DelegacionesRepository.leerDelegacion(Data("{}".utf8)))
    }

    func testElCuerpoDeCrearLlevaLasCuatroClavesDelContrato() throws {
        let cuerpo = DelegacionNueva(delegadoId: 3, desde: "2026-12-07", hasta: "2026-12-14", motivo: "Viaje a Monterrey")
        let data = try JSONEncoder().encode(cuerpo)
        let objeto = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(Set(objeto.keys), ["delegadoId", "desde", "hasta", "motivo"])
        XCTAssertEqual(objeto["delegadoId"] as? Int, 3)
        XCTAssertEqual(objeto["desde"] as? String, "2026-12-07")
        XCTAssertEqual(objeto["hasta"] as? String, "2026-12-14")
        XCTAssertEqual(objeto["motivo"] as? String, "Viaje a Monterrey")
    }

    // MARK: Fechas de México

    func testElRangoSeDiceComoLaMaqueta() {
        XCTAssertEqual(DiaMx.rango("2026-12-07", "2026-12-14"), "del 7 al 14 dic")
        XCTAssertEqual(DiaMx.rango("2026-11-28", "2026-12-04"), "del 28 nov al 4 dic")
        XCTAssertEqual(DiaMx.rango("2026-12-07", "2026-12-07"), "el 7 dic")
        XCTAssertEqual(DiaMx.rango("2026-12-28", "2027-01-04"), "del 28 dic 2026 al 4 ene 2027")
        // Si «hoy» es de otro año, el año va escrito para que nadie lo confunda con el actual.
        XCTAssertEqual(DiaMx.rango("2027-01-07", "2027-01-14", hoy: "2026-12-04"), "del 7 al 14 ene 2027")
        XCTAssertEqual(DiaMx.rango("2026-12-07", "2026-12-14", hoy: "2026-12-04"), "del 7 al 14 dic")
        XCTAssertEqual(DiaMx.rango("mal", "peor"), "del mal al peor")
    }

    func testUnDiaSeDiceCortoYNuncaEnISO() {
        XCTAssertEqual(DiaMx.corto("2026-12-14"), "14 dic")
        XCTAssertEqual(DiaMx.corto("2026-12-07T00:00:00.000Z"), "7 dic")
        XCTAssertEqual(DiaMx.corto("2027-01-05", hoy: "2026-12-04"), "5 ene 2027")
        XCTAssertEqual(DiaMx.corto("no es fecha"), "no es fecha")
        XCTAssertEqual(DiaMx.meses.count, 12)
    }

    func testLasFechasSeCuentanSinElCalendarioDelTelefono() {
        XCTAssertNil(DiaMx.analizar("2026-02-30"))
        XCTAssertNil(DiaMx.analizar("2026-13-01"))
        XCTAssertNil(DiaMx.analizar("2027-02-29"))
        XCTAssertNotNil(DiaMx.analizar("2028-02-29"))
        XCTAssertNil(DiaMx.analizar("26-12-04"))
        XCTAssertNil(DiaMx.analizar(""))
        XCTAssertNil(DiaMx.analizar(nil))
        XCTAssertEqual(DiaMx.analizar("2026-12-04T10:00:00Z"), DiaMx.Dia(anio: 2026, mes: 12, dia: 4))

        XCTAssertEqual(DiaMx.sumar("2026-12-04", dias: 3), "2026-12-07")
        XCTAssertEqual(DiaMx.sumar("2026-12-30", dias: 5), "2027-01-04")
        XCTAssertEqual(DiaMx.sumar("2026-03-01", dias: -1), "2026-02-28")
        XCTAssertEqual(DiaMx.sumar("2028-03-01", dias: -1), "2028-02-29")
        XCTAssertNil(DiaMx.sumar("x", dias: 1))

        XCTAssertEqual(DiaMx.entre("2026-12-07", "2026-12-14"), 7)
        XCTAssertEqual(DiaMx.entre("2026-12-14", "2026-12-07"), -7)
        XCTAssertEqual(DiaMx.entre("2026-12-07", "2027-03-06"), 89)
        XCTAssertNil(DiaMx.entre("2026-12-07", "x"))

        let epoca = DiaMx.Dia(anio: 1970, mes: 1, dia: 1)
        XCTAssertEqual(DiaMx.serie(epoca), 0)
        XCTAssertEqual(DiaMx.desdeSerie(0), epoca)
        let hoyComoDia = DiaMx.Dia(anio: 2026, mes: 12, dia: 4)
        XCTAssertEqual(DiaMx.serie(hoyComoDia), 20_791)
        XCTAssertEqual(DiaMx.desdeSerie(DiaMx.serie(hoyComoDia)), hoyComoDia)
        XCTAssertEqual(DiaMx.texto(DiaMx.Dia(anio: 2026, mes: 3, dia: 9)), "2026-03-09")
    }

    // MARK: Cada delegación, como la pide la maqueta

    func testLoQueDelegueSeDiceConElNombreYElRango() {
        let programada = dada()
        XCTAssertEqual(CuandoNoEsteRules.titularDada(programada), "Luis cubre tus aprobaciones del 7 al 14 dic")
        XCTAssertEqual(CuandoNoEsteRules.etiquetaDeEstado(programada), "Empieza el 7 dic")
        XCTAssertEqual(CuandoNoEsteRules.motivoVisible(programada), "Viaje a Monterrey")
        XCTAssertEqual(
            CuandoNoEsteRules.descripcion(titular: CuandoNoEsteRules.titularDada(programada), delegacion: programada),
            "Luis cubre tus aprobaciones del 7 al 14 dic. Viaje a Monterrey. Empieza el 7 dic"
        )
    }

    func testLoQueMeDelegaronSeDiceHastaCuando() {
        XCTAssertEqual(CuandoNoEsteRules.titularRecibida(recibida(estado: .vigente)), "Cubres a Luis · hasta el 14 dic")
        XCTAssertEqual(CuandoNoEsteRules.titularRecibida(recibida(estado: .programada)), "Cubrirás a Luis · del 7 al 14 dic")
        // Sin motivo no queda un punto suelto.
        let programada = recibida(estado: .programada)
        XCTAssertEqual(
            CuandoNoEsteRules.descripcion(titular: CuandoNoEsteRules.titularRecibida(programada), delegacion: programada),
            "Cubrirás a Luis · del 7 al 14 dic. Empieza el 7 dic"
        )
    }

    func testElEstadoSeEscribeEnPalabrasDeCampo() {
        XCTAssertEqual(CuandoNoEsteRules.etiquetaDeEstado(dada(estado: .vigente)), "Vigente")
        XCTAssertEqual(CuandoNoEsteRules.etiquetaDeEstado(dada(estado: .vencida)), "Terminó")
        XCTAssertEqual(CuandoNoEsteRules.etiquetaDeEstado(dada(estado: .cancelada)), "Cancelada")
        XCTAssertEqual(CuandoNoEsteRules.etiquetaDeEstado(dada(estado: .programada), hoy: "2027-01-01"), "Empieza el 7 dic 2026")
    }

    func testElPrimerNombreEsElDeLaFrase() {
        XCTAssertEqual(CuandoNoEsteRules.primerNombre("Luis Fernando Torres"), "Luis")
        XCTAssertEqual(CuandoNoEsteRules.primerNombre("  Sofía  "), "Sofía")
        XCTAssertEqual(CuandoNoEsteRules.primerNombre(nil), "Alguien")
        XCTAssertEqual(CuandoNoEsteRules.primerNombre("   "), "Alguien")
    }

    func testSoloSeMuestraLoProgramadoYVigenteYPorFecha() {
        let lista = [
            Delegacion(id: 5, desde: "2026-12-03", hasta: "2026-12-09", estado: .vigente),
            Delegacion(id: 2, desde: "2026-12-07", hasta: "2026-12-14", estado: .programada),
            Delegacion(id: 3, desde: "2026-11-01", hasta: "2026-11-05", estado: .vencida),
            Delegacion(id: 4, desde: "2026-12-08", hasta: "2026-12-10", estado: .cancelada),
            Delegacion(id: 1, desde: "2026-12-07", hasta: "2026-12-12", estado: .programada),
        ]
        XCTAssertEqual(CuandoNoEsteRules.activas(lista).map { $0.id }, [5, 1, 2])
        XCTAssertTrue(CuandoNoEsteRules.sePuedeCancelar(dada(estado: .programada)))
        XCTAssertTrue(CuandoNoEsteRules.sePuedeCancelar(dada(estado: .vigente)))
        XCTAssertFalse(CuandoNoEsteRules.sePuedeCancelar(dada(estado: .vencida)))
        XCTAssertFalse(CuandoNoEsteRules.sePuedeCancelar(dada(estado: .cancelada)))
    }

    func testLosTextosDeCancelarYDelAvisoSonLosDeLaMaqueta() {
        XCTAssertEqual(CuandoNoEsteRules.tituloDeCancelacion, "¿Cancelar la delegación?")
        XCTAssertEqual(CuandoNoEsteRules.mensajeDeCancelacion(dada()), "Lo que Luis ya decidió no se toca.")
        XCTAssertEqual(CuandoNoEsteRules.mensajeDeCancelacion(nil), "Lo que Alguien ya decidió no se toca.")
        XCTAssertEqual(CuandoNoEsteRules.avisoDeCreada(dada(estado: .programada)), "Listo: Luis cubrirá tus aprobaciones del 7 al 14 dic.")
        XCTAssertEqual(CuandoNoEsteRules.avisoDeCreada(dada(estado: .vigente)), "Listo: Luis cubre tus aprobaciones del 7 al 14 dic.")
        XCTAssertEqual(
            CuandoNoEsteRules.textoVacio,
            "No hay nadie cubriéndote. Cuando salgas de viaje, delega tus aprobaciones."
        )
        XCTAssertEqual(CuandoNoEsteRules.textoDelBoton, "Delegar mis aprobaciones")
    }

    // MARK: Validación del formulario

    private let hoy = "2026-12-04"

    private func problema(
        persona: Int? = 3,
        yo: Int? = 1,
        desde: String = "2026-12-07",
        hasta: String = "2026-12-14",
        motivo: String = "Viaje a Monterrey"
    ) -> String? {
        CuandoNoEsteRules.errorDelegacion(delegadoId: persona, miId: yo, desde: desde, hasta: hasta, motivo: motivo, hoy: hoy)
    }

    func testUnFormularioBienLlenoNoTieneProblema() {
        XCTAssertNil(problema())
        // Puede empezar hoy y durar un solo día.
        XCTAssertNil(problema(desde: "2026-12-04", hasta: "2026-12-04"))
    }

    func testSinPersonaOEligiendoseASiMismoElMensajeEsElDeLaApi() {
        XCTAssertEqual(problema(persona: nil), "Elige a quién le delegas tus aprobaciones.")
        XCTAssertEqual(problema(persona: 1, yo: 1), "No puedes delegarte tus propias aprobaciones.")
        // Primero la persona, aunque las fechas también estén mal.
        XCTAssertEqual(problema(persona: nil, desde: "2026-02-30"), "Elige a quién le delegas tus aprobaciones.")
    }

    func testLasFechasQueNoExistenNiSePuedenMandar() {
        XCTAssertEqual(problema(desde: "2026-02-30"), "Indica desde y hasta con una fecha válida (AAAA-MM-DD).")
        XCTAssertEqual(problema(hasta: ""), "Indica desde y hasta con una fecha válida (AAAA-MM-DD).")
    }

    func testNoSePuedeEmpezarEnElPasadoNiTerminarAntesDeEmpezar() {
        XCTAssertEqual(problema(desde: "2026-12-03", hasta: "2026-12-10"), "La delegación no puede empezar en el pasado.")
        XCTAssertEqual(problema(desde: "2026-12-14", hasta: "2026-12-07"), "La fecha final no puede ser anterior a la inicial.")
    }

    func testDuraComoMaximoNoventaDiasContandoLosDosExtremos() {
        // Del 7 de diciembre al 6 de marzo son exactamente 90 días; un día más ya no cabe.
        XCTAssertEqual(CuandoNoEsteRules.diasDeDelegacion(desde: "2026-12-07", hasta: "2027-03-06"), 90)
        XCTAssertNil(problema(desde: "2026-12-07", hasta: "2027-03-06"))
        XCTAssertEqual(
            problema(desde: "2026-12-07", hasta: "2027-03-07"),
            "Una delegación dura máximo 90 días; renuévala al terminar."
        )
        XCTAssertEqual(CuandoNoEsteRules.diasDeDelegacion(desde: "2026-12-07", hasta: "2026-12-14"), 8)
        XCTAssertEqual(CuandoNoEsteRules.diasDeDelegacion(desde: "2026-12-07", hasta: "2026-12-07"), 1)
        XCTAssertEqual(CuandoNoEsteRules.diasDeDelegacion(desde: "x", hasta: "2026-12-07"), 0)
    }

    func testElMotivoLlevaDeTresATrescientosCaracteresSinContarLosEspaciosDeLasPuntas() {
        let aviso = "Escribe el motivo (de 3 a 300 caracteres)."
        XCTAssertEqual(problema(motivo: ""), aviso)
        XCTAssertEqual(problema(motivo: "ab"), aviso)
        XCTAssertEqual(problema(motivo: "   ab   "), aviso)
        XCTAssertNil(problema(motivo: "abc"))
        XCTAssertNil(problema(motivo: "   abc   "))
        XCTAssertNil(problema(motivo: String(repeating: "a", count: 300)))
        XCTAssertEqual(problema(motivo: String(repeating: "a", count: 301)), aviso)
    }

    func testElContadorYElRecorteDelMotivo() {
        XCTAssertEqual(CuandoNoEsteRules.contadorDeMotivo("Viaje a Monterrey"), "17/300")
        XCTAssertEqual(CuandoNoEsteRules.contadorDeMotivo("  hola  "), "4/300")
        XCTAssertEqual(CuandoNoEsteRules.contadorDeMotivo(""), "0/300")
        XCTAssertEqual(CuandoNoEsteRules.recortarMotivo("ab"), "ab")
        XCTAssertEqual(CuandoNoEsteRules.recortarMotivo(String(repeating: "a", count: 300)).count, 300)
        XCTAssertEqual(CuandoNoEsteRules.recortarMotivo(String(repeating: "a", count: 305)).count, 300)
        XCTAssertEqual(CuandoNoEsteRules.motivoLimpio("  Viaje \n"), "Viaje")
    }

    func testElResumenDeFechasDiceCuantosDiasSon() {
        XCTAssertEqual(CuandoNoEsteRules.resumenDeFechas(desde: "2026-12-07", hasta: "2026-12-14"), "8 días · del 7 al 14 dic")
        XCTAssertEqual(CuandoNoEsteRules.resumenDeFechas(desde: "2026-12-07", hasta: "2026-12-07"), "1 día · el 7 dic")
        XCTAssertNil(CuandoNoEsteRules.resumenDeFechas(desde: "2026-12-14", hasta: "2026-12-07"))
        XCTAssertNil(CuandoNoEsteRules.resumenDeFechas(desde: "x", hasta: "2026-12-07"))
    }

    // MARK: Personas

    private var equipo: [PersonaAsignable] {
        [
            PersonaAsignable(id: 1, nombre: "Valeria Montes Rivera"),
            PersonaAsignable(id: 105, nombre: "Sofía Martínez Ruiz"),
            PersonaAsignable(id: 107, nombre: "Paola Jiménez Castro"),
            PersonaAsignable(id: 108, nombre: "Luis Fernando Torres"),
        ]
    }

    func testLaBusquedaNoDistingueAcentosNiMayusculasYNoOfreceAUnoMismo() {
        XCTAssertEqual(CuandoNoEsteRules.filtrarPersonas(equipo, consulta: "sofia").map { $0.id }, [105])
        XCTAssertEqual(CuandoNoEsteRules.filtrarPersonas(equipo, consulta: "JIMENEZ").map { $0.id }, [107])
        XCTAssertEqual(CuandoNoEsteRules.filtrarPersonas(equipo, consulta: "  luis ").map { $0.id }, [108])
        XCTAssertEqual(CuandoNoEsteRules.filtrarPersonas(equipo, consulta: "", miId: 1).map { $0.id }, [105, 107, 108])
        XCTAssertEqual(CuandoNoEsteRules.filtrarPersonas(equipo, consulta: "valeria", miId: 1), [])
        XCTAssertEqual(CuandoNoEsteRules.filtrarPersonas(equipo, consulta: "zzz"), [])
    }

    func testSoloSeListanLasPrimerasYElPieDiceQueSeBusque() {
        let muchas = (1...8).map { PersonaAsignable(id: $0, nombre: "Persona \($0)") }
        XCTAssertEqual(CuandoNoEsteRules.visibles(muchas).count, 6)
        XCTAssertEqual(CuandoNoEsteRules.visibles(Array(muchas.prefix(3))).count, 3)
        XCTAssertNil(CuandoNoEsteRules.pieDeLista(total: 6))
        XCTAssertEqual(CuandoNoEsteRules.pieDeLista(total: 7), "Hay más personas; escribe un nombre para buscarlas.")
    }

    // MARK: Errores y quién lo ve

    func testUn403OUn404OcultanLaTarjetaYLoDemasSeMuestra() {
        XCTAssertTrue(CuandoNoEsteRules.esSinPermiso(ApiError.http(403, nil)))
        XCTAssertTrue(CuandoNoEsteRules.esSinPermiso(ApiError.http(404, "no existe")))
        XCTAssertFalse(CuandoNoEsteRules.esSinPermiso(ApiError.http(409, nil)))
        XCTAssertFalse(CuandoNoEsteRules.esSinPermiso(ApiError.http(500, nil)))
        XCTAssertFalse(CuandoNoEsteRules.esSinPermiso(ApiError.transport(URLError(.notConnectedToInternet))))
        XCTAssertFalse(CuandoNoEsteRules.esSinPermiso(CoreError.message("x")))

        XCTAssertEqual(CuandoNoEsteRules.estado(trasError: ApiError.http(403, nil)), .oculto)
        XCTAssertEqual(CuandoNoEsteRules.estado(trasError: ApiError.http(500, nil)), .error("Error del servidor, intenta más tarde."))
        XCTAssertEqual(
            CuandoNoEsteRules.estado(trasError: ApiError.transport(URLError(.notConnectedToInternet))),
            .error(ApiError.noConnectionMessage)
        )
    }

    func testElMensajeDeLaApiSeMuestraTalCualEnCada400403409Y422() {
        func mensaje(_ codigo: Int, _ texto: String) -> String {
            let cuerpo = "{\"statusCode\":\(codigo),\"message\":\"\(texto)\",\"error\":\"x\"}"
            return ApiError.http(codigo, cuerpo).toUserMessage()
        }
        let casos: [(Int, String)] = [
            (400, "Una delegación dura máximo 90 días; renuévala al terminar."),
            (403, "Solo quien aprueba puede delegar sus aprobaciones."),
            (409, "Ya tienes una delegación del 07-12-2026 al 14-12-2026. Cancélala o elige otras fechas."),
            (422, "Sofía no tiene permiso para aprobar; elige a alguien que sí pueda decidir aprobaciones."),
        ]
        for (codigo, texto) in casos {
            XCTAssertEqual(mensaje(codigo, texto), texto)
        }
    }

    func testLaTarjetaSeDibujaSegunLaCargaYQuienEs() {
        let listo = CuandoNoEsteEstado.listo(DelegacionesMias())
        // Cargada, siempre (quien puede delegar ve su botón aunque no haya nada vigente).
        XCTAssertTrue(CuandoNoEsteRules.seDibuja(listo, esDireccion: false))
        XCTAssertTrue(CuandoNoEsteRules.seDibuja(listo, esDireccion: true))
        // Mientras carga o si falla, solo dirección (el resto no la espera).
        XCTAssertTrue(CuandoNoEsteRules.seDibuja(.cargando, esDireccion: true))
        XCTAssertFalse(CuandoNoEsteRules.seDibuja(.cargando, esDireccion: false))
        XCTAssertTrue(CuandoNoEsteRules.seDibuja(.error("x"), esDireccion: true))
        XCTAssertFalse(CuandoNoEsteRules.seDibuja(.error("x"), esDireccion: false))
        // Con 403 o 404, nunca.
        XCTAssertFalse(CuandoNoEsteRules.seDibuja(.oculto, esDireccion: true))
        // Las cuentas de portal no aprueban.
        XCTAssertTrue(CuandoNoEsteRules.muestraBloque(esCliente: false, esSucursal: false))
        XCTAssertFalse(CuandoNoEsteRules.muestraBloque(esCliente: true, esSucursal: false))
        XCTAssertFalse(CuandoNoEsteRules.muestraBloque(esCliente: false, esSucursal: true))
    }

    // MARK: El demo

    private func respuesta(_ metodo: String, _ ruta: String, _ cuerpo: [String: Any]? = nil) throws -> DemoReply {
        var data: Data?
        if let cuerpo { data = try JSONSerialization.data(withJSONObject: cuerpo) }
        return DemoStore.shared.route(method: metodo, path: ruta, query: [:], body: data)
    }

    private func mensajeDe(_ respuesta: DemoReply) -> String {
        ApiError.parseServerErrorBody(String(data: respuesta.data, encoding: .utf8)) ?? ""
    }

    func testElDemoDelegaRepiteSinDuplicarTraslapaYCancela() throws {
        let inicial = try DelegacionesRepository.leerMias(try respuesta("GET", "workflow/delegaciones/mias").data)
        let hoyDemo = try XCTUnwrap(inicial.hoy)
        try XCTSkipUnless(inicial.dadas.count == 1 && inicial.recibidas.count == 1, "El demo ya no trae una delegación dada y una recibida.")

        // Lo que trae: una dada programada de la semana que viene y una recibida vigente.
        let existente = inicial.dadas[0]
        XCTAssertEqual(existente.estado, .programada)
        XCTAssertEqual(existente.delegado?.nombre, "Paola Jiménez Castro")
        XCTAssertEqual(existente.motivo, "Viaje a Monterrey")
        XCTAssertGreaterThan(existente.desde, hoyDemo)
        XCTAssertEqual(DiaMx.entre(existente.desde, existente.hasta), 7)
        XCTAssertEqual(inicial.recibidas[0].estado, .vigente)
        XCTAssertEqual(inicial.recibidas[0].delegador?.nombre, "Mariana López Herrera")

        // Repetir exactamente la misma delegación devuelve la que ya existe.
        let repetida = try respuesta("POST", "workflow/delegaciones", [
            "delegadoId": 107, "desde": existente.desde, "hasta": existente.hasta, "motivo": "Viaje a Monterrey",
        ])
        XCTAssertEqual(repetida.status, 201)
        XCTAssertEqual(try DelegacionesRepository.leerDelegacion(repetida.data).id, existente.id)

        // Otra distinta en las mismas fechas se traslapa: 409 con las palabras de la API.
        let traslape = try respuesta("POST", "workflow/delegaciones", [
            "delegadoId": 105, "desde": existente.desde, "hasta": existente.hasta, "motivo": "Otro viaje",
        ])
        XCTAssertEqual(traslape.status, 409)
        XCTAssertTrue(mensajeDe(traslape).hasPrefix("Ya tienes una delegación del "))

        // Cancelar: 201 con la delegación en `cancelada`; cancelar otra vez devuelve la misma.
        let cancelada = try respuesta("POST", "workflow/delegaciones/\(existente.id)/cancelar")
        XCTAssertEqual(cancelada.status, 201)
        let leidaCancelada = try DelegacionesRepository.leerDelegacion(cancelada.data)
        XCTAssertEqual(leidaCancelada.estado, .cancelada)
        XCTAssertEqual(leidaCancelada.canceladaPorId, DemoMode.meId)
        XCTAssertNotNil(leidaCancelada.canceladaAt)
        let otraVez = try respuesta("POST", "workflow/delegaciones/\(existente.id)/cancelar")
        XCTAssertEqual(otraVez.status, 201)
        XCTAssertEqual(try DelegacionesRepository.leerDelegacion(otraVez.data).estado, .cancelada)
        XCTAssertTrue(try DelegacionesRepository.leerMias(try respuesta("GET", "workflow/delegaciones/mias").data).dadas.isEmpty)
        XCTAssertEqual(try respuesta("POST", "workflow/delegaciones/9999/cancelar").status, 404)

        // Los errores de la API.
        let aMiMismo = try respuesta("POST", "workflow/delegaciones", [
            "delegadoId": DemoMode.meId, "desde": existente.desde, "hasta": existente.hasta, "motivo": "Viaje",
        ])
        XCTAssertEqual(aMiMismo.status, 400)
        XCTAssertEqual(mensajeDe(aMiMismo), "No puedes delegarte tus propias aprobaciones.")
        let alPasado = try respuesta("POST", "workflow/delegaciones", [
            "delegadoId": 105, "desde": "2020-01-01", "hasta": "2020-01-05", "motivo": "Viaje",
        ])
        XCTAssertEqual(alPasado.status, 400)
        XCTAssertEqual(mensajeDe(alPasado), "La delegación no puede empezar en el pasado.")
        let aUnTecnico = try respuesta("POST", "workflow/delegaciones", [
            "delegadoId": 104, "desde": existente.desde, "hasta": existente.hasta, "motivo": "Viaje",
        ])
        XCTAssertEqual(aUnTecnico.status, 422)
        XCTAssertTrue(mensajeDe(aUnTecnico).contains("no tiene permiso para aprobar"))
        // Mientras cubre a Mariana (de ayer a pasado mañana) no puede irse él también.
        let cubriendo = try respuesta("POST", "workflow/delegaciones", [
            "delegadoId": 105, "desde": hoyDemo, "hasta": DiaMx.sumar(hoyDemo, dias: 1) ?? hoyDemo, "motivo": "Viaje",
        ])
        XCTAssertEqual(cubriendo.status, 409)
        XCTAssertEqual(mensajeDe(cubriendo), "En esas fechas tú estás cubriendo a otra persona; cancela esa delegación primero.")

        // Ya sin la dada, delegar en otras fechas sale bien y aparece en «mías».
        let desde = DiaMx.sumar(hoyDemo, dias: 10) ?? hoyDemo
        let hasta = DiaMx.sumar(hoyDemo, dias: 12) ?? hoyDemo
        let creada = try respuesta("POST", "workflow/delegaciones", [
            "delegadoId": 105, "desde": desde, "hasta": hasta, "motivo": "Capacitación",
        ])
        XCTAssertEqual(creada.status, 201)
        let nueva = try DelegacionesRepository.leerDelegacion(creada.data)
        XCTAssertEqual(nueva.estado, .programada)
        XCTAssertEqual(nueva.delegado?.id, 105)
        XCTAssertEqual(nueva.delegador?.id, DemoMode.meId)
        let despues = try DelegacionesRepository.leerMias(try respuesta("GET", "workflow/delegaciones/mias").data)
        XCTAssertEqual(despues.dadas.map { $0.id }, [nueva.id])
    }
}
