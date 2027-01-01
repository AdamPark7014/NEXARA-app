import XCTest
@testable import NexaraApp

// MARK: - Pruebas del Inicio del técnico v2 (dirección v2, punto 2)
//
// Las reglas puras de `InicioTecnicoV2Rules`: los accesos rápidos (disponibles y efectivos por rol, el tope de 4, el
// orden guardado), la jornada en una línea, el mini-reproductor, el contador de evidencia, los botones de la tarjeta
// «Ahora» por estado, el tiempo sin segundos y los textos de los estados; y el formato de `AccesosRapidosStore`.
// No dependen de la pantalla ni de la zona del simulador (las horas se leen en México). Escritas sin Mac; las corre
// el trabajo «iOS · pruebas unitarias» del CI.

final class InicioTecnicoV2Tests: XCTestCase {

    // MARK: Datos de apoyo

    /// Una actividad tal como la manda la API (`GET me/activities`): solo `id` es obligatorio; lo demás, lo que se pide.
    private func actividad(_ campos: [String: Any] = [:]) throws -> MyActivityItem {
        var d: [String: Any] = ["id": 1]
        for (clave, valor) in campos { d[clave] = valor }
        let data = try JSONSerialization.data(withJSONObject: d)
        return try JSONDecoder().decode(MyActivityItem.self, from: data)
    }

    /// Lo que el personal ve sin navegación (Herramientas, Vehículos y Viáticos).
    private let tecnico: [CoreExtraModule] = [.herramientas, .vehiculos, .viaticos]

    private typealias Reglas = InicioTecnicoV2Rules

    // MARK: La actividad «de ahora»

    func testDiceDeQuienEsYParaCuandoYComoLlegarAntesDeEmpezar() throws {
        let ahora = try XCTUnwrap(ISO8601DateFormatter().date(from: "2026-12-29T17:00:00Z"))
        let obra = try actividad(["cliente": "Colegio Montebello", "fechaMaxima": "2026-12-29T23:00:00Z", "anNumber": "AN-0156"])
        XCTAssertEqual(InicioRules.dondeYCuando(obra, ahora: ahora), "Colegio Montebello · entrega hoy 17:00")
        XCTAssertEqual(InicioRules.dondeYCuando(try actividad(["anNumber": "AN-0156"]), ahora: ahora), "AN-0156")
        // Sin hora de entrega el formulario repite la de inicio: es «hoy», no «a esa hora».
        let sinHora = try actividad(["fechaInicio": "2026-12-29T16:00:00Z", "fechaMaxima": "2026-12-29T16:00:00Z"])
        XCTAssertEqual(InicioRules.dondeYCuando(sinHora, ahora: ahora), "Entrega hoy")
        XCTAssertEqual(ActividadesTexto.entrega(inicio: "2026-12-29T16:00:00Z", maxima: "2026-12-30T18:00:00Z", conPeriodo: false, ahora: ahora), "mañana 12:00")
        let iniciar = InicioRules.Accion(kind: .iniciar, label: "Iniciar", tab: nil)
        XCTAssertTrue(InicioRules.comoLlegarALaVista(obra, accion: iniciar, conPunto: false))
        XCTAssertFalse(InicioRules.comoLlegarALaVista(try actividad(["cliente": "Colegio", "deEscritorio": true]), accion: iniciar, conPunto: false))
    }

    func testLaYaEnviadaDejaElLugarALaQueSigue() throws {
        let enviada = try actividad(["id": 1, "evidenceStatus": "COMPLETED", "inicioRealAt": "2026-12-25T15:00:00Z"])
        let segunda = try actividad(["id": 2]), tercera = try actividad(["id": 3])
        let cola = [enviada, segunda, tercera]
        XCTAssertEqual(InicioRules.actual(cola)?.id, 2)
        XCTAssertEqual(InicioRules.siguientes(cola, actual: segunda).map(\.id), [3])
        XCTAssertEqual(InicioRules.actual([enviada])?.id, 1)
        let devuelta = try actividad(["id": 1, "evidenceStatus": "COMPLETED", "inicioRealAt": "2026-12-25T15:00:00Z", "estatus": "Rechazada"])
        XCTAssertEqual(InicioRules.actual([devuelta, segunda])?.id, 1)
        let porVencer = try actividad(["id": 8, "semaforo": "amarillo"])
        XCTAssertEqual(InicioRules.actual([segunda, porVencer])?.id, 8)
    }

    // MARK: Accesos rápidos

    func testElTecnicoSoloVeLosAccesosDeLosModulosQueAbre() {
        let disponibles = Reglas.accesosDisponibles(extras: tecnico)
        // Sin Almacén ni Gastos: ni «Pedir material» ni «Registrar gasto». El orden es el del catálogo.
        XCTAssertEqual(disponibles, [.pedirHerramienta, .registrarViatico, .sacarVehiculo, .cargarGasolina])
        XCTAssertFalse(disponibles.contains(.pedirMaterial))
        XCTAssertFalse(disponibles.contains(.registrarGasto))
        XCTAssertTrue(Reglas.accesosDisponibles(extras: []).isEmpty)
    }

