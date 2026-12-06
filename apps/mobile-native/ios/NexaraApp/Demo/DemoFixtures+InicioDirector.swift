import Foundation

// El Inicio de DIRECCIÓN v2 en la demostración (dirección v2, punto 3). Lo que no existía:
//  · `accounting/dinero` — caja, por cobrar y por pagar con la forma EXACTA del API (`armarDinero`: pesos con
//    decimales, no centavos), siempre que la demo está activa;
// y, solo con `NEXARA_DEMO_CEO=1` (la captura del tablero del director, `DemoMode.inicioDireccion`):
//  · `workflow/my-pending` — cinco aprobaciones con importes variados (dos bajo $5,000 que se aprueban deslizando, dos de
//    dinero grande que van por la hoja y una sin importe) y su `decide`, que las quita de la bandeja. Una de las
//    deslizables se cubre por delegación (`delegadoDe`) y su `decide` contesta con `enNombreDe`;
//  · `me/board` — el mismo tablero del demo con dos personas que acaban de entregar como «libres» (terminaron hace
//    poco y esperan validación), para que el equipo salga por excepción con DOS que necesitan atención: Javier,
//    atrasado en la bodega, y Ricardo, que aún no registra entrada.
// Todo cuelga del reloj del demo (hoy 09:41) y de las mismas diez personas que el resto de las pantallas.

/// Lo que el usuario «hace» aquí durante el demo: las aprobaciones ya decididas. Se vuelve a sembrar cuando cambia el
/// `epoch` (cada entrada al demo) y solo se usa con `DemoStore.lock` tomado.
private final class DirectorDemoEstado {
    static let shared = DirectorDemoEstado()
    var epoch: Date?
    var decididas: Set<Int> = []
}

private struct DirectorAprobacionSemilla {
    let id: Int
    let entidad: String
    let entidadId: Int
    let flujo: String
    /// Nombre de cada paso del flujo, en orden.
    let pasos: [String]
    /// El paso que te toca (1…n). Los anteriores ya están aprobados.
    let miPaso: Int
    let solicitanteId: Int
    let haceMinutos: Int
    let titulo: String?
    let detalle: String?
    let monto: Double?
    let moneda: String
    /// Si no es nil, esta aprobación se cubre por delegación: `delegadoDe` en la fila de `my-pending` y `enNombreDe`
    /// en la respuesta de `decide` (API v2 §1.4). Es la persona que delegó, del demo (`DemoData.person`).
    var delegadoDeId: Int? = nil
    /// Último día de esa delegación (`AAAA-MM-DD`, hora de México).
    var delegacionHasta: String? = nil
    /// Si no es nil, el paso anterior al tuyo lo decidió un delegado en nombre de esta persona (`approvals[].enNombreDe`).
    var previaEnNombreDeId: Int? = nil
}

private func dirNulo(_ valor: Any?) -> Any {
    valor ?? NSNull()
}

extension DemoStore {

    // MARK: Ruteo

    /// `accounting/dinero` y, con `NEXARA_DEMO_CEO=1`, `workflow/my-pending`, su `decide` y `me/board`.
    /// `nil` = esta ruta no es de aquí.
    func routeInicioDirector(method: String, parts: [String], json: DemoJSON) -> DemoRespuesta? {
        if method == "GET", parts == ["accounting", "dinero"] {
            return (200, fxDineroInicio())
        }
        // Un solo mundo de aprobaciones: la persona del demo tiene las MISMAS en «Mi día» (módulo Aprobaciones y favoritos)
        // que en el Inicio de dirección (antes eran 4 y 7). Un rol de campo (`NEXARA_DEMO_ROL`) sigue con las suyas.
        let direccion = DemoMode.inicioDireccion
        guard direccion || (DemoMode.rol == nil && parts.first == "workflow") else { return nil }
        let estado = DirectorDemoEstado.shared
        if estado.epoch != epoch {
            estado.epoch = epoch
            estado.decididas = []
        }
        if direccion, method == "GET", parts == ["me", "board"] {
            return (200, fxBoardDeDireccion(now: DemoClock.now))
        }
        guard parts.first == "workflow" else { return nil }
        if method == "GET", parts == ["workflow", "my-pending"] {
            let vivas = fxDirectorSemillas.filter { !estado.decididas.contains($0.id) }
            let filas: [DemoJSON] = vivas.map { fxDirectorAprobacion($0) }
            return (200, filas)
        }
        // workflow/approvals/:id/decide
        guard method == "POST", parts.count == 4, parts[1] == "approvals", parts[3] == "decide",
              let id = Int(parts[2]),
              let semilla = fxDirectorSemillas.first(where: { $0.id == id }) else { return nil }
        if estado.decididas.contains(id) {
            return (400, dj(["statusCode": 400, "message": "Esta aprobación ya fue decidida"]))
        }
        estado.decididas.insert(id)
        var respuesta: DemoJSON
        if (json["decision"] as? String) == "REJECTED" {
            respuesta = dj(["decided": true, "complete": true, "cancelled": true])
        } else if semilla.miPaso < semilla.pasos.count {
            respuesta = dj(["decided": true, "complete": false, "nextStep": semilla.miPaso + 1])
        } else {
            respuesta = dj(["decided": true, "complete": true])
        }
        // Decidió quien cubre: la respuesta dice en nombre de quién (la app: «Aprobada en nombre de Paola Jiménez»).
        if let delegador = semilla.delegadoDeId {
            respuesta["enNombreDe"] = fxDirectorDelegador(delegador)
        }
        return (200, respuesta)
    }

