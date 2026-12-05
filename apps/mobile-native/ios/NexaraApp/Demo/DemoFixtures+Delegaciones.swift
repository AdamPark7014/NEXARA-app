import Foundation

// «Cuando no esté» y «Tus aprobaciones» en la demostración (dirección v2, punto 6). Las formas salen de
// `C:\dev\datos\capataz\nexara-apps\direccion-v2\API-v2.md` §1 y §2; nada es real.
//
//  · `GET  workflow/delegaciones/mias`          — una delegación dada (programada, de la semana que viene) y una
//                                                  recibida (vigente), con las personas del demo.
//  · `POST workflow/delegaciones`                — crea una dada: valida con las mismas palabras de la API (400),
//                                                  contesta 422 si la persona no puede aprobar, 409 si se traslapa
//                                                  y devuelve la misma si se repite (idempotente).
//  · `POST workflow/delegaciones/:id/cancelar`   — la pasa a `cancelada` (cancelar dos veces devuelve la misma).
//  · `GET  workflow/mi-firma`                    — las 8 semanas que terminan en la de hoy: esta semana aprobó 12 y
//                                                  rechazó 2 y destrabó a 7; con la anterior son 24 aprobaciones y
//                                                  $184,500.50 (la frase y las cifras de la maqueta).
//
// Todo cuelga del reloj del demo (hoy 09:41 de México): las fechas son relativas a «hoy». Con `NEXARA_DEMO_ROL`
// (alguien que no aprueba) las delegaciones contestan 403 y la firma, todo en ceros: el bloque no se pinta.

/// Lo que el usuario «hace» aquí durante el demo: las delegaciones que crea o cancela. Vive fuera de `DemoStore`
/// para no tocar su `seed()`: se vuelve a sembrar cuando cambia el `epoch` (cada entrada al demo) y solo se usa con
/// `DemoStore.lock` tomado.
private final class DelegacionesDemoEstado {
    static let shared = DelegacionesDemoEstado()
    var epoch: Date?
    var dadas: [DemoJSON] = []
    var recibidas: [DemoJSON] = []
    var siguienteId = 4103
}

/// Una semana de lo que decidió la persona del demo.
private struct FirmaSemanaDemo {
    let aprobadas: Int
    let rechazadas: Int
    let montoAprobado: Double
    let montoRechazado: Double
    let sinMonto: Int
    let otraMoneda: Int
    let enNombreDe: Int
    let personasDestrabadas: Int
    let esperaPromedioHoras: Double
}

extension DemoStore {

    // MARK: Ruteo

    /// `workflow/delegaciones/*` y `workflow/mi-firma`. `nil` = esta ruta no es de aquí.
    func routeDelegaciones(method: String, parts: [String], json: DemoJSON) -> DemoRespuesta? {
        guard parts.first == "workflow", parts.count >= 2 else { return nil }
        if method == "GET", parts.count == 2, parts[1] == "mi-firma" {
            return (200, fxMiFirma())
        }
        guard parts[1] == "delegaciones" else { return nil }
        // Quien no aprueba (rol de campo): el guardia de rol del API contesta 403 y el bloque no se pinta.
        if DemoMode.rol != nil {
            return (403, dj(["statusCode": 403, "message": "Tu rol no puede acceder a las delegaciones.", "error": "Forbidden"]))
        }
        delegacionesAsegurar()
        let estado = DelegacionesDemoEstado.shared
        let hoy = DemoClock.day(DemoClock.now)
        if method == "GET", parts.count == 3, parts[2] == "candidatos" {
            // Activos que sí aprueban (coordinación y mandos medios), sin la persona del demo.
            let candidatos = [101, 103, 107].map { dj(["id": $0, "nombre": DemoData.person($0).nombre]) }
            return (200, candidatos)
        }
        if method == "GET", parts.count == 3, parts[2] == "mias" {
            return (200, fxDelegacionesMias(estado, hoy: hoy))
        }
        if method == "POST", parts.count == 2 {
            return delegacionesCrear(json, estado: estado, hoy: hoy)
        }
        if method == "POST", parts.count == 4, parts[3] == "cancelar", let id = Int(parts[2]) {
            return delegacionesCancelar(id, estado: estado, hoy: hoy)
        }
        return nil
    }

    // MARK: Siembra