    func testPedirMaterialSoloSaleSiElServidorLoDejaPedir() {
        let arquitecto: [CoreExtraModule] = [.almacen, .herramientas]
        XCTAssertTrue(Reglas.accesosDisponibles(extras: arquitecto, puedePedirMaterial: true).contains(.pedirMaterial))
        XCTAssertEqual(Reglas.accesosDisponibles(extras: arquitecto, puedePedirMaterial: false), [.pedirHerramienta])
        // Aunque lo haya elegido antes, se cae solo.
        XCTAssertEqual(
            Reglas.accesosEfectivos(
                guardados: ["pedir-material", "pedir-herramienta"],
                extras: arquitecto,
                puedePedirMaterial: false
            ),
            [.pedirHerramienta]
        )
    }

    func testSinNingunaEleccionRigenLosPrimerosCuatro() {
        XCTAssertEqual(
            Reglas.accesosEfectivos(guardados: nil, extras: tecnico),
            [.pedirHerramienta, .registrarViatico, .sacarVehiculo, .cargarGasolina]
        )
        // Quien abre todo tiene más de cuatro: salen cuatro, y en oficina primero lo de oficina.
        let todo = Reglas.accesosEfectivos(guardados: nil, extras: CoreExtraModule.allCases)
        XCTAssertEqual(todo, [.cotizar, .facturar, .revisarNomina, .registrarGasto])
        XCTAssertEqual(todo.count, Reglas.maxAccesos)
    }

    func testEnOficinaLosAccesosSonDeOficina() {
        let conta: [CoreExtraModule] = [.viaticos, .gastos, .facturas, .herramientas, .vehiculos]
        XCTAssertEqual(
            Reglas.accesosEfectivos(guardados: nil, extras: conta),
            [.facturar, .registrarGasto, .registrarViatico, .pedirHerramienta]
        )
        // Ver Facturación no es poder facturar.
        XCTAssertFalse(Reglas.accesosDisponibles(extras: conta, puedeFacturar: false).contains(.facturar))
    }

    func testLaContadoraYElArquitectoNoTraenLosAccesosDeVentas() {
        let conta: [CoreExtraModule] = [.viaticos, .gastos, .facturas, .cotizaciones, .vehiculos]
        XCTAssertEqual(
            Reglas.accesosEfectivos(guardados: nil, extras: conta, puesto: .contadora),
            [.facturar, .depositarViaticos, .registrarGasto, .registrarViatico]
        )
        XCTAssertEqual(Reglas.accesosEfectivos(guardados: nil, extras: conta).first, .cotizar)
        let obra: [CoreExtraModule] = [.cotizaciones, .viaticos, .herramientas, .vehiculos]
        XCTAssertEqual(
            Reglas.accesosEfectivos(guardados: nil, extras: obra, puesto: .obra),
            [.pedirHerramienta, .registrarViatico, .sacarVehiculo, .cargarGasolina]
        )
        // Cotizar no se le quita: sigue en «Editar».
        XCTAssertTrue(Reglas.accesosDisponibles(extras: obra, puesto: .obra).contains(.cotizar))
    }

    func testSoporteDisenoYAlmacenAbrenPrimeroLoQueAtienden() {
        let extras: [CoreExtraModule] = [.servicios, .proyectos, .almacen, .herramientas, .viaticos, .vehiculos]
        XCTAssertEqual(Reglas.accesosEfectivos(guardados: nil, extras: extras, puesto: .soporte).first, .verTickets)
        XCTAssertEqual(Reglas.accesosEfectivos(guardados: nil, extras: extras, puesto: .diseno).first, .verProyectos)
        let almacen = Reglas.accesosEfectivos(guardados: nil, extras: extras, puesto: .almacen)
        XCTAssertEqual(almacen.first, .verAlmacen)
        // Quien lleva el almacén no se pide material a sí mismo.
        XCTAssertFalse(almacen.contains(.pedirMaterial))
        let deOtros: [Reglas.Acceso] = [.verTickets, .verProyectos, .verAlmacen]
        XCTAssertFalse(Reglas.accesosDisponibles(extras: extras).contains { deOtros.contains($0) })
    }

    func testAQuienAtiendeViaticosYVehiculosLeSalePrimeroLoQueAtiende() {
        let liz: [CoreExtraModule] = [.viaticos, .vehiculos, .almacen, .herramientas]
        XCTAssertEqual(
            Reglas.accesosEfectivos(guardados: nil, extras: liz, puesto: .gestora),
            [.depositarViaticos, .verVehiculos, .pedirMaterial, .registrarViatico]
        )
        XCTAssertFalse(Reglas.accesosDisponibles(extras: liz).contains { $0 == .depositarViaticos || $0 == .verVehiculos })
        // Recursos Humanos: la nómina y su gente antes que pedir una herramienta.
        XCTAssertEqual(
            Reglas.accesosEfectivos(guardados: nil, extras: [.herramientas, .pagosEmpleados, .usuarios]),
            [.revisarNomina, .verPersonal, .pedirHerramienta]
        )
        XCTAssertEqual(
            Reglas.accesosEfectivos(guardados: nil, extras: [.herramientas, .pagosEmpleados, .usuarios], puesto: .rh),
            [.verAsistencia, .verIncidencias, .revisarNomina, .verPersonal]
        )
    }

