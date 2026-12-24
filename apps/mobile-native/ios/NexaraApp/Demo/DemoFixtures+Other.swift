import Foundation

// Notificaciones, viáticos, KPIs, proyectos, almacén, vehículos, clientes,
// perfil y datos sueltos de la sesión de la demostración.

struct DemoNoticeSeed {
    let id: Int
    let type: String
    let category: String
    let title: String
    let message: String
    let ago: Int
    let unread: Bool
    let trigger: Int?
    let url: String
    let entityType: String
    let entityId: Int
    let high: Bool
}

struct DemoKpiSeed {
    let id: Int
    let late: Int
    let lateMinutes: Int
    let missing: Int
    let productivity: Double
    let uniform: Double
    let extra: Int
    /// Entregas de una semana de 5 días (07-10): a tiempo, tarde y vencidas sin entregar.
    var aTiempo = 0
    var tarde = 0
    var sinEntregar = 0
    /// De lo entregado y revisado: aprobadas a la primera y devueltas.
    var aLaPrimera = 0
    var devueltas = 0
    /// Entregadas que pasaron su tiempo máximo («Tiempo adecuado»).
    var fueraDeTiempo = 0
}

/// Los números de una persona (o del equipo entero) en el rango, ya escalados a sus días.
struct DemoKpiCuenta {
    var dias = 0
    var withWork = 0
    var missing = 0
    var late = 0
    var lateMinutes = 0
    var extra = 0
    var worked = 0
    var productive = 0
    var reviewed = 0
    var okCount = 0
    var aTiempo = 0
    var tarde = 0
    var sinEntregar = 0
    var aLaPrimera = 0
    var devueltas = 0
    var enTiempoAdecuado = 0

    var medidas: Int { aTiempo + tarde + sinEntregar }
    var entregadas: Int { aTiempo + tarde }
    var revisadas: Int { aLaPrimera + devueltas }
    /// Días laborables en que entró a tiempo (un día sin checar cuenta como no).
    var puntuales: Int { max(0, withWork - late) }

    mutating func suma(_ o: DemoKpiCuenta) {
        dias += o.dias
        withWork += o.withWork
        missing += o.missing
        late += o.late
        lateMinutes += o.lateMinutes
        extra += o.extra
        worked += o.worked
        productive += o.productive
        reviewed += o.reviewed
        okCount += o.okCount
        aTiempo += o.aTiempo
        tarde += o.tarde
        sinEntregar += o.sinEntregar
        aLaPrimera += o.aLaPrimera
        devueltas += o.devueltas
        enTiempoAdecuado += o.enTiempoAdecuado
    }
}

extension DemoStore {
    // MARK: Notificaciones

    /// De lo más reciente a lo más viejo (`ago` crece hacia abajo), como la entrega el API. Hoy es las 09:41 y
    /// nadie entró antes de las 08:45: ningún aviso de una persona es anterior a su entrada ni a esa hora.
    /// Seis sin leer: es el número que lleva la campana y el chip «Sin leer» de la bandeja. Cada aviso es
    /// de hoy; la cuenta de la campana (`fxUnreadCount`) sale de esta misma lista.
    static let notices: [DemoNoticeSeed] = [
        // 09:35 · el mismo mensaje que cierra #operaciones (DemoData.chatSeed 201).
        DemoNoticeSeed(id: 9107, type: "CHAT_MENTION", category: "chat",
                       title: "Mariana te mencionó en #operaciones",
                       message: "Listo, ya quedó la acometida del tablero. Van 2 de 8 circuitos.",
                       ago: 6, unread: true, trigger: 101, url: "",
                       entityType: "chat_channel", entityId: 201, high: false),
        // 09:30 · la hora máxima de AN-0145. Sin «hace N min» escrito en el texto: la hora la dice la tarjeta.
        DemoNoticeSeed(id: 9102, type: "SLA_ALERT", category: "sla-alert",
                       title: "Javier va con retraso",
                       message: "Cableado estructurado · Bodega Norte. Ya pasó su hora máxima.",
                       ago: 11, unread: true, trigger: 104, url: "/erp/actividades/5145",
                       entityType: "activity", entityId: 5145, high: true),
        // 09:11 · Paola entró 08:45.
        DemoNoticeSeed(id: 9103, type: "EVIDENCE_SUBMITTED", category: "evidence",
                       title: "Paola mandó sus evidencias",
                       message: "Alta de expediente · Colegio Montebello. Revísalas para aprobarla.",
                       ago: 30, unread: true, trigger: 107, url: "/erp/actividades/5147/evidencias",
                       entityType: "activity", entityId: 5147, high: false),
        // 09:05 · Sofía entró 09:05.
        DemoNoticeSeed(id: 9104, type: "ATTENDANCE_CHECKIN", category: "attendance",
                       title: "Sofía registró su entrada",
                       message: "Con foto y ubicación.",
                       ago: 36, unread: true, trigger: 105, url: "/erp/asistencias",
                       entityType: "attendance", entityId: 0, high: false),
        // 09:02 · Fernanda entregó AN-0144 a las 09:01.
        DemoNoticeSeed(id: 9101, type: "EVIDENCE_SUBMITTED", category: "evidence",
                       title: "Fernanda mandó sus evidencias",
                       message: "Soporte remoto de red · Parque Industrial San José. Revísalas para aprobarla.",
                       ago: 39, unread: true, trigger: 103, url: "/erp/actividades/5144/evidencias",
                       entityType: "activity", entityId: 5144, high: false),
        // 08:58 · Luis Fernando entró 08:58.
        DemoNoticeSeed(id: 9110, type: "ATTENDANCE_CHECKIN", category: "attendance",
                       title: "Luis Fernando registró su entrada",
                       message: "Con foto y ubicación.",
                       ago: 43, unread: true, trigger: 108, url: "/erp/asistencias",
                       entityType: "attendance", entityId: 0, high: false),
        // 08:53 · Diego entró 08:50.
        DemoNoticeSeed(id: 9105, type: "ACTIVITY_STARTED", category: "activities",
                       title: "Diego empezó una actividad",
                       message: "Mantenimiento preventivo de clima · Hotel Casa Azul.",
                       ago: 48, unread: false, trigger: 102, url: "/erp/actividades/5143",
                       entityType: "activity", entityId: 5143, high: false),
        // 08:48 · antes de registrar su entrada (08:52).
        DemoNoticeSeed(id: 9109, type: "USER_ACTION_CONFIRMED", category: "profile",
                       title: "Nuevo inicio de sesión en un iPhone",
                       message: "Entraste con la app NEXARA. Si no fuiste tú, cambia tu contraseña.",
                       ago: 53, unread: false, trigger: nil, url: "/erp/my-profile",
                       entityType: "", entityId: 0, high: false),
        // 08:46 · Ricardo es de la plantilla (aún sin entrada: su cumpleaños no depende de eso).
        DemoNoticeSeed(id: 9108, type: "BIRTHDAY", category: "celebraciones",
                       title: "Hoy cumple años Ricardo",
                       message: "Mándale una felicitación.",
                       ago: 55, unread: false, trigger: 106, url: "/erp/pizarra",
                       entityType: "", entityId: 0, high: false),
        // Ayer, 17:30 (971 min antes de las 09:41): la bandeja dice «Ayer, 17:30», no «hace 16 h».
        DemoNoticeSeed(id: 9111, type: "ATTENDANCE_CHECKOUT", category: "attendance",
                       title: "Mariana registró su salida",
                       message: "Con foto y ubicación.",
                       ago: 971, unread: false, trigger: 101, url: "/erp/asistencias",
                       entityType: "attendance", entityId: 0, high: false),
    ]

    func noticeJSON(_ n: DemoNoticeSeed) -> DemoJSON {
        let read = !n.unread || notifRead.contains(n.id)
        var json = dj([
            "id": n.id,
            "userId": DemoMode.meId,
            "type": n.type,
            "category": n.category,
            "title": n.title,
            "message": n.message,
            "priority": n.high ? "high" : "normal",
            "isRead": read,
            "companyId": 1,
            "createdAt": iso(-n.ago),
        ])
        if read { json["readAt"] = iso(-max(1, n.ago - 5)) }
        if !n.url.isEmpty { json["relatedUrl"] = n.url }
        if !n.entityType.isEmpty { json["entityType"] = n.entityType }
        if n.entityId > 0 { json["relatedEntityId"] = n.entityId }
        if let trigger = n.trigger {
            json["triggerUserId"] = trigger
            json["triggerUser"] = authorJSON(trigger)
        }
        return json
    }

