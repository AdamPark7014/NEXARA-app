import Foundation

// Asistencias, hora de comida y GPS de jornada de la demostración.

extension DemoStore {
    static let deviceInfo = "Móvil · iPhone · NEXARA App"

    /// Hace cuántos minutos (respecto a la entrada al demo, hoy 09:41) entró hoy la persona de la demo: a las 08:52,
    /// con la jornada ya abierta. Así Inicio y Asistencia no dicen «Sin entrada registrada» teniendo una actividad en
    /// curso, y lo que cuenta el reloj («49 min») cuadra con las 09:41 del demo. Los compañeros entraron entre las
    /// 08:45 y las 09:30 (ver `clockInAgo`): nadie antes ni después.
    static let miEntradaHaceMin = 49

    /// Demo sin entrada registrada (`NEXARA_DEMO_SIN_ENTRADA=1`): para capturar o probar el flujo «Registrar
    /// entrada» desde cero. Los dos festivos (`NEXARA_DEMO_FESTIVO=labora|descansa`) también arrancan así: en el que se labora la
    /// tarjeta ofrece «Registrar entrada» y en el que se descansa nadie trabaja.
    static var demoSinEntrada: Bool {
        ProcessInfo.processInfo.environment["NEXARA_DEMO_SIN_ENTRADA"] == "1" || DemoMode.festivoHoy != nil
    }

    /// Su entrada de hoy al abrir (o reiniciar) la demo; `nil` si la demo pide arrancar sin entrada. Es 08:52: hace
    /// `miEntradaHaceMin` minutos del instante de referencia, sin piso de madrugada (el demo ya no cuelga de la hora
    /// real del teléfono).
    func entradaInicial() -> Date? {
        DemoStore.demoSinEntrada ? nil : at(-DemoStore.miEntradaHaceMin)
    }

    /// La foto de su entrada: la que sacó al checar o, si la jornada ya venía abierta, la de muestra.
    var fotoEntradaPropia: String {
        myEntryPhoto.isEmpty ? DemoImages.dataURL(.entry) : myEntryPhoto
    }

    // MARK: Checadas

    /// Una checada tal como la manda `GET attendance/history` / `attendance/hierarchy/range`.
    /// `id`: la fila en el API (`attendances[].id`); las correcciones del equipo (`attendance/:id/correccion`) lo piden.
    func punchJSON(type: String, time: Date, photo: String, index: Int, id: Int? = nil) -> DemoJSON {
        let coords = DemoImages.coords
        let lat = coords.latitude + Double(index % 7) * 0.0006
        let lng = coords.longitude - Double(index % 5) * 0.0005
        var json = dj([
            "type": type,
            "timestamp": DemoClock.iso(time),
            "deviceInfo": DemoStore.deviceInfo,
        ])
        if let id {
            json["id"] = id
            if type == "entrada", let ok = uniformes[id] { json["uniformeOk"] = ok }
        }
        if !photo.isEmpty { json["photoUrl"] = photo }
        if type == "entrada" {
            json["entryLatitude"] = lat
            json["entryLongitude"] = lng
        } else {
            json["exitLatitude"] = lat
            json["exitLongitude"] = lng
        }
        return json
    }

    /// Entrada y salida de un día que ya pasó (lunes a viernes, con alguna falta suelta).
    /// Jornada normal de NEXARA: entrada 10:00 y salida 18:00 (hay quien llega antes o se va después).
    func historicPunches(day: String, personId: Int) -> (entry: Date, exit: Date)? {
        guard let start = DemoClock.startOfDay(day) else { return nil }
        let weekday = NxFormat.calendar.component(.weekday, from: start)
        if weekday == 1 || weekday == 7 { return nil }
        let dayNumber = Int(start.timeIntervalSince1970 / 86400)
        if (dayNumber + personId) % 11 == 0 { return nil }
        let entryMinutes = 9 * 60 + 45 + (personId * 3 + dayNumber) % 25
        let exitMinutes = 18 * 60 + (personId * 5 + dayNumber) % 35
        return (
            start.addingTimeInterval(TimeInterval(entryMinutes) * 60),
            start.addingTimeInterval(TimeInterval(exitMinutes) * 60)
        )
    }

