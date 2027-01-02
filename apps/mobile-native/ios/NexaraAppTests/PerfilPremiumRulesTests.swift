import XCTest
@testable import NexaraApp

/// Perfil premium (20-12-2026): las reglas puras y la lectura tolerante del API (`MiPerfilApi.swift`,
/// `PerfilPremiumRules.swift`). Los mismos casos que `PerfilPremiumRulesTest` de Android, con los mismos textos.
final class PerfilPremiumRulesTests: XCTestCase {

    private typealias R = PerfilPremiumRules

    private func datos(_ json: String) -> Data { Data(json.utf8) }

    private func fecha(_ iso: String) -> Date {
        NxFormat.parseISO(iso) ?? Date(timeIntervalSince1970: 0)
    }

    // MARK: Mes

    func testMesValidoSoloAceptaAAAAMM() {
        XCTAssertTrue(R.mesValido("2026-12"))
        XCTAssertTrue(R.mesValido("2020-01"))
        XCTAssertFalse(R.mesValido("2026-13"))
        XCTAssertFalse(R.mesValido("2026-00"))
        XCTAssertFalse(R.mesValido("2026-1"))
        XCTAssertFalse(R.mesValido("26-12"))
        XCTAssertFalse(R.mesValido("diciembre"))
        XCTAssertFalse(R.mesValido("+026-12"))
        XCTAssertFalse(R.mesValido(nil))
    }

    func testMesDeUsaElCalendarioDeMexico() {
        var calendario = Calendar(identifier: .gregorian)
        calendario.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        // 1 de enero 04:00 UTC = 31 de diciembre 22:00 en México: sigue siendo diciembre.
        XCTAssertEqual(R.mesDe(fecha("2026-01-01T04:00:00.000Z"), calendario: calendario), "2025-12")
        XCTAssertEqual(R.mesDe(fecha("2026-12-20T15:00:00.000Z"), calendario: calendario), "2026-12")
    }

    func testMesAnteriorCruzaElAnioYSeDetieneEnElPrimerMes() {
        XCTAssertEqual(R.mesAnterior("2026-12"), "2026-11")
        XCTAssertEqual(R.mesAnterior("2026-01"), "2025-12")
        XCTAssertEqual(R.mesAnterior("2020-02"), "2020-01")
        XCTAssertNil(R.mesAnterior("2020-01"), "antes de 2020-01 el API contesta 400")
        XCTAssertNil(R.mesAnterior("basura"))
    }

    func testMesSiguienteNuncaPasaDelMesActual() {
        XCTAssertEqual(R.mesSiguiente("2026-11", mesActual: "2026-12"), "2026-12")
        XCTAssertNil(R.mesSiguiente("2026-12", mesActual: "2026-12"), "un mes futuro es 400 «Ese mes todavía no llega.»")
        XCTAssertEqual(R.mesSiguiente("2025-12", mesActual: "2026-12"), "2026-01")
        XCTAssertNil(R.mesSiguiente("2026-13", mesActual: "2026-12"))
    }

    func testEtiquetaDelMesLlevaElAnioSoloSiEsOtro() {
        XCTAssertEqual(R.etiquetaMes("2026-12", mesActual: "2026-12"), "diciembre")
        XCTAssertEqual(R.etiquetaMes("2026-03", mesActual: "2026-12"), "marzo")
        XCTAssertEqual(R.etiquetaMes("2025-11", mesActual: "2026-12"), "noviembre 2025")
    }

    // MARK: Mis números