    func visibleNotices() -> [DemoNoticeSeed] {
        DemoStore.notices.filter { !notifRemoved.contains($0.id) }
    }

    func fxNotifications() -> [DemoJSON] {
        visibleNotices().map { noticeJSON($0) }
    }

    func fxUnreadCount() -> DemoJSON {
        let unread = visibleNotices().filter { $0.unread && !notifRead.contains($0.id) }.count
        return dj(["unreadCount": unread])
    }

    func fxActivityFeed() -> DemoJSON {
        dj([
            "items": [
                // El folio (AN-0144) va al final, como dato secundario.
                dj(["title": "Fernanda mandó sus evidencias", "subtitle": "Soporte remoto de red · AN-0144"]),
                dj(["title": "Javier se pasó de su hora máxima", "subtitle": "Cableado estructurado · AN-0145"]),
                dj(["title": "Diego empezó una actividad", "subtitle": "Mantenimiento de clima · AN-0143"]),
                dj(["title": "Mariana avanzó en su actividad", "subtitle": "Tablero eléctrico · AN-0142"]),
            ],
        ])
    }

    // MARK: Viáticos

    func liquidacionJSON(entregado: Double, comprobado: Double?) -> DemoJSON {
        var json = dj(["entregado": entregado])
        guard let comprobado else {
            json["estado"] = "SIN_COMPROBAR"
            return json
        }
        let saldo = ((entregado - comprobado) * 100).rounded() / 100
        json["comprobado"] = comprobado
        json["saldo"] = saldo
        if saldo == 0 {
            json["estado"] = "CUADRADO"
        } else if saldo > 0 {
            json["estado"] = "POR_DEVOLVER"
        } else {
            json["estado"] = "POR_REEMBOLSAR"
        }
        return json
    }

    func activityRef(_ id: Int) -> DemoJSON? {
        guard let a = DemoData.activity(id) else { return nil }
        return dj(["id": a.id, "anNumber": a.folio, "titulo": a.titulo])
    }

    func makeViatico(
        id: Int,
        userId: Int,
        estatus: String,
        categoria: String,
        motivo: String,
        solicitado: Double,
        aprobado: Double?,
        comprobado: Double?,
        daysAgo: Int,
        actividadId: Int?
    ) -> DemoJSON {
        let person = DemoData.person(userId)
        var json = dj([
            "id": id,
            "usuarioId": userId,
            "estatus": estatus,
            "categoria": categoria,
            "motivo": motivo,
            "montoSolicitado": solicitado,
            "fechaSolicitud": iso(-daysAgo * 1440),
            "usuario": dj(["id": person.id, "nombre": person.nombre]),
            "repartos": [DemoJSON](),
            "_ticket": true,
        ])
        if let aprobado { json["montoAprobado"] = aprobado }
        if let comprobado {
            json["montoComprobado"] = comprobado
            json["fechaComprobacion"] = iso(-max(0, daysAgo - 1) * 1440)
        }
        if let actividadId {
            json["actividadId"] = actividadId
            if let ref = activityRef(actividadId) { json["actividad"] = ref }
        }
        if estatus == "Aprobado" || estatus == "Pagado" {
            json["liquidacion"] = liquidacionJSON(entregado: aprobado ?? solicitado, comprobado: comprobado)
        }
        if estatus == "Pagado" { json["contabilidadRef"] = "POL-2026-0412" }
        return json
    }

    /// Viáticos del guion: tres míos y tres del equipo (dos por autorizar). Quien decide (dirección) nunca es
    /// quien pide: los pendientes que se le muestran son de Javier y Diego, no suyos.
    func seedViaticos() -> [DemoJSON] {
        [
            makeViatico(id: 9001, userId: 1, estatus: "Aprobado", categoria: "COMBUSTIBLE",
                        motivo: "Gasolina · visitas de supervisión", solicitado: 850, aprobado: 850,
                        comprobado: nil, daysAgo: 1, actividadId: 5150),
            makeViatico(id: 9002, userId: 1, estatus: "Pagado", categoria: "CASETA",
                        motivo: "Casetas Puebla–CDMX · junta con cliente", solicitado: 620, aprobado: 620,
                        comprobado: 590, daysAgo: 5, actividadId: nil),
            makeViatico(id: 9003, userId: 1, estatus: "Pendiente", categoria: "ALIMENTACION",
                        motivo: "Comida con cliente · Hotel Casa Azul", solicitado: 480, aprobado: nil,
                        comprobado: nil, daysAgo: 0, actividadId: 5151),
            makeViatico(id: 9004, userId: 104, estatus: "Pendiente", categoria: "HOSPEDAJE",
                        motivo: "Hospedaje 2 noches · cableado de la Bodega Norte", solicitado: 1800, aprobado: nil,
                        comprobado: nil, daysAgo: 0, actividadId: 5145),
            makeViatico(id: 9005, userId: 102, estatus: "Pendiente", categoria: "COMBUSTIBLE",
                        motivo: "Gasolina · mantenimiento del hotel", solicitado: 520, aprobado: nil,
                        comprobado: nil, daysAgo: 1, actividadId: 5143),
            makeViatico(id: 9006, userId: 101, estatus: "Aprobado", categoria: "TRANSPORTE",
                        motivo: "Traslado de material · Atlixco", solicitado: 950, aprobado: 900,
                        comprobado: 900, daysAgo: 2, actividadId: 5142),
        ]
    }

    func fxViaticos() -> [DemoJSON] { viaticos }

    func fxViatico(_ id: Int) -> DemoJSON {
        guard var json = viaticos.first(where: { ($0["id"] as? Int) == id }) else { return [:] }
        if (json["_ticket"] as? Bool) == true { json["ticketEvidenciaUrl"] = DemoImages.dataURL(.ticket) }
        // El detalle trae el nombre de cada actividad del reparto.
        if var repartos = json["repartos"] as? [DemoJSON] {
            for index in repartos.indices {
                if let activityId = repartos[index]["actividadId"] as? Int, let ref = activityRef(activityId) {
                    repartos[index]["actividad"] = ref
                }
            }
            json["repartos"] = repartos
        }
        return json
    }

    /// Cambia un viático en su sitio. Devuelve `false` si no existe.
    @discardableResult
    func updateViatico(_ id: Int, _ change: (inout DemoJSON) -> Void) -> Bool {
        guard let index = viaticos.firstIndex(where: { ($0["id"] as? Int) == id }) else { return false }
        var json = viaticos[index]
        change(&json)
        viaticos[index] = json
        return true
    }

    // MARK: KPIs del equipo

    /// Una semana de 5 días por persona, con cifras DISTINTAS entre sí (ronda 1 del capataz: nueve personas
    /// con el mismo 100 no se creen). Luis Fernando y Paola cumplen casi todo; Mariana, Sofía, Fernanda y
    /// Ricardo van en medio con alguna entrega tarde o devuelta; Diego tiene dos sin entregar y Javier se va
    /// al fondo con entregas tarde, sin entregar y retardos; Andrea (almacén) no tuvo entregas que medir:
    /// sin cumplimiento, al final. Aun escaladas a un rango de 2 días (ver `kpiCuenta`) siguen siendo distintas.
    static let kpiSeeds: [DemoKpiSeed] = [
        DemoKpiSeed(id: 101, late: 1, lateMinutes: 12, missing: 0, productivity: 91, uniform: 100, extra: 120,
                    aTiempo: 12, tarde: 2, sinEntregar: 0, aLaPrimera: 12, devueltas: 2, fueraDeTiempo: 1),
        DemoKpiSeed(id: 102, late: 0, lateMinutes: 0, missing: 0, productivity: 88, uniform: 100, extra: 60,
                    aTiempo: 10, tarde: 2, sinEntregar: 2, aLaPrimera: 9, devueltas: 3, fueraDeTiempo: 1),
        DemoKpiSeed(id: 103, late: 2, lateMinutes: 25, missing: 0, productivity: 84, uniform: 95, extra: 0,
                    aTiempo: 8, tarde: 1, sinEntregar: 1, aLaPrimera: 8, devueltas: 1, fueraDeTiempo: 2),
        DemoKpiSeed(id: 104, late: 4, lateMinutes: 62, missing: 1, productivity: 66, uniform: 80, extra: 0,
                    aTiempo: 6, tarde: 3, sinEntregar: 3, aLaPrimera: 5, devueltas: 4, fueraDeTiempo: 3),
        DemoKpiSeed(id: 105, late: 0, lateMinutes: 0, missing: 0, productivity: 82, uniform: 100, extra: 30,
                    aTiempo: 11, tarde: 2, sinEntregar: 0, aLaPrimera: 11, devueltas: 2, fueraDeTiempo: 0),
        DemoKpiSeed(id: 106, late: 3, lateMinutes: 41, missing: 0, productivity: 79, uniform: 90, extra: 0,
                    aTiempo: 7, tarde: 2, sinEntregar: 0, aLaPrimera: 7, devueltas: 2, fueraDeTiempo: 2),
        DemoKpiSeed(id: 107, late: 0, lateMinutes: 0, missing: 0, productivity: 95, uniform: 100, extra: 0,
                    aTiempo: 6, tarde: 0, sinEntregar: 1, aLaPrimera: 6, devueltas: 0, fueraDeTiempo: 0),
        DemoKpiSeed(id: 108, late: 0, lateMinutes: 0, missing: 0, productivity: 76, uniform: 100, extra: 90,
                    aTiempo: 14, tarde: 0, sinEntregar: 0, aLaPrimera: 13, devueltas: 0, fueraDeTiempo: 0),
        DemoKpiSeed(id: 109, late: 0, lateMinutes: 0, missing: 0, productivity: 90, uniform: 100, extra: 0),
    ]