    private func delegacionesAsegurar() {
        let estado = DelegacionesDemoEstado.shared
        guard estado.epoch != epoch else { return }
        estado.epoch = epoch
        let ahora = DemoClock.now
        let hoy = DemoClock.day(ahora)
        // La dada: Paola cubre del lunes que viene al lunes siguiente («del 7 al 14 dic» con el reloj del demo).
        let proximoLunes = DemoClock.day(
            NxFormat.calendar.date(byAdding: .day, value: 7, to: PerfilV2Rules.lunesDe(ahora)) ?? ahora
        )
        let finDeLaDada = DiaMx.sumar(proximoLunes, dias: 7) ?? proximoLunes
        // La recibida: Mariana salió de ayer a pasado mañana y la cubre la persona del demo.
        let ayer = DiaMx.sumar(hoy, dias: -1) ?? hoy
        let pasadoManana = DiaMx.sumar(hoy, dias: 2) ?? hoy
        estado.dadas = [
            delegacionJSON(
                id: 4101, delegador: DemoMode.meId, delegado: 107,
                desde: proximoLunes, hasta: finDeLaDada, motivo: "Viaje a Monterrey",
                creada: ahora.addingTimeInterval(-86_400)
            ),
        ]
        estado.recibidas = [
            delegacionJSON(
                id: 4102, delegador: 101, delegado: DemoMode.meId,
                desde: ayer, hasta: pasadoManana, motivo: "Capacitación en Guadalajara",
                creada: ahora.addingTimeInterval(-2 * 86_400)
            ),
        ]
        estado.siguienteId = 4103
    }

    private func delegacionJSON(
        id: Int,
        delegador: Int,
        delegado: Int,
        desde: String,
        hasta: String,
        motivo: String,
        creada: Date
    ) -> DemoJSON {
        let quienDelega = DemoData.person(delegador)
        let quienCubre = DemoData.person(delegado)
        return dj([
            "id": id,
            "delegador": dj(["id": quienDelega.id, "nombre": quienDelega.nombre]),
            "delegado": dj(["id": quienCubre.id, "nombre": quienCubre.nombre]),
            "desde": desde,
            "hasta": hasta,
            "motivo": motivo,
            "estado": "programada",
            "canceladaAt": NSNull(),
            "canceladaPorId": NSNull(),
            "creadaAt": DemoClock.iso(creada),
        ])
    }

    /// El estado vivo de una delegación: lo cancelado queda cancelado; lo demás sale de las fechas contra «hoy».
    private func delegacionConEstado(_ fila: DemoJSON, hoy: String) -> DemoJSON {
        var copia = fila
        if (fila["estado"] as? String) == "cancelada" { return copia }
        let desde = (fila["desde"] as? String) ?? ""
        let hasta = (fila["hasta"] as? String) ?? ""
        if hasta < hoy {
            copia["estado"] = "vencida"
        } else if desde > hoy {
            copia["estado"] = "programada"
        } else {
            copia["estado"] = "vigente"
        }
        return copia
    }

    // MARK: Leer

    private func fxDelegacionesMias(_ estado: DelegacionesDemoEstado, hoy: String) -> DemoJSON {
        dj([
            "hoy": hoy,
            "dadas": delegacionesActivas(estado.dadas, hoy: hoy),
            "recibidas": delegacionesActivas(estado.recibidas, hoy: hoy),
        ])
    }

    /// Lo programado y lo vigente, por fecha de inicio y luego por id (como la API sin `historial`).
    private func delegacionesActivas(_ filas: [DemoJSON], hoy: String) -> [DemoJSON] {
        let vivas: [DemoJSON] = filas
            .map { delegacionConEstado($0, hoy: hoy) }
            .filter { fila in
                let estado = (fila["estado"] as? String) ?? ""
                return estado == "programada" || estado == "vigente"
            }
        return vivas.sorted { izquierda, derecha in
            let desdeIzquierda = (izquierda["desde"] as? String) ?? ""
            let desdeDerecha = (derecha["desde"] as? String) ?? ""
            if desdeIzquierda != desdeDerecha { return desdeIzquierda < desdeDerecha }
            let idIzquierda = (izquierda["id"] as? Int) ?? 0
            let idDerecha = (derecha["id"] as? Int) ?? 0
            return idIzquierda < idDerecha
        }
    }

