import XCTest
@testable import NexaraApp

// Correcciones de asistencia del equipo (Adam, 20-12-2026): qué acción aplica a cada persona y día, la hora que se manda,
// lo que falta para guardar y los textos de la web. Escritas sin Mac; las corre el trabajo «iOS · pruebas unitarias» del CI.

final class CorreccionAsistenciaReglasTests: XCTestCase {
    private let hoy = "2026-12-20"
    /// 08:05 y 16:30 en México (UTC-6 en diciembre).
    private let entrada = "2026-12-20T14:05:00.000Z"
    private let salida = "2026-12-20T22:30:00.000Z"

    private let todos = PermisosCorreccion(
        registrar: true, deshacerSalida: true, corregirHora: true, quitarEntrada: true, diasAtras: 62
    )

    private func objetivo(
        fecha: String = "2026-12-20",
        soyYo: Bool = false,
        entrada: String? = nil,
        salida: String? = nil,
        conId: Bool = true
    ) -> CorreccionObjetivo {
        CorreccionObjetivo(
            userId: 7,
            nombre: "Ana López",
            fecha: fecha,
            soyYo: soyYo,
            entradaId: entrada != nil && conId ? 101 : nil,
            entradaIso: entrada,
            salidaId: salida != nil && conId ? 102 : nil,
            salidaIso: salida
        )
    }

    private func acciones(_ permisos: PermisosCorreccion?, _ objetivo: CorreccionObjetivo, propio: Bool = false) -> [CorreccionAccion] {
        CorreccionAsistenciaReglas.acciones(permisos: permisos, objetivo: objetivo, hoy: hoy, corrigeLoPropio: propio)
    }

    // MARK: Qué acciones aplican

    func testSinPermisosDelApiNoSePintaCorregir() {
        XCTAssertEqual(acciones(nil, objetivo(entrada: entrada)), [])
        XCTAssertEqual(acciones(.ninguno, objetivo(entrada: entrada, salida: salida)), [])
    }

    func testSinEntradaSoloSeOfreceLaEntrada() {
        XCTAssertEqual(acciones(todos, objetivo()), [.ponerEntrada])
    }

    func testConEntradaSinSalidaSeOfreceLaSalidaCambiarYQuitar() {
        XCTAssertEqual(acciones(todos, objetivo(entrada: entrada)), [.ponerSalida, .cambiarEntrada, .quitarEntrada])
    }

    func testJornadaCompletaDeHoyPuedeDeshacerSuSalida() {
        XCTAssertEqual(
            acciones(todos, objetivo(entrada: entrada, salida: salida)),
            [.cambiarEntrada, .cambiarSalida, .deshacerSalida, .quitarEntrada]
        )
    }

    func testDeshacerSalidaEsSoloDeHoy() {
        let ayer = objetivo(fecha: "2026-12-19", entrada: entrada, salida: salida)
        XCTAssertEqual(acciones(todos, ayer), [.cambiarEntrada, .cambiarSalida, .quitarEntrada])
    }

    func testLoPropioNoSePoneNiSeDeshaceNiSeQuita() {
        let mia = objetivo(soyYo: true, entrada: entrada, salida: salida)
        XCTAssertEqual(acciones(todos, mia), [])
        XCTAssertEqual(acciones(todos, objetivo(soyYo: true)), [])
        // Dirección sí puede cambiar la hora de la suya (el API lo deja solo a ella), nada más.
        XCTAssertEqual(acciones(todos, mia, propio: true), [.cambiarEntrada, .cambiarSalida])
        XCTAssertEqual(acciones(todos, objetivo(soyYo: true), propio: true), [])
    }

    func testSoloSeOfreceLoQueElApiDeja() {
        // Un jefe de equipo: el API le deja deshacer una salida de su gente, no poner ni cambiar ni quitar.
        let jefe = PermisosCorreccion(registrar: false, deshacerSalida: true, corregirHora: false, quitarEntrada: false, diasAtras: 62)
        XCTAssertEqual(acciones(jefe, objetivo(entrada: entrada, salida: salida)), [.deshacerSalida])
        XCTAssertEqual(acciones(jefe, objetivo()), [])
        // Quien solo puede poner checadas.
        let registra = PermisosCorreccion(registrar: true, deshacerSalida: false, corregirHora: false, quitarEntrada: false, diasAtras: 62)
        XCTAssertEqual(acciones(registra, objetivo()), [.ponerEntrada])
        XCTAssertEqual(acciones(registra, objetivo(entrada: entrada)), [.ponerSalida])
        XCTAssertEqual(acciones(registra, objetivo(entrada: entrada, salida: salida)), [])
    }