    /// «Cómo se calculan estos números», en las palabras del API (`supuestosKpi`).
    static let kpiSupuestos: [String] = [
        "Cumplimiento (en tiempo y forma): promedio ponderado de sus partes; cada parte dice cuánto pesa. "
            + "Lo que no tiene dato no pesa; sin ninguna entrega en las fechas no se califica.",
        "Entrega a tiempo: la persona la entregó antes de su límite. Se mide con la hora en que ENTREGÓ, "
            + "no con la hora en que el jefe la aprobó.",
        "Sin entregar: su límite cayó en estas fechas, ya pasó y no la ha entregado.",
        "Aprobada a la primera: la primera revisión de su evidencia fue «aprobada»; si se la devolvieron, "
            + "no cuenta aunque luego se aprobara.",
        "Asistencia puntual: días laborables en que registró su entrada a tiempo, de los que debía registrarla.",
        "Tiempo en actividades: tiempo con el reloj de una actividad corriendo, "
            + "dentro de las horas laboradas. Informa cuánto se usó el reloj; no califica.",
        "Retardo: entrada después de su hora (10:00; la salida normal es a las 18:00) más los minutos de "
            + "gracia, de lunes a viernes.",
        "Semáforo: sale del índice (verde desde 90, ámbar desde 75, rojo por debajo), así que la palabra "
            + "siempre cuadra con la cifra. Los motivos dicen qué lo baja.",
    ]

    /// Pesos de las partes del cumplimiento en el demo. El API manda los suyos con cada
    /// parte; la app no los conoce de antemano (pinta la lista que llegue).
    static let kpiPesos: [String: Int] = [
        "entregas": 20, "forma": 10, "tiempo": 15, "ritmo": 20,
        "carga": 10, "ocupacion": 10, "asistencia": 10, "uniforme": 5,
    ]

    /// La semilla es de una semana de 5 días: se escala a los días del rango y nunca hay
    /// más faltas, retardos ni devoluciones que días o entregas (con «Semana» un lunes solo
    /// hay uno). Jornada 10:00–18:00 y una hora de comida; con lo que cada quien se queda
    /// de más, ~450 min netos al día.
    func kpiCuenta(_ seed: DemoKpiSeed, workdays: Int) -> DemoKpiCuenta {
        let dias = max(1, workdays)
        func escala(_ valor: Int) -> Int { Int((Double(valor) * Double(dias) / 5).rounded()) }
        // Lo que va mal una o dos veces en la semana no desaparece al escalar a pocos días: si en la semana
        // pasó 2 veces o más, en el rango corto pasa al menos una (si no, todos terminaban en un 100 igual).
        func escalaPoco(_ valor: Int) -> Int {
            let v = escala(valor)
            return v == 0 && valor >= 2 ? 1 : v
        }
        var c = DemoKpiCuenta()
        c.dias = dias
        c.missing = min(escala(seed.missing), dias)
        c.withWork = max(0, dias - c.missing)
        c.late = min(escalaPoco(seed.late), c.withWork)
        c.lateMinutes = seed.late > 0 ? seed.lateMinutes * c.late / seed.late : 0
        c.extra = escala(seed.extra)
        c.worked = c.withWork * 450
        c.productive = Int(Double(c.worked) * seed.productivity / 100)
        c.reviewed = c.withWork
        c.okCount = min(c.reviewed, Int((Double(c.reviewed) * seed.uniform / 100).rounded()))
        c.aTiempo = escala(seed.aTiempo)
        c.tarde = escalaPoco(seed.tarde)
        c.sinEntregar = escalaPoco(seed.sinEntregar)
        c.devueltas = min(escalaPoco(seed.devueltas), c.entregadas)
        c.aLaPrimera = min(escala(seed.aLaPrimera), c.entregadas - c.devueltas)
        c.enTiempoAdecuado = max(0, c.entregadas - min(escalaPoco(seed.fueraDeTiempo), c.entregadas))
        return c
    }

    /// `num ÷ den` en % redondeado; nil sin denominador.
    private func kpiPct(_ num: Int, _ den: Int) -> Int? {
        den > 0 ? Int((Double(num) * 100 / Double(den)).rounded()) : nil
    }

    private func kpiNulo(_ valor: Int?) -> Any {
        if let valor { return valor }
        return NSNull()
    }

    /// «29 h 10 min» · «45 min».
    private func kpiHoras(_ minutos: Int) -> String {
        let h = minutos / 60
        let m = minutos % 60
        if h == 0 { return "\(m) min" }
        return m == 0 ? "\(h) h" : "\(h) h \(m) min"
    }

    /// Ritmo de referencia del equipo, como el API: las entregas por día de quien va en el
    /// percentil 75 (entre quienes trabajaron y entregaron algo).
    func kpiReferenciaRitmo(_ cuentas: [DemoKpiCuenta]) -> Double? {
        let ritmos = cuentas
            .filter { $0.withWork > 0 && $0.entregadas > 0 }
            .map { Double($0.entregadas) / Double($0.withWork) }
            .sorted()
        guard !ritmos.isEmpty else { return nil }
        let i = min(ritmos.count - 1, Int((Double(ritmos.count - 1) * 0.75).rounded()))
        return (ritmos[i] * 10).rounded() / 10
    }

    /// Las partes del cumplimiento y su promedio ponderado, como el API: lo que no tiene
    /// dato no pesa y sin ninguna entrega que medir no hay cumplimiento (nulo).
    func kpiCumplimiento(_ c: DemoKpiCuenta, referenciaRitmo: Double?) -> (pct: Int?, partes: [DemoJSON]) {
        var partes: [(clave: String, etiqueta: String, razon: Double, detalle: String)] = []
        func agrega(_ clave: String, _ etiqueta: String, _ razon: Double, _ detalle: String) {
            partes.append((clave, etiqueta, min(1, max(0, razon)), detalle))
        }
        func parte(_ clave: String, _ etiqueta: String, _ num: Int, _ den: Int, _ detalle: String) {
            if den > 0 { agrega(clave, etiqueta, Double(num) / Double(den), detalle) }
        }
        parte("entregas", "Entregas a tiempo", c.aTiempo, c.medidas, "\(c.aTiempo) de \(c.medidas)")
        parte("forma", "Aprobadas a la primera", c.aLaPrimera, c.revisadas, "\(c.aLaPrimera) de \(c.revisadas)")
        parte("tiempo", "Tiempo adecuado", c.enTiempoAdecuado, c.entregadas,
              "\(c.enTiempoAdecuado) de \(c.entregadas) sin pasar su tiempo máximo")
        if let ref = referenciaRitmo, ref > 0, c.withWork > 0 {
            let porDia = Double(c.entregadas) / Double(c.withWork)
            agrega("ritmo", "Ritmo de entregas", porDia / ref,
                   "\(String(format: "%.1f", porDia)) por día · el equipo va a \(String(format: "%.1f", ref))")
        }
        if c.worked > 0 {
            let carga = Int(Double(c.productive) * 0.92)
            let pctCarga = kpiPct(carga, c.worked) ?? 0
            agrega("carga", "Carga de trabajo", Double(carga) / Double(c.worked) / 0.70,
                   "\(kpiHoras(carga)) de trabajo entregado en \(kpiHoras(c.worked)) (\(pctCarga) %; meta 70 %)")
            let ocupado = min(c.worked, Int(Double(c.productive) * 1.08))
            let pctOcupado = kpiPct(ocupado, c.worked) ?? 0
            agrega("ocupacion", "Siempre con algo", Double(ocupado) / Double(c.worked) / 0.85,
                   "\(kpiHoras(ocupado)) con una actividad de \(kpiHoras(c.worked)) (\(pctOcupado) %; meta 85 %)")
        }
        parte("asistencia", "Asistencia puntual", c.puntuales, c.dias,
              "\(c.puntuales) de \(c.dias) \(c.dias == 1 ? "día" : "días")")
        parte("uniforme", "Uniforme", c.okCount, c.reviewed, "\(c.okCount) de \(c.reviewed)")

        let pesoDe = { (clave: String) -> Int in DemoStore.kpiPesos[clave] ?? 0 }
        let pesoTotal = partes.reduce(0) { $0 + pesoDe($1.clave) }
        var pct: Int?
        if c.medidas > 0 && pesoTotal > 0 {
            let suma = partes.reduce(0.0) { $0 + $1.razon * Double(pesoDe($1.clave)) }
            pct = Int((suma / Double(pesoTotal) * 100).rounded())
        }
        let json = partes.map { p in
            dj([
                "clave": p.clave,
                "etiqueta": p.etiqueta,
                "pct": Int((p.razon * 100).rounded()),
                "peso": pesoDe(p.clave),
                "detalle": p.detalle,
            ])
        }
        return (pct, json)
    }