    // MARK: Mi jornada

    func fxAttendanceCurrent(now: Date) -> DemoJSON {
        guard let entry = myEntry else { return [:] }
        var closedMinutes = 0
        if let closed = myExit { closedMinutes = DemoClock.minutes(from: entry, to: closed) }
        var json = dj([
            "id": 1,
            "userId": DemoMode.meId,
            "date": DemoClock.day(entry),
            "checkIn": DemoClock.iso(entry),
            "isOpen": myExit == nil,
            "lastEntryAt": DemoClock.iso(entry),
            "totalMinutes": closedMinutes,
        ])
        if let exit = myExit { json["checkOut"] = DemoClock.iso(exit) }
        return json
    }

    /// `GET attendance/day`: la fila del día o `{}` si nadie checó.
    func fxAttendanceDay(date: String, now: Date) -> DemoJSON {
        if date == DemoClock.day(now), let entry = myEntry {
            var closedMinutes = 0
            if let closed = myExit { closedMinutes = DemoClock.minutes(from: entry, to: closed) }
            var json = dj([
                "id": 1,
                "date": date,
                "checkIn": DemoClock.iso(entry),
                "isOpen": myExit == nil,
                "totalMinutes": closedMinutes,
            ])
            if let exit = myExit { json["checkOut"] = DemoClock.iso(exit) }
            return json
        }
        // Hoy sin checar (o un día que no llega) no tiene jornada: antes caía en la
        // del historial y salía «Sin entrada registrada» con 8 h trabajadas.
        if date >= DemoClock.day(now) { return [:] }
        if let pair = historicPunches(day: date, personId: DemoMode.meId) {
            return dj([
                "id": 2,
                "date": date,
                "checkIn": DemoClock.iso(pair.entry),
                "checkOut": DemoClock.iso(pair.exit),
                "isOpen": false,
                "totalMinutes": DemoClock.minutes(from: pair.entry, to: pair.exit),
            ])
        }
        return [:]
    }

    func fxAttendanceHistory(date: String, now: Date) -> [DemoJSON] {
        if date == DemoClock.day(now) {
            var punches: [DemoJSON] = []
            if let entry = myEntry {
                punches.append(punchJSON(type: "entrada", time: entry, photo: fotoEntradaPropia, index: 1))
            }
            if let exit = myExit {
                punches.append(punchJSON(type: "salida", time: exit, photo: myExitPhoto, index: 2))
            }
            return punches
        }
        guard date < DemoClock.day(now),
              let pair = historicPunches(day: date, personId: DemoMode.meId) else { return [] }
        return [
            punchJSON(type: "entrada", time: pair.entry, photo: "", index: 1),
            punchJSON(type: "salida", time: pair.exit, photo: "", index: 2),
        ]
    }

    // MARK: Equipo del día

    func fxHierarchyRange(from: String, to: String, now: Date) -> DemoJSON {
        let today = DemoClock.day(now)
        var users: [DemoJSON] = []
        var totalAll = 0
        for p in DemoData.people {
            var punches: [DemoJSON] = []
            var days: [DemoJSON] = []
            var minutes = 0
            if from == today {
                if let entry = clockIn(for: p.id) {
                    let entryPhoto = p.id == DemoMode.meId ? fotoEntradaPropia : DemoImages.dataURL(.selfie)
                    punches.append(punchJSON(type: "entrada", time: entry, photo: entryPhoto, index: p.id, id: 91_000 + p.id * 2))
                    let exit = clockOut(for: p.id)
                    if let exit {
                        let exitPhoto = p.id == DemoMode.meId ? myExitPhoto : ""
                        punches.append(punchJSON(type: "salida", time: exit, photo: exitPhoto, index: p.id + 3, id: 91_001 + p.id * 2))
                    }
                    minutes = DemoClock.minutes(from: entry, to: exit ?? now)
                    days = [dj(["date": today, "totalMinutes": minutes, "isOpen": exit == nil])]
                }
            } else if from < today, let pair = historicPunches(day: from, personId: p.id) {
                punches.append(punchJSON(type: "entrada", time: pair.entry, photo: "", index: p.id, id: 91_000 + p.id * 2))
                punches.append(punchJSON(type: "salida", time: pair.exit, photo: "", index: p.id + 3, id: 91_001 + p.id * 2))
                minutes = DemoClock.minutes(from: pair.entry, to: pair.exit)
                days = [dj(["date": from, "totalMinutes": minutes, "isOpen": false])]
            }
            totalAll += minutes
            users.append(dj([
                "userId": p.id,
                "userName": p.nombre,
                "email": p.email,
                "department": p.departamento,
                "roleName": p.puesto,
                "totalMinutes": minutes,
                "days": days,
                "attendances": punches,
                "justificaciones": [DemoJSON](),
            ]))
        }
        return dj([
            "rangeStart": from,
            "rangeEnd": to,
            "totalUsers": users.count,
            "totalMinutesAll": totalAll,
            "avgMinutesPerUser": users.isEmpty ? 0 : totalAll / users.count,
            "users": users,
        ])
    }