    func testLoGuardadoRespetaElOrdenYSeCaeLoQueElRolYaNoAbre() {
        let guardados = ["registrar-viatico", "pedir-material", "pedir-herramienta"]
        // «Pedir material» necesita Almacén: el técnico no lo abre y se cae solo.
        XCTAssertEqual(
            Reglas.accesosEfectivos(guardados: guardados, extras: tecnico),
            [.registrarViatico, .pedirHerramienta]
        )
        // Con Almacén sí, y el orden elegido manda.
        XCTAssertEqual(
            Reglas.accesosEfectivos(guardados: guardados, extras: CoreExtraModule.allCases),
            [.registrarViatico, .pedirMaterial, .pedirHerramienta]
        )
    }

    func testUnaListaVaciaEsNoQuieroNingunoYUnaClaveDesconocidaSeIgnora() {
        XCTAssertTrue(Reglas.accesosEfectivos(guardados: [], extras: tecnico).isEmpty)
        XCTAssertEqual(
            Reglas.accesosEfectivos(guardados: ["no-existe", "pedir-herramienta"], extras: tecnico),
            [.pedirHerramienta]
        )
    }

    func testNuncaPasanDeCuatroNiSeRepiten() {
        let guardados = [
            "pedir-herramienta", "pedir-herramienta", "registrar-viatico",
            "cargar-gasolina", "sacar-vehiculo", "pedir-material",
        ]
        let efectivos = Reglas.accesosEfectivos(guardados: guardados, extras: CoreExtraModule.allCases)
        XCTAssertEqual(efectivos, [.pedirHerramienta, .registrarViatico, .cargarGasolina, .sacarVehiculo])
        XCTAssertEqual(Set(efectivos.map { $0.clave }).count, efectivos.count)
    }

    func testCadaAccesoEsUnVerboConSuModuloYSuGlifo() {
        XCTAssertEqual(Reglas.Acceso.allCases.count, 18)
        XCTAssertEqual(Set(Reglas.Acceso.allCases.map { $0.clave }).count, 18)
        XCTAssertEqual(Set(Reglas.Acceso.allCases.map { $0.etiqueta }).count, 18)
        XCTAssertTrue(Reglas.Acceso.allCases.allSatisfy { $0.etiqueta.first?.isUppercase == true })
        XCTAssertTrue(Reglas.Acceso.allCases.allSatisfy { !$0.systemImage.isEmpty })
        XCTAssertEqual(Reglas.Acceso.pedirMaterial.modulo, .almacen)
        XCTAssertEqual(Reglas.Acceso.pedirHerramienta.modulo, .herramientas)
        XCTAssertEqual(Reglas.Acceso.registrarViatico.modulo, .viaticos)
        XCTAssertEqual(Reglas.Acceso.cargarGasolina.modulo, .vehiculos)
        XCTAssertEqual(Reglas.Acceso.sacarVehiculo.modulo, .vehiculos)
        XCTAssertEqual(Reglas.Acceso.registrarGasto.modulo, .gastos)
        XCTAssertEqual(Reglas.Acceso.registrarViatico.etiqueta, "Pedir viático")
        XCTAssertEqual(Reglas.Acceso.cargarGasolina.clave, "cargar-gasolina")
    }

    func testMarcarYDesmarcarAccesosHastaElTope() {
        let uno = Reglas.alternarAcceso(actuales: ["a", "b"], clave: "c")
        XCTAssertEqual(uno.lista, ["a", "b", "c"])
        XCTAssertTrue(uno.cupo)
        let quitar = Reglas.alternarAcceso(actuales: ["a", "b"], clave: "a")
        XCTAssertEqual(quitar.lista, ["b"])
        XCTAssertTrue(quitar.cupo)
        // Con cuatro no cabe otro: la lista queda igual y se avisa; quitar sí se puede.
        let lleno = ["a", "b", "c", "d"]
        let noCabe = Reglas.alternarAcceso(actuales: lleno, clave: "e")
        XCTAssertEqual(noCabe.lista, lleno)
        XCTAssertFalse(noCabe.cupo)
        XCTAssertEqual(Reglas.alternarAcceso(actuales: lleno, clave: "d").lista, ["a", "b", "c"])
    }