    // MARK: El tablero del equipo

    /// El tablero de siempre, con Fernanda (103) y Paola (107) como «libres»: entregaron hace 40 y 30 min y su
    /// trabajo espera validación, así que no piden atención. Quedan dos excepciones: Javier (atrasado) y Ricardo
    /// (sin entrada).
    private func fxBoardDeDireccion(now: Date) -> DemoJSON {
        var tablero = fxBoard(now: now)
        guard var usuarios = tablero["users"] as? [DemoJSON] else { return tablero }
        for indice in usuarios.indices {
            let id = usuarios[indice]["id"] as? Int
            if id == 103 || id == 107 {
                usuarios[indice]["status"] = "libre"
            }
        }
        tablero["users"] = usuarios
        return tablero
    }

    // MARK: Dinero

    /// `GET accounting/dinero` (`armarDinero`): todo en pesos con decimales. Caja = suma de las cuentas; por pagar =
    /// proveedores + nómina en borrador + gastos y viáticos aprobados sin pagar; capital de trabajo = caja + por
    /// cobrar − por pagar. Sin `alerta`: el flujo a 13 semanas no se pone en rojo. En el Inicio se leen en el formato
    /// único de dinero, completos: caja «$1,284,310.55», por cobrar «$612,480.00» (dos decimales aunque sean cero) y
    /// por pagar «$306,700.40», con «MXN» una sola vez en el encabezado «Dinero · MXN».
    func fxDineroInicio() -> DemoJSON {
        let cuentas: [DemoJSON] = [
            dj(["id": 1, "nombre": "BBVA · Operación", "saldo": 912_450.20, "moneda": "MXN"]),
            dj(["id": 2, "nombre": "Santander · Nómina", "saldo": 371_860.35, "moneda": "MXN"]),
        ]
        let caja = 1_284_310.55
        let porCobrar = 612_480.0
        let porPagar = dj([
            "proveedores": 188_200.40,
            "nomina": 96_350.0,
            "gastos": 14_800.0,
            "viaticos": 7_350.0,
            "total": 306_700.40,
        ])
        return dj([
            "hoy": DemoClock.day(DemoClock.now),
            "caja": dj(["total": caja, "cuentas": cuentas]),
            "porCobrar": porCobrar,
            "porPagar": porPagar,
            "capitalDeTrabajo": 1_590_090.15,
            "flujo13": fxFlujoDe13Semanas(cajaInicial: caja),
            "alerta": NSNull(),
        ])
    }

    /// Las 13 semanas desde el lunes de esta semana, con lo que entra, lo que sale y el acumulado.
    private func fxFlujoDe13Semanas(cajaInicial: Double) -> [DemoJSON] {
        let calendario = NxFormat.calendar
        let hoy = DemoClock.now
        // `weekday`: 1 = domingo … 7 = sábado. El lunes de esta semana queda `atras` días antes.
        let diaDeSemana = calendario.component(.weekday, from: hoy)
        let atras = (diaDeSemana + 5) % 7
        let lunes = calendario.date(byAdding: .day, value: -atras, to: hoy) ?? hoy
        var acumulado = cajaInicial
        var semanas: [DemoJSON] = []
        for semana in 0..<13 {
            let desde = calendario.date(byAdding: .day, value: semana * 7, to: lunes) ?? lunes
            let hasta = calendario.date(byAdding: .day, value: 6, to: desde) ?? desde
            let entra = semana == 0 ? 148_300.0 : 52_000.0 + Double(semana) * 6_500.0
            let sale = semana == 0 ? 118_500.0 : 41_000.0 + Double(semana % 3) * 9_000.0
            let neto = ((entra - sale) * 100).rounded() / 100
            acumulado = ((acumulado + neto) * 100).rounded() / 100
            semanas.append(dj([
                "desde": DemoClock.day(desde),
                "hasta": DemoClock.day(hasta),
                "entra": entra,
                "sale": sale,
                "neto": neto,
                "acumulado": acumulado,
            ]))
        }
        return semanas
    }