    /// `GET attendance/range` (sin jerarquía): solo se usa para las faltas justificadas propias.
    func fxAttendanceRange(from: String, to: String) -> DemoJSON {
        dj([
            "rangeStart": from,
            "rangeEnd": to,
            "totalUsers": 1,
            "totalMinutesAll": 0,
            "users": [DemoJSON](),
            "justificaciones": [DemoJSON](),
        ])
    }

    /// `GET attendance/hybrid`: mi checador de la app y mis pases en puerta.
    func fxAttendanceHybrid(now: Date) -> DemoJSON {
        var erp = dj(["checkIn": "", "checkOut": ""])
        var acs = dj(["firstAt": "", "passes": 0, "firstDoor": ""])
        if let entry = myEntry {
            erp["checkIn"] = DemoClock.iso(entry)
            if let exit = myExit { erp["checkOut"] = DemoClock.iso(exit) }
            // El primer pase en puerta es del minuto siguiente a la entrada: nunca antes de ella.
            acs["firstAt"] = DemoClock.iso(entry.addingTimeInterval(60))
            acs["passes"] = myExit == nil ? 2 : 3
            acs["firstDoor"] = "Acceso principal"
        }
        return dj(["items": [dj(["erp": erp, "acs": acs])]])
    }

    // MARK: Hora de comida

    func lunchRecordJSON(
        id: Int,
        userId: Int,
        out: Date,
        back: Date?,
        outPhoto: String,
        backPhoto: String,
        late: Bool,
        revision: String?,
        reason: String?
    ) -> DemoJSON {
        var json = dj([
            "id": id,
            "userId": userId,
            "status": back == nil ? "EN_COMIDA" : "COMPLETADA",
            "checkinTime": DemoClock.iso(out),
            "isCheckinLate": false,
            "isCheckoutLate": late,
        ])
        if !outPhoto.isEmpty { json["checkinPhotoUrl"] = outPhoto }
        if let back {
            json["checkoutTime"] = DemoClock.iso(back)
            json["minutos"] = DemoClock.minutes(from: out, to: back)
            if !backPhoto.isEmpty { json["checkoutPhotoUrl"] = backPhoto }
        }
        if let reason { json["checkoutJustificacion"] = reason }
        if let revision { json["revisionEstado"] = revision }
        return json
    }

    /// Una hora de HOY en México (zona de la empresa) como instante: la ventana de comida llega así de la API.
    private func horaDeHoy(_ hora: Int, _ minuto: Int = 0) -> Date {
        NxFormat.calendar.date(bySettingHour: hora, minute: minuto, second: 0, of: epoch) ?? epoch
    }