    /// Semáforo del API: el peor de entregas a tiempo, aprobadas a la primera, retardos,
    /// uniforme y días sin checar (el tiempo en actividades ya no lo pinta).
    func kpiSemaforo(_ c: DemoKpiCuenta) -> (semaforo: String, motivos: [String]) {
        let peso = ["sin_datos": 0, "verde": 1, "amarillo": 2, "rojo": 3]
        var peor = "sin_datos"
        var motivos: [(nivel: String, texto: String)] = []
        func marca(_ nivel: String, _ texto: String) {
            if (peso[nivel] ?? 0) > (peso[peor] ?? 0) { peor = nivel }
            if nivel != "verde" { motivos.append((nivel, texto)) }
        }
        func corte(_ pct: Int, verde: Int, amarillo: Int) -> String {
            pct >= verde ? "verde" : (pct >= amarillo ? "amarillo" : "rojo")
        }
        if let p = kpiPct(c.aTiempo, c.medidas) {
            let fuera = [c.tarde > 0 ? "\(c.tarde) tarde" : "", c.sinEntregar > 0 ? "\(c.sinEntregar) sin entregar" : ""]
                .filter { !$0.isEmpty }
                .joined(separator: ", ")
            marca(corte(p, verde: 90, amarillo: 75),
                  "\(c.aTiempo) de \(c.medidas) entregas a tiempo\(fuera.isEmpty ? "" : " (\(fuera))")")
        }
        if let p = kpiPct(c.aLaPrimera, c.revisadas) {
            marca(corte(p, verde: 90, amarillo: 75),
                  "\(c.devueltas) \(c.devueltas == 1 ? "entrega devuelta" : "entregas devueltas") de \(c.revisadas) revisadas")
        }
        if c.withWork > 0 {
            let r = c.late
            marca(r >= 3 ? "rojo" : (r >= 1 ? "amarillo" : "verde"),
                  "\(r) retardo\(r == 1 ? "" : "s") (\(c.lateMinutes) min tarde)")
        }
        if let p = kpiPct(c.okCount, c.reviewed) {
            marca(corte(p, verde: 95, amarillo: 80), "Uniforme \(p) %")
        }
        if c.missing > 0 {
            let f = c.missing
            marca(f >= 2 ? "rojo" : "amarillo", "\(f) día\(f == 1 ? "" : "s") sin entrada registrada")
        }
        let ordenados = motivos.sorted { (peso[$0.nivel] ?? 0) > (peso[$1.nivel] ?? 0) }.map { $0.texto }
        return (peor, ordenados)
    }

    /// Nivel del índice con los MISMOS cortes con que la app pinta el punto de la cifra (≥ 90 verde, ≥ 75
    /// ámbar, rojo por debajo; sin índice, sin datos).
    func kpiNivelIndice(_ pct: Int?) -> String {
        guard let pct else { return "sin_datos" }
        return pct >= 90 ? "verde" : (pct >= 75 ? "amarillo" : "rojo")
    }

    /// El semáforo de una persona (o del equipo) sale de su índice, para que la palabra («Bien», «Atención»,
    /// «Mal») y la cifra nunca se contradigan (antes salía del peor de cinco indicadores sueltos: «Mal» con
    /// un 89). Los motivos son lo que baja el índice; un verde o un «sin datos» no necesitan explicarse.
    func kpiSemaforoDelIndice(_ c: DemoKpiCuenta, pct: Int?) -> (semaforo: String, motivos: [String]) {
        let nivel = kpiNivelIndice(pct)
        let motivos = (nivel == "verde" || nivel == "sin_datos") ? [] : kpiSemaforo(c).motivos
        return (nivel, motivos)
    }

    /// Cuadra con `minutosExtraPendientes` y `diasExtraPendientes` de los totales.
    func kpiExtraPorDecidir(_ c: DemoKpiCuenta, hasta: String) -> [DemoJSON] {
        c.extra > 0 ? [dj(["fecha": hasta, "minutos": c.extra - c.extra / 2])] : []
    }

    func kpiTotalesJSON(_ c: DemoKpiCuenta, referenciaRitmo: Double?) -> DemoJSON {
        let cumplimiento = kpiCumplimiento(c, referenciaRitmo: referenciaRitmo)
        return dj([
            "diasConJornada": c.withWork,
            "diasSinChecada": c.missing,
            "faltasJustificadas": 0,
            "retardos": c.late,
            "minutosTarde": c.lateMinutes,
            "uniforme": dj([
                "revisadas": c.reviewed,
                "ok": c.okCount,
                "noOk": c.reviewed - c.okCount,
                "sinRevisar": 0,
                "pct": kpiNulo(kpiPct(c.okCount, c.reviewed)),
            ]),
            "minutosLaborados": c.worked,
            "minutosProductivos": c.productive,
            "minutosInactivos": c.worked - c.productive,
            "productividadPct": kpiNulo(kpiPct(c.productive, c.worked)),
            "minutosExtra": c.extra,
            "minutosExtraAprobados": c.extra / 2,
            "minutosExtraPendientes": c.extra - c.extra / 2,
            "diasExtraPendientes": c.extra > 0 ? 1 : 0,
            "jornadasAbiertas": 0,
            "jornadasSinSalida": 0,
            "cierresAutomaticos": 0,
            // 07-10: el «en tiempo y forma».
            "entregas": dj([
                "medidas": c.medidas,
                "aTiempo": c.aTiempo,
                "tarde": c.tarde,
                "sinEntregar": c.sinEntregar,
                "revisadas": c.revisadas,
                "aprobadasALaPrimera": c.aLaPrimera,
                "devueltas": c.devueltas,
                "pctATiempo": kpiNulo(kpiPct(c.aTiempo, c.medidas)),
                "pctALaPrimera": kpiNulo(kpiPct(c.aLaPrimera, c.revisadas)),
            ]),
            "asistenciaPuntual": dj([
                "esperados": c.dias,
                "puntuales": c.puntuales,
                "pct": kpiNulo(kpiPct(c.puntuales, c.dias)),
            ]),
            "cumplimientoPct": kpiNulo(cumplimiento.pct),
            "cumplimientoPartes": cumplimiento.partes,
            "semaforoIndice": kpiNivelIndice(cumplimiento.pct),
        ])
    }

    /// Días de lunes a viernes entre dos fechas `AAAA-MM-DD` (las dos incluidas); 1 como mínimo. Antes se
    /// estimaba como «días × 5 ÷ 7» y la semana en curso (lunes a viernes = 5 días) salía de 3 días de
    /// trabajo: nadie llegaba a las 10 entregas y todos quedaban en «pocos datos».
    func kpiDiasLaborables(_ desde: String, _ hasta: String) -> Int {
        guard let inicio = DemoClock.date(fromDay: desde), let fin = DemoClock.date(fromDay: hasta), inicio <= fin else {
            return 1
        }
        let calendario = NxFormat.calendar
        var dia = inicio
        var cuenta = 0
        var vueltas = 0
        while dia <= fin && vueltas < 400 {
            let semana = calendario.component(.weekday, from: dia)
            if semana != 1 && semana != 7 { cuenta += 1 }
            guard let siguiente = calendario.date(byAdding: .day, value: 1, to: dia) else { break }
            dia = siguiente
            vueltas += 1
        }
        return max(1, cuenta)
    }