    // MARK: Las aprobaciones del director

    /// Hoy es 09:41. Cinco aprobaciones del flujo: dos viáticos de la mesa de Viáticos, $520.00 (hace 5 h) y $1,800.00 (hace 27 h),
    /// que se aprueban deslizando; la orden de compra de $48,720.50 (3 días, atrasada) y la cotización de $247,312.00
    /// (hace 40 min), de dinero grande, que van por la hoja; y unas vacaciones, sin importe. Más las evidencias por
    /// aprobar de la pizarra, son seis esperas.
    private var fxDirectorSemillas: [DirectorAprobacionSemilla] {
        [
            DirectorAprobacionSemilla(
                id: 8802, entidad: "PURCHASE_ORDER", entidadId: 1187, flujo: "Aprobación de órdenes de compra",
                pasos: ["Compras", "Dirección de Operaciones", "Finanzas"], miPaso: 2,
                solicitanteId: 109, haceMinutos: 3 * 24 * 60 + 140,
                titulo: "OC-1187 · Distribuidora Eléctrica del Valle", detalle: "Material para el tablero general",
                monto: 48_720.50, moneda: "MXN",
                // El primer paso (Compras) lo aprobó Paola Jiménez Castro en nombre de Mariana López (delegación):
                // en el detalle, la cadena dice «Aprobó Paola Jiménez Castro en nombre de Mariana López».
                previaEnNombreDeId: 101
            ),
            DirectorAprobacionSemilla(
                id: 8805, entidad: "VACATION", entidadId: 33, flujo: "Solicitud de vacaciones",
                pasos: ["Jefe directo"], miPaso: 1,
                solicitanteId: 103, haceMinutos: 2 * 24 * 60 + 190,
                titulo: nil, detalle: nil, monto: nil, moneda: "MXN"
            ),
            DirectorAprobacionSemilla(
                // La empresa escribió «Autorización…»: la app lo lee con el glosario («Aprobación de viáticos»).
                // Es el viático 9004 de la mesa de Viáticos (mismo monto y motivo en las dos pantallas).
                id: 8812, entidad: "VIATIC", entidadId: 9004, flujo: "Autorización de viáticos",
                pasos: ["Autorización Dirección"], miPaso: 1,
                solicitanteId: 104, haceMinutos: 27 * 60,
                titulo: "Viáticos · Bodega Norte", detalle: "Hospedaje 2 noches del cableado",
                monto: 1_800.0, moneda: "MXN",
                // Esta la cubres por delegación: «Cubres a Paola Jiménez · hasta el 14 dic». Se desliza igual (bajo
                // $5,000 con importe conocido) y su `decide` contesta con `enNombreDe`.
                delegadoDeId: 107, delegacionHasta: "2026-12-14"
            ),
            DirectorAprobacionSemilla(
                // Es el viático 9005 de la mesa de Viáticos: la gasolina de Javier para el mantenimiento del hotel.
                id: 8811, entidad: "VIATIC", entidadId: 9005, flujo: "Autorización de viáticos",
                pasos: ["Coordinación", "Dirección"], miPaso: 2,
                solicitanteId: 102, haceMinutos: 5 * 60,
                titulo: "Viáticos · Hotel Casa Azul", detalle: "Gasolina del mantenimiento del hotel",
                monto: 520.0, moneda: "MXN"
            ),
            DirectorAprobacionSemilla(
                id: 8803, entidad: "COTIZACION_MONTO", entidadId: 7309,
                flujo: "Aprobación de dirección por monto · Cotización",
                pasos: ["Dirección"], miPaso: 1,
                solicitanteId: 101, haceMinutos: 40,
                titulo: "Alumbrado perimetral LED", detalle: "Parque Industrial San José",
                monto: 247_312.0, moneda: "MXN"
            ),
        ]
    }

