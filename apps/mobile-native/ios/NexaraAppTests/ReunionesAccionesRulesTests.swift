import XCTest
@testable import NexaraApp

/// Convocar, grabar y la minuta de Reuniones en el iPhone (Adam, 20-12-2026): las reglas puras (quién conduce, el
/// borrador de una reunión, la grabación por partes y la minuta). El mismo contrato que la web.
final class ReunionesAccionesRulesTests: XCTestCase {
    private func instante(_ iso: String) -> Date { ISO8601DateFormatter().date(from: iso)! }

    private func conduce(_ rol: String?, superAdmin: Bool = false) -> Bool {
        ReunionesAccionesRules.puedeConducir(roleKey: rol, orgRoleKey: nil, roleDisplayName: nil, isSuperAdmin: superAdmin)
    }

    private func nota(_ mapa: [String: Any]) -> GrabacionNota { GrabacionNota(mapa: mapa) }

    // MARK: Quién conduce

    func testConducenLosMismosRolesQueEnLaWeb() {
        for rol in ["ceo", "dir_operaciones", "coord_ventas", "coord_operaciones", "rh", "enc_soporte", "lider_diseno", "arquitecto"] {
            XCTAssertTrue(conduce(rol), rol)
        }
        XCTAssertTrue(conduce(nil, superAdmin: true))
        XCTAssertFalse(conduce("ing_soporte"))
        XCTAssertFalse(conduce("ing_campo"))
        XCTAssertFalse(conduce("vendedor"))
        XCTAssertFalse(conduce(nil))
    }

    func testElNombreVisibleDelRolTambienCuenta() {
        XCTAssertTrue(ReunionesAccionesRules.puedeConducir(roleKey: nil, orgRoleKey: nil, roleDisplayName: "Coordinador de Ventas", isSuperAdmin: false))
        XCTAssertTrue(ReunionesAccionesRules.puedeConducir(roleKey: nil, orgRoleKey: nil, roleDisplayName: "Encargado de Soporte", isSuperAdmin: false))
        XCTAssertFalse(ReunionesAccionesRules.puedeConducir(roleKey: nil, orgRoleKey: nil, roleDisplayName: "Ingeniero de campo", isSuperAdmin: false))
    }

    // MARK: Tipo, fecha y hora

    func testElTipoSugeridoSigueElDiaDeLaSemanaEnMexico() {
        // 21-12-2026 es lunes.
        XCTAssertEqual(ReunionesAccionesRules.tipoSugerido(instante("2026-12-21T18:00:00Z")), "PLANEACION_SEMANAL")
        XCTAssertEqual(ReunionesAccionesRules.tipoSugerido(instante("2026-12-22T18:00:00Z")), "DIARIA")
        XCTAssertEqual(ReunionesAccionesRules.tipoSugerido(instante("2026-12-23T18:00:00Z")), "REVISION_AVANCES")
        XCTAssertEqual(ReunionesAccionesRules.tipoSugerido(instante("2026-12-24T18:00:00Z")), "DIARIA")
        XCTAssertEqual(ReunionesAccionesRules.tipoSugerido(instante("2026-12-25T18:00:00Z")), "CIERRE_SEMANAL")
        XCTAssertEqual(ReunionesAccionesRules.tipoSugerido(instante("2026-12-20T18:00:00Z")), "DIARIA")
        // 03:00 UTC del martes 22 todavía es lunes por la noche en México.
        XCTAssertEqual(ReunionesAccionesRules.tipoSugerido(instante("2026-12-22T03:00:00Z")), "PLANEACION_SEMANAL")
    }

    func testHoraValidaYHoraDeUnInstante() {
        XCTAssertTrue(ReunionesAccionesRules.horaValida("09:30"))
        XCTAssertTrue(ReunionesAccionesRules.horaValida("23:59"))
        XCTAssertFalse(ReunionesAccionesRules.horaValida("9:30"))
        XCTAssertFalse(ReunionesAccionesRules.horaValida("24:00"))
        XCTAssertFalse(ReunionesAccionesRules.horaValida("12:60"))
        XCTAssertFalse(ReunionesAccionesRules.horaValida(""))
        XCTAssertFalse(ReunionesAccionesRules.horaValida("ab:cd"))
        XCTAssertEqual(ReunionesAccionesRules.hora(de: instante("2026-12-21T18:30:00Z")), "12:30")
    }

    func testLaHoraDelSelectorEsDeHoyEnMexico() {
        let base = instante("2026-12-21T18:00:00Z")
        let d = ReunionesAccionesRules.fecha(hora: "09:30", base: base)
        XCTAssertEqual(ReunionesAccionesRules.hora(de: d), "09:30")
        XCTAssertEqual(NxHoraMexico.dia(d), "2026-12-21")
        let sinHora = ReunionesAccionesRules.fecha(hora: "mal", base: base)
        XCTAssertEqual(ReunionesAccionesRules.hora(de: sinHora), "10:00")
    }

    // MARK: De qué es

    func testDeQueEsNecesitaElProyectoOElClienteSalvoLaInterna() {
        XCTAssertTrue(ReunionesAccionesRules.deQueEsCompleto(destino: "INTERNA", id: nil))
        XCTAssertFalse(ReunionesAccionesRules.deQueEsCompleto(destino: "PROYECTO", id: nil))
        XCTAssertFalse(ReunionesAccionesRules.deQueEsCompleto(destino: "SERVICIO", id: 0))
        XCTAssertTrue(ReunionesAccionesRules.deQueEsCompleto(destino: "COMERCIAL", id: 7))
        XCTAssertEqual(ReunionesAccionesRules.cuerpoDeQueEs(destino: "INTERNA", id: 9), ReunionDeQueEsCuerpo(destino: "INTERNA", id: nil))
        XCTAssertEqual(ReunionesAccionesRules.cuerpoDeQueEs(destino: "PROYECTO", id: 9), ReunionDeQueEsCuerpo(destino: "PROYECTO", id: 9))
    }