    func testLoQueDiceLaHojaDeEdicion() {
        XCTAssertEqual(Reglas.textoEdicion(cantidad: 0), "Elige hasta 4.")
        XCTAssertEqual(Reglas.textoEdicion(cantidad: 3), "Elige hasta 4.")
        XCTAssertEqual(Reglas.textoEdicion(cantidad: 4), "Ya tienes 4: quita uno para elegir otro.")
    }

    // MARK: Lo guardado en el teléfono

    func testElFormatoGuardadoEsClaveComaClave() {
        XCTAssertEqual(AccesosRapidosStore.codificar(["a", "b"]), "a,b")
        XCTAssertEqual(AccesosRapidosStore.codificar([]), "")
        XCTAssertNil(AccesosRapidosStore.decodificar(nil))
        XCTAssertEqual(AccesosRapidosStore.decodificar(""), [])
        XCTAssertEqual(AccesosRapidosStore.decodificar("a, b,,c"), ["a", "b", "c"])
    }

    func testLosAccesosSeGuardanYVuelvenAAparecer() {
        let suite = "InicioTecnicoV2Tests.\(UUID().uuidString)"
        guard let defaults = UserDefaults(suiteName: suite) else {
            XCTFail("No se pudo crear el almacén de prueba")
            return
        }
        defer { defaults.removePersistentDomain(forName: suite) }

        let tienda = AccesosRapidosStore(defaults: defaults, clave: "accesos")
        XCTAssertNil(tienda.claves, "nunca los tocó: rigen los de omisión")
        tienda.guardar(["registrar-viatico", "pedir-herramienta"])
        XCTAssertEqual(tienda.claves, ["registrar-viatico", "pedir-herramienta"])

        // Otra instancia (la app abierta de nuevo) lee lo mismo.
        let otra = AccesosRapidosStore(defaults: defaults, clave: "accesos")
        XCTAssertEqual(otra.claves, ["registrar-viatico", "pedir-herramienta"])

        // Una lista vacía es «no quiero ninguno», no «nunca los tocó».
        tienda.guardar([])
        let vacia = AccesosRapidosStore(defaults: defaults, clave: "accesos")
        XCTAssertEqual(vacia.claves, [])
    }

    // MARK: Jornada en una fila

    func testLaJornadaAbiertaDiceDesdeCuandoYSiElGpsCorre() {
        let conGps = Reglas.filaJornada(abierta: true, entrada: "08:52", salida: nil, gpsActivo: true)
        XCTAssertEqual(conGps.titulo, "En jornada desde 08:52")
        XCTAssertEqual(conGps.detalle, "GPS activo")
        XCTAssertEqual(Reglas.filaJornada(abierta: true, entrada: "08:52", salida: nil, gpsActivo: false).detalle, "GPS apagado")
        // «—» es el guion de «sin dato» de `ActividadesTexto.hora`: no se pinta como si fuera una hora.
        XCTAssertEqual(Reglas.filaJornada(abierta: true, entrada: "—", salida: nil, gpsActivo: true).titulo, "En jornada")
        XCTAssertEqual(Reglas.filaJornada(abierta: true, entrada: nil, salida: nil, gpsActivo: true).titulo, "En jornada")
    }

    func testLaJornadaCompletadaDiceDeQueHoraAQueHora() {
        let completa = Reglas.filaJornada(abierta: false, entrada: "08:52", salida: "17:30", gpsActivo: false)
        XCTAssertEqual(completa.titulo, "Jornada completada")
        XCTAssertEqual(completa.detalle, "08:52 a 17:30")
        XCTAssertEqual(Reglas.filaJornada(abierta: false, entrada: "—", salida: "17:30", gpsActivo: false).detalle, "Entrada y salida registradas")
    }

    func testUnaJornadaAbiertaMasDe24HEsUnOlvidoNoUnCronometro() {
        XCTAssertFalse(Reglas.sinSalida(segundos: 0))
        XCTAssertFalse(Reglas.sinSalida(segundos: 24 * 3600 - 1))
        XCTAssertTrue(Reglas.sinSalida(segundos: 24 * 3600))
        XCTAssertTrue(Reglas.sinSalida(segundos: 30 * 3600))
    }

    func testUnaHoraVaciaOSinDatoNoEsUnaHora() {
        XCTAssertEqual(Reglas.horaUtil("  08:52 "), "08:52")
        XCTAssertNil(Reglas.horaUtil(nil))
        XCTAssertNil(Reglas.horaUtil(""))
        XCTAssertNil(Reglas.horaUtil("   "))
        XCTAssertNil(Reglas.horaUtil("—"))
    }

    // MARK: Tiempo sin segundos

    func testElTiempoNoLlevaSegundos() {
        XCTAssertEqual(Reglas.tiempoCorrido(segundos: 0), "0 min")
        XCTAssertEqual(Reglas.tiempoCorrido(segundos: 59), "0 min")
        XCTAssertEqual(Reglas.tiempoCorrido(segundos: 36 * 60), "36 min")
        XCTAssertEqual(Reglas.tiempoCorrido(segundos: 36 * 60 + 59), "36 min")
        XCTAssertEqual(Reglas.tiempoCorrido(segundos: 90 * 60), "1 h 30 min")
        XCTAssertEqual(Reglas.tiempoCorrido(segundos: 65 * 60), "1 h 5 min")
        XCTAssertEqual(Reglas.tiempoCorrido(segundos: 2 * 3600), "2 h")
        XCTAssertEqual(Reglas.tiempoCorrido(segundos: -30), "0 min")
    }