    private func fxDirectorPersona(_ id: Int) -> DemoJSON {
        let p = DemoData.person(id)
        return dj(["id": p.id, "nombre": p.nombre, "role": dj(["nombre": p.puesto])])
    }

    /// Quien delegó, como lo manda el API en `enNombreDe`: `{ id, nombre }` (nombre y primer apellido).
    private func fxDirectorDelegador(_ id: Int) -> DemoJSON {
        let p = DemoData.person(id)
        return dj(["id": p.id, "nombre": p.corto])
    }

    /// Una fila de `GET workflow/my-pending` con la forma de `AprobacionPendiente`: tu paso, su instancia con la
    /// cadena de pasos y el `resumen` (de qué es y de cuánto).
    private func fxDirectorAprobacion(_ s: DirectorAprobacionSemilla) -> DemoJSON {
        var pasos: [DemoJSON] = []
        for (indice, nombre) in s.pasos.enumerated() {
            pasos.append(dj([
                "id": s.id * 10 + indice + 1,
                "stepNumber": indice + 1,
                "name": nombre,
                "approverUserId": NSNull(),
                "approverRoleId": 30 + indice,
                "approverUser": NSNull(),
                "approverRole": dj(["nombre": nombre]),
            ]))
        }
        // Los pasos anteriores al tuyo ya aprobaron; el tuyo espera; los de después aún no existen.
        var aprobaciones: [DemoJSON] = []
        for numero in 1...s.miPaso {
            let esMio = numero == s.miPaso
            var fila = dj([
                "id": esMio ? s.id : s.id * 100 + numero,
                "stepId": s.id * 10 + numero,
                "status": esMio ? "PENDING" : "APPROVED",
                "comments": NSNull(),
                "createdAt": iso(-(s.haceMinutos + (esMio ? 0 : 90))),
            ])
            if esMio {
                fila["decidedAt"] = NSNull()
                fila["decidedBy"] = NSNull()
            } else {
                // Quien ya aprobó nunca es quien pidió.
                let firmante = [107, 101, 103].first { $0 != s.solicitanteId } ?? 107
                fila["decidedAt"] = iso(-(s.haceMinutos + 30))
                fila["decidedBy"] = fxDirectorPersona(firmante)
                // Decidida por delegación: `enNombreDe` (y su id) del API; si no, nulos como en el servidor.
                if let delegador = s.previaEnNombreDeId, numero == 1 {
                    fila["enNombreDeId"] = delegador
                    fila["delegacionId"] = 100 + delegador
                    fila["enNombreDe"] = fxDirectorDelegador(delegador)
                } else {
                    fila["enNombreDeId"] = NSNull()
                    fila["delegacionId"] = NSNull()
                    fila["enNombreDe"] = NSNull()
                }
            }
            aprobaciones.append(fila)
        }
        let instancia = dj([
            "id": s.id - 8000 + 500,
            "entityId": s.entidadId,
            "entityType": s.entidad,
            "currentStep": s.miPaso,
            "isComplete": false,
            "isCancelled": false,
            "startedAt": iso(-(s.haceMinutos + 120)),
            "completedAt": NSNull(),
            "workflow": dj(["name": s.flujo, "entityType": s.entidad, "steps": pasos]),
            "startedBy": fxDirectorPersona(s.solicitanteId),
            "approvals": aprobaciones,
        ])
        var fila = dj([
            "id": s.id,
            "stepId": s.id * 10 + s.miPaso,
            "status": "PENDING",
            "comments": NSNull(),
            "createdAt": iso(-s.haceMinutos),
            "step": pasos[s.miPaso - 1],
            "instance": instancia,
            "delegadoDe": NSNull(),
        ])
        // `delegadoDe` de `my-pending` (API v2 §1.4): a quién cubres y hasta cuándo; `null` si te toca por ti mismo.
        if let delegador = s.delegadoDeId {
            fila["delegadoDe"] = dj([
                "id": delegador,
                "nombre": DemoData.person(delegador).corto,
                "delegacionId": 100 + delegador,
                "hasta": dirNulo(s.delegacionHasta),
            ])
        }
        if let titulo = s.titulo {
            fila["resumen"] = dj([
                "titulo": titulo,
                "detalle": dirNulo(s.detalle),
                "monto": dirNulo(s.monto),
                "moneda": s.moneda,
            ])
        }
        return fila
    }
}