    /// «Hoy» a las 09:41: nadie llega tarde todavía (todos entraron entre 08:45 y 09:30, antes de las 10:00 de
    /// su horario) y Ricardo (106), el único sin entrada, no tiene jornada que medir.
    private func kpiAjusteDeHoy(_ cuenta: DemoKpiCuenta, personaId: Int) -> DemoKpiCuenta {
        var c = cuenta
        c.late = 0
        c.lateMinutes = 0
        if personaId == 106 {
            c.dias = 0
            c.withWork = 0
            c.missing = 1
            c.worked = 0
            c.productive = 0
            c.reviewed = 0
            c.okCount = 0
        }
        return c
    }

    func fxKpis(desde: String, hasta: String) -> DemoJSON {
        let workdays = kpiDiasLaborables(desde, hasta)
        let esHoy = desde == hasta && desde == DemoClock.day(epoch)
        // Primero las cuentas de todos: el ritmo de cada quien se mide contra el del equipo.
        let cuentas = DemoStore.kpiSeeds.map { (seed: DemoKpiSeed) -> (seed: DemoKpiSeed, cuenta: DemoKpiCuenta) in
            let base = kpiCuenta(seed, workdays: workdays)
            return (seed: seed, cuenta: esHoy ? kpiAjusteDeHoy(base, personaId: seed.id) : base)
        }
        let referencia = kpiReferenciaRitmo(cuentas.map { $0.cuenta })
        var equipo = DemoKpiCuenta()
        var people: [DemoJSON] = []
        for item in cuentas {
            let p = DemoData.person(item.seed.id)
            equipo.suma(item.cuenta)
            let semaforo = kpiSemaforoDelIndice(
                item.cuenta,
                pct: kpiCumplimiento(item.cuenta, referenciaRitmo: referencia).pct
            )
            people.append(dj([
                "persona": dj(["id": p.id, "nombre": p.nombre, "email": p.email, "puesto": p.puesto]),
                "horario": dj(["etiqueta": "Lun–Vie · 10:00 a 18:00", "entrada": "10:00", "salida": "18:00"]),
                "totales": kpiTotalesJSON(item.cuenta, referenciaRitmo: referencia),
                "semaforo": semaforo.semaforo,
                "motivos": semaforo.motivos,
                "extraPorDecidir": kpiExtraPorDecidir(item.cuenta, hasta: hasta),
            ]))
        }
        let semaforoEquipo = kpiSemaforoDelIndice(
            equipo,
            pct: kpiCumplimiento(equipo, referenciaRitmo: referencia).pct
        )
        return dj([
            // «Mi equipo» (las nueve personas que reportan a Valeria), no «Toda la empresa»: la empresa son diez.
            "scope": "subtree",
            "desde": desde,
            "hasta": hasta,
            "supuestos": DemoStore.kpiSupuestos,
            "equipo": dj([
                "totales": kpiTotalesJSON(equipo, referenciaRitmo: referencia),
                "semaforo": semaforoEquipo.semaforo,
                "motivos": semaforoEquipo.motivos,
            ]),
            "personas": people,
        ])
    }

    // MARK: Proyectos

    func projectRow(
        id: Int,
        title: String,
        clientId: Int,
        responsible: Int,
        team: Int,
        health: String,
        label: String,
        late: Int,
        remaining: Int?,
        reason: String,
        total: Int,
        closed: Int,
        milestone: String?
    ) -> DemoJSON {
        let client = DemoData.client(serviceId: clientId)
        let person = DemoData.person(responsible)
        let percent = total == 0 ? 0 : closed * 100 / total
        var resumen = dj([
            "salud": health,
            "etiqueta": label,
            "enRiesgo": health == "RETRASADO" || health == "EN_RIESGO",
            "diasDeRetraso": late,
            "motivo": reason,
            "avance": dj([
                "total": total,
                "cerradas": closed,
                "abiertas": total - closed,
                "porcentaje": percent,
                "origen": "actividades",
            ]),
            "requerimientos": dj(["total": 6, "cumplidos": max(0, min(6, closed / 2))]),
        ])
        if let remaining { resumen["diasRestantes"] = remaining }
        var json = dj([
            "id": id,
            "title": title,
            // Como la API: sin estado, «en obra» contaba cero en el inicio del iPad.
            "status": ["TERMINADO": "COMPLETED", "PLANEADO": "PLANNED"][health] ?? "ACTIVE",
            "client": dj(["id": clientId, "name": client?.name ?? "Cliente"]),
            "responsable": dj(["id": person.id, "nombre": person.nombre]),
            "equipoCount": team,
            "resumen": resumen,
        ])
        if let milestone {
            // Un proyecto retrasado va tarde en SU etapa: el próximo hito cayó hace `late` días. Los demás, dentro
            // de un tercio del plazo que les queda.
            let dias = late > 0 ? -late : max(1, (remaining ?? 10) / 3)
            json["proximoHito"] = dj([
                "id": id * 10,
                "name": milestone,
                "plannedDate": DemoClock.day(epoch.addingTimeInterval(TimeInterval(dias) * 86400)),
            ])
        }
        return json
    }

    /// Seis proyectos. El avance sale de sus actividades y cuadra con las que de verdad hay abiertas en
    /// `DemoData.activities` (abiertas = total − cerradas): Torre A tiene dos abiertas (AN-0142 y AN-0150), las
    /// aulas una (AN-0146) y la planta textil tres (AN-0145, AN-0148 y AN-0154). La planta textil sigue activa
    /// y «en riesgo» porque AN-0145 va atrasada (antes estaba «Terminada» con tres actividades corriendo).
    /// Los cerrados son el de las oficinas de Atlixco. Todas las fechas son de este año.
    func fxPartidasDelPlan() -> [DemoJSON] {
        [["concepto": "Cámaras", "cantidad": 24, "horasPorUnidad": 2],
         ["concepto": "Cableado (m)", "cantidad": 300, "horasPorUnidad": 0.1]]
    }

    /// `proyectos/7001/planeacion` › `reparto` (3.5): dos personas de campo, ajustado, con una que no cabe en su día.
    func fxRepartoDelPlan() -> DemoJSON {
        [
            "origen": "AJUSTADO", "dias": 4, "completo": false, "partidas": fxPartidasDelPlan(),
            "personas": [
                ["userId": 101, "nombre": "Mariana López Herrera", "horas": 30, "horasPorDia": 7.5, "pasaLaJornada": false,
                 "partidas": [["concepto": "Cámaras", "cantidad": 8, "horas": 16, "porDia": 2],
                              ["concepto": "Cableado (m)", "cantidad": 140, "horas": 14, "porDia": 35]]],
                ["userId": 108, "nombre": "Luis Fernando Torres", "horas": 38, "horasPorDia": 9.5, "pasaLaJornada": true,
                 "partidas": [["concepto": "Cámaras", "cantidad": 12, "horas": 24, "porDia": 3],
                              ["concepto": "Cableado (m)", "cantidad": 140, "horas": 14, "porDia": 35]]],
            ],
        ]
    }

    func fxProyectos() -> [DemoJSON] {
        [
            projectRow(id: 7001, title: "Modernización eléctrica · Torre A", clientId: 4101, responsible: 101, team: 5,
                       health: "EN_TIEMPO", label: "En tiempo", late: 0, remaining: 42, reason: "",
                       total: 8, closed: 6, milestone: "Energizar tablero principal"),
            projectRow(id: 7002, title: "Remodelación del vestíbulo", clientId: 4102, responsible: 102, team: 4,
                       health: "EN_RIESGO", label: "En riesgo", late: 0, remaining: 9, reason: "Falta confirmar el material de acabados.",
                       total: 10, closed: 6, milestone: "Entrega de acabados"),
            projectRow(id: 7003, title: "Ampliación de aulas · Fase 2", clientId: 4103, responsible: 105, team: 3,
                       health: "RETRASADO", label: "Retrasado", late: 6, remaining: nil, reason: "Permiso de obra pendiente con el municipio.",
                       total: 4, closed: 3, milestone: "Cimentación de aulas"),
            projectRow(id: 7004, title: "Cableado de planta textil", clientId: 4104, responsible: 108, team: 4,
                       health: "EN_RIESGO", label: "En riesgo", late: 0, remaining: 12, reason: "Una actividad va con retraso.",
                       total: 9, closed: 6, milestone: "Certificación de los 24 puntos"),
            projectRow(id: 7005, title: "Nave de almacenaje · Etapa 1", clientId: 4105, responsible: 101, team: 2,
                       health: "PLANEADO", label: "Planeado", late: 0, remaining: 80, reason: "",
                       total: 0, closed: 0, milestone: "Arranque de obra"),
            projectRow(id: 7006, title: "Red de datos · Oficinas Atlixco", clientId: 4101, responsible: 108, team: 3,
                       health: "TERMINADO", label: "Terminado", late: 0, remaining: nil, reason: "",
                       total: 12, closed: 12, milestone: nil),
        ]
    }