    func testElTiempoParaVoiceOverVaEnPalabrasYConConcordancia() {
        XCTAssertEqual(Reglas.vozTiempo(segundos: 0), "0 minutos")
        XCTAssertEqual(Reglas.vozTiempo(segundos: 60), "1 minuto")
        XCTAssertEqual(Reglas.vozTiempo(segundos: 36 * 60), "36 minutos")
        XCTAssertEqual(Reglas.vozTiempo(segundos: 3600), "1 hora")
        XCTAssertEqual(Reglas.vozTiempo(segundos: 61 * 60), "1 hora 1 minuto")
        XCTAssertEqual(Reglas.vozTiempo(segundos: 65 * 60), "1 hora 5 minutos")
        XCTAssertEqual(Reglas.vozTiempo(segundos: 2 * 3600), "2 horas")
    }

    func testLaCifraGrandeEsLoTrabajadoOLaHoraProgramada() throws {
        // 16:00 UTC son las 10:00 en México (sin horario de verano).
        let programada = try actividad(["fechaInicio": "2026-12-04T16:00:00.000Z"])
        XCTAssertEqual(Reglas.tiempoPrincipal(programada, segundos: 120), "2 min")
        XCTAssertEqual(Reglas.tiempoPrincipal(programada, segundos: nil), "10:00")
        XCTAssertEqual(Reglas.tiempoPrincipal(try actividad(), segundos: nil), "—")
    }

    // MARK: Evidencia

    func testElContadorDeEvidencia() {
        XCTAssertEqual(Reglas.textoEvidencia(hechos: 2, total: 4), "Evidencia 2/4")
        XCTAssertEqual(Reglas.textoEvidencia(hechos: 0, total: 4), "Evidencia 0/4")
        XCTAssertEqual(Reglas.textoEvidencia(hechos: 9, total: 4), "Evidencia 4/4")
        XCTAssertEqual(Reglas.textoEvidencia(hechos: -1, total: 4), "Evidencia 0/4")
        XCTAssertNil(Reglas.textoEvidencia(hechos: 1, total: 0))
        XCTAssertEqual(Reglas.vozEvidencia(hechos: 2, total: 4), "Evidencia 2 de 4")
        XCTAssertNil(Reglas.vozEvidencia(hechos: 1, total: 0))
    }

    func testElContadorSaleDelPasoEnQueVaLaActividad() throws {
        // Una obra lleva cuatro pasos: entrada, fotos, formulario y salida. En el formulario ya hizo dos.
        let obra = try actividad(["coreKind": "obra", "evidenceStatus": "SERVICE_SHEET_DATA"])
        XCTAssertEqual(Reglas.evidencia(obra), "Evidencia 2/4")
        XCTAssertEqual(Reglas.vozEvidencia(obra), "Evidencia 2 de 4")
        // Un servicio lleva además la hoja en PDF: cinco pasos, y el formulario es el cuarto.
        let servicio = try actividad(["coreKind": "servicio", "evidenceStatus": "SERVICE_SHEET_DATA"])
        XCTAssertEqual(Reglas.evidencia(servicio), "Evidencia 3/5")
        // Sin tipo, los cuatro pasos de siempre.
        let sinTipo = try actividad(["evidenceStatus": "EVIDENCE_PHOTOS"])
        XCTAssertEqual(Reglas.evidencia(sinTipo), "Evidencia 1/4")
        let entrada = try actividad(["coreKind": "obra", "evidenceStatus": "ENTRY_PHOTO"])
        XCTAssertEqual(Reglas.evidencia(entrada), "Evidencia 0/4")
        // Terminada la captura: todos los pasos.
        let enviada = try actividad(["coreKind": "obra", "evidenceStatus": "COMPLETED"])
        XCTAssertEqual(Reglas.evidencia(enviada), "Evidencia 4/4")
        // Sin paso (todavía no empieza) o con uno que la app no conoce: sin contador.
        XCTAssertNil(Reglas.evidencia(try actividad()))
        XCTAssertNil(Reglas.evidencia(try actividad(["evidenceStatus": "RARO"])))
    }