    // MARK: Crear

    /// `DD-MM-AAAA`, como lo escribe la API en el 409.
    private func diaMesAnio(_ dia: String) -> String {
        guard let leido = DiaMx.analizar(dia) else { return dia }
        let mes = leido.mes < 10 ? "0\(leido.mes)" : "\(leido.mes)"
        let numero = leido.dia < 10 ? "0\(leido.dia)" : "\(leido.dia)"
        return "\(numero)-\(mes)-\(leido.anio)"
    }

    private func delegacionesCrear(_ json: DemoJSON, estado: DelegacionesDemoEstado, hoy: String) -> DemoRespuesta {
        let delegadoId = json["delegadoId"] as? Int
        let desde = (json["desde"] as? String) ?? ""
        let hasta = (json["hasta"] as? String) ?? ""
        let motivo = ((json["motivo"] as? String) ?? "").trimmingCharacters(in: .whitespacesAndNewlines)

        // Las mismas validaciones y palabras que la API (`CuandoNoEsteRules` las comparte con la hoja).
        if let problema = CuandoNoEsteRules.errorDelegacion(
            delegadoId: delegadoId,
            miId: DemoMode.meId,
            desde: desde,
            hasta: hasta,
            motivo: motivo,
            hoy: hoy
        ) {
            return (400, dj(["statusCode": 400, "message": problema, "error": "Bad Request"]))
        }
        guard let id = delegadoId, let persona = DemoData.people.first(where: { $0.id == id }) else {
            return (400, dj(["statusCode": 400, "message": "Esa persona no está activa en la empresa.", "error": "Bad Request"]))
        }
        // Quien opera en campo, en el almacén o la bodega no decide aprobaciones.
        let sinPermiso: Set<Int> = [102, 104, 106, 109]
        if sinPermiso.contains(persona.id) {
            let mensaje = "\(persona.nombre) no tiene permiso para aprobar; elige a alguien que sí pueda decidir aprobaciones."
            return (422, dj(["statusCode": 422, "message": mensaje, "error": "Unprocessable Entity"]))
        }
        // Doble toque: la misma delegación devuelve la que ya existe.
        for fila in estado.dadas {
            let vista = delegacionConEstado(fila, hoy: hoy)
            let activa = (vista["estado"] as? String) != "cancelada"
            let delegado = vista["delegado"] as? DemoJSON
            let mismaPersona = (delegado?["id"] as? Int) == id
            let mismasFechas = (vista["desde"] as? String) == desde && (vista["hasta"] as? String) == hasta
            if activa, mismaPersona, mismasFechas, (vista["motivo"] as? String) == motivo {
                return (201, vista)
            }
        }
        // Traslapes.
        for fila in estado.dadas {
            let vista = delegacionConEstado(fila, hoy: hoy)
            let situacion = (vista["estado"] as? String) ?? ""
            guard situacion == "programada" || situacion == "vigente" else { continue }
            let desdeAjena = (vista["desde"] as? String) ?? ""
            let hastaAjena = (vista["hasta"] as? String) ?? ""
            if desdeAjena <= hasta && hastaAjena >= desde {
                let mensaje = "Ya tienes una delegación del \(diaMesAnio(desdeAjena)) al \(diaMesAnio(hastaAjena)). Cancélala o elige otras fechas."
                return (409, dj(["statusCode": 409, "message": mensaje, "error": "Conflict"]))
            }
        }
        for fila in estado.recibidas {
            let vista = delegacionConEstado(fila, hoy: hoy)
            let situacion = (vista["estado"] as? String) ?? ""
            guard situacion == "programada" || situacion == "vigente" else { continue }
            let desdeAjena = (vista["desde"] as? String) ?? ""
            let hastaAjena = (vista["hasta"] as? String) ?? ""
            if desdeAjena <= hasta && hastaAjena >= desde {
                let mensaje = "En esas fechas tú estás cubriendo a otra persona; cancela esa delegación primero."
                return (409, dj(["statusCode": 409, "message": mensaje, "error": "Conflict"]))
            }
        }
        let nueva = delegacionJSON(
            id: estado.siguienteId,
            delegador: DemoMode.meId,
            delegado: persona.id,
            desde: desde,
            hasta: hasta,
            motivo: motivo,
            creada: DemoClock.now
        )
        estado.siguienteId += 1
        estado.dadas.append(nueva)
        return (201, delegacionConEstado(nueva, hoy: hoy))
    }