    func testLasOpcionesSalenDelDestino() {
        var todas = ReunionOpciones()
        todas.proyectos = [ReunionOpcion(id: 1, nombre: "P")]
        todas.clientesServicio = [ReunionOpcion(id: 2, nombre: "S")]
        todas.clientesFinales = [ReunionOpcion(id: 3, nombre: "F")]
        XCTAssertEqual(ReunionesAccionesRules.opciones(todas, destino: "PROYECTO").map(\.id), [1])
        XCTAssertEqual(ReunionesAccionesRules.opciones(todas, destino: "SERVICIO").map(\.id), [2])
        XCTAssertEqual(ReunionesAccionesRules.opciones(todas, destino: "COMERCIAL").map(\.id), [3])
        XCTAssertTrue(ReunionesAccionesRules.opciones(todas, destino: "INTERNA").isEmpty)
    }

    func testLasOpcionesSeLeenAunqueFalteUnCampo() {
        let o = ReunionOpciones(mapa: [
            "proyectos": [
                ["id": 1, "nombre": "Torre A", "cliente": ["nombre": "Constructora"]],
                ["id": "x", "nombre": "Sin id numérico"],
                ["id": 3, "nombre": "  "],
                ["id": 4, "nombre": "Alameda", "cliente": "Grupo Alameda"],
            ],
        ])
        XCTAssertEqual(o.proyectos.map(\.id), [1, 4])
        XCTAssertEqual(o.proyectos.first?.detalle, "Constructora")
        XCTAssertEqual(o.proyectos.last?.detalle, "Grupo Alameda")
        XCTAssertTrue(o.clientesServicio.isEmpty)
    }

    // MARK: El borrador

    func testUnBorradorNuevoNoSeGuardaSinLoQueFalta() {
        var b = ReunionesAccionesRules.Borrador(tipo: "DIARIA", fecha: "2026-12-21")
        XCTAssertNil(ReunionesAccionesRules.motivoSinGuardar(b, esNueva: true))
        b.hora = "25:00"
        XCTAssertEqual(ReunionesAccionesRules.motivoSinGuardar(b, esNueva: true), "La hora no es válida")
        b.hora = ""
        b.fecha = ""
        XCTAssertEqual(ReunionesAccionesRules.motivoSinGuardar(b, esNueva: true), "Elige la fecha")
        b.fecha = "2026-12-21"
        b.destino = "PROYECTO"
        XCTAssertEqual(ReunionesAccionesRules.motivoSinGuardar(b, esNueva: true), "Elige el proyecto de esta reunión")
        b.destino = "SERVICIO"
        XCTAssertEqual(ReunionesAccionesRules.motivoSinGuardar(b, esNueva: true), "Elige el cliente de esta reunión")
        b.destino = "INTERNA"
        b.tipo = "OTRA"
        XCTAssertEqual(ReunionesAccionesRules.motivoSinGuardar(b, esNueva: true), "Elige el tipo de reunión")
        XCTAssertNil(ReunionesAccionesRules.motivoSinGuardar(b, esNueva: false))
    }