    /// La comida de oficina es de 15:00 a 16:00 (regreso hasta las 16:05). A las 09:41 todavía no es la hora: la
    /// pantalla dice «Fuera de horario» y pide el motivo, en vez de «Es tu horario» con la ventana de la tarde.
    func fxLunchMyDay(now: Date) -> DemoJSON {
        var next = "salida"
        if lunchOut != nil { next = lunchIn == nil ? "regreso" : "listo" }
        let inicio = horaDeHoy(15)
        let fin = horaDeHoy(16)
        let limite = horaDeHoy(16, 5)
        var json = dj([
            "debeRegistrar": true,
            "ahora": DemoClock.iso(now),
            "ventana": dj([
                "inicio": DemoClock.iso(inicio),
                "fin": DemoClock.iso(fin),
                "regresoLimite": DemoClock.iso(limite),
                "texto": "15:00 a 16:00",
            ]),
            "salidaADestiempo": now < inicio || now > fin,
            "regresoADestiempo": now > limite,
            "siguiente": next,
        ])
        if let out = lunchOut {
            json["registro"] = lunchRecordJSON(
                id: 88001, userId: DemoMode.meId, out: out, back: lunchIn,
                outPhoto: lunchOutPhoto, backPhoto: lunchInPhoto, late: false, revision: nil, reason: nil
            )
        }
        return json
    }

    /// Estado de revisión de la comida a destiempo de Javier (la única pendiente del guion).
    func javierLunchReview() -> String {
        lunchReviews[88104] ?? "PENDIENTE"
    }

    /// La comida de cada quien en un día. HOY, a las 09:41, nadie ha salido a comer (la ventana es de 15:00 a 16:00):
    /// solo aparece la mía si la registré en esta sesión. Los días que ya pasaron traen las comidas de quienes
    /// tuvieron jornada, con la de Javier a destiempo esperando revisión: se ve con el selector de día.
    func fxLunchTeam(date: String, now: Date) -> DemoJSON {
        var rows: [DemoJSON] = []
        var registered = 0
        var eating = 0
        var late = 0
        var pending = 0
        let isToday = date == DemoClock.day(now)
        let isPast = date < DemoClock.day(now)
        let cero = DemoClock.startOfDay(date)
        /// Un instante de ese día a las `h`:`m` (México).
        func hora(_ h: Int, _ m: Int) -> Date {
            (cero ?? epoch).addingTimeInterval(TimeInterval(h * 60 + m) * 60)
        }
        for p in DemoData.people {
            var row = dj([
                "userId": p.id,
                "nombre": p.nombre,
                "puesto": p.puesto,
                "puedoRevisar": p.id != DemoMode.meId,
            ])
            var record: DemoJSON?
            if isToday {
                if p.id == DemoMode.meId, let out = lunchOut {
                    record = lunchRecordJSON(
                        id: 88001, userId: p.id, out: out, back: lunchIn,
                        outPhoto: lunchOutPhoto, backPhoto: lunchInPhoto, late: false, revision: nil, reason: nil
                    )
                }
            } else if isPast, cero != nil, p.id != DemoMode.meId,
                      historicPunches(day: date, personId: p.id) != nil {
                switch p.id {
                case 101:
                    record = lunchRecordJSON(
                        id: 88101, userId: p.id, out: hora(15, 0), back: hora(15, 50),
                        outPhoto: DemoImages.dataURL(.selfie), backPhoto: DemoImages.dataURL(.selfie),
                        late: false, revision: nil, reason: nil
                    )
                case 102:
                    record = lunchRecordJSON(
                        id: 88102, userId: p.id, out: hora(15, 5), back: hora(16, 0),
                        outPhoto: DemoImages.dataURL(.selfie), backPhoto: DemoImages.dataURL(.selfie),
                        late: false, revision: nil, reason: nil
                    )
                case 104:
                    record = lunchRecordJSON(
                        id: 88104, userId: p.id, out: hora(14, 10), back: hora(15, 45),
                        outPhoto: "", backPhoto: "", late: true, revision: javierLunchReview(),
                        reason: "Esperé al proveedor con el material del rack."
                    )
                default:
                    record = nil
                }
            }
            if let record {
                row["registro"] = record
                registered += 1
                if record["checkoutTime"] == nil { eating += 1 }
                if (record["isCheckoutLate"] as? Bool) == true { late += 1 }
                if (record["revisionEstado"] as? String) == "PENDIENTE" { pending += 1 }
            }
            rows.append(row)
        }
        return dj([
            "fecha": "\(date)T00:00:00.000Z",
            "alcance": "todo",
            "filas": rows,
            "resumen": dj([
                "total": rows.count,
                "registraron": registered,
                "enComida": eating,
                "aDestiempo": late,
                "pendientes": pending,
            ]),
        ])
    }