    func testElPasoQueFaltaTieneNombreDeCampo() throws {
        XCTAssertEqual(Reglas.siguientePaso(try actividad(["evidenceStatus": "EVIDENCE_PHOTOS"])), "Fotos en sitio")
        XCTAssertEqual(Reglas.siguientePaso(try actividad(["evidenceStatus": "SERVICE_SHEET_DATA"])), "Formulario")
        XCTAssertEqual(Reglas.siguientePaso(try actividad(["evidenceStatus": "EXIT_PHOTO"])), "Foto de salida")
        XCTAssertEqual(
            Reglas.siguientePaso(try actividad(["coreKind": "servicio", "evidenceStatus": "SERVICE_SHEET_PDF"])),
            "Hoja de servicio"
        )
        XCTAssertEqual(Reglas.siguientePaso(try actividad(["evidenceStatus": "ENTRY_PHOTO"])), "Foto de entrada")
        // Ya enviada, sin empezar o desconocido: no falta nada que decir.
        XCTAssertNil(Reglas.siguientePaso(try actividad(["evidenceStatus": "COMPLETED"])))
        XCTAssertNil(Reglas.siguientePaso(try actividad()))
        XCTAssertNil(Reglas.siguientePaso(try actividad(["evidenceStatus": "RARO"])))
    }

    // MARK: La tarjeta «Ahora»

    func testElEstadoDeAhoraNoLlevaFolio() throws {
        let enPausa = Reglas.estadoAhora(try actividad(["enPausa": true]))
        XCTAssertEqual(enPausa.texto, "Ahora · En pausa")
        XCTAssertEqual(enPausa.tono, .warning)
        let enCurso = Reglas.estadoAhora(try actividad(["enCurso": true, "anNumber": "AN-0156"]))
        XCTAssertEqual(enCurso.texto, "Ahora · En curso")
        XCTAssertEqual(enCurso.tono, .brand)
        let sinIniciar = Reglas.estadoAhora(try actividad())
        XCTAssertEqual(sinIniciar.texto, "Ahora · Por iniciar")
        XCTAssertEqual(sinIniciar.tono, .neutral)
        let sigue = Reglas.estadoAhora(try actividad(["inicioRealAt": "2026-12-04T15:00:00.000Z"]))
        XCTAssertEqual(sigue.texto, "Ahora · Sigue")
        XCTAssertEqual(sigue.tono, .info)
        // Con minutos ya trabajados tampoco es «Por iniciar».
        XCTAssertEqual(Reglas.estadoAhora(try actividad(["minutosReales": 12])).texto, "Ahora · Sigue")
    }

    func testSinIniciarLaAccionEsIniciarYNoHayPausar() throws {
        let a = try actividad(["estatus": "Pendiente", "aceptacion": "PENDIENTE"])
        let acciones = Reglas.acciones(a)
        XCTAssertEqual(acciones.principal.titulo, "Iniciar")
        XCTAssertEqual(acciones.principal.identificador, "inicio-ahora-iniciar")
        XCTAssertEqual(acciones.principal.accion.kind, .iniciar)
        XCTAssertTrue(acciones.principal.accion.marcaInicio, "iniciar guarda la hora real de inicio")
        XCTAssertFalse(acciones.pausar)
        XCTAssertNil(acciones.cierre)
    }

    func testEnPausaLaAccionEsReanudar() throws {
        let a = try actividad([
            "enPausa": true, "enCurso": false, "estatus": "En Proceso", "evidenceStatus": "EVIDENCE_PHOTOS",
        ])
        let acciones = Reglas.acciones(a)
        XCTAssertEqual(acciones.principal.titulo, "Reanudar")
        XCTAssertEqual(acciones.principal.identificador, "inicio-ahora-reanudar")
        XCTAssertEqual(acciones.principal.accion.kind, .reanudar)
        XCTAssertFalse(acciones.pausar, "en pausa no hay nada que pausar")
        XCTAssertNil(acciones.cierre)
    }

    func testCapturandoFotosLaAccionEsFotoConPausarYTerminar() throws {
        let a = try actividad([
            "enCurso": true, "enPausa": false, "estatus": "En Proceso", "coreKind": "obra",
            "evidenceStatus": "EVIDENCE_PHOTOS", "inicioRealAt": "2026-12-04T15:00:00.000Z", "aceptacion": "ACEPTADA",
        ])
        let acciones = Reglas.acciones(a)
        XCTAssertEqual(acciones.principal.titulo, "Tomar fotos")
        XCTAssertEqual(acciones.principal.identificador, "inicio-ahora-foto")
        XCTAssertEqual(acciones.principal.accion.kind, .continuar)
        XCTAssertTrue(acciones.principal.accion.abreCamara, "«Foto» abre la cámara del paso, un toque menos")
        XCTAssertEqual(acciones.principal.accion.tab, InicioRules.tabEvidencias)
        XCTAssertTrue(acciones.pausar)
        // «Terminar» sigue el flujo de evidencia sin abrir la cámara.
        XCTAssertEqual(acciones.cierre?.titulo, "Terminar")
        XCTAssertEqual(acciones.cierre?.identificador, "inicio-ahora-terminar")
        XCTAssertEqual(acciones.cierre?.accion.abreCamara, false)
        XCTAssertEqual(acciones.cierre?.accion.tab, InicioRules.tabEvidencias)
    }