    func testElCuerpoDeUnaReunionNuevaTomaDelTipoLoQueSeDejaEnBlanco() throws {
        var b = ReunionesAccionesRules.Borrador(tipo: "CIERRE_SEMANAL", fecha: "2026-12-25")
        b.titulo = "   "
        b.agenda = "  Ver avances  "
        b.convocados = [3, 1]
        let cuerpo = ReunionesAccionesRules.cuerpoNueva(b)
        XCTAssertNil(cuerpo.titulo)
        XCTAssertNil(cuerpo.horaInicio)
        XCTAssertEqual(cuerpo.agenda, "Ver avances")
        XCTAssertEqual(cuerpo.asistentes, [1, 3])
        XCTAssertEqual(cuerpo.deQueEs?.destino, "INTERNA")

        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(cuerpo)) as? [String: Any])
        XCTAssertNil(json["titulo"])
        XCTAssertNil(json["horaInicio"])
        XCTAssertEqual(json["tipo"] as? String, "CIERRE_SEMANAL")
        XCTAssertEqual(json["fecha"] as? String, "2026-12-25")
        XCTAssertEqual(json["asistentes"] as? [Int], [1, 3])

        b.hora = "09:30"
        b.titulo = "Cierre con Torre A"
        let conHora = ReunionesAccionesRules.cuerpoNueva(b)
        XCTAssertEqual(conHora.horaInicio, "09:30")
        XCTAssertEqual(conHora.titulo, "Cierre con Torre A")
    }

    func testEditarMandaLaAgendaVaciaParaLimpiarla() {
        var b = ReunionesAccionesRules.Borrador(tipo: "DIARIA", fecha: "2026-12-21")
        b.destino = "PROYECTO"
        b.destinoId = 9
        let cuerpo = ReunionesAccionesRules.cuerpoEdicion(b)
        XCTAssertNil(cuerpo.titulo)
        XCTAssertNil(cuerpo.estado)
        XCTAssertEqual(cuerpo.agenda, "")
        XCTAssertEqual(cuerpo.fecha, "2026-12-21")
        XCTAssertEqual(cuerpo.deQueEs, ReunionDeQueEsCuerpo(destino: "PROYECTO", id: 9))
    }

    func testElBorradorDeUnaReunionQueYaExiste() {
        let r = ReunionDetalle(
            id: 5, tipo: "REVISION_AVANCES", titulo: "  Avance  ", fecha: "2026-12-15T00:00:00.000Z", horaInicio: "09:00",
            estado: "PROGRAMADA", agenda: "A",
            asistentes: [
                AsistenteReunion(id: 1, userId: 7, asistio: false, user: nil),
                AsistenteReunion(id: 2, userId: nil, asistio: nil, user: nil),
            ],
            invitadosExternos: [
                InvitadoExterno(nombre: "Marta", empresa: "Torre A", puesto: "", correo: "m@torre.mx"),
                InvitadoExterno(nombre: " ", empresa: nil, puesto: nil),
            ],
            deQueEs: DeQueEsReunion(destino: "PROYECTO", id: 9, nombre: "P", etiqueta: "Proyecto · P")
        )
        let b = ReunionesAccionesRules.borrador(de: r)
        XCTAssertEqual(b.tipo, "REVISION_AVANCES")
        XCTAssertEqual(b.titulo, "Avance")
        // La fecha es de solo día (medianoche UTC): no se corre un día atrás en México.
        XCTAssertEqual(b.fecha, "2026-12-15")
        XCTAssertEqual(b.hora, "09:00")
        XCTAssertEqual(b.agenda, "A")
        XCTAssertEqual(b.destino, "PROYECTO")
        XCTAssertEqual(b.destinoId, 9)
        XCTAssertEqual(b.convocados, [7])
        XCTAssertEqual(b.invitados.count, 1)
        XCTAssertEqual(b.invitados.first?.nombre, "Marta")
        XCTAssertNil(b.invitados.first?.puesto)
        XCTAssertEqual(b.invitados.first?.correo, "m@torre.mx")
    }

    // MARK: Fechas de solo día

    func testUnaFechaDeSoloDiaNoSeCorreUnDiaEnMexico() {
        XCTAssertEqual(ReunionesRules.claveDeDia("2026-12-15T00:00:00.000Z"), "2026-12-15")
        // Una hora de verdad sí se cuenta en México: 05:30 UTC = 23:30 del día anterior.
        XCTAssertEqual(ReunionesRules.claveDeDia("2026-12-15T05:30:00.000Z"), "2026-12-14")
        XCTAssertEqual(ReunionesRules.claveDeDia("2026-12-15"), "2026-12-15")
        XCTAssertNil(ReunionesRules.claveDeDia(nil))
        XCTAssertNil(ReunionesRules.claveDeDia("basura"))
        let texto = ReunionesRules.cuando("2026-12-15T00:00:00.000Z", hora: "09:00")
        XCTAssertTrue(texto.contains("15"), texto)
        XCTAssertFalse(texto.contains("14"), texto)
        XCTAssertTrue(texto.hasSuffix("· 09:00"), texto)
    }

    // MARK: Personas

    func testBuscarPersonasSinAcentosNiMayusculas() {
        let gente = [
            ReunionPersona(id: 1, nombre: "Sofía Martínez", puesto: "Diseñadora"),
            ReunionPersona(id: 2, nombre: "Luis Pérez", puesto: "Ingeniero de campo"),
        ]
        XCTAssertEqual(ReunionesAccionesRules.filtrar(gente, consulta: "sofia").map(\.id), [1])
        XCTAssertEqual(ReunionesAccionesRules.filtrar(gente, consulta: "INGENIERO").map(\.id), [2])
        XCTAssertEqual(ReunionesAccionesRules.filtrar(gente, consulta: "  ").map(\.id), [1, 2])
        XCTAssertTrue(ReunionesAccionesRules.filtrar(gente, consulta: "zzz").isEmpty)
        XCTAssertEqual(ReunionesAccionesRules.alternar([1], 2), [1, 2])
        XCTAssertEqual(ReunionesAccionesRules.alternar([1, 2], 2), [1])
        XCTAssertEqual(ReunionesAccionesRules.personas(1), "1 persona")
        XCTAssertEqual(ReunionesAccionesRules.personas(3), "3 personas")
        XCTAssertEqual(ReunionesAccionesRules.nombreEnLista(gente[0], miId: 1), "Sofía Martínez (tú)")
        XCTAssertEqual(ReunionesAccionesRules.nombreEnLista(gente[1], miId: 1), "Luis Pérez")
    }

    // MARK: Invitados de fuera

    func testReglasDeLosInvitadosDeFuera() {
        XCTAssertTrue(ReunionesAccionesRules.correoValido("a@b.co"))
        XCTAssertFalse(ReunionesAccionesRules.correoValido("a@b"))
        XCTAssertFalse(ReunionesAccionesRules.correoValido("a b@c.com"))
        XCTAssertEqual(ReunionesAccionesRules.motivoInvitado(nombre: " ", correo: "", existentes: []), "Escribe el nombre")
        XCTAssertEqual(ReunionesAccionesRules.motivoInvitado(nombre: "Ana", correo: "x", existentes: []), "El correo no es válido")
        XCTAssertNil(ReunionesAccionesRules.motivoInvitado(nombre: "Ana", correo: "", existentes: []))
        let llenos = (0..<ReunionesAccionesRules.maxInvitados).map { ReunionInvitadoCuerpo(nombre: "Persona \($0)", empresa: nil, puesto: nil, correo: nil) }
        XCTAssertEqual(ReunionesAccionesRules.motivoInvitado(nombre: "Ana", correo: "", existentes: llenos), "Máximo 30 invitados de fuera")
    }

    func testElInvitadoSeLimpiaAntesDeGuardarse() {
        let i = ReunionesAccionesRules.invitado(nombre: "  Ana   López ", empresa: " ", puesto: "Jefa", correo: " ANA@Torre.MX ")
        XCTAssertEqual(i.nombre, "Ana López")
        XCTAssertNil(i.empresa)
        XCTAssertEqual(i.puesto, "Jefa")
        XCTAssertEqual(i.correo, "ana@torre.mx")
        let repetido = ReunionesAccionesRules.invitado(nombre: "ana lópez", empresa: "", puesto: "", correo: "")
        XCTAssertEqual(ReunionesAccionesRules.agregar(i, a: []).count, 1)
        XCTAssertEqual(ReunionesAccionesRules.agregar(repetido, a: [i]).count, 1)
        let otra = ReunionesAccionesRules.invitado(nombre: "Beto", empresa: "", puesto: "", correo: "")
        XCTAssertEqual(ReunionesAccionesRules.agregar(otra, a: [i]).count, 2)
        XCTAssertEqual(ReunionesAccionesRules.lineaDeInvitado(ReunionInvitadoCuerpo(nombre: "Arturo", empresa: "Arta", puesto: nil, correo: nil)), "Arturo · Arta")
    }

    // MARK: Pasar lista

    func testPasarListaParteDeLosConvocadosYMandaLaListaCompleta() throws {
        let r = ReunionDetalle(
            id: 1,
            asistentes: [
                AsistenteReunion(id: 1, userId: 7, asistio: true, user: PersonaBreve(id: 7, nombre: "Luis")),
                AsistenteReunion(id: 2, userId: 8, asistio: nil, user: nil),
                AsistenteReunion(id: 3, userId: nil, asistio: true, user: nil),
            ]
        )
        let renglones = ReunionesAccionesRules.renglones(de: r)
        XCTAssertEqual(renglones.map(\.id), [7, 8])
        XCTAssertEqual(renglones.map(\.nombre), ["Luis", "Persona 8"])
        XCTAssertEqual(renglones.map(\.asistio), [true, false])
        XCTAssertEqual(ReunionesAccionesRules.cuerpoDeLista(renglones), [
            ReunionAsistenciaCuerpo(userId: 7, asistio: true),
            ReunionAsistenciaCuerpo(userId: 8, asistio: false),
        ])
        XCTAssertEqual(ReunionesAccionesRules.resumenDeLista(renglones), "1 de 2 asistieron")
        XCTAssertEqual(ReunionesAccionesRules.resumenDeLista([renglones[0]]), "1 de 1 asistió")
        let json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(ReunionAsistenciaCuerpo(userId: 7, asistio: true))) as? [String: Any])
        XCTAssertEqual(json["userId"] as? Int, 7)
        XCTAssertEqual(json["asistio"] as? Bool, true)
    }

    // MARK: Qué se ofrece

    func testLasAccionesDependenDelEstadoYDelRol() {
        let todas = ReunionesAccionesRules.Acciones(grabar: true, editar: true, pasarLista: true, registrarAcuerdo: true, cerrar: true, cancelar: true, videollamada: true)
        XCTAssertEqual(ReunionesAccionesRules.acciones(estado: "PROGRAMADA", puedeConducir: true), todas)
        let realizada = ReunionesAccionesRules.acciones(estado: "REALIZADA", puedeConducir: true)
        XCTAssertTrue(realizada.grabar)
        XCTAssertTrue(realizada.pasarLista)
        XCTAssertTrue(realizada.registrarAcuerdo)
        XCTAssertFalse(realizada.editar)
        XCTAssertFalse(realizada.cerrar)
        XCTAssertFalse(realizada.cancelar)
        let cancelada = ReunionesAccionesRules.acciones(estado: "CANCELADA", puedeConducir: true)
        XCTAssertEqual(cancelada, ReunionesAccionesRules.Acciones(grabar: false, editar: false, pasarLista: false, registrarAcuerdo: false, cerrar: false, cancelar: false, videollamada: false))
        let sinRol = ReunionesAccionesRules.acciones(estado: "PROGRAMADA", puedeConducir: false)
        XCTAssertEqual(sinRol, cancelada)
    }

    func testElEnlaceDeLaSala() {
        XCTAssertNil(ReunionesAccionesRules.enlaceDeSala(nil))
        XCTAssertNil(ReunionesAccionesRules.enlaceDeSala("  "))
        XCTAssertEqual(ReunionesAccionesRules.enlaceDeSala("abc-123"), "https://nexara.com.mx/sala/abc-123")
        XCTAssertEqual(ReunionesAccionesRules.enlaceDeSala("a b/c"), "https://nexara.com.mx/sala/a%20b%2Fc")
    }

    // MARK: Acuerdos a mano

    func testUnAcuerdoNecesitaQuienSeEncarga() {
        XCTAssertEqual(ReunionesAccionesRules.motivoAcuerdo(tipo: "ACUERDO", descripcion: " ", responsableId: 1), "Escribe qué se acordó")
        XCTAssertEqual(ReunionesAccionesRules.motivoAcuerdo(tipo: "ACUERDO", descripcion: "Entregar", responsableId: nil), "Elige quién se encarga")
        XCTAssertNil(ReunionesAccionesRules.motivoAcuerdo(tipo: "ACUERDO", descripcion: "Entregar", responsableId: 4))
        XCTAssertNil(ReunionesAccionesRules.motivoAcuerdo(tipo: "LECCION", descripcion: "Avisar antes", responsableId: nil))
    }

    func testElCuerpoDeUnAcuerdoSoloLlevaDuenoYFechaSiEsAcuerdo() {
        let acuerdo = ReunionesAccionesRules.cuerpoAcuerdo(tipo: "ACUERDO", descripcion: " Entregar ", responsableId: 4, fecha: "2026-12-30", comoActividad: true)
        XCTAssertEqual(acuerdo.descripcion, "Entregar")
        XCTAssertEqual(acuerdo.responsableId, 4)
        XCTAssertEqual(acuerdo.fechaCompromiso, "2026-12-30")
        XCTAssertEqual(acuerdo.crearActividad, true)
        let sinActividad = ReunionesAccionesRules.cuerpoAcuerdo(tipo: "ACUERDO", descripcion: "x", responsableId: 4, fecha: "", comoActividad: false)
        XCTAssertNil(sinActividad.fechaCompromiso)
        XCTAssertNil(sinActividad.crearActividad)
        let leccion = ReunionesAccionesRules.cuerpoAcuerdo(tipo: "LECCION", descripcion: "x", responsableId: 4, fecha: "2026-12-30", comoActividad: true)
        XCTAssertNil(leccion.responsableId)
        XCTAssertNil(leccion.fechaCompromiso)
        XCTAssertNil(leccion.crearActividad)
    }

    func testQuienConduceMueveElEstadoDeUnAcuerdoAbierto() {
        XCTAssertEqual(ReunionesAccionesRules.estadosParaCambiar(AcuerdoReunion(id: 1, estado: "PENDIENTE")).map { $0.estado }, ["EN_PROCESO", "CUMPLIDO", "CANCELADO"])
        XCTAssertEqual(ReunionesAccionesRules.estadosParaCambiar(AcuerdoReunion(id: 1, estado: "EN_PROCESO")).map { $0.estado }, ["CUMPLIDO", "CANCELADO"])
        XCTAssertTrue(ReunionesAccionesRules.estadosParaCambiar(AcuerdoReunion(id: 1, estado: "CUMPLIDO")).isEmpty)
        XCTAssertTrue(ReunionesAccionesRules.estadosParaCambiar(AcuerdoReunion(id: 1, estado: "CANCELADO")).isEmpty)
    }

    // MARK: Grabación

    func testUnRechazoDefinitivoNoSeReintenta() {
        for codigo in [400, 403, 404, 409, 413, 415, 422] { XCTAssertTrue(GrabacionReglas.esRechazoDefinitivo(codigo: codigo), "\(codigo)") }
        for codigo in [401, 408, 429, 500, 502, 503, 200] { XCTAssertFalse(GrabacionReglas.esRechazoDefinitivo(codigo: codigo), "\(codigo)") }
    }

    func testLaEsperaEntreReintentosSubeHastaTreintaSegundos() {
        var espera = GrabacionReglas.esperaInicialSegundos
        var vistas = [espera]
        for _ in 0..<5 {
            espera = GrabacionReglas.esperaSiguiente(espera)
            vistas.append(espera)
        }
        XCTAssertEqual(vistas, [3, 6, 12, 24, 30, 30])
    }

    func testElRelojYElNivelDelMicrofono() {
        XCTAssertEqual(GrabacionReglas.reloj(ms: 0), "0:00")
        XCTAssertEqual(GrabacionReglas.reloj(ms: 5_000), "0:05")
        XCTAssertEqual(GrabacionReglas.reloj(ms: 125_000), "2:05")
        XCTAssertEqual(GrabacionReglas.reloj(ms: 3_725_000), "1:02:05")
        XCTAssertEqual(GrabacionReglas.reloj(ms: -1), "0:00")
        XCTAssertEqual(GrabacionReglas.nivel(decibeles: -160), 0.06, accuracy: 0.0001)
        XCTAssertEqual(GrabacionReglas.nivel(decibeles: -25), 0.53, accuracy: 0.0001)
        XCTAssertEqual(GrabacionReglas.nivel(decibeles: 0), 1.0, accuracy: 0.0001)
        XCTAssertEqual(GrabacionReglas.nivel(decibeles: 10), 1.0, accuracy: 0.0001)
    }

    func testElAvisoDeLasTresHoras() {
        XCTAssertFalse(GrabacionReglas.porLlegarAlTope(ms: 10_199_999))
        XCTAssertTrue(GrabacionReglas.porLlegarAlTope(ms: 10_200_000))
        XCTAssertEqual(GrabacionReglas.minutosQueFaltan(ms: 10_200_000), 10)
        XCTAssertEqual(GrabacionReglas.minutosQueFaltan(ms: 10_799_000), 1)
        XCTAssertEqual(GrabacionReglas.minutosQueFaltan(ms: GrabacionReglas.maxMs), 0)
        XCTAssertEqual(GrabacionReglas.minutosQueFaltan(ms: GrabacionReglas.maxMs + 5_000), 0)
    }

    func testElNombreDeUnaParteGuardaLoNecesarioParaSubirlaOtraVez() {
        let nombre = GrabacionReglas.nombreDeParte(numero: 3, inicioMs: 40_000, duracionMs: 20_000)
        XCTAssertEqual(nombre, "parte-3-40000-20000.m4a")
        XCTAssertEqual(GrabacionReglas.leerNombreDeParte(nombre), GrabacionReglas.DatosDeParte(numero: 3, inicioMs: 40_000, duracionMs: 20_000))
        for malo in ["parte-0-1-1.m4a", "otra.m4a", "parte-1-2.m4a", "parte-a-1-1.m4a", "parte-1-1-1.mp3", "parte-1--5-1.m4a", "grabando-1.m4a"] {
            XCTAssertNil(GrabacionReglas.leerNombreDeParte(malo), malo)
        }
    }

    func testAlRetomarSigueDespuesDeLoQueYaTieneElServidorOElTelefono() {
        let enDisco = [GrabacionReglas.DatosDeParte(numero: 4, inicioMs: 60_000, duracionMs: 20_000)]
        let a = GrabacionReglas.continuar(servidorUltima: 3, servidorDuracionMs: 60_000, enDisco: enDisco)
        XCTAssertEqual(a.baseParte, 4)
        XCTAssertEqual(a.baseMs, 80_000)
        let b = GrabacionReglas.continuar(servidorUltima: 2, servidorDuracionMs: 40_000, enDisco: [])
        XCTAssertEqual(b.baseParte, 2)
        XCTAssertEqual(b.baseMs, 40_000)
        let c = GrabacionReglas.continuar(servidorUltima: 0, servidorDuracionMs: 0, enDisco: [])
        XCTAssertEqual(c.baseParte, 0)
        XCTAssertEqual(c.baseMs, 0)
    }

    func testLasPartesSinSubirSeRecuperanDelDisco() throws {
        let carpeta = FileManager.default.temporaryDirectory.appendingPathComponent("reunion-prueba-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: carpeta, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: carpeta) }
        for nombre in ["parte-2-20000-20000.m4a", "parte-1-0-20000.m4a", "grabando-9.m4a", "notas.txt"] {
            try Data([1, 2, 3]).write(to: carpeta.appendingPathComponent(nombre))
        }
        let partes = PartesEnDisco.leer(carpeta: carpeta)
        XCTAssertEqual(partes.map(\.datos.numero), [1, 2])
        // Lo que quedó a medias se borra; lo que no es una parte se deja en paz.
        XCTAssertFalse(FileManager.default.fileExists(atPath: carpeta.appendingPathComponent("grabando-9.m4a").path))
        XCTAssertTrue(FileManager.default.fileExists(atPath: carpeta.appendingPathComponent("notas.txt").path))
        PartesEnDisco.borrar(carpeta: carpeta)
        XCTAssertFalse(FileManager.default.fileExists(atPath: carpeta.path))
    }

    func testElAvanceDeLaMinutaSigueAlServidor() {
        func estado(_ m: [String: Any]) -> GrabacionEstado { GrabacionEstado(mapa: m) }
        XCTAssertEqual(GrabacionReglas.avance(estado(["estado": "LISTA"])), .lista)
        XCTAssertEqual(GrabacionReglas.avance(estado(["estado": "ERROR", "error": "Falló la IA"])), .fallo("Falló la IA"))
        XCTAssertEqual(GrabacionReglas.avance(estado(["estado": "ERROR"])), .fallo("No se pudo armar la minuta."))
        XCTAssertEqual(GrabacionReglas.avance(estado(["estado": "CONCLUYENDO", "total": 4, "listas": 2])), .transcribiendo)
        XCTAssertEqual(GrabacionReglas.avance(estado(["estado": "CONCLUYENDO", "total": 4, "listas": 4, "pendientes": 1])), .subiendo)
        XCTAssertEqual(GrabacionReglas.avance(estado(["estado": "CONCLUYENDO", "total": 4, "listas": 4, "pendientes": 0])), .armando)
        XCTAssertEqual(GrabacionReglas.avance(estado(["estado": "concluyendo"])), .armando)
        XCTAssertEqual(GrabacionReglas.textoDeAvance(.armando), "Armando la minuta…")
    }

    func testLasNotasEnVivoSeJuntanDesdeDondeVa() {
        let previas = [nota(["palabras": 1]), nota(["palabras": 2]), nota(["palabras": 3])]
        let nuevas = [nota(["palabras": 4])]
        XCTAssertEqual(GrabacionReglas.juntarNotas(previas: previas, nuevas: nuevas, desde: 2).map(\.palabras), [1, 2, 4])
        XCTAssertEqual(GrabacionReglas.juntarNotas(previas: previas, nuevas: nuevas, desde: 0).map(\.palabras), [4])
        XCTAssertEqual(GrabacionReglas.juntarNotas(previas: previas, nuevas: nuevas, desde: 5).map(\.palabras), [1, 2, 3, 4])
    }

    func testLoQueSeLlevaEnVivo() {
        let n1 = nota([
            "palabras": 10,
            "notas": [
                "temas": [["titulo": "A"], ["titulo": "B"]],
                "decisiones": ["d1"],
                "acuerdos": [["que": "q1"]],
                "pendientes": ["p1"],
            ] as [String: Any],
        ])
        let n2 = nota([
            "palabras": 12,
            "notas": [
                "temas": [["titulo": "a"]],
                "decisiones": ["d2", "d3"],
                "acuerdos": [["que": "q2"], ["que": "q3"]],
            ] as [String: Any],
        ])
        XCTAssertEqual(GrabacionReglas.resumen([n1, n2]), GrabacionReglas.Resumen(temas: 2, decisiones: 3, acuerdos: 3, pendientes: 1))
        XCTAssertEqual(GrabacionReglas.ultimosAcuerdos([n1, n2]), ["q1", "q2", "q3"])
        XCTAssertEqual(GrabacionReglas.ultimosAcuerdos([n1, n2], maximo: 2), ["q2", "q3"])
        XCTAssertEqual(GrabacionReglas.resumen([]), GrabacionReglas.Resumen(temas: 0, decisiones: 0, acuerdos: 0, pendientes: 0))
    }

    func testPegarUnTextoPideAlMenosQuincePalabras() {
        XCTAssertEqual(GrabacionReglas.palabras("uno dos  tres\ncuatro"), 4)
        XCTAssertEqual(GrabacionReglas.palabras("   "), 0)
        XCTAssertFalse(GrabacionReglas.textoSuficiente(Array(repeating: "palabra", count: 14).joined(separator: " ")))
        XCTAssertTrue(GrabacionReglas.textoSuficiente(Array(repeating: "palabra", count: 15).joined(separator: " ")))
    }

    // MARK: La respuesta de la API

    func testElEstadoDeLaGrabacionSeLeeAunqueFalteTodo() {
        let vacio = GrabacionEstado(mapa: [:])
        XCTAssertTrue(vacio.disponible)
        XCTAssertFalse(vacio.existe)
        XCTAssertNil(vacio.minuta)
        XCTAssertFalse(GrabacionEstado.sinGrabacion.existe)
        XCTAssertTrue(GrabacionEstado.sinGrabacion.disponible)
        let apagado = GrabacionEstado(mapa: ["disponible": false])
        XCTAssertFalse(apagado.disponible)
    }

    func testElEstadoDeLaGrabacionConMinuta() {
        let e = GrabacionEstado(mapa: [
            "disponible": true, "existe": true, "estado": "lista", "total": 4, "listas": 4, "ultima": 4, "duracionMs": 78_000,
            "palabras": 920, "acuerdosConfirmadosAt": "2026-12-20T10:00:00.000Z",
            "minuta": ["resumenEjecutivo": "Resumen", "temas": [["titulo": "T1"]]] as [String: Any],
        ])
        XCTAssertEqual(e.estado, "LISTA")
        XCTAssertEqual(e.ultima, 4)
        XCTAssertEqual(e.duracionMs, 78_000)
        XCTAssertEqual(e.minuta?.resumenEjecutivo, "Resumen")
        XCTAssertEqual(e.minuta?.temas.count, 1)
        XCTAssertNotNil(e.acuerdosConfirmadosAt)
    }

    // MARK: Minuta

    private func minuta(_ extra: [String: Any] = [:]) -> MinutaIA {
        var m: [String: Any] = ["resumenEjecutivo": "Resumen"]
        for (clave, valor) in extra { m[clave] = valor }
        return MinutaIA(mapa: m)
    }

    func testLasListasSeEditanUnRenglonPorLinea() {
        XCTAssertEqual(MinutaReglas.aRenglones("  uno \n\n dos\n   \ntres"), ["uno", "dos", "tres"])
        XCTAssertEqual(MinutaReglas.aTexto(["a", "b"]), "a\nb")
        XCTAssertEqual(MinutaReglas.aRenglones(""), [])
    }

    func testCorregirLaMinutaNoDejaResumenNiTemaVacio() {
        let m = minuta([
            "loMasImportante": ["a", "b"],
            "temas": [["titulo": "T1", "resumen": "R", "puntos": ["p1", "p2"], "conclusion": "C"]],
        ])
        var b = MinutaReglas.borrador(de: m)
        XCTAssertEqual(b.resumen, "Resumen")
        XCTAssertEqual(b.loMasImportante, "a\nb")
        XCTAssertEqual(b.temas.first?.puntos, "p1\np2")
        XCTAssertNil(MinutaReglas.motivoSinGuardar(b))
        let cuerpo = MinutaReglas.cuerpo(b)
        XCTAssertEqual(cuerpo.resumenEjecutivo, "Resumen")
        XCTAssertEqual(cuerpo.loMasImportante, ["a", "b"])
        XCTAssertEqual(cuerpo.temas.first?.puntos, ["p1", "p2"])
        XCTAssertEqual(cuerpo.temas.first?.conclusion, "C")
        b.temas[0].titulo = "  "
        XCTAssertEqual(MinutaReglas.motivoSinGuardar(b), "Cada tema necesita su título")
        b.resumen = " "
        XCTAssertEqual(MinutaReglas.motivoSinGuardar(b), "El resumen no puede quedar vacío")
    }

    func testRegenerarPreguntaSoloSiHayCorreccionesAMano() {
        XCTAssertTrue(MinutaReglas.pedirConfirmarRegenerar(minuta(["editadaAt": "2026-12-20T10:00:00.000Z"])))
        XCTAssertFalse(MinutaReglas.pedirConfirmarRegenerar(minuta()))
        XCTAssertFalse(MinutaReglas.pedirConfirmarRegenerar(nil))
    }

    func testLosAsuntosDeUnaJuntaSinRepetidos() {
        let m = minuta([
            "asuntos": [["nombre": "ARTA", "resumen": "r"]],
            "temas": [["titulo": "T", "asunto": "arta"], ["titulo": "U", "asunto": "ACROBAT"], ["titulo": "V"]],
        ])
        XCTAssertEqual(MinutaReglas.asuntos(m).map(\.nombre), ["ARTA", "ACROBAT"])
        XCTAssertTrue(MinutaReglas.asuntos(minuta()).isEmpty)
    }

    private func minutaConAcuerdos() -> MinutaIA {
        minuta([
            "acuerdos": [
                [
                    "descripcion": "Hacer X", "textoResponsable": "Luis", "responsable": ["id": 7, "nombre": "Luis"],
                    "fechaCompromiso": "2026-12-30T00:00:00.000Z", "prioridad": "ALTA",
                ] as [String: Any],
                [
                    "descripcion": "Hacer Y", "responsableCandidatos": [["id": 3, "nombre": "Ana"]], "prioridad": "x",
                ] as [String: Any],
            ],
            "lecciones": ["Aviso previo"],
            "riesgos": [["riesgo": "Retraso", "mitigacion": "Material de respaldo"]],
        ])
    }

    func testLasPropuestasDeAcuerdosVienenComoEnLaWeb() {
        let p = MinutaReglas.propuestas(de: minutaConAcuerdos())
        XCTAssertEqual(p.count, 4)
        XCTAssertEqual(p.map(\.tipo), ["ACUERDO", "ACUERDO", "LECCION", "RIESGO"])
        XCTAssertEqual(p.map(\.incluir), [true, true, false, false])
        XCTAssertEqual(p[0].responsableId, 7)
        XCTAssertEqual(p[0].fecha, "2026-12-30")
        XCTAssertEqual(p[0].prioridad, "alta")
        XCTAssertTrue(p[0].comoActividad)
        XCTAssertNil(p[1].responsableId)
        XCTAssertEqual(p[1].prioridad, "media")
        XCTAssertEqual(p[1].candidatos.map(\.id), [3])
        XCTAssertEqual(p[3].descripcion, "Retraso (mitigación: Material de respaldo)")
        XCTAssertFalse(p[2].comoActividad)
    }

    func testUnAcuerdoMarcadoSinResponsableNoSeGuarda() {
        var p = MinutaReglas.propuestas(de: minutaConAcuerdos())
        XCTAssertTrue(MinutaReglas.faltaResponsable(p[1]))
        XCTAssertFalse(MinutaReglas.faltaResponsable(p[0]))
        XCTAssertFalse(MinutaReglas.faltaResponsable(p[2]))
        XCTAssertEqual(MinutaReglas.motivoSinGuardarAcuerdos(p), "Falta elegir quién se encarga de 1 acuerdo")
        XCTAssertEqual(MinutaReglas.cuerposParaGuardar(p).count, 1)
        // La IA sugiere a la única persona que coincide.
        XCTAssertEqual(MinutaReglas.responsableSugerido(p[1])?.id, 3)
        XCTAssertNil(MinutaReglas.responsableSugerido(p[0]))

        p[1].responsableId = 3
        XCTAssertNil(MinutaReglas.motivoSinGuardarAcuerdos(p))
        XCTAssertEqual(MinutaReglas.cuerposParaGuardar(p).count, 2)

        p[2].incluir = true
        let cuerpos = MinutaReglas.cuerposParaGuardar(p)
        XCTAssertEqual(cuerpos.count, 3)
        XCTAssertEqual(cuerpos[0].tipo, "ACUERDO")
        XCTAssertEqual(cuerpos[0].responsableId, 7)
        XCTAssertEqual(cuerpos[0].fechaCompromiso, "2026-12-30")
        XCTAssertTrue(cuerpos[0].crearActividad)
        XCTAssertEqual(cuerpos[2].tipo, "LECCION")
        XCTAssertNil(cuerpos[2].responsableId)
        XCTAssertNil(cuerpos[2].fechaCompromiso)
        XCTAssertFalse(cuerpos[2].crearActividad)

        for i in p.indices { p[i].incluir = false }
        XCTAssertEqual(MinutaReglas.motivoSinGuardarAcuerdos(p), "Marca al menos un renglón")
    }

    func testLoQueDiceLaAppDespuesDeGuardarOEnviar() {
        let r = MinutaAcuerdosResultado(mapa: ["guardados": 3, "actividades": 2, "errores": ["Falló uno."]])
        XCTAssertEqual(MinutaReglas.resultadoDeAcuerdos(r), "Se guardaron 3 renglones y se crearon 2 actividades. Falló uno.")
        let uno = MinutaAcuerdosResultado(mapa: ["guardados": 1, "actividades": 1])
        XCTAssertEqual(MinutaReglas.resultadoDeAcuerdos(uno), "Se guardó 1 renglón y se creó 1 actividad.")
        XCTAssertEqual(MinutaReglas.textoDeEnvio(enviados: 0), "No se envió a nadie: ninguno de los convocados tiene correo.")
        XCTAssertEqual(MinutaReglas.textoDeEnvio(enviados: 1), "La minuta se envió a 1 persona.")
        XCTAssertEqual(MinutaReglas.textoDeEnvio(enviados: 3), "La minuta se envió a 3 personas.")
        XCTAssertEqual(MinutaReglas.etiquetaDePrioridad("baja"), "Baja")
        XCTAssertEqual(MinutaReglas.etiquetaDePrioridad("otra"), "Media")
    }

    // MARK: Sin conexión

    func testConvocarGrabarYCerrarNuncaSeEncolanSinConexion() {
        for ruta in [
            "reuniones", "reuniones/12", "reuniones/12/cerrar", "/reuniones/12/asistencia/", "reuniones/12/invitados",
            "reuniones/12/acuerdos", "grabaciones-reuniones/9/partes", "grabaciones-reuniones/9/concluir",
            "llamadas/reuniones/9/videollamada", "llamadas/reuniones/9/entrar",
        ] {
            XCTAssertTrue(ApiClient.isNeverQueued(path: ruta), ruta)
        }
        // Avanzar un acuerdo propio con un toque sí puede esperar la señal.
        XCTAssertFalse(ApiClient.isNeverQueued(path: "reuniones/mis-acuerdos/5"))
        XCTAssertFalse(ApiClient.isNeverQueued(path: "llamadas/estado"))
    }
}