    func testSinElIdDelApiNoSeCambiaNiSeQuitaNiSeDeshace() {
        XCTAssertEqual(acciones(todos, objetivo(entrada: entrada, salida: salida, conId: false)), [])
        // Pero la salida que falta sí se puede poner: no necesita el id de nadie.
        XCTAssertEqual(acciones(todos, objetivo(entrada: entrada, conId: false)), [.ponerSalida])
    }

    func testQuitarEntradaSoloDentroDeLosDiasQueDiceElApi() {
        // 62 días antes del 20-dic es el 19-oct: todavía entra; un día más atrás, no.
        XCTAssertTrue(CorreccionAsistenciaReglas.dentroDeVentana(fecha: "2026-10-19", hoy: hoy, diasAtras: 62))
        XCTAssertFalse(CorreccionAsistenciaReglas.dentroDeVentana(fecha: "2026-10-18", hoy: hoy, diasAtras: 62))
        let dentro = objetivo(fecha: "2026-10-19", entrada: entrada, salida: salida)
        let fuera = objetivo(fecha: "2026-10-18", entrada: entrada, salida: salida)
        XCTAssertTrue(acciones(todos, dentro).contains(.quitarEntrada))
        XCTAssertFalse(acciones(todos, fuera).contains(.quitarEntrada))
        // Cambiar la hora no tiene tope de días.
        XCTAssertTrue(acciones(todos, fuera).contains(.cambiarEntrada))
        // El API puede acortar la ventana.
        let corta = PermisosCorreccion(registrar: true, deshacerSalida: true, corregirHora: true, quitarEntrada: true, diasAtras: 7)
        XCTAssertFalse(acciones(corta, objetivo(fecha: "2026-12-12", entrada: entrada)).contains(.quitarEntrada))
        XCTAssertTrue(acciones(corta, objetivo(fecha: "2026-12-13", entrada: entrada)).contains(.quitarEntrada))
    }

    func testDeUnDiaFuturoNoHayNadaQueCorregir() {
        XCTAssertEqual(acciones(todos, objetivo(fecha: "2026-12-21")), [])
    }

    func testCadaAccionSabeQueChecadaTocaYSiPideHora() {
        let o = objetivo(entrada: entrada, salida: salida)
        XCTAssertEqual(CorreccionAsistenciaReglas.idDeChecada(.cambiarEntrada, objetivo: o), 101)
        XCTAssertEqual(CorreccionAsistenciaReglas.idDeChecada(.quitarEntrada, objetivo: o), 101)
        XCTAssertEqual(CorreccionAsistenciaReglas.idDeChecada(.cambiarSalida, objetivo: o), 102)
        XCTAssertEqual(CorreccionAsistenciaReglas.idDeChecada(.deshacerSalida, objetivo: o), 102)
        XCTAssertNil(CorreccionAsistenciaReglas.idDeChecada(.ponerEntrada, objetivo: o))
        XCTAssertEqual(CorreccionAccion.allCases.filter(\.pideHora), [.ponerEntrada, .ponerSalida, .cambiarEntrada, .cambiarSalida])
        XCTAssertEqual(CorreccionAccion.ponerEntrada.tipoDeChecada, "entrada")
        XCTAssertEqual(CorreccionAccion.ponerSalida.tipoDeChecada, "salida")
        XCTAssertEqual(CorreccionAccion.deshacerSalida.tipoDeChecada, "salida")
    }

    // MARK: Hora que se manda