    /// `proyectos/:id` coherente con la lista: el mismo título, cliente, responsable, avance y próximo hito
    /// que la tarjeta que se tocó (antes el detalle decía siempre «Modernización eléctrica · Grupo de
    /// ejemplo · Encargado de ejemplo», sin importar qué proyecto se abriera). `nil` si el id no es de la lista.
    func fxProyectoDetalleDeLista(id: Int) -> DemoJSON? {
        guard let fila = fxProyectos().first(where: { ($0["id"] as? Int) == id }) else { return nil }
        let resumen = (fila["resumen"] as? DemoJSON) ?? [:]
        let salud = (resumen["salud"] as? String) ?? ""
        let estado = salud == "TERMINADO" ? "COMPLETED" : (salud == "PLANEADO" ? "PLANNED" : "ACTIVE")
        let faltan = (resumen["diasRestantes"] as? Int) ?? 0
        let atraso = (resumen["diasDeRetraso"] as? Int) ?? 0
        let responsable = (fila["responsable"] as? DemoJSON) ?? [:]
        let hito = fila["proximoHito"] as? DemoJSON
        let terminado = salud == "TERMINADO"
        // Las fechas son de este año: el inicio, 60 días atrás (los cerrados, 100); el fin, en el futuro (el
        // retrasado va tarde en su etapa, no en el cierre) o hace 12 días si ya terminó.
        let inicio = DemoClock.day(epoch.addingTimeInterval(TimeInterval(terminado ? -100 : -60) * 86400))
        let diasAlFin = terminado ? -12 : (atraso > 0 ? 16 : max(faltan, 0))
        let fin = DemoClock.day(epoch.addingTimeInterval(TimeInterval(diasAlFin) * 86400))
        let levantamiento = DemoClock.day(epoch.addingTimeInterval(-40 * 86400))
        var etapas: [DemoJSON] = [
            dj([
                "id": id * 10 + 1, "name": "Levantamiento y diagnóstico", "orden": 1,
                "status": "CUMPLIDO", "plannedDate": levantamiento, "actualDate": levantamiento,
                "responsable": responsable,
            ]),
        ]
        if let hito {
            etapas.append(dj([
                "id": id * 10 + 2, "name": (hito["name"] as? String) ?? "Avance de obra", "orden": 2,
                "status": "EN_CURSO", "plannedDate": (hito["plannedDate"] as? String) ?? fin,
                "responsable": responsable,
            ]))
        }
        etapas.append(dj([
            "id": id * 10 + 8, "name": "Entrega y cierre", "orden": 3,
            "status": terminado ? "CUMPLIDO" : "PENDIENTE", "plannedDate": fin,
            "responsable": responsable,
        ]))
        // Quién trabaja en él: el responsable y quienes tienen una actividad del proyecto.
        var miembros: [DemoJSON] = []
        let idResponsable = (responsable["id"] as? Int) ?? 0
        if idResponsable > 0 {
            miembros.append(dj([
                "id": id * 10 + 3, "role": "RESPONSABLE", "rolEtiqueta": "Responsable",
                "user": dj(["id": idResponsable, "nombre": (responsable["nombre"] as? String) ?? ""]),
            ]))
        }
        let delProyecto = allActivities.filter { $0.projectId == id }
        var vistos: Set<Int> = [idResponsable]
        for actividad in delProyecto where !vistos.contains(actividad.ownerId) && actividad.ownerId != DemoMode.meId {
            vistos.insert(actividad.ownerId)
            let persona = DemoData.person(actividad.ownerId)
            miembros.append(dj([
                "id": id * 10 + 20 + persona.id % 10, "role": "APOYO", "rolEtiqueta": persona.puesto,
                "user": dj(["id": persona.id, "nombre": persona.nombre]),
            ]))
        }
        // Sus actividades de verdad (las de `DemoData`), con su estado de ahora.
        let actividades: [DemoJSON] = delProyecto.map { actividad in
            dj([
                "id": actividad.id,
                "anNumber": actividad.folio,
                "titulo": actividad.titulo,
                "estatus": effectiveStatus(actividad),
                "fechaEntregaEsperada": iso(actividad.maxMin),
                "responsable": dj(["id": actividad.ownerId, "nombre": DemoData.person(actividad.ownerId).nombre]),
            ])
        }
        return dj([
            "id": id,
            "title": (fila["title"] as? String) ?? "Proyecto",
            "status": estado,
            "objective": "Dejar la instalación terminada, probada y documentada para el cliente.",
            "startDate": inicio,
            "endDate": fin,
            "client": (fila["client"] as? DemoJSON) ?? [:],
            "responsable": responsable,
            "resumen": resumen,
            "milestones": etapas,
            "scopeItems": [
                dj(["id": id * 10 + 4, "kind": "ENTREGABLE", "titulo": "Instalación completa y pruebas", "orden": 1]),
                dj(["id": id * 10 + 5, "kind": "EXCLUSION", "titulo": "Obra civil mayor", "orden": 1]),
            ],
            "requirements": [dj(["id": id * 10 + 6, "titulo": "Planos aprobados", "status": "CUMPLIDO"])],
            "members": miembros,
            "documents": [dj(["id": id * 10 + 7, "nombre": "Alcance y planos.pdf"])],
            "activities": actividades,
        ])
    }

    /// Los proyectos de la ficha de cada cliente: salen de la MISMA lista que «Proyectos» (mismo título, cliente
    /// y estado), no de otra: antes la ficha decía «Terminado» de un proyecto con tres actividades corriendo.
    func fxOperationalProjects() -> [DemoJSON] {
        fxProyectos().enumerated().map { entry -> DemoJSON in
            let fila = entry.element
            let resumen = (fila["resumen"] as? DemoJSON) ?? [:]
            let terminado = (resumen["salud"] as? String) == "TERMINADO"
            return dj([
                "id": fila["id"] ?? 0,
                "title": fila["title"] ?? "Proyecto",
                "status": terminado ? "COMPLETED" : "ACTIVE",
                "startDate": DemoClock.day(epoch.addingTimeInterval(-TimeInterval(30 + entry.offset * 20) * 86400)),
                "client": fila["client"] ?? dj(["id": 0, "name": "Cliente"]),
            ])
        }
    }

    // MARK: Almacén

    func stockLevelJSON(_ s: DemoStockSeed) -> DemoJSON {
        let warehouse = DemoData.warehouses.first { $0.id == s.warehouseId } ?? DemoData.warehouses[0]
        return dj([
            "id": s.id,
            // Con lo que se haya movido con el escáner en esta sesión.
            "quantity": cantidadDemo(s),
            "reservedQty": s.reserved,
            "reorderPoint": minimoDemo(s),
            "product": dj(["id": 300 + s.id, "name": s.name, "sku": s.sku]),
            "warehouse": dj(["id": warehouse.id, "code": warehouse.code, "name": warehouse.name]),
        ])
    }

    func fxStockLevels() -> [DemoJSON] {
        DemoData.stock.map { stockLevelJSON($0) }
    }

    func fxLowStock() -> [DemoJSON] {
        // Con lo movido por el escáner, como `quantity` de `stockLevelJSON` (si no, una
        // salida que deja el producto bajo mínimo no aparecía en «Bajo mínimo»).
        DemoData.stock.filter { minimoDemo($0) > 0 && cantidadDemo($0) <= minimoDemo($0) }.map { stockLevelJSON($0) }
    }

    // MARK: Vehículos