    // MARK: GPS de jornada

    func fxGpsMe() -> DemoJSON {
        dj(["consent": gpsConsent, "location": NSNull()])
    }

    /// Quién comparte su ubicación ahora: la gente de campo con la jornada abierta (entró y no ha salido), con su
    /// última lectura de hace pocos minutos (nunca antes de su entrada, que fue hace 36 min o más).
    func fxGpsTeam(now: Date) -> [DemoJSON] {
        let coords = DemoImages.coords
        var rows: [DemoJSON] = []
        let enCampo = [101, 102, 104, 105, 108].filter { clockIn(for: $0) != nil && clockOut(for: $0) == nil }
        for (index, id) in enCampo.enumerated() {
            let p = DemoData.person(id)
            rows.append(dj([
                "id": 500 + index,
                "usuarioId": id,
                "usuario": dj([
                    "id": id,
                    "nombre": p.nombre,
                    "role": dj(["nombre": p.puesto]),
                    "department": dj(["nombre": p.departamento]),
                ]),
                "latitud": coords.latitude + Double(index) * 0.004 - 0.006,
                "longitud": coords.longitude - Double(index) * 0.003 + 0.004,
                "velocidadKmh": id == 104 ? 28.0 : 0.0,
                "estaActivo": true,
                "ultimaActualizacion": DemoClock.iso(now.addingTimeInterval(-TimeInterval(60 + index * 90))),
            ]))
        }
        return rows
    }

    /// El recorrido de hoy de una persona del mapa: sale de la oficina y termina donde el mapa la pinta.
    func fxGpsRecorridoDe(_ persona: Int, now: Date) -> [DemoJSON] {
        guard let fila = fxGpsTeam(now: now).first(where: { ($0["usuarioId"] as? Int) == persona }),
              let lat = fila["latitud"] as? Double, let lng = fila["longitud"] as? Double else { return [] }
        let salida = (lat: DemoImages.coords.latitude - 0.011, lng: DemoImages.coords.longitude + 0.012)
        // Fracción del camino y un desvío para que la línea siga calles y no sea recta.
        let pasos: [(f: Double, desvio: Double)] = [(0, 0), (0.18, 0.0012), (0.36, -0.0009), (0.55, 0.0014), (0.78, -0.0006), (1, 0)]
        return pasos.enumerated().map { indice, paso in
            dj([
                "id": 900 + indice,
                "latitud": salida.lat + (lat - salida.lat) * paso.f + paso.desvio,
                "longitud": salida.lng + (lng - salida.lng) * paso.f + paso.desvio,
                "velocidadKmh": 0.0,
                "ultimaActualizacion": DemoClock.iso(now.addingTimeInterval(-TimeInterval((pasos.count - 1 - indice) * 9 * 60 + 60))),
            ])
        }
    }

    /// Recorrido de hoy: solo existe si ya registraste entrada. Sale de la oficina (la entrada), llega a la obra y
    /// de ahí un punto cada 30 min con la app abierta, como en `ShiftGpsTracker`; nunca antes de la entrada ni
    /// después de «ahora».
    func fxGpsTrajectory(date: String, now: Date) -> [DemoJSON] {
        guard date == DemoClock.day(now), let entry = myEntry else { return [] }
        let end = myExit ?? now
        let coords = DemoImages.coords
        let ruta: [(minutos: Int, lat: Double, lng: Double)] = [
            (0, 0.0000, 0.0000), (30, 0.0048, 0.0050), (45, 0.0049, 0.0052),
        ]
        var points: [DemoJSON] = []
        for (index, paso) in ruta.enumerated() {
            let when = entry.addingTimeInterval(TimeInterval(paso.minutos) * 60)
            if when > end { break }
            points.append(dj([
                "id": 700 + index,
                "latitud": coords.latitude + paso.lat,
                "longitud": coords.longitude + paso.lng,
                "velocidadKmh": index == 0 ? 24.0 : 0.0,
                "ultimaActualizacion": DemoClock.iso(when),
            ]))
        }
        return points
    }
}