    func testLaHoraSeArmaEnLaHoraDeLaEmpresa() {
        let ocho = CorreccionAsistenciaReglas.instante(dia: "2026-12-20", hora: 8, minuto: 5)
        XCTAssertNotNil(ocho)
        XCTAssertEqual(ocho.map { CorreccionAsistenciaReglas.timestampIso($0) }, "2026-12-20T14:05:00.000Z")
        XCTAssertEqual(ocho.map { AttendanceClock.shortTime($0) }, "08:05")
        let hm = CorreccionAsistenciaReglas.horaYMinuto(de: ocho ?? Date())
        XCTAssertEqual(hm.hora, 8)
        XCTAssertEqual(hm.minuto, 5)
        XCTAssertNil(CorreccionAsistenciaReglas.instante(dia: "sin-dia", hora: 8, minuto: 5))
    }

    func testElSelectorSoloDaHoraYMinutoYElDiaEsElQueSeVe() {
        // El selector puede traer cualquier día y segundos; lo que vale es la hora y el minuto, puestos en el día que se ve.
        let selector = CorreccionAsistenciaReglas.instante(dia: "2026-12-20", hora: 8, minuto: 5)
        let elegido = selector.flatMap { CorreccionAsistenciaReglas.instanteElegido(dia: "2026-12-19", selector: $0) }
        XCTAssertEqual(elegido.map { CorreccionAsistenciaReglas.timestampIso($0) }, "2026-12-19T14:05:00.000Z")
    }

    func testConQueHoraAbreElSelector() {
        let ahora = CorreccionAsistenciaReglas.instante(dia: hoy, hora: 9, minuto: 41) ?? Date()
        let o = objetivo(entrada: entrada, salida: salida)
        func texto(_ accion: CorreccionAccion, _ objetivo: CorreccionObjetivo) -> String {
            AttendanceClock.shortTime(
                CorreccionAsistenciaReglas.horaInicial(accion, objetivo: objetivo, hoy: hoy, ahora: ahora)
            )
        }
        // Al cambiar una checada, la que tiene.
        XCTAssertEqual(texto(.cambiarEntrada, o), "08:05")
        XCTAssertEqual(texto(.cambiarSalida, o), "16:30")
        // Al poner una de hoy, la de ahora.
        XCTAssertEqual(texto(.ponerEntrada, objetivo()), "09:41")
        // Al poner una de un día que ya pasó, la jornada de siempre y no la hora de ahora.
        XCTAssertEqual(texto(.ponerEntrada, objetivo(fecha: "2026-12-18")), "10:00")
        XCTAssertEqual(texto(.ponerSalida, objetivo(fecha: "2026-12-18", entrada: entrada)), "18:00")
    }

    // MARK: Lo que falta para guardar

    func testNoSeGuardaSinMotivoDeAlMenosDiezLetras() {
        let ahora = CorreccionAsistenciaReglas.instante(dia: hoy, hora: 9, minuto: 41) ?? Date()
        let falta = "Escribe el motivo: mínimo 10 caracteres."
        XCTAssertEqual(CorreccionAsistenciaReglas.falta(accion: .deshacerSalida, motivo: "", instante: nil, ahora: ahora), falta)
        XCTAssertEqual(CorreccionAsistenciaReglas.falta(accion: .deshacerSalida, motivo: "corto", instante: nil, ahora: ahora), falta)
        // Los espacios de los bordes no cuentan (el API también los recorta).
        XCTAssertEqual(CorreccionAsistenciaReglas.falta(accion: .deshacerSalida, motivo: "    olvidó    ", instante: nil, ahora: ahora), falta)
        XCTAssertNil(CorreccionAsistenciaReglas.falta(accion: .deshacerSalida, motivo: "Marcó su salida por error", instante: nil, ahora: ahora))
        XCTAssertEqual(CorreccionAsistenciaReglas.motivoLimpio("  hola \n"), "hola")
        XCTAssertTrue(CorreccionAsistenciaReglas.motivoOk("1234567890"))
        XCTAssertFalse(CorreccionAsistenciaReglas.motivoOk("123456789"))
    }