    // MARK: Cancelar

    private func delegacionesCancelar(_ id: Int, estado: DelegacionesDemoEstado, hoy: String) -> DemoRespuesta {
        for esDada in [true, false] {
            let filas = esDada ? estado.dadas : estado.recibidas
            guard let indice = filas.firstIndex(where: { ($0["id"] as? Int) == id }) else { continue }
            let vista = delegacionConEstado(filas[indice], hoy: hoy)
            let situacion = (vista["estado"] as? String) ?? ""
            if situacion == "cancelada" { return (201, vista) }
            if situacion == "vencida" {
                return (400, dj(["statusCode": 400, "message": "Esa delegación ya terminó.", "error": "Bad Request"]))
            }
            var cancelada = filas[indice]
            cancelada["estado"] = "cancelada"
            cancelada["canceladaAt"] = DemoClock.iso(DemoClock.now)
            cancelada["canceladaPorId"] = DemoMode.meId
            if esDada {
                estado.dadas[indice] = cancelada
            } else {
                estado.recibidas[indice] = cancelada
            }
            return (201, cancelada)
        }
        return (404, dj(["statusCode": 404, "message": "Delegación no encontrada", "error": "Not Found"]))
    }

    // MARK: Tu firma

    /// Las 8 semanas (de la más antigua a la de hoy). Esta semana: 12 aprobadas y 2 rechazadas, 7 personas
    /// destrabadas y 5.2 h de espera; con la anterior, 24 aprobaciones y $184,500.50.
    private var firmaSemanasDemo: [FirmaSemanaDemo] {
        [
            FirmaSemanaDemo(aprobadas: 7, rechazadas: 1, montoAprobado: 41_200.00, montoRechazado: 3_200.00, sinMonto: 1, otraMoneda: 0, enNombreDe: 0, personasDestrabadas: 5, esperaPromedioHoras: 6.5),
            FirmaSemanaDemo(aprobadas: 9, rechazadas: 0, montoAprobado: 63_850.75, montoRechazado: 0, sinMonto: 2, otraMoneda: 0, enNombreDe: 0, personasDestrabadas: 6, esperaPromedioHoras: 4.0),
            FirmaSemanaDemo(aprobadas: 6, rechazadas: 2, montoAprobado: 28_400.00, montoRechazado: 5_400.00, sinMonto: 0, otraMoneda: 1, enNombreDe: 0, personasDestrabadas: 4, esperaPromedioHoras: 7.2),
            FirmaSemanaDemo(aprobadas: 11, rechazadas: 1, montoAprobado: 97_210.40, montoRechazado: 1_800.00, sinMonto: 3, otraMoneda: 0, enNombreDe: 2, personasDestrabadas: 8, esperaPromedioHoras: 3.5),
            FirmaSemanaDemo(aprobadas: 8, rechazadas: 0, montoAprobado: 52_300.00, montoRechazado: 0, sinMonto: 1, otraMoneda: 0, enNombreDe: 0, personasDestrabadas: 6, esperaPromedioHoras: 5.0),
            FirmaSemanaDemo(aprobadas: 10, rechazadas: 2, montoAprobado: 71_680.25, montoRechazado: 6_100.50, sinMonto: 2, otraMoneda: 0, enNombreDe: 0, personasDestrabadas: 7, esperaPromedioHoras: 4.5),
            FirmaSemanaDemo(aprobadas: 12, rechazadas: 1, montoAprobado: 88_200.25, montoRechazado: 2_500.00, sinMonto: 1, otraMoneda: 0, enNombreDe: 2, personasDestrabadas: 6, esperaPromedioHoras: 4.8),
            FirmaSemanaDemo(aprobadas: 12, rechazadas: 2, montoAprobado: 96_300.25, montoRechazado: 9_300.00, sinMonto: 2, otraMoneda: 1, enNombreDe: 2, personasDestrabadas: 7, esperaPromedioHoras: 5.2),
        ]
    }