    func fxVehicles() -> DemoJSON {
        // Cada unidad, un solo estado: mi solicitud pendiente es de la Hilux (hoy en uso por otra
        // persona, así que no sale entre las libres); la NP300 y el Aveo siguen libres sin solicitud.
        var solicitudes: [DemoJSON] = [
            dj([
                "id": 88,
                "nombreVehiculo": "Toyota Hilux",
                "placasVehiculo": "DEM-321-D",
                "estatusAprobacion": "Pendiente",
                "espera": DemoData.person(107).nombre,
                "entregaEstatus": "",
                "fechaInicioSolicitada": iso(4260),
                "fechaFinSolicitada": iso(4560),
            ]),
        ]
        solicitudes.append(contentsOf: vehicleRequests)
        let disponibles: [DemoJSON] = [
            dj(["id": 12, "nombre": "Nissan NP300", "placas": "DEM-456-B", "estatus": "Disponible", "activo": true,
                "disponible": true, "odometroUltimo": 63120, "combustibleUltimoPct": 50, "tieneRastreador": true]),
            dj(["id": 13, "nombre": "Chevrolet Aveo", "placas": "DEM-789-C", "estatus": "Disponible", "activo": true,
                "disponible": true, "odometroUltimo": 41870, "combustibleUltimoPct": 75, "tieneRastreador": false]),
            dj(["id": 14, "nombre": "Toyota Hilux", "placas": "DEM-321-D", "estatus": "En uso", "activo": true,
                "disponible": false, "conductor": dj(["id": 102, "nombre": DemoData.person(102).nombre]),
                "odometroUltimo": 88240, "combustibleUltimoPct": 25, "tieneRastreador": true]),
        ]
        // Las unidades dadas de alta en esta sesión ya salen entre las libres.
        let conNuevas: [DemoJSON] = disponibles + porRolUnidadesNuevas()
        var json = dj(["solicitudes": solicitudes, "flotilla": fxFlotillaPedible(), "disponibles": conNuevas])
        // El demo de dirección no trae vehículo: así se ve la flotilla como la ve el CEO.
        if vehicleAssigned && !DemoMode.inicioDireccion {
            json["activa"] = dj([
                "id": 61,
                "origen": "solicitud",
                "vehiculo": dj(["id": 11, "nombre": "Ford Ranger", "placas": "DEM-123-A"]),
                // La actividad que el técnico trae en curso (AN-0156 en `DemoData`): la camioneta va a donde él trabaja.
                "actividad": dj([
                    "id": 5156,
                    "folio": "AN-0156",
                    "titulo": "Cableado de nodos, planta baja",
                    "proyecto": "Clínica Santa Elena",
                ]),
                "inicio": iso(-45),
                "fin": iso(300),
                "odometroInicio": 48210,
                "combustibleInicioPct": 75,
                "requiereSalida": false,
                "requiereDevolucion": true,
            ])
        }
        return json
    }

    /// La ficha que usa «Cargar gasolina». Con la lectura de abajo salen las cifras del mockup:
    /// 450 km desde el tanque anterior, 8.6 km por litro, y 21 km en el regreso (salió 08:56 con 48,210; tablero 48,231).
    func fxFichaVehiculo() -> DemoJSON {
        dj([
            "vehiculo": dj(["id": 11, "nombre": "Ford Ranger", "placas": "DEM-123-A"]),
            "programa": [dj(["id": 1, "concepto": "Aceite y filtro"]), dj(["id": 2, "concepto": "Frenos"])],
            "documentos": fxPapelesDeVehiculo(),
            "odometro": dj(["km": 48210, "fecha": iso(-45)]),
            "rendimiento": dj(["usado": 8.6]),
            "cargas": [
                dj(["id": 1, "fecha": iso(-5 * 1440), "odometro": 47781, "litros": 50, "importe": 1225.5, "tanqueLleno": true]),
            ],
            "viajes": [
                dj(["id": 1, "fecha": iso(-2 * 1440), "destino": dj(["tipo": "PROYECTO", "nombre": "Cámaras de Bodega Norte"]), "km": 156, "importe": 1035.84, "sinFoto": false]),
                dj(["id": 2, "fecha": iso(-4 * 1440), "destino": dj(["tipo": "OFICINA", "nombre": "Oficina"]), "km": 38, "importe": 252.32, "sinFoto": true]),
            ],
            "servicios": [
                dj(["id": 1, "fecha": iso(-20 * 1440), "concepto": "Cambio de aceite", "costo": 1800, "proveedor": "Taller Norte"]),
            ],
            "proximoServicio": dj(["faltanKm": 7540, "estado": "OK"]),
            // Reestructura 7.5: el versus de gasolina en dinero (solo a quien ve costos).
            "gasolina": dj(["tanques": 3, "km": 1290, "litrosReales": 150, "litrosEsperados": 108.4,
                            "gastoReal": 3675, "gastoEsperado": 2654, "diferencia": 1021]),
            "costos": dj([
                "porKm": 6.64,
                "desglose": [
                    dj(["clave": "gasolina", "nombre": "Gasolina", "importe": 2.85]),
                    dj(["clave": "depreciacion", "nombre": "Depreciación", "importe": 2.2]),
                    dj(["clave": "mantenimiento", "nombre": "Mantenimiento", "importe": 1.59]),
                ],
                "mantenimiento": dj(["apartado": 4200, "gastado": 1800]),
            ]),
            "acceso": dj(["veCostos": true]),
        ])
    }

    private func fxPapelesDeVehiculo() -> [DemoJSON] {
        [
            dj(["id": 1, "tipo": "POLIZA", "nombre": "Póliza de seguro", "url": "/uploads/demo/poliza.pdf",
                "venceEl": String(iso(12 * 1440).prefix(10)), "estado": "PRONTO"]),
            dj(["id": 2, "tipo": "TARJETA", "nombre": "Tarjeta de circulación", "url": "/uploads/demo/tarjeta.pdf",
                "venceEl": String(iso(400 * 1440).prefix(10)), "estado": "VIGENTE"]),
        ]
    }

    /// La ficha después de registrar un servicio, subir un papel o corregir su vencimiento.
    func fxMantenimiento(parts: [String], json: DemoJSON, campos: [String: String]) -> DemoJSON {
        var ficha = fxFichaVehiculo()
        var papeles = fxPapelesDeVehiculo()
        if parts.count > 3, parts[3] == "servicios" {
            let nuevo = dj(["id": 2, "fecha": campos["fecha"] ?? iso(0), "concepto": campos["concepto"] ?? "Servicio",
                            "proveedor": campos["proveedor"] ?? ""])
            ficha["servicios"] = [nuevo] + (ficha["servicios"] as? [DemoJSON] ?? [])
        } else if parts.count > 4, let i = papeles.firstIndex(where: { ($0["id"] as? Int) == Int(parts[4]) }) {
            papeles[i]["venceEl"] = json["venceEl"] ?? NSNull()
            papeles[i]["estado"] = json["venceEl"] is String ? "VIGENTE" : "SIN_FECHA"
        } else {
            papeles.append(dj(["id": 3, "tipo": campos["tipo"] ?? "OTRO", "nombre": campos["nombre"] ?? "Documento",
                               "venceEl": campos["venceEl"] ?? "", "estado": campos["venceEl"] == nil ? "SIN_FECHA" : "VIGENTE"]))
        }
        ficha["documentos"] = papeles
        return ficha
    }

    /// Vista de dirección: toda la flota, con quién trae cada uno.
    func fxFlotilla() -> DemoJSON {
        dj(["vehiculos": [
            dj(["id": 11, "nombre": "Ford Ranger", "placas": "DEM-123-A", "estatus": "En uso", "activo": true, "disponible": false,
                "conductor": dj(["id": DemoMode.meId, "nombre": DemoData.me.nombre]), "odometroUltimo": 48210, "combustibleUltimoPct": 75]),
            dj(["id": 12, "nombre": "Nissan NP300", "placas": "DEM-456-B", "estatus": "Disponible", "activo": true, "disponible": true,
                "odometroUltimo": 63120, "combustibleUltimoPct": 50]),
            dj(["id": 13, "nombre": "Chevrolet Aveo", "placas": "DEM-789-C", "estatus": "Disponible", "activo": true, "disponible": true,
                "odometroUltimo": 41870, "combustibleUltimoPct": 75]),
            dj(["id": 14, "nombre": "Toyota Hilux", "placas": "DEM-321-D", "estatus": "En uso", "activo": true, "disponible": false,
                "conductor": dj(["id": 102, "nombre": DemoData.person(102).nombre]), "odometroUltimo": 88240, "combustibleUltimoPct": 25]),
        ]])
    }