    func testLaHoraPedidaTieneQueEstarYNoSerFutura() {
        let ahora = CorreccionAsistenciaReglas.instante(dia: hoy, hora: 9, minuto: 41) ?? Date()
        let motivo = "Se le descompuso el teléfono"
        XCTAssertEqual(CorreccionAsistenciaReglas.falta(accion: .ponerEntrada, motivo: motivo, instante: nil, ahora: ahora), "Elige la hora.")
        let pasada = CorreccionAsistenciaReglas.instante(dia: hoy, hora: 8, minuto: 5)
        XCTAssertNil(CorreccionAsistenciaReglas.falta(accion: .ponerEntrada, motivo: motivo, instante: pasada, ahora: ahora))
        // Hasta un minuto después de ahora el API lo acepta; más, no.
        let unMinuto = CorreccionAsistenciaReglas.instante(dia: hoy, hora: 9, minuto: 42)
        XCTAssertNil(CorreccionAsistenciaReglas.falta(accion: .ponerSalida, motivo: motivo, instante: unMinuto, ahora: ahora))
        let futura = CorreccionAsistenciaReglas.instante(dia: hoy, hora: 9, minuto: 43)
        XCTAssertEqual(
            CorreccionAsistenciaReglas.falta(accion: .cambiarSalida, motivo: motivo, instante: futura, ahora: ahora),
            "La hora no puede estar en el futuro."
        )
    }

    func testQuitarUnaEntradaConSalidaPideConfirmarLaSalida() {
        let ahora = CorreccionAsistenciaReglas.instante(dia: hoy, hora: 9, minuto: 41) ?? Date()
        let motivo = "Checó en su día de descanso"
        XCTAssertEqual(
            CorreccionAsistenciaReglas.falta(
                accion: .quitarEntrada, motivo: motivo, instante: nil, ahora: ahora,
                pideConfirmarSalida: true, confirmaSalida: false, horaSalida: "16:30"
            ),
            "Confirma que también se quita su salida de las 16:30."
        )
        XCTAssertNil(
            CorreccionAsistenciaReglas.falta(
                accion: .quitarEntrada, motivo: motivo, instante: nil, ahora: ahora,
                pideConfirmarSalida: true, confirmaSalida: true, horaSalida: "16:30"
            )
        )
        // Sin salida no hay nada que confirmar.
        XCTAssertNil(CorreccionAsistenciaReglas.falta(accion: .quitarEntrada, motivo: motivo, instante: nil, ahora: ahora))
        // Si el API avisa de una salida que no se había visto, se pide sin la hora.
        XCTAssertEqual(
            CorreccionAsistenciaReglas.falta(
                accion: .quitarEntrada, motivo: motivo, instante: nil, ahora: ahora,
                pideConfirmarSalida: true, confirmaSalida: false, horaSalida: nil
            ),
            "Confirma que también se quita su salida."
        )
        XCTAssertTrue(CorreccionAsistenciaReglas.esConflictoDeSalida(codigoHttp: 409))
        XCTAssertFalse(CorreccionAsistenciaReglas.esConflictoDeSalida(codigoHttp: 400))
        XCTAssertFalse(CorreccionAsistenciaReglas.esConflictoDeSalida(codigoHttp: nil))
    }

    // MARK: Textos

    func testLosTextosSonLosDeLaWeb() {
        let o = objetivo(entrada: entrada, salida: salida)
        XCTAssertEqual(CorreccionAsistenciaReglas.titulo(.ponerEntrada), "Poner entrada")
        XCTAssertEqual(CorreccionAsistenciaReglas.tituloHoja(.ponerSalida), "Registrar salida")
        XCTAssertEqual(CorreccionAsistenciaReglas.textoBoton(.quitarEntrada, conSalida: true), "Quitar entrada y salida")
        XCTAssertEqual(CorreccionAsistenciaReglas.titulo(.cambiarSalida), "Cambiar hora de la salida")
        XCTAssertEqual(CorreccionAsistenciaReglas.titulo(.deshacerSalida), "Deshacer salida")
        XCTAssertEqual(CorreccionAsistenciaReglas.titulo(.quitarEntrada), "Quitar entrada")
        XCTAssertEqual(CorreccionAsistenciaReglas.detalle(.cambiarEntrada, objetivo: o), "Ahora dice 08:05")
        XCTAssertEqual(CorreccionAsistenciaReglas.detalle(.cambiarSalida, objetivo: o), "Ahora dice 16:30")
        XCTAssertTrue(CorreccionAsistenciaReglas.nota(.cambiarEntrada, objetivo: o).hasPrefix("Entrada de las 08:05. La checada original no se borra"))
        XCTAssertTrue(CorreccionAsistenciaReglas.nota(.deshacerSalida, objetivo: o).contains("regresa lo que quedó «No cumplida» por esta salida"))
        XCTAssertTrue(CorreccionAsistenciaReglas.nota(.quitarEntrada, objetivo: o).contains("deja de contar para la nómina"))
        XCTAssertTrue(CorreccionAsistenciaReglas.nota(.ponerSalida, objetivo: o).contains("nadie midió su ubicación"))
        XCTAssertEqual(CorreccionAsistenciaReglas.textoQuitarSalida(horaSalida: "16:30"), "También quitar su salida de las 16:30")
        XCTAssertEqual(CorreccionAsistenciaReglas.textoQuitarSalida(horaSalida: nil), "También quitar su salida")
        XCTAssertEqual(CorreccionAsistenciaReglas.ayudaQuitarSalida, "Una jornada no se queda con salida y sin entrada.")
        XCTAssertEqual(CorreccionAsistenciaReglas.ejemploMotivo(.quitarEntrada), "Ej. Checó en su día de descanso por error.")
    }