    private func firmaSemanaJSON(_ semana: FirmaSemanaDemo, lunes: String, domingo: String) -> DemoJSON {
        dj([
            "semana": lunes,
            "hasta": domingo,
            "aprobadas": semana.aprobadas,
            "rechazadas": semana.rechazadas,
            "montoAprobado": semana.montoAprobado,
            "montoRechazado": semana.montoRechazado,
            "sinMonto": semana.sinMonto,
            "otraMoneda": semana.otraMoneda,
            "enNombreDe": semana.enNombreDe,
            "personasDestrabadas": semana.personasDestrabadas,
            "esperaPromedioHoras": semana.esperaPromedioHoras,
        ])
    }

    /// Una semana sin una sola decisión: lo que contesta la API a quien no aprueba.
    private func firmaSemanaEnCeros(lunes: String, domingo: String) -> DemoJSON {
        dj([
            "semana": lunes,
            "hasta": domingo,
            "aprobadas": 0,
            "rechazadas": 0,
            "montoAprobado": 0.0,
            "montoRechazado": 0.0,
            "sinMonto": 0,
            "otraMoneda": 0,
            "enNombreDe": 0,
            "personasDestrabadas": 0,
            "esperaPromedioHoras": NSNull(),
        ])
    }

    /// `GET workflow/mi-firma` sin parámetros: las 8 semanas que terminan en la de hoy, y los totales.
    func fxMiFirma() -> DemoJSON {
        let ahora = DemoClock.now
        let lunesActual = PerfilV2Rules.lunesDe(ahora)
        let datos = firmaSemanasDemo
        let sinDecisiones = DemoMode.rol != nil
        var semanas: [DemoJSON] = []
        for indice in 0..<datos.count {
            let atras = -7 * (datos.count - 1 - indice)
            guard let lunes = NxFormat.calendar.date(byAdding: .day, value: atras, to: lunesActual),
                  let domingo = NxFormat.calendar.date(byAdding: .day, value: 6, to: lunes) else { continue }
            let claveLunes = DemoClock.day(lunes)
            let claveDomingo = DemoClock.day(domingo)
            if sinDecisiones {
                semanas.append(firmaSemanaEnCeros(lunes: claveLunes, domingo: claveDomingo))
            } else {
                semanas.append(firmaSemanaJSON(datos[indice], lunes: claveLunes, domingo: claveDomingo))
            }
        }
        let desde = (semanas.first?["semana"] as? String) ?? ""
        let hasta = (semanas.last?["hasta"] as? String) ?? ""
        let totales: DemoJSON = sinDecisiones ? firmaSemanaEnCeros(lunes: desde, domingo: hasta) : fxMiFirmaTotales(datos, desde: desde, hasta: hasta)
        return dj([
            "desde": desde,
            "hasta": hasta,
            "fuentes": ["workflow"],
            "truncado": false,
            "semanas": semanas,
            "totales": totales,
        ])
    }

    private func fxMiFirmaTotales(_ datos: [FirmaSemanaDemo], desde: String, hasta: String) -> DemoJSON {
        var aprobadas = 0
        var rechazadas = 0
        var montoAprobado = 0.0
        var montoRechazado = 0.0
        var sinMonto = 0
        var otraMoneda = 0
        var enNombreDe = 0
        var destrabadas = 0
        var esperaPonderada = 0.0
        var decisiones = 0
        for semana in datos {
            aprobadas += semana.aprobadas
            rechazadas += semana.rechazadas
            montoAprobado += semana.montoAprobado
            montoRechazado += semana.montoRechazado
            sinMonto += semana.sinMonto
            otraMoneda += semana.otraMoneda
            enNombreDe += semana.enNombreDe
            destrabadas += semana.personasDestrabadas
            let cuantas = semana.aprobadas + semana.rechazadas
            esperaPonderada += semana.esperaPromedioHoras * Double(cuantas)
            decisiones += cuantas
        }
        let espera: Double = decisiones > 0 ? (esperaPonderada / Double(decisiones) * 10).rounded() / 10 : 0
        return dj([
            "semana": desde,
            "hasta": hasta,
            "aprobadas": aprobadas,
            "rechazadas": rechazadas,
            "montoAprobado": montoAprobado,
            "montoRechazado": montoRechazado,
            "sinMonto": sinMonto,
            "otraMoneda": otraMoneda,
            "enNombreDe": enNombreDe,
            "personasDestrabadas": destrabadas,
            "esperaPromedioHoras": espera,
        ])
    }
}