    func testConLaFotoDeEntradaSoloHayFoto() throws {
        let a = try actividad([
            "enCurso": true, "estatus": "En Proceso", "coreKind": "obra",
            "evidenceStatus": "ENTRY_PHOTO", "inicioRealAt": "2026-12-04T15:00:00.000Z", "aceptacion": "ACEPTADA",
        ])
        let acciones = Reglas.acciones(a)
        XCTAssertEqual(acciones.principal.titulo, "Tomar foto de entrada")
        XCTAssertTrue(acciones.pausar)
        XCTAssertNil(acciones.cierre, "todavía no hay nada que terminar")
    }

    func testEnElFormularioLaAccionEsTerminar() throws {
        let a = try actividad([
            "enCurso": true, "estatus": "En Proceso", "coreKind": "obra", "evidenceStatus": "SERVICE_SHEET_DATA",
        ])
        let acciones = Reglas.acciones(a)
        XCTAssertEqual(acciones.principal.titulo, "Terminar")
        XCTAssertEqual(acciones.principal.identificador, "inicio-ahora-terminar")
        XCTAssertEqual(acciones.principal.accion.label, "Terminar actividad")
        XCTAssertTrue(acciones.pausar)
        XCTAssertNil(acciones.cierre)
        // La nota de abajo sigue siendo la de siempre: no toca la jornada.
        XCTAssertEqual(InicioRules.notaAccion(acciones.principal.accion), "Te pide la foto final. No toca tu jornada.")
    }

    func testConLaFotoDeSalidaComoLoUltimoLaAccionEsEnviarARevision() throws {
        let a = try actividad([
            "enCurso": true, "estatus": "En Proceso", "coreKind": "obra", "evidenceStatus": "EXIT_PHOTO",
        ])
        let acciones = Reglas.acciones(a)
        XCTAssertEqual(acciones.principal.titulo, "Enviar a revisión")
        XCTAssertEqual(acciones.principal.identificador, "inicio-ahora-terminar")
        XCTAssertTrue(acciones.principal.accion.abreCamara)
        XCTAssertTrue(acciones.pausar)
        XCTAssertNil(acciones.cierre)
    }

    func testDevueltaEnviadaYDespachadorTienenSuPalabra() throws {
        let devuelta = Reglas.acciones(try actividad([
            "estatus": "Rechazada", "evidenceStatus": "EVIDENCE_PHOTOS", "enCurso": false,
        ]))
        XCTAssertEqual(devuelta.principal.titulo, "Corregir")
        XCTAssertEqual(devuelta.principal.accion.kind, .corregir)
        XCTAssertFalse(devuelta.pausar)

        let enviada = Reglas.acciones(try actividad(["evidenceStatus": "COMPLETED", "coreKind": "obra"]))
        XCTAssertEqual(enviada.principal.titulo, "Evidencias")
        XCTAssertEqual(enviada.principal.accion.kind, .ver)
        XCTAssertFalse(enviada.pausar)

        let porRepartir = Reglas.acciones(try actividad(["porRepartir": true]))
        XCTAssertEqual(porRepartir.principal.titulo, "Repartir")
        XCTAssertFalse(porRepartir.pausar)

        let despachador = Reglas.acciones(try actividad(["despachador": true, "enCurso": true]))
        XCTAssertEqual(despachador.principal.titulo, "Abrir")
        XCTAssertFalse(despachador.pausar, "quien solo reparte no pausa")
    }

    func testLoQueLeeVoiceOverDeLaTarjeta() throws {
        let a = try actividad([
            "titulo": "Cableado de nodos", "cliente": "Clínica Santa Elena", "enCurso": true,
            "estatus": "En Proceso", "coreKind": "obra", "evidenceStatus": "SERVICE_SHEET_DATA", "semaforo": "verde",
        ])
        XCTAssertEqual(
            Reglas.etiquetaAhora(a, segundos: 36 * 60),
            "Ahora · En curso, Cableado de nodos, Clínica Santa Elena, llevas 36 minutos, Evidencia 2 de 4, En tiempo"
        )
        // Sin reloj, sin contador y sin semáforo: solo lo que hay.
        let simple = try actividad(["titulo": "Revisión", "enCurso": false])
        XCTAssertEqual(Reglas.etiquetaAhora(simple, segundos: nil), "Ahora · Por iniciar, Revisión")
    }

    // MARK: Cómo llegar

    func testComoLlegarAbreMapasConElLugarComoBusqueda() throws {
        let url = try XCTUnwrap(Reglas.urlComoLlegar("Clínica Santa Elena"))
        XCTAssertEqual(url.scheme, "https")
        XCTAssertEqual(url.host, "maps.apple.com")
        let consulta = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first
        XCTAssertEqual(consulta?.name, "q")
        XCTAssertEqual(consulta?.value, "Clínica Santa Elena")
        XCTAssertNil(Reglas.urlComoLlegar(nil))
        XCTAssertNil(Reglas.urlComoLlegar("   "))
    }