    func testElListoDiceQueSeHizo() {
        XCTAssertEqual(
            CorreccionAsistenciaReglas.mensajeListo(.ponerEntrada, nombre: "Ana López", hora: "08:05"),
            "Listo: entrada de Ana López puesta a las 08:05."
        )
        XCTAssertEqual(
            CorreccionAsistenciaReglas.mensajeListo(.cambiarSalida, nombre: "Ana López", hora: "17:00"),
            "Listo: salida de Ana López corregida a las 17:00."
        )
        XCTAssertEqual(
            CorreccionAsistenciaReglas.mensajeListo(.deshacerSalida, nombre: "Ana López", hora: nil),
            "Listo: salida de Ana López deshecha, su jornada sigue abierta."
        )
        XCTAssertEqual(
            CorreccionAsistenciaReglas.mensajeListo(.quitarEntrada, nombre: "Ana López", hora: nil, conSalida: true),
            "Listo: entrada y salida de Ana López quitadas."
        )
        XCTAssertEqual(
            CorreccionAsistenciaReglas.mensajeListo(.quitarEntrada, nombre: "Ana López", hora: nil),
            "Listo: entrada de Ana López quitada."
        )
    }

    // MARK: Datos del API

    func testLosPermisosSeLeenDelApi() {
        let permisos = PermisosCorreccion(raw: [
            "registrar": true, "deshacerSalida": true, "corregirHora": false, "quitarEntrada": false, "diasAtras": 30,
        ])
        XCTAssertTrue(permisos.registrar)
        XCTAssertTrue(permisos.deshacerSalida)
        XCTAssertFalse(permisos.corregirHora)
        XCTAssertFalse(permisos.quitarEntrada)
        XCTAssertEqual(permisos.diasAtras, 30)
        XCTAssertTrue(permisos.hayAlgo)
        // Una versión vieja del API no trae nada: sin permisos y con los 62 días de siempre.
        let vacio = PermisosCorreccion(raw: [:])
        XCTAssertFalse(vacio.hayAlgo)
        XCTAssertEqual(vacio.diasAtras, 62)
        XCTAssertEqual(vacio, PermisosCorreccion.ninguno)
    }