    func fxFlotillaMes() -> DemoJSON {
        dj([
            "vehiculos": [
                dj(["id": 11, "kmDelMes": 450, "porKm": 6.64, "proximoServicio": dj(["faltanKm": 7540, "estado": "OK"])]),
                // El servicio vencido es de la unidad que anda en la calle (la Hilux), no de una que se ofrece como libre.
                dj(["id": 12, "kmDelMes": 0, "proximoServicio": dj(["faltanKm": 3100, "estado": "OK"])]),
                dj(["id": 13, "kmDelMes": 0, "proximoServicio": dj(["faltanKm": 5200, "estado": "OK"])]),
                dj(["id": 14, "kmDelMes": 210, "porKm": 4.1, "proximoServicio": dj(["faltanKm": -120, "estado": "VENCIDO"])]),
            ],
            "reparto": dj([
                "proyectos": dj(["km": 450, "importe": 2988.35]),
                "cotizaciones": dj(["km": 0, "importe": 0]),
                "oficina": dj(["km": 210, "importe": 861.10]),
                "sinLigar": dj(["km": 0, "importe": 0]),
                "parado": 1240,
            ]),
            "resumen": dj(["km": 660, "costoMes": 5089.45, "porKm": 5.83, "aIndirectos": 2101.10]),
            "avisos": [
                dj(["tono": "warning", "titulo": "Toyota Hilux: 1 salida sin foto del tablero", "texto": "Sin esa foto no hay kilómetros."]),
            ],
            "acceso": dj(["veCostos": true]),
        ])
    }

    func fxTicketLeido() -> DemoJSON {
        dj(["litros": 52.3, "precioLitro": 24.5, "importe": 1281.35, "fecha": iso(0), "legible": true, "revisar": false])
    }

    func fxTableroLeido() -> DemoJSON {
        dj(["odometroKm": 48231, "combustible": "3/4", "legible": true])
    }

    // MARK: Clientes

    var allClients: [DemoClient] { DemoData.clients + extraClients }

    /// Datos fiscales de cada cliente del demo: dirección, código postal, régimen del SAT y teléfono.
    static let fiscalesDelDemo: [Int: (direccion: String, cp: String, regimen: String, telefono: String)] = [
        3101: ("Blvd. Atlixcáyotl 2301, Reserva Territorial, Puebla, Pue.", "72197", "601", "222 303 4100"),
        3102: ("Calle 2 Sur 502, Centro, San Pedro Cholula, Pue.", "72760", "601", "222 247 5200"),
        3103: ("Av. Juárez 1415, La Paz, Puebla, Pue.", "72160", "603", "222 232 6300"),
        3104: ("Prol. Reforma 87, Parque Industrial, Tehuacán, Pue.", "75700", "601", "238 382 7400"),
        3105: ("Autopista México-Puebla km 118, Huejotzingo, Pue.", "74160", "601", "227 276 8500"),
        3106: ("Av. 11 Poniente 3305, Gabriel Pastor, Puebla, Pue.", "72420", "601", "222 240 9600"),
    ]

    /// Encargado de los clientes que en `DemoData` no traen uno: ninguna ficha dice «Sin encargado».
    static let encargadosAsignados: [Int: Int] = [3105: 103]

    func clientJSON(_ c: DemoClient) -> DemoJSON {
        var sectors: [DemoJSON] = []
        for (index, sector) in c.sectors.enumerated() {
            sectors.append(dj([
                "id": c.id * 10 + index,
                "salesClientId": c.id,
                "sector": sector,
                "companyId": 1,
                "createdAt": iso(-40 * 1440),
            ]))
        }
        let slug = String(c.name.lowercased().filter { $0.isLetter })
        // Ficha completa: dirección fiscal con calle y código postal, régimen y teléfono propios (antes todos
        // decían solo la ciudad, «72000» y el teléfono de Valeria).
        let fiscal = DemoStore.fiscalesDelDemo[c.id]
        let phone = fiscal?.telefono ?? "222 555 0\(100 + c.id % 100)"
        var json = dj([
            "id": c.id,
            "name": c.name,
            "legalName": c.legalName,
            "taxId": c.taxId,
            "fiscalAddress": fiscal?.direccion ?? c.city,
            "fiscalZipCode": fiscal?.cp ?? "72000",
            "fiscalRegime": fiscal?.regimen ?? "601",
            "billingEmail": "facturacion@\(slug).example",
            "billingPhone": phone,
            "status": "Activo",
            "serviceClientId": c.serviceId,
            "companyId": 1,
            "createdAt": iso(-40 * 1440),
            "updatedAt": iso(-2 * 1440),
            "sectors": sectors,
            "serviceClient": dj(["id": c.serviceId, "name": c.name, "isActive": true]),
        ])
        if let ownerId = c.ownerId ?? DemoStore.encargadosAsignados[c.id] {
            let owner = DemoData.person(ownerId)
            json["ownerId"] = ownerId
            json["owner"] = dj(["id": owner.id, "nombre": owner.nombre, "email": owner.email])
        }
        return json
    }

    func fxClients(sector: String?) -> [DemoJSON] {
        let wanted = (sector ?? "").uppercased()
        return allClients
            .filter { wanted.isEmpty || $0.sectors.contains(wanted) }
            .map { clientJSON($0) }
    }

    func fxClient(_ id: Int) -> DemoJSON {
        guard let client = allClients.first(where: { $0.id == id }) else { return [:] }
        return clientJSON(client)
    }

    func fxClientPermissions() -> DemoJSON {
        dj(["puedeAgregar": true, "puedeEditar": true, "puedeDesactivar": false, "puedeEliminar": false])
    }

    // MARK: Perfil y sesión

    static let defaultProfileFields: [String: String] = [
        "telefono": "222 555 0101",
        "fechaNacimiento": "1988-04-12",
        "direccion": "Av. Reforma 123",
        "colonia": "Centro",
        "ciudad": "Puebla",
        "estado": "Puebla",
        "codigoPostal": "72000",
        "pais": "México",
        "curp": "XEXX010101HNEXXXA4",
        "rfc": "XAXX010101000",
        "ineNumero": "",
        "nss": "",
        "contactoEmergenciaNombre": "Andrea Montes",
        "contactoEmergenciaTelefono": "222 555 0199",
    ]

    func fxProfileMe() -> DemoJSON {
        dj([
            "id": DemoMode.meId,
            "nombre": DemoData.me.nombre,
            "email": DemoData.me.email,
            "employeeNumber": "E-0001",
            "role": dj(["nombre": DemoData.me.puesto]),
            "department": dj(["nombre": DemoData.me.departamento]),
            "perfil": profileFields,
        ])
    }

    func fxIdentity() -> DemoJSON {
        dj([
            "status": "linked",
            "user": dj(["employeeNumber": "E-0001", "companyEmployeeNumber": "AUR-0001"]),
            // El mismo nombre completo que la cabecera del perfil: el nombre del control de acceso no se contradice.
            "acsPerson": dj(["personId": "A-0001", "personName": DemoData.me.nombre]),
        ])
    }

    func fxAuthProfile() -> DemoJSON {
        let rol = DemoMode.rol
        return dj([
            "id": DemoMode.meId,
            "nombre": DemoData.me.nombre,
            "email": DemoData.me.email,
            "role": rol?.puesto ?? DemoData.me.puesto,
            "roleKey": rol?.roleKey ?? "ceo",
            "orgRoleKey": rol?.roleKey ?? "ceo",
            "department": DemoData.me.departamento,
            "permissions": rol?.permisos ?? DemoData.permissions,
            "isSuperAdmin": rol == nil,
        ])
    }

    func fxNavigation() -> DemoJSON {
        // La sesión copia de aquí su `roleKey`: tiene que decir lo mismo que `NEXARA_DEMO_ROL`.
        let clave = DemoMode.rol?.roleKey ?? "ceo"
        return dj([
            "roleKey": clave,
            "orgRoleKey": clave,
            "panels": ["erp"],
            "moduleKeys": DemoData.navModules,
            "webModuleIds": [String](),
            // Valores de fábrica de la empresa (`apps/api/src/parametros/catalogo.ts`).
            "parametros": dj([
                "jornada.entrada": "10:00",
                "jornada.salida": "18:00",
                "jornada.gracia_min": 15,
                "asistencia.radio_sitio_m": 300,
                "actividades.radio_geocerca_m": 500,
                "evidencias.foto_max_px": 1280,
                "evidencias.foto_calidad": 0.6,
                "evidencias.lote_max": 100,
            ]),
        ])
    }

    func fxCompanyMine() -> [DemoJSON] {
        [dj(["id": 1, "name": "Constructora Aurora (demo)", "isPrimary": true])]
    }

    func fxCelebraciones(now: Date) -> DemoJSON {
        dj([
            "fecha": DemoClock.day(now),
            "celebraciones": [
                dj(["userId": 106, "nombre": DemoData.person(106).nombre, "tipo": "cumpleanos", "soyYo": false]),
                dj(["userId": 105, "nombre": DemoData.person(105).nombre, "tipo": "aniversario", "anios": 3, "soyYo": false]),
            ],
        ])
    }
}