    func testSeMideFalsoOSinBloquesNoPintaTarjeta() {
        let noSeMide = MiPerfilParser.resumenMes(datos(#"{"mes":"2026-12","seMide":false,"horas":null,"puntualidad":null,"actividades":null}"#))
        XCTAssertFalse(R.seMide(noSeMide))
        XCTAssertTrue(R.numeros(noSeMide).isEmpty, "no se pintan ceros")
        XCTAssertNil(R.detalleActividades(noSeMide))

        // El demostración contesta `{}`: tampoco hay tarjeta, y no revienta.
        let vacio = MiPerfilParser.resumenMes(datos("{}"))
        XCTAssertFalse(R.seMide(vacio))
        XCTAssertTrue(R.numeros(vacio).isEmpty)

        // Aunque diga que se mide, sin un solo bloque no hay qué enseñar.
        let sinBloques = MiPerfilParser.resumenMes(datos(#"{"seMide":true}"#))
        XCTAssertFalse(R.seMide(sinBloques))
    }

    func testNumerosDelMesComoLaMaqueta() {
        let json = """
        {"mes":"2026-12","enCurso":true,"seMide":true,
         "horas":{"trabajadas":112,"plan":144,"planAlDia":120,"pctDelMes":78,"pctAlDia":93},
         "puntualidad":{"pct":94,"puntuales":16,"esperados":17,"retardos":1},
         "actividades":{"medidas":33,"terminadas":31,"aTiempo":29,"tarde":2,"sinEntregar":2,"pctATiempo":88}}
        """
        let resumen = MiPerfilParser.resumenMes(datos(json))
        XCTAssertTrue(R.seMide(resumen))
        let numeros = R.numeros(resumen)
        XCTAssertEqual(numeros.map { $0.clave }, ["horas", "puntualidad", "actividades"])
        XCTAssertEqual(numeros[0].valor, "112")
        XCTAssertEqual(numeros[0].pie, "de 144 h del mes")
        XCTAssertEqual(numeros[0].fraccion, 0.78, accuracy: 0.0001)
        XCTAssertEqual(numeros[1].valor, "94%")
        XCTAssertEqual(numeros[1].pie, "16 de 17 días")
        XCTAssertEqual(numeros[2].valor, "31")
        XCTAssertEqual(numeros[2].pie, "de 33 con plazo")
        XCTAssertEqual(R.detalleActividades(resumen), "29 a tiempo · 2 con retraso · 2 sin entregar")
    }

    func testHorasConDecimalYSinJornadaFija() {
        XCTAssertEqual(R.formatoHoras(98.5), "98.5")
        XCTAssertEqual(R.formatoHoras(112.0), "112")
        XCTAssertEqual(R.formatoHoras(0), "0")
        // La cifra del mes va en horas: en la primera hora dice «<1» y no compite con los minutos de «Tu semana».
        XCTAssertEqual(R.horasTrabajadas(28.0 / 60.0), "<1")
        XCTAssertEqual(R.horasTrabajadas(1), "1")
        XCTAssertEqual(R.horasTrabajadas(0.4, minutos: 22), "<1")
        XCTAssertEqual(R.horasTrabajadas(1, minutos: 59), "<1")
        XCTAssertEqual(R.horasTrabajadas(1, minutos: 61), "1")
        XCTAssertEqual(R.horasTrabajadas(0, minutos: 0), "0")
        let direccion = MiPerfilParser.resumenMes(datos(#"{"seMide":true,"horas":{"trabajadas":40.5,"plan":0,"planAlDia":0,"pctDelMes":null,"pctAlDia":null}}"#))
        let numeros = R.numeros(direccion)
        XCTAssertEqual(numeros.count, 1)
        XCTAssertEqual(numeros[0].pie, "trabajadas en el mes", "sin jornada fija no hay «de cuántas»")
        XCTAssertEqual(numeros[0].fraccion, 0, accuracy: 0.0001)
        // Sin horario fijo no hay puntualidad: junto a las horas trabajadas, «aún sin días que medir» se contradecía.
        let sinDias = MiPerfilParser.resumenMes(datos(#"{"seMide":true,"horas":{"trabajadas":40.5,"plan":0},"puntualidad":{"pct":null,"puntuales":0,"esperados":0,"retardos":0}}"#))
        XCTAssertEqual(R.numeros(sinDias).map { $0.clave }, ["horas"])
    }

    func testElPrimerDiaDelMesSeLeeDeCorrido() {
        // Checó tarde hace un cuarto de hora: ni «15 min horas» ni «0 de 1 puntualidad a tiempo».
        let json = """
        {"mes":"2027-01","enCurso":true,"seMide":true,
         "horas":{"trabajadas":0.3,"trabajadasMin":15,"plan":168,"planAlDia":8,"pctDelMes":0,"pctAlDia":3},
         "puntualidad":{"pct":0,"puntuales":0,"esperados":1,"retardos":1},
         "actividades":{"medidas":0,"terminadas":0,"aTiempo":0,"tarde":0,"sinEntregar":0,"pctATiempo":null}}
        """
        let numeros = R.numeros(MiPerfilParser.resumenMes(datos(json)))
        XCTAssertEqual(numeros.map { $0.clave }, ["horas", "puntualidad", "actividades"])
        XCTAssertEqual(numeros[0].valor, "<1")
        XCTAssertEqual(numeros[0].titulo, "Horas")
        XCTAssertEqual(numeros[0].pie, "de 168 h del mes")
        XCTAssertEqual(numeros[1].valor, "0 de 1")
        XCTAssertEqual(numeros[1].titulo, "Día a tiempo")
        XCTAssertEqual(numeros[1].pie, "")
        XCTAssertEqual(
            R.descripcionNumeros(numeros),
            "Horas: menos de 1, de 168 h del mes. Día a tiempo: 0 de 1. Actividades: —, aún sin entregas que medir"
        )
        // Con dos checados y días sin checar, lo que falta va en el renglón de abajo.
        let dosJson = """
        {"seMide":true,"horas":{"trabajadas":16,"trabajadasMin":960,"plan":168,"pctDelMes":10},
         "puntualidad":{"pct":100,"puntuales":2,"esperados":5,"retardos":0}}
        """
        let dos = R.numeros(MiPerfilParser.resumenMes(datos(dosJson)))
        XCTAssertEqual(dos[1].valor, "2 de 2")
        XCTAssertEqual(dos[1].titulo, "Días a tiempo")
        XCTAssertEqual(dos[1].pie, "3 días sin checar")
    }

    func testConElAvisoDelPerfilLasSeccionesNoRepitenElSuyo() {
        XCTAssertTrue(R.unSoloAviso(cargando: false, errorDelPerfil: "Sin conexión. Revisa tu red e inténtalo de nuevo."))
        // Mientras el perfil carga tampoco: su aviso saldría un instante y se quitaría al llegar el del perfil.
        XCTAssertTrue(R.unSoloAviso(cargando: true, errorDelPerfil: nil))
        // Con el perfil ya en pantalla, cada sección que falle lo dice en su lugar.
        XCTAssertFalse(R.unSoloAviso(cargando: false, errorDelPerfil: nil))
        XCTAssertFalse(R.unSoloAviso(cargando: false, errorDelPerfil: "  "))
    }

    func testSinHaberLeidoElPerfilNoSeGuarda() {
        // «Guardar cambios» manda todos los campos: vacíos, borrarían teléfono, CURP y domicilio.
        XCTAssertFalse(R.puedeGuardarDatos(leido: false, cargando: true, guardando: false, errorDeCarga: nil))
        XCTAssertFalse(R.puedeGuardarDatos(leido: false, cargando: false, guardando: false, errorDeCarga: "Sin conexión"))
        XCTAssertFalse(R.puedeGuardarDatos(leido: false, cargando: false, guardando: false, errorDeCarga: nil))
        XCTAssertTrue(R.puedeGuardarDatos(leido: true, cargando: false, guardando: false, errorDeCarga: nil))
        // Ni dos veces a la vez, ni encima de una relectura que sigue o que falló.
        XCTAssertFalse(R.puedeGuardarDatos(leido: true, cargando: false, guardando: true, errorDeCarga: nil))
        XCTAssertFalse(R.puedeGuardarDatos(leido: true, cargando: true, guardando: false, errorDeCarga: nil))
        XCTAssertFalse(R.puedeGuardarDatos(leido: true, cargando: false, guardando: false, errorDeCarga: "Sin conexión"))
    }

    func testPuntualidadSinDiasYActividadesSinPlazos() {
        let resumen = MiPerfilParser.resumenMes(datos(#"{"seMide":true,"puntualidad":{"pct":null,"puntuales":0,"esperados":0,"retardos":0},"actividades":{"medidas":0,"terminadas":0,"aTiempo":0,"tarde":0,"sinEntregar":0,"pctATiempo":null}}"#))
        let numeros = R.numeros(resumen)
        XCTAssertEqual(numeros[0].valor, "—")
        XCTAssertEqual(numeros[0].pie, "aún sin días que medir")
        XCTAssertEqual(numeros[1].valor, "—")
        XCTAssertEqual(numeros[1].pie, "aún sin entregas que medir")
        XCTAssertNil(R.detalleActividades(resumen))
    }

    func testTodoATiempoDiceLaFraseCorta() {
        let resumen = MiPerfilParser.resumenMes(datos(#"{"seMide":true,"actividades":{"medidas":10,"terminadas":10,"aTiempo":10,"tarde":0,"sinEntregar":0}}"#))
        XCTAssertEqual(R.detalleActividades(resumen), "Actividades del mes: todas a tiempo.")
    }

    // MARK: Cabecera

    func testChipsDeLaCabecera() {
        XCTAssertEqual(R.chipJornada(entrada: "08:52", salida: nil), "En jornada · 08:52")
        XCTAssertEqual(R.chipJornada(entrada: "08:52", salida: "18:01"), "Jornada cerrada · 18:01")
        XCTAssertNil(R.chipJornada(entrada: nil, salida: nil), "sin entrada no se inventa un estado")
        XCTAssertEqual(R.chipNumeroEmpleado("0142"), "N.º 0142")
        XCTAssertNil(R.chipNumeroEmpleado("Sin asignar"))
        XCTAssertNil(R.chipNumeroEmpleado("  "))
        XCTAssertNil(R.chipNumeroEmpleado(nil))
        XCTAssertEqual(R.fraccionPerfil(94), 0.94, accuracy: 0.0001)
        XCTAssertEqual(R.fraccionPerfil(140), 1, accuracy: 0.0001)
    }

    // MARK: Avisos

    private let avisosJson = """
    {"version":1,"categorias":[
     {"clave":"actividad_asignada","grupo":"actividades","grupoTitulo":"Actividades","titulo":"Te asignan algo","descripcion":"Cuando alguien te asigna","activo":true},
     {"clave":"actividad_atraso","grupo":"actividades","titulo":"Se atrasa","activo":true},
     {"clave":"chat_directo","grupo":"chat","grupoTitulo":"Chat","titulo":"Mensajes directos","activo":false},
     {"clave":"pagos","grupo":"aprobaciones","titulo":"Pagos","activo":true}],
     "noMolestar":{"activo":true,"desde":"21:00","hasta":"07:00","ahoraActivo":false},
     "siempre":[{"clave":"llamadas","titulo":"Llamadas"},{"clave":"seguridad","titulo":"Alertas de seguridad"}],
     "zonaHoraria":"America/Mexico_City"}
    """

    func testAvisosSeAgrupanEnElOrdenDelApi() throws {
        let avisos = try XCTUnwrap(MiPerfilParser.avisos(datos(avisosJson)))
        let grupos = R.agrupar(avisos)
        XCTAssertEqual(grupos.map { $0.titulo }, ["Actividades", "Chat", "Aprobaciones y pagos"])
        XCTAssertEqual(grupos[0].filas.count, 2)
        XCTAssertEqual(grupos[1].filas.first?.activo, false)
        XCTAssertEqual(R.resumenAvisos(avisos), "1 apagado · silencio 21:00 a 07:00")
        XCTAssertEqual(R.notaSiempreSuena(avisos), "Siempre suenan: llamadas y alertas de seguridad.")
    }

    func testAvisosSinCategoriasEsNilYNoRevienta() {
        XCTAssertNil(MiPerfilParser.avisos(datos("{}")), "el demostración contesta `{}`")
        XCTAssertNil(MiPerfilParser.avisos(datos(#"{"categorias":[]}"#)))
        XCTAssertEqual(R.resumenAvisos(nil), "Actividades, chat y aprobaciones")
        XCTAssertEqual(R.notaSiempreSuena(nil), "Las llamadas y las alertas de seguridad siempre suenan.")
    }

    func testParcheDeAvisosEsParcialYSeAplicaAlInstante() throws {
        let avisos = try XCTUnwrap(MiPerfilParser.avisos(datos(avisosJson)))
        let parche = R.parcheCategoria("chat_directo", activo: true)
        let texto = String(data: try JSONEncoder().encode(parche), encoding: .utf8) ?? ""
        XCTAssertTrue(texto.contains("chat_directo"))
        XCTAssertFalse(texto.contains("noMolestar"), "lo que no cambia no viaja")
        let nuevo = R.aplicarParche(avisos, parche)
        XCTAssertEqual(nuevo.categorias.first { $0.clave == "chat_directo" }?.activo, true)
        XCTAssertEqual(nuevo.categorias.first { $0.clave == "actividad_asignada" }?.activo, true)
        XCTAssertEqual(nuevo.noMolestar, avisos.noMolestar)

        let silencio = R.parcheNoMolestar(activo: nil, desde: "22:00", hasta: "06:30")
        let conSilencio = R.aplicarParche(avisos, silencio)
        XCTAssertEqual(conSilencio.noMolestar.desde, "22:00")
        XCTAssertEqual(conSilencio.noMolestar.hasta, "06:30")
        XCTAssertTrue(conSilencio.noMolestar.activo, "no tocar `activo` lo deja como estaba")
        let textoSilencio = String(data: try JSONEncoder().encode(silencio), encoding: .utf8) ?? ""
        XCTAssertFalse(textoSilencio.contains("activo"))
        XCTAssertFalse(textoSilencio.contains("categorias"))
    }

    func testRechazoDelServidorSoloDeshaceEseCambio() throws {
        let avisos = try XCTUnwrap(MiPerfilParser.avisos(datos(avisosJson)))
        // Se enciende «Mensajes directos» (estaba apagado) y se cambia el silencio; el servidor rechaza el segundo.
        let enciende = R.parcheCategoria("chat_directo", activo: true)
        let silencio = R.parcheNoMolestar(activo: nil, desde: "22:00", hasta: nil)
        var vista = R.aplicarParche(avisos, enciende)
        vista = R.aplicarParche(vista, silencio)
        let deshacerSilencio = R.inversa(de: silencio, en: avisos)
        XCTAssertEqual(deshacerSilencio.noMolestar?.desde, "21:00")
        XCTAssertNil(deshacerSilencio.noMolestar?.activo, "lo que no cambió no se toca al deshacer")
        XCTAssertNil(deshacerSilencio.noMolestar?.hasta)
        let revertida = R.aplicarParche(vista, deshacerSilencio)
        XCTAssertEqual(revertida.noMolestar, avisos.noMolestar)
        XCTAssertEqual(revertida.categorias.first { $0.clave == "chat_directo" }?.activo, true, "el otro interruptor se queda")
        let deshacerCategoria = R.inversa(de: enciende, en: avisos)
        XCTAssertEqual(deshacerCategoria.categorias?["chat_directo"], false)
        XCTAssertNil(deshacerCategoria.noMolestar)
    }

    func testParcheVacioNoSeManda() {
        XCTAssertTrue(MiAvisosParche(categorias: nil, noMolestar: nil).vacio)
        XCTAssertTrue(MiAvisosParche(categorias: [:], noMolestar: nil).vacio)
        XCTAssertFalse(R.parcheCategoria("chat_canal", activo: false).vacio)
        XCTAssertFalse(R.parcheNoMolestar(activo: true).vacio)
    }

    func testHorarioDeNoMolestar() {
        XCTAssertNil(R.errorHorario(desde: "21:00", hasta: "07:00"), "cruzar la medianoche vale")
        XCTAssertEqual(R.errorHorario(desde: "21:00", hasta: "21:00"), "La hora de inicio y la de fin no pueden ser la misma.")
        XCTAssertEqual(R.errorHorario(desde: "25:00", hasta: "07:00"), "Elige una hora válida.")
        XCTAssertEqual(R.errorHorario(desde: nil, hasta: "07:00"), "Elige una hora válida.")
        XCTAssertTrue(R.cruzaMedianoche(desde: "21:00", hasta: "07:00"))
        XCTAssertFalse(R.cruzaMedianoche(desde: "09:00", hasta: "17:00"))
        XCTAssertEqual(R.hhmm(hora: 7, minuto: 5), "07:05")
        XCTAssertEqual(R.hhmm(hora: 30, minuto: -4), "23:00")
        XCTAssertEqual(R.horaDe("22:45"), 22)
        XCTAssertEqual(R.minutoDe("22:45"), 45)
        XCTAssertEqual(R.horaDe("basura"), 0)
    }

    // MARK: Dispositivos

    private let dispositivosJson = """
    {"dispositivos":[
     {"id":41,"nombre":"iPhone 16 Pro","tipo":"Móvil","plataforma":"iOS","esApp":true,"actual":true,"inicio":"2026-12-18T14:00:00.000Z","ultimoUso":"2026-12-20T15:00:00.000Z","ip":"189.203.14.*"},
     {"id":37,"nombre":"Chrome en Windows","tipo":"Escritorio","plataforma":"Windows","esApp":false,"actual":false,"inicio":"2026-12-10T14:00:00.000Z","ultimoUso":"2026-12-20T12:00:00.000Z","ip":"189.203.14.*"}]}
    """

    func testLaSesionActualNoTieneBotonDeCerrar() {
        let lista = MiPerfilParser.dispositivos(datos(dispositivosJson))
        XCTAssertEqual(lista.count, 2)
        XCTAssertFalse(R.sePuedeCerrar(lista[0]), "la de este equipo se cierra con «Cerrar sesión»")
        XCTAssertTrue(R.sePuedeCerrar(lista[1]))
        XCTAssertEqual(R.tipoDeEquipo(lista[0]), .movil)
        XCTAssertEqual(R.tipoDeEquipo(lista[1]), .escritorio)
        XCTAssertEqual(R.resumenDispositivos(lista), "Este iPhone y 1 más")
        XCTAssertEqual(R.resumenDispositivos([lista[0]]), "Solo este iPhone")
        XCTAssertEqual(R.resumenDispositivos([]), "Sin sesiones abiertas")
        XCTAssertEqual(R.resumenDispositivos(nil), "Equipos donde tienes la sesión abierta")
    }

    func testLineaDeCadaEquipo() {
        let lista = MiPerfilParser.dispositivos(datos(dispositivosJson))
        let ahora = fecha("2026-12-20T15:00:30.000Z")
        XCTAssertEqual(R.lineaDispositivo(lista[0], ahora: ahora), "Este iPhone · activo ahora")
        XCTAssertEqual(R.lineaDispositivo(lista[1], ahora: ahora), "Último uso hace 3 h · red 189.203.14.*")
    }

    func testTiempoRelativo() {
        let ahora = fecha("2026-12-20T15:00:00.000Z")
        XCTAssertEqual(R.tiempoRelativo("2026-12-20T14:59:40.000Z", ahora: ahora), "ahora")
        XCTAssertEqual(R.tiempoRelativo("2026-12-20T14:55:00.000Z", ahora: ahora), "hace 5 min")
        XCTAssertEqual(R.tiempoRelativo("2026-12-20T12:00:00.000Z", ahora: ahora), "hace 3 h")
        XCTAssertEqual(R.tiempoRelativo("2026-12-19T10:00:00.000Z", ahora: ahora), "ayer")
        XCTAssertEqual(R.tiempoRelativo("2026-12-16T15:00:00.000Z", ahora: ahora), "hace 4 días")
        XCTAssertNil(R.tiempoRelativo("no es fecha", ahora: ahora))
        XCTAssertNil(R.tiempoRelativo(nil, ahora: ahora))
    }

    func testMensajesAlCerrarUnEquipo() {
        let normal = R.mensajeCierre(nombre: "Chrome en Windows", cierre: MiCierreDispositivo(yaCerrada: false, avisosQuitados: 2))
        XCTAssertEqual(normal.texto, "Cerramos la sesión de Chrome en Windows.")
        XCTAssertFalse(normal.advertencia)

        let doble = R.mensajeCierre(nombre: "Chrome en Windows", cierre: MiCierreDispositivo(yaCerrada: true, avisosQuitados: 0))
        XCTAssertEqual(doble.texto, "La sesión de Chrome en Windows ya estaba cerrada.", "el doble toque no es un error")
        XCTAssertFalse(doble.advertencia)

        let sinAvisos = R.mensajeCierre(nombre: nil, cierre: MiCierreDispositivo(yaCerrada: false, avisosQuitados: nil))
        XCTAssertTrue(sinAvisos.advertencia, "`avisosQuitados: null` = no se pudieron quitar los avisos")
        XCTAssertEqual(
            sinAvisos.texto,
            "Cerramos la sesión de ese equipo, pero no pudimos quitar sus avisos. Vuelve a cerrarla para reintentar."
        )
    }

    func testRespuestaDeCierreLeeNulosYAusentes() {
        XCTAssertEqual(MiPerfilParser.cierre(datos(#"{"ok":true,"yaCerrada":false,"avisosQuitados":3}"#)), MiCierreDispositivo(yaCerrada: false, avisosQuitados: 3))
        XCTAssertEqual(MiPerfilParser.cierre(datos(#"{"ok":true,"yaCerrada":true,"avisosQuitados":0}"#)), MiCierreDispositivo(yaCerrada: true, avisosQuitados: 0))
        XCTAssertNil(MiPerfilParser.cierre(datos(#"{"ok":true,"yaCerrada":false,"avisosQuitados":null}"#)).avisosQuitados)
    }

    // MARK: Contraseña

    func testValidacionLocalDeLaContrasena() {
        XCTAssertTrue(R.validarContrasena(actual: "Vieja123", nueva: "Nueva4567", confirmar: "Nueva4567").isEmpty)
        let vacios = R.validarContrasena(actual: "", nueva: "", confirmar: "")
        XCTAssertEqual(vacios[.actual], "Escribe tu contraseña actual.")
        XCTAssertEqual(vacios[.nueva], "Escribe tu contraseña nueva.")
        XCTAssertEqual(R.validarContrasena(actual: "Vieja123", nueva: "corta1", confirmar: "corta1")[.nueva], R.mensajePolitica)
        XCTAssertEqual(R.validarContrasena(actual: "Vieja123", nueva: "soloLetrasAqui", confirmar: "soloLetrasAqui")[.nueva], R.mensajePolitica)
        XCTAssertEqual(
            R.validarContrasena(actual: "Vieja1234", nueva: "Vieja1234", confirmar: "Vieja1234")[.nueva],
            "La contraseña nueva debe ser distinta de la actual."
        )
        XCTAssertEqual(
            R.validarContrasena(actual: "Vieja123", nueva: "Nueva4567", confirmar: "Nueva4568")[.confirmar],
            "No coincide con la contraseña nueva."
        )
        XCTAssertEqual(
            R.validarContrasena(actual: "Vieja123", nueva: "Nueva4567", confirmar: "")[.confirmar],
            "Repite la contraseña nueva."
        )
    }

    func testPoliticaDeContrasena() {
        XCTAssertTrue(R.contrasenaAceptable("abcdefg1"))
        XCTAssertFalse(R.contrasenaAceptable("abcdef1"), "7 caracteres")
        XCTAssertFalse(R.contrasenaAceptable("abcdefgh"), "sin números")
        XCTAssertFalse(R.contrasenaAceptable("12345678"), "sin letras")
        XCTAssertFalse(R.contrasenaAceptable(String(repeating: "a", count: 72) + "1"), "más de 72 caracteres")
        XCTAssertFalse(R.contrasenaAceptable(String(repeating: "ñ", count: 40) + "a1"), "más de 72 bytes (bcrypt)")
        XCTAssertEqual(R.fuerza(""), 0)
        XCTAssertEqual(R.fuerza("corta"), 1)
        XCTAssertEqual(R.fuerza("Nueva4567"), 2)
        XCTAssertEqual(R.fuerza("Nueva4567-Larga!"), 3)
    }

    func testContrasenaActualIncorrectaEsErrorDeCampoYNoCierraSesion() {
        let cuerpo = #"{"statusCode":400,"code":"CONTRASENA_ACTUAL_INCORRECTA","message":"La contraseña actual no es correcta.","intentosRestantes":3}"#
        let error = R.errorDeContrasena(http: 400, cuerpo: cuerpo)
        XCTAssertEqual(error.campo, .actual, "va junto al campo, no es «Sesión expirada»")
        XCTAssertEqual(error.mensaje, "La contraseña actual no es correcta. Te quedan 3 intentos.")
        XCTAssertNil(error.bloqueoMinutos)
        XCTAssertEqual(error.intentosRestantes, 3)
        // Por la ruta completa del error del cliente: un `ApiError.http(400…)` jamás se lee como sesión vencida.
        let porApi = R.errorDeContrasena(ApiError.http(400, cuerpo))
        XCTAssertEqual(porApi.campo, .actual)
        XCTAssertFalse(porApi.mensaje.localizedCaseInsensitiveContains("sesión"))
        // Un solo intento restante.
        let ultimo = R.errorDeContrasena(http: 400, cuerpo: #"{"code":"CONTRASENA_ACTUAL_INCORRECTA","intentosRestantes":1}"#)
        XCTAssertEqual(ultimo.mensaje, "La contraseña actual no es correcta. Te queda 1 intento.")
    }

    func testCuentaBloqueadaDiceLosMinutosYBloquea() {
        let error = R.errorDeContrasena(http: 429, cuerpo: #"{"statusCode":429,"code":"CUENTA_BLOQUEADA","message":"x","minutos":15}"#)
        XCTAssertEqual(error.campo, .general)
        XCTAssertEqual(error.mensaje, "Demasiados intentos. Vuelve a intentarlo en 15 minutos.")
        XCTAssertEqual(error.bloqueoMinutos, 15)
        // Sin `minutos` pero con el código: 15, el castigo del API.
        let sinMinutos = R.errorDeContrasena(http: 429, cuerpo: #"{"code":"CUENTA_BLOQUEADA"}"#)
        XCTAssertEqual(sinMinutos.bloqueoMinutos, 15)
        // Un minuto va en singular.
        XCTAssertEqual(
            R.errorDeContrasena(http: 429, cuerpo: #"{"minutos":1}"#).mensaje,
            "Demasiados intentos. Vuelve a intentarlo en 1 minuto."
        )
    }

    func testOtrosErroresDeContrasena() {
        XCTAssertEqual(R.errorDeContrasena(http: 400, cuerpo: #"{"code":"CONTRASENA_NUEVA_DEBIL","message":"La contraseña debe tener al menos 8 caracteres, con letras y números."}"#).campo, .nueva)
        XCTAssertEqual(
            R.errorDeContrasena(http: 400, cuerpo: #"{"code":"CONTRASENA_NUEVA_DEBIL","message":"La contraseña debe tener al menos 8 caracteres, con letras y números."}"#).mensaje,
            "La contraseña debe tener al menos 8 caracteres, con letras y números."
        )
        XCTAssertEqual(R.errorDeContrasena(http: 400, cuerpo: #"{"code":"CONTRASENA_IGUAL"}"#).campo, .nueva)
        XCTAssertEqual(R.errorDeContrasena(http: 400, cuerpo: #"{"code":"FALTA_CONTRASENA_ACTUAL"}"#).campo, .actual)
        XCTAssertEqual(R.errorDeContrasena(http: 400, cuerpo: #"{"code":"FALTA_CONTRASENA_NUEVA"}"#).campo, .nueva)
        XCTAssertEqual(R.errorDeContrasena(http: 400, cuerpo: #"{"message":["a","b"]}"#).mensaje, "a. b")
        XCTAssertEqual(R.errorDeContrasena(http: 500, cuerpo: "").mensaje, "El servidor no pudo guardar el cambio. Inténtalo en unos minutos.")
        XCTAssertEqual(R.errorDeContrasena(http: 403, cuerpo: nil).mensaje, "Tu cuenta no puede cambiar su contraseña desde la app.")
        XCTAssertFalse(R.errorDeContrasena(http: 401, cuerpo: nil).mensaje.contains("Google"))
        XCTAssertEqual(R.errorDeContrasena(MiPerfilError.sinConexion).mensaje, "Sin conexión. Revisa tu red e inténtalo de nuevo.")
        XCTAssertEqual(R.errorDeContrasena(ApiError.transport(URLError(.notConnectedToInternet))).campo, .general)
    }

    func testSesionesCerradasNulaNoEsCero() {
        let nulo = MiPerfilParser.cambioContrasena(datos(#"{"ok":true,"sesionesCerradas":null,"avisoSesiones":"No pudimos cerrar tus otras sesiones; ciérralas desde Dispositivos."}"#))
        XCTAssertNil(nulo.sesionesCerradas, "null NO es 0")
        let resultadoNulo = R.resultadoContrasena(nulo)
        XCTAssertTrue(resultadoNulo.advertencia)
        XCTAssertEqual(resultadoNulo.detalle, "No pudimos cerrar tus otras sesiones; ciérralas desde Dispositivos.", "el aviso se muestra")

        let sinAviso = R.resultadoContrasena(MiPerfilParser.cambioContrasena(datos(#"{"ok":true,"sesionesCerradas":null}"#)))
        XCTAssertEqual(sinAviso.detalle, "Tu contraseña cambió.")
        XCTAssertFalse(sinAviso.advertencia)

        let cero = R.resultadoContrasena(MiPerfilParser.cambioContrasena(datos(#"{"ok":true,"sesionesCerradas":0}"#)))
        XCTAssertEqual(cero.detalle, "No había otras sesiones abiertas.")
        let una = R.resultadoContrasena(MiPerfilParser.cambioContrasena(datos(#"{"ok":true,"sesionesCerradas":1}"#)))
        XCTAssertEqual(una.detalle, "Cerramos la sesión de 1 equipo más.")
        let varias = R.resultadoContrasena(MiPerfilParser.cambioContrasena(datos(#"{"ok":true,"sesionesCerradas":3}"#)))
        XCTAssertEqual(varias.detalle, "Cerramos las sesiones de 3 equipos más.")
        XCTAssertEqual(varias.titulo, "Contraseña cambiada")
    }

    /// Las escrituras del Perfil salen en el momento o fallan: ni siquiera sin la marca `soloEnLinea` (`uploadMultipart` y
    /// `deleteData` no la traen) pueden quedar en la cola sin conexión.
    func testLasEscriturasDelPerfilNuncaSeEncolan() {
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "POST", soloEnLinea: false, path: "me/foto"))
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "DELETE", soloEnLinea: false, path: "me/dispositivos/37"))
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "POST", soloEnLinea: false, path: "me/contrasena"))
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "PATCH", soloEnLinea: false, path: "me/avisos"))
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "POST", soloEnLinea: true, path: "me/contrasena"))
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "PATCH", soloEnLinea: true, path: "me/avisos"))
        // Con diagonales sobrantes o mayúsculas la ruta se normaliza igual.
        XCTAssertFalse(ApiClient.puedeEncolarse(method: "POST", soloEnLinea: false, path: "/me/Foto/"))
        // Una ruta de otra pantalla que sí espera en la cola no cambia.
        XCTAssertTrue(ApiClient.puedeEncolarse(method: "PATCH", soloEnLinea: false, path: "users/profile/me"))
    }

    // MARK: Foto

    func testErroresDeLaFoto() {
        XCTAssertEqual(R.errorDeFoto(http: 413, cuerpo: nil), "La foto pesa más de 8 MB. Elige otra o tómala de nuevo.")
        XCTAssertEqual(R.errorDeFoto(ApiError.http(413, "{}")), "La foto pesa más de 8 MB. Elige otra o tómala de nuevo.")
        XCTAssertEqual(R.errorDeFoto(http: 400, cuerpo: #"{"message":"La foto debe ser una imagen JPG, PNG o WebP."}"#), "La foto debe ser una imagen JPG, PNG o WebP.")
        XCTAssertEqual(R.errorDeFoto(http: 400, cuerpo: ""), "Esa imagen no se pudo usar. Elige una foto JPG, PNG o WebP.")
        XCTAssertEqual(R.errorDeFoto(http: 503, cuerpo: nil), "El servidor no pudo guardar la foto. Inténtalo en unos minutos.")
        XCTAssertEqual(R.errorDeFoto(MiPerfilError.sinConexion), "Sin conexión. Revisa tu red e inténtalo de nuevo.")
        XCTAssertEqual(R.errorDeFoto(ApiError.transport(URLError(.timedOut))), "Sin conexión. Revisa tu red e inténtalo de nuevo.")
    }

    func testLaFotoSeBajaYCabeEnOchoMegas() {
        XCTAssertEqual(R.fotoMaxBytes, 8 * 1024 * 1024)
        XCTAssertTrue(R.cabeEnLimite(8 * 1024 * 1024))
        XCTAssertFalse(R.cabeEnLimite(8 * 1024 * 1024 + 1))
        XCTAssertFalse(R.cabeEnLimite(0), "sin bytes no hay foto")
        let grande = R.tamanoFinal(ancho: 4032, alto: 3024)
        XCTAssertEqual(grande.ancho, 1600)
        XCTAssertEqual(grande.alto, 1200)
        let vertical = R.tamanoFinal(ancho: 3024, alto: 4032)
        XCTAssertEqual(vertical.ancho, 1200)
        XCTAssertEqual(vertical.alto, 1600)
        let chica = R.tamanoFinal(ancho: 800, alto: 600)
        XCTAssertEqual(chica.ancho, 800, "nunca se agranda")
        XCTAssertEqual(chica.alto, 600)
        XCTAssertEqual(R.calidadesJpeg, R.calidadesJpeg.sorted(by: >), "de la mejor calidad a la más baja")
    }

    // MARK: Lectura y guardado

    func testErroresDeLecturaYGuardado() {
        XCTAssertEqual(R.errorDeLectura(ApiError.http(400, #"{"message":"Ese mes todavía no llega."}"#), quePedia: "tus números"), "Ese mes todavía no llega.")
        XCTAssertEqual(R.errorDeLectura(ApiError.http(503, nil), quePedia: "tus números"), "No se pudo cargar tus números. Inténtalo en unos minutos.")
        XCTAssertEqual(R.errorDeLectura(ApiError.transport(URLError(.notConnectedToInternet)), quePedia: "tus avisos"), "Sin conexión. Revisa tu red e inténtalo de nuevo.")
        XCTAssertTrue(R.esSinPermiso(ApiError.http(403, nil)), "«Sin empresa activa»: la tarjeta se esconde")
        XCTAssertFalse(R.esSinPermiso(ApiError.http(500, nil)))
        XCTAssertTrue(R.esSinConexion(ApiError.transport(URLError(.timedOut))))
        XCTAssertEqual(R.errorDeGuardado(MiPerfilError.enCola, queHacia: "guardar tus avisos"), "Sin conexión: no se pudo guardar tus avisos. Inténtalo de nuevo.")
        XCTAssertEqual(R.errorDeGuardado(ApiError.http(404, #"{"message":"Esa sesión ya no existe."}"#), queHacia: "cerrar la sesión"), "Esa sesión ya no existe.")
        XCTAssertEqual(R.errorDeGuardado(ApiError.http(500, nil), queHacia: "cerrar la sesión"), "No se pudo cerrar la sesión. Inténtalo en unos minutos.")
    }

    // MARK: Preferencias y soporte

    func testResumenDeSeguridadYDatosParaSoporte() {
        XCTAssertEqual(R.resumenSeguridad(bloqueoActivo: true, disponible: true, metodo: "Face ID", graciaMinutos: 5), "Face ID activado · pide a los 5 min")
        XCTAssertEqual(R.resumenSeguridad(bloqueoActivo: false, disponible: true, metodo: "Face ID", graciaMinutos: 5), "Bloqueo de app apagado")
        XCTAssertEqual(R.resumenSeguridad(bloqueoActivo: false, disponible: false, metodo: "Face ID", graciaMinutos: 5), "Activa Face ID, huella o código en los ajustes del iPhone")
        XCTAssertEqual(
            R.datosParaSoporte(version: "v1.4.0", modelo: "iPhone 16", sistema: "18.1", correo: "ana@nexara.mx"),
            "NEXARA v1.4.0\nEquipo: iPhone 16 · iOS 18.1\nCuenta: ana@nexara.mx"
        )
        XCTAssertEqual(R.datosParaSoporte(version: "v1.4.0", modelo: "iPhone 16", sistema: "18.1", correo: nil), "NEXARA v1.4.0\nEquipo: iPhone 16 · iOS 18.1")
    }

    func testLosDiasSinChecarNoSeLeenComoRetardos() {
        XCTAssertEqual(PerfilPremiumRules.pieDePuntualidad(.init(pct: 0, puntuales: 0, esperados: 19, retardos: 1)), "0 de 1 día · 18 días sin checar")
        // El porcentaje sale de los días que sí checó, y con uno o dos no se califica.
        XCTAssertEqual(PerfilPremiumRules.pctDePuntualidad(.init(pct: 47, puntuales: 9, esperados: 19, retardos: 1)), 90)
        XCTAssertNil(PerfilPremiumRules.pctDePuntualidad(.init(pct: 5, puntuales: 1, esperados: 20, retardos: 0)))
        // 3 a tiempo y 11 sin checar no es «100 %»: no se califica.
        XCTAssertNil(PerfilPremiumRules.pctDePuntualidad(.init(pct: 21, puntuales: 3, esperados: 14, retardos: 0)))
        XCTAssertEqual(PerfilPremiumRules.pieDePuntualidad(.init(pct: 94, puntuales: 16, esperados: 17, retardos: 1)), "16 de 17 días")
    }
}