    func testLaBitacoraDiceQuienYPorQue() {
        let hora = EventoBitacoraAsistencia(raw: [
            "tipo": "hora", "at": "2026-12-20T20:00:00.000Z", "por": "Christian",
            "texto": "Entrada de 08:05 a 08:30", "motivo": "Sin señal en la planta",
        ])
        XCTAssertEqual(hora.detalle, "Christian · «Sin señal en la planta»")
        let sinMotivo = EventoBitacoraAsistencia(raw: ["tipo": "registrada", "por": "Tere", "texto": "Salida puesta a las 18:00"])
        XCTAssertEqual(sinMotivo.detalle, "Tere")
        // Sin autor (el API manda `null`), como la web: «Sistema».
        let sinAutor = EventoBitacoraAsistencia(raw: ["tipo": "entrada_quitada", "por": NSNull(), "texto": "Entrada de 08:05 quitada", "motivo": "Duplicada"])
        XCTAssertEqual(sinAutor.detalle, "Sistema · «Duplicada»")
        let json = Data(#"[{"tipo":"hora","at":"x","por":"Christian","texto":"Entrada de 08:05 a 08:30","motivo":"Sin señal"},{"tipo":"hora"}]"#.utf8)
        XCTAssertEqual(EventoBitacoraAsistencia.lista(json).count, 1)
        XCTAssertEqual(EventoBitacoraAsistencia.lista(Data("{}".utf8)), [])
    }

    func testLaChecadaTraeElIdDelApi() {
        let con = AttendancePunch(raw: ["id": 321, "type": "entrada", "timestamp": entrada])
        XCTAssertEqual(con.serverId, 321)
        // Prisma puede mandarlo como texto.
        XCTAssertEqual(AttendancePunch(raw: ["id": "322", "type": "salida", "timestamp": salida]).serverId, 322)
        XCTAssertNil(AttendancePunch(raw: ["type": "entrada", "timestamp": entrada]).serverId)
        // Uniforme: sí, no o sin revisar (el API manda null).
        XCTAssertNil(con.uniformeOk)
        XCTAssertEqual(AttendancePunch(raw: ["id": 1, "type": "entrada", "timestamp": entrada, "uniformeOk": false]).uniformeOk, false)
        XCTAssertNil(AttendancePunch(raw: ["id": 1, "type": "entrada", "timestamp": entrada, "uniformeOk": NSNull()]).uniformeOk)
    }

    func testElObjetivoSaleDeLaFilaDeLaPersona() {
        let checadas: [[String: Any]] = [
            ["id": 101, "type": "entrada", "timestamp": entrada],
            ["id": 102, "type": "salida", "timestamp": salida],
        ]
        let crudo: [String: Any] = ["userId": 7, "userName": "Ana López", "attendances": checadas]
        let miembro = AttendanceTeamMember(raw: crudo)
        let fila = AttendanceDayRow(
            member: miembro,
            estado: .completo,
            checkIn: entrada,
            checkOut: salida,
            entryPunch: miembro.latest("entrada"),
            exitPunch: miembro.latest("salida"),
            fotoEntrada: nil,
            fotoSalida: nil,
            justification: nil,
            avisos: [],
            correcciones: [],
            isMe: false
        )
        let o = CorreccionObjetivo(row: fila, fecha: hoy)
        XCTAssertEqual(o.userId, 7)
        XCTAssertEqual(o.nombre, "Ana López")
        XCTAssertEqual(o.entradaId, 101)
        XCTAssertEqual(o.salidaId, 102)
        XCTAssertEqual(o.entradaIso, entrada)
        XCTAssertTrue(o.hayEntrada)
        XCTAssertTrue(o.haySalida)
        XCTAssertFalse(o.soyYo)
        // Quien no checó no tiene ni entrada ni salida.
        let ausente = AttendanceDayRow(
            member: AttendanceTeamMember(raw: ["userId": 8, "userName": "Beto"]),
            estado: .ausente, checkIn: nil, checkOut: nil, entryPunch: nil, exitPunch: nil,
            fotoEntrada: nil, fotoSalida: nil, justification: nil, avisos: [], correcciones: [], isMe: false
        )
        let sin = CorreccionObjetivo(row: ausente, fecha: hoy)
        XCTAssertFalse(sin.hayEntrada)
        XCTAssertFalse(sin.haySalida)
        XCTAssertEqual(acciones(todos, sin), [.ponerEntrada])
    }

    // MARK: Solo en línea

    func testLasCorreccionesNuncaVanAlaColaSinConexion() {
        // Encoladas llegarían horas después sobre una jornada que ya cambió y nadie vería el rechazo (ni el 409).
        XCTAssertTrue(ApiClient.isNeverQueued(path: "attendance/registro-asistido"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "attendance/101/correccion"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "attendance/101/deshacer-salida"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "attendance/101/quitar-entrada"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "attendance/101/uniforme"))
        XCTAssertTrue(ApiClient.isNeverQueued(path: "/attendance/101/Quitar-Entrada/"))
        // Lo demás de asistencia sigue como estaba.
        XCTAssertFalse(ApiClient.isNeverQueued(path: "attendance"))
        XCTAssertFalse(ApiClient.isNeverQueued(path: "attendance/justificaciones"))
    }
}