    // MARK: Lo que sigue hoy

    func testElDetalleDeLaFilaNoRepiteElClienteDelTitulo() throws {
        let aparte = try actividad([
            "titulo": "Instalación de lector facial", "cliente": "Hotel Casa Azul", "minutosPlan": 90,
        ])
        XCTAssertEqual(Reglas.detalleSinRepetir(aparte), "Hotel Casa Azul · 1 h 30 min")
        let repetido = try actividad([
            "titulo": "Hotel Casa Azul: cableado", "cliente": "Hotel Casa Azul", "minutosPlan": 90,
        ])
        XCTAssertEqual(Reglas.detalleSinRepetir(repetido), "1 h 30 min")
    }

    // MARK: Mini-reproductor

    func testElMiniReproductorSoloFueraDeInicioYDelDetalle() {
        XCTAssertTrue(Reglas.mostrarMiniReproductor(esInicio: false, hayEnCurso: true, enDetalle: false))
        XCTAssertFalse(Reglas.mostrarMiniReproductor(esInicio: true, hayEnCurso: true, enDetalle: false))
        XCTAssertFalse(Reglas.mostrarMiniReproductor(esInicio: false, hayEnCurso: false, enDetalle: false))
        XCTAssertFalse(Reglas.mostrarMiniReproductor(esInicio: false, hayEnCurso: true, enDetalle: true))
        XCTAssertFalse(Reglas.mostrarMiniReproductor(esInicio: true, hayEnCurso: false, enDetalle: true))
    }

    func testLaActividadDelMiniReproductorEsLaQueTieneElRelojCorriendo() throws {
        let pausada = try actividad(["id": 1, "enPausa": true])
        let corriendo = try actividad(["id": 2, "enCurso": true])
        let otra = try actividad(["id": 3, "enCurso": true])
        XCTAssertEqual(Reglas.enCurso([pausada, corriendo, otra])?.id, 2)
        // En pausa o sin empezar no es «en curso»: la barra no se ve.
        XCTAssertNil(Reglas.enCurso([pausada, try actividad(["id": 4])]))
        XCTAssertNil(Reglas.enCurso([]))
    }

    func testLoQueLeeVoiceOverDeLaBarra() throws {
        let a = try actividad(["titulo": "Cableado de nodos", "enCurso": true])
        XCTAssertEqual(
            Reglas.etiquetaMini(a, segundos: 36 * 60),
            "En curso: Cableado de nodos, llevas 36 minutos. Toca para abrir."
        )
        XCTAssertEqual(Reglas.etiquetaMini(a, segundos: nil), "En curso: Cableado de nodos. Toca para abrir.")
    }

    // MARK: Estados

    func testElVacioDiceLoQueYaTermino() {
        let nada = Reglas.textoVacio(hechasHoy: 0)
        XCTAssertEqual(nada.titulo, "Sin actividades asignadas")
        XCTAssertEqual(nada.detalle, "Lo que te asignen aparece aquí.")
        XCTAssertEqual(nada.systemImage, "checkmark.circle")
        XCTAssertEqual(Reglas.textoVacio(hechasHoy: -2), nada)

        let una = Reglas.textoVacio(hechasHoy: 1)
        XCTAssertEqual(una.titulo, "Sin actividades pendientes")
        XCTAssertEqual(una.detalle, "Terminaste 1 actividad hoy.")
        XCTAssertEqual(una.systemImage, "checkmark.circle")

        let tres = Reglas.textoVacio(hechasHoy: 3)
        XCTAssertEqual(tres.detalle, "Terminaste 3 actividades hoy.")
    }

    func testLaFranjaDeConexionDiceLaColaOLaHora() {
        // Con señal y nada pendiente no hay franja.
        XCTAssertNil(Reglas.franjaConexion(enLinea: true, pendientes: 0, hora: "09:12"))
        XCTAssertEqual(Reglas.franjaConexion(enLinea: true, pendientes: 1, hora: ""), "1 cambio por enviar")
        XCTAssertEqual(Reglas.franjaConexion(enLinea: true, pendientes: 3, hora: ""), "3 cambios por enviar")
        XCTAssertEqual(Reglas.franjaConexion(enLinea: false, pendientes: 0, hora: "09:12"), "Sin conexión · 09:12")
        XCTAssertEqual(Reglas.franjaConexion(enLinea: false, pendientes: 0, hora: ""), "Sin conexión")
        XCTAssertEqual(Reglas.franjaConexion(enLinea: false, pendientes: 2, hora: "09:12"), "Sin conexión · 2 cambios por enviar")
        XCTAssertEqual(Reglas.franjaConexion(enLinea: false, pendientes: 1, hora: ""), "Sin conexión · 1 cambio por enviar")
    }

    func testLasNotasVivenEnElHistorialDeLaActividad() {
        XCTAssertEqual(Reglas.tipoExpedienteActividad, "Activity")
    }
}
