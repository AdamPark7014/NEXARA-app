import Foundation

// Pizarra, «Mis actividades», detalle, evidencias e historial de la demostración.
// Las formas de cada respuesta salen de los modelos `Decodable` de `Data/CoreModels.swift`
// y de las fixtures de capturas de tienda (`scripts/store-demo/generar-fixtures.py`).

/// Complejidad de una actividad de la demostración (`BASICA`…`CRITICA`, como la API).
struct DemoComplejidad {
    let elegida: String?
    let sugerida: String?
}

extension DemoStore {
    /// Despachos que se reparten a otra persona: no cuentan como «abiertas» de nadie en la pizarra.
    static let dispatchedIds: Set<Int> = [5154]

    /// Minutos atrás (respecto a las 09:41 del demo) a los que entró cada compañero hoy: entre las 08:45 (56 min)
    /// y las 09:05 (36 min); nadie antes de las 08:45 ni después de las 09:30, y todo el que trae una actividad en
    /// curso ya entró. La persona de la demo (id 1) entró a las 08:52: `DemoStore.miEntradaHaceMin` (Asistencia).
    /// Ricardo (106) es el único que aún no registra entrada y no tiene ninguna actividad asignada hoy: así
    /// «Sin entrada» y «Sin actividad» salen de los mismos datos en Inicio, Asistencia y la pizarra.
    static let clockInAgo: [Int: Int] = [
        101: 54, 102: 51, 103: 55, 104: 46, 105: 36, 107: 56, 108: 43, 109: 41,
    ]

    /// Quién ya salió hoy y hace cuánto: a las 09:41 nadie (la jornada empezó hace menos de una hora).
    static let clockOutAgo: [Int: Int] = [:]

    /// Como el API (`LIBRE_TRAS_TERMINAR_MS`): quien terminó hace 15 min o menos y no
    /// tiene nada abierto está «libre»; pasado ese margen queda «sin nada asignado».
    static let libreTrasTerminarMin = 15

    /// Con cuánto atraso entregó cada quien lo último de días anteriores (lo demás, a tiempo).
    static let atrasoUltimaPrevia: [Int: Int] = [106: 40]

    /// Folio de las actividades viejas del historial: van ANTES que las de hoy (AN-0142…): una
    /// actividad de hace dos días no puede traer un folio mayor que las de ahora.
    static func folioViejo(_ work: DemoOlderWork) -> String {
        "AN-0\(work.id - 5000)"
    }

    // MARK: Actividades: estado efectivo

    var allActivities: [DemoActivity] { DemoData.activities + extraActivities }

    func activity(_ id: Int) -> DemoActivity? {
        allActivities.first { $0.id == id }
    }

    func isClosed(_ a: DemoActivity) -> Bool {
        let status = effectiveStatus(a)
        return status == "Por Validar" || status == "Finalizada" || status == "Cancelada" || status == "No cumplida"
    }

    /// Estatus con lo que ya hizo el usuario en esta sesión (iniciar, subir evidencia, revisar).
    func effectiveStatus(_ a: DemoActivity) -> String {
        if let review = reviews[reviewKey(a.id, executorId(a))] {
            return review.decision == "APROBADA" ? "Finalizada" : "En Proceso"
        }
        if let state = evidence[a.id] {
            if state.status == "COMPLETED" { return "Por Validar" }
            if a.estatus == "Asignada" { return "En Proceso" }
        }
        if a.estatus == "Asignada", startedAt[a.id] != nil { return "En Proceso" }
        return a.estatus
    }

    func reviewKey(_ activityId: Int, _ userId: Int) -> String { "\(activityId)-\(userId)" }

    /// Quién ejecuta la actividad (en un despacho, no es el responsable).
    func executorId(_ a: DemoActivity) -> Int {
        a.id == 5154 ? 101 : a.ownerId
    }

    func ticketCustom(_ a: DemoActivity) -> String? {
        switch a.id {
        case 5151: return "Junta"
        case 5152: return "Trámite"
        case 5153: return "Reporte / documentación"
        case 5147: return "Trámite"
        case 5149: return "Recolección"
        default: return nil
        }
    }

    /// Sistema de la actividad: el que se eligió al crearla o, en las del demo, el que le toca por lo que es.
    func sistemaDemo(_ a: DemoActivity) -> String? {
        if let creado = sistemaCreado[a.id] { return creado }
        switch a.id {
        case 5145, 5156: return "Red y cableado"
        case 5146, 5148: return "Cámaras (CCTV)"
        default: return nil
        }
    }

    func clientName(_ a: DemoActivity) -> String? {
        DemoData.client(serviceId: a.clientServiceId)?.name
    }

    func projectTitle(_ a: DemoActivity) -> String? {
        guard let pid = a.projectId else { return nil }
        return DemoData.projects.first { $0.id == pid }?.title
    }

    // MARK: Evidencia

    /// Formulario de ejemplo según el tipo (mismos campos que `CoreEvidence.formFields`).
    func sampleSheet(_ a: DemoActivity) -> [String: String] {
        switch a.kind {
        case "servicio":
            return [
                "sucursal": clientName(a) ?? "Sucursal centro",
                "gerenteEncargado": "Encargado de mantenimiento",
                "queSeHizo": "Se revisó el equipo, se limpiaron filtros y se verificó su funcionamiento.",
                "observaciones": "Sin pendientes. Se recomienda revisión en 30 días.",
            ]
        case "proyecto", "obra":
            return [
                "lugar": clientName(a) ?? "Sitio de obra",
                "encargadoSitio": "Residente de obra",
                "queSeHizo": "Se completó el trabajo del día conforme al alcance y se dejó limpia el área.",
                "observaciones": "Se pidió material adicional para la siguiente etapa.",
            ]
        default:
            return ["queHiciste": "Se completó la tarea y se dejó registro para el seguimiento."]
        }
    }

    /// Evidencia de una actividad: la que el usuario fue subiendo o, si es del equipo, la del guion.
    func effectiveEvidence(_ a: DemoActivity) -> DemoEvidenceState? {
        var state: DemoEvidenceState
        if let live = evidence[a.id] {
            state = live
        } else if let seeded = seededEvidence(a) {
            state = seeded
        } else {
            return nil
        }
        if let review = reviews[reviewKey(a.id, executorId(a))] {
            if review.decision == "APROBADA" {
                state.reviewStatus = "APPROVED"
            } else {
                state.reviewStatus = "REJECTED"
                state.reviewNotes = review.notes
                state.rejectedSteps = review.steps
            }
        }
        return state
    }

    func seededEvidence(_ a: DemoActivity) -> DemoEvidenceState? {
        guard !a.evidencia.isEmpty else { return nil }
        let order = ["ENTRY_PHOTO", "EVIDENCE_PHOTOS", "SERVICE_SHEET_PDF", "SERVICE_SHEET_DATA", "EXIT_PHOTO", "COMPLETED"]
        let index = order.firstIndex(of: a.evidencia) ?? 0
        var state = DemoEvidenceState()
        state.status = a.evidencia
        // Los pasos caen entre el inicio y el fin de la actividad, en orden y nunca después de «ahora» (09:41).
        let span = max((a.finMin ?? (a.startMin + 60)) - a.startMin, 4)
        if index >= 1 {
            state.entryPhoto = DemoImages.dataURL(.entry)
            state.entryAt = at(a.startMin)
        }
        if index >= 2 {
            state.photos = [DemoImages.dataURL(.work1), DemoImages.dataURL(.work2), DemoImages.dataURL(.work3)]
            state.photosAt = at(a.startMin + max(1, span * 35 / 100))
        }
        if index >= 4 {
            state.sheet = sampleSheet(a)
            state.sheetAt = at(a.startMin + max(2, span * 65 / 100))
        }
        if index >= 5 {
            state.exitPhoto = DemoImages.dataURL(.exit)
            state.exitAt = at(a.finMin ?? (a.startMin + span))
            state.reviewStatus = a.estatus == "Finalizada" ? "APPROVED" : ""
        }
        return state
    }

    func progressPct(_ a: DemoActivity, state: DemoEvidenceState?) -> Double {
        guard let state else { return Double(a.avance) }
        if evidence[a.id] == nil { return Double(a.avance) }
        let steps = CoreEvidence.steps(for: a.kind)
        if state.status == "COMPLETED" { return 100 }
        let index = steps.firstIndex(of: state.status) ?? 0
        return Double(index * 100 / max(steps.count, 1))
    }

    /// Columnas de `TeamEvidenceData` (lo que subió una persona).
    func evidenceDataJSON(_ state: DemoEvidenceState) -> DemoJSON {
        var json = dj([
            "status": state.status,
            "reviewStatus": state.reviewStatus.isEmpty ? "PENDING" : state.reviewStatus,
            "evidencePhotos": state.photos,
        ])
        let coords = DemoImages.coords
        if !state.entryPhoto.isEmpty {
            json["entryPhotoUrl"] = state.entryPhoto
            json["entryLatitude"] = coords.latitude
            json["entryLongitude"] = coords.longitude
            json["entryPhotoUploadedAt"] = isoOrNull(state.entryAt)
        }
        if !state.photos.isEmpty {
            var geo: [DemoJSON] = []
            for (index, _) in state.photos.enumerated() {
                geo.append(dj([
                    "latitude": coords.latitude + Double(index) * 0.0001,
                    "longitude": coords.longitude,
                    "capturedAt": isoOrNull(state.photosAt),
                ]))
            }
            json["evidencePhotosGeo"] = geo
            json["evidencePhotosUploadedAt"] = isoOrNull(state.photosAt)
        }
        if !state.sheet.isEmpty {
            json["serviceSheetData"] = state.sheet
            json["serviceSheetCompletedAt"] = isoOrNull(state.sheetAt)
        }
        if !state.exitPhoto.isEmpty {
            json["exitPhotoUrl"] = state.exitPhoto
            json["exitLatitude"] = coords.latitude
            json["exitLongitude"] = coords.longitude
            json["exitPhotoUploadedAt"] = isoOrNull(state.exitAt)
            json["completedAt"] = isoOrNull(state.exitAt)
        }
        if !state.reviewNotes.isEmpty { json["reviewNotes"] = state.reviewNotes }
        return json
    }

    // MARK: Tablero (`me/board`)

    func openActivities(for personId: Int) -> [DemoActivity] {
        if personId == DemoMode.meId {
            return openOrder.compactMap { activity($0) }.filter { !isClosed($0) }
        }
        return allActivities.filter {
            $0.ownerId == personId
                && !DemoStore.dispatchedIds.contains($0.id)
                && ($0.estatus == "En Proceso" || $0.estatus == "Asignada")
                && !isClosed($0)
        }
    }

    /// La última actividad que terminó hoy la persona (para «Libre»).
    func lastFinished(for personId: Int) -> DemoActivity? {
        allActivities
            .filter { $0.ownerId == personId && isClosed($0) && $0.finMin != nil }
            .sorted { ($0.finMin ?? 0) > ($1.finMin ?? 0) }
            .first
    }

    func clockIn(for personId: Int) -> Date? {
        if personId == DemoMode.meId { return myEntry }
        guard let ago = DemoStore.clockInAgo[personId] else { return nil }
        return todayTime(minutesAgo: ago)
    }

    func clockOut(for personId: Int) -> Date? {
        if personId == DemoMode.meId { return myExit }
        guard let ago = DemoStore.clockOutAgo[personId] else { return nil }
        return todayTime(minutesAgo: ago)
    }

    func openActivityJSON(_ a: DemoActivity) -> DemoJSON {
        let state = effectiveEvidence(a)
        var json = dj([
            "id": a.id,
            "anNumber": a.folio,
            "titulo": a.titulo,
            "estatus": effectiveStatus(a),
            "progressPct": progressPct(a, state: state),
            "coreKind": a.kind,
            "assignmentCharge": "ejecucion",
            "indicaciones": a.indicaciones,
            "teamEmails": [DemoData.person(a.ownerId).email],
            "reparte": false,
            "fechaInicio": isoPlan(a.startMin),
        ])
        if let state { json["evidenceStatus"] = state.status }
        json.merge(sesionJSON(a)) { _, sesion in sesion }
        // Reestructura 6.2 y 6.3: clase, vertiente y dónde vive (`quien-hace-que.ts`).
        let administrativa = ["comercial", "tarea", "administrativa"].contains(a.kind)
        json["clase"] = administrativa ? "ADMINISTRATIVA" : "CAMPO"
        if let pid = a.projectId, let p = DemoData.projects.first(where: { $0.id == pid }) {
            json["vertiente"] = "PROYECTO"
            json["lugar"] = "Proyecto \(p.title)"
        } else if a.kind == "servicio" {
            json["vertiente"] = "SERVICIO"
            json["lugar"] = "Servicio de \(DemoData.client(serviceId: a.clientServiceId)?.name ?? "cliente")"
        } else {
            json["vertiente"] = "OPERATIVO"
            json["lugar"] = "Operativo"
        }
        return json
    }

    /// Por qué va tarde (`currentLateReason` del API): no la ha iniciado y ya pasó su
    /// hora, pasó su límite o pasó su tiempo planeado.
    func motivoAtraso(_ a: DemoActivity, now: Date) -> String {
        let ahora = elapsedMinutes(now: now)
        if !arrancada(a) && a.startMin < ahora { return "inicio" }
        if topeMin(a) < ahora { return "tope" }
        return "plan"
    }

    /// `lastFinished` de quien no tiene nada abierto: lo último que terminó, de cualquier
    /// día. Si hoy no terminó nada, lo más reciente de su historial (el mismo
    /// `fechaFinalizacion` que enseña `fxBoardHistory`).
    func ultimaTerminadaJSON(for personId: Int) -> (json: DemoJSON, at: Date)? {
        if let finished = lastFinished(for: personId), let fin = finished.finMin {
            return (dj([
                "id": finished.id,
                "anNumber": finished.folio,
                "titulo": finished.titulo,
                "finishedAt": iso(fin),
                "lateMinutes": max(0, fin - topeMin(finished)),
            ]), at(fin))
        }
        guard let work = DemoData.olderWork.first else { return nil }
        // En jornada (10:00–18:00): según a qué hora se abra el demo, «hace 2 días» caía a las 01:01.
        let done = -(work.daysAgo * 1440) + 200
        return (dj([
            "id": work.id,
            "anNumber": DemoStore.folioViejo(work),
            "titulo": work.titulo,
            "finishedAt": isoEnJornada(done),
            "lateMinutes": DemoStore.atrasoUltimaPrevia[personId] ?? 0,
        ]), atEnJornada(done))
    }

    func boardUserJSON(_ p: DemoPerson, now: Date) -> DemoJSON {
        let open = openActivities(for: p.id)
        let elapsed = elapsedMinutes(now: now)
        let clockInDate = clockIn(for: p.id)
        // Una salida de antes de la entrada (volvió a entrar) no cuenta: sigue en jornada.
        let clockOutDate = clockOut(for: p.id).flatMap { salida -> Date? in
            guard let entrada = clockInDate else { return nil }
            return salida >= entrada ? salida : nil
        }

        // Estado: con algo abierto, «activo» (o «atrasado» si ya pasó su hora máxima);
        // sin nada abierto, «libre» si terminó algo hace 15 min o menos (como el API);
        // si no, «sin actividad».
        let current = open.first { effectiveStatus($0) == "En Proceso" }
        let late = open.first { topeMin($0) < elapsed && effectiveStatus($0) == "En Proceso" }
        var status = "sin_actividad"
        if late != nil {
            status = "atrasado"
        } else if !open.isEmpty {
            status = "activo"
        } else if let fin = lastFinished(for: p.id)?.finMin, elapsed - fin <= DemoStore.libreTrasTerminarMin {
            status = "libre"
        }

        let mine = allActivities.filter { $0.ownerId == p.id }
        let waiting = mine.filter { effectiveStatus($0) == "Por Validar" }.count
        var fixing = 0
        for candidate in mine {
            let devuelta = reviews[reviewKey(candidate.id, executorId(candidate))]?.decision == "DEVUELTA_PASOS"
            if devuelta { fixing += 1 }
        }
        let openJSON: [DemoJSON] = open.map { openActivityJSON($0) }
        var json = dj([
            "id": p.id,
            "nombre": p.nombre,
            "email": p.email,
            "puesto": p.puesto,
            "status": status,
            "openActivities": openJSON,
            "enEsperaAprobacion": waiting,
            "enCorreccion": fixing,
            // La cuenta demo es la dirección: puede pausarle el reloj a cualquiera menos a sí misma.
            "puedePausar": p.id != DemoMode.meId,
            // Jornada de hoy (07-10): las claves van siempre, nulas si no checó o sigue dentro.
            "entradaHoyAt": isoOrNull(clockInDate),
            "salidaHoyAt": isoOrNull(clockOutDate),
            "currentLateReason": NSNull(),
            "idleSinceAt": NSNull(),
            "lastFinished": NSNull(),
        ])
        if let clockInDate {
            json["clockInAt"] = DemoClock.iso(clockInDate)
            let end = clockOutDate ?? now
            json["workedMinutes"] = DemoClock.minutes(from: clockInDate, to: end)
        }
        if let current {
            json["currentActivity"] = dj([
                "id": current.id,
                "anNumber": current.folio,
                "titulo": current.titulo,
                "estatus": "En Proceso",
                "fechaMaxima": isoPlan(current.maxMin),
                "bucket": current.kind == "servicio" ? "services" : "projects",
            ])
            let startedDate = startedAt[current.id] ?? at(current.startMin)
            json["activityStartedAt"] = DemoClock.iso(startedDate)
            json["activityElapsedMinutes"] = DemoClock.minutes(from: startedDate, to: now)
            if let late {
                json["currentLateMinutes"] = DemoClock.minutes(from: at(topeMin(late)), to: now)
                json["currentLateReason"] = motivoAtraso(late, now: now)
            }
        }
        if status == "libre", let finished = lastFinished(for: p.id), let fin = finished.finMin {
            json["lastFinished"] = dj([
                "id": finished.id,
                "anNumber": finished.folio,
                "titulo": finished.titulo,
                "finishedAt": iso(fin),
                "lateMinutes": max(0, fin - topeMin(finished)),
            ])
            json["idleSinceAt"] = iso(fin)
        } else if status == "sin_actividad" {
            // Sin nada asignado: lo último que terminó (de cualquier día) y, si hoy checó y
            // no ha salido, desde cuándo está sin nada: la más tardía entre su entrada y lo
            // último que terminó hoy (= su entrada si lo dejaron sin nada desde que llegó).
            let ultima = ultimaTerminadaJSON(for: p.id)
            if let ultima { json["lastFinished"] = ultima.json }
            if let clockInDate, clockOutDate == nil {
                let termino = ultima?.at
                let idle = termino.map { $0 > clockInDate ? $0 : clockInDate } ?? clockInDate
                json["idleSinceAt"] = DemoClock.iso(idle)
            }
        }
        return json
    }

    func fxBoard(now: Date) -> DemoJSON {
        let order = ["activo": 0, "atrasado": 1, "libre": 2, "sin_actividad": 3]
        var users = DemoData.people.map { boardUserJSON($0, now: now) }
        users.sort { lhs, rhs in
            let l = order[lhs["status"] as? String ?? ""] ?? 4
            let r = order[rhs["status"] as? String ?? ""] ?? 4
            if l != r { return l < r }
            return (lhs["nombre"] as? String ?? "") < (rhs["nombre"] as? String ?? "")
        }
        return dj(["scope": "company", "users": users])
    }

    func fxBoardHistory(personId: Int) -> [DemoJSON] {
        var items: [DemoJSON] = []
        let finished = allActivities.filter {
            $0.ownerId == personId && isClosed($0) && $0.finMin != nil
        }
        for a in finished {
            items.append(dj([
                "id": a.id,
                "anNumber": a.folio,
                "titulo": a.titulo,
                "estatus": effectiveStatus(a),
                "coreKind": a.kind,
                "assignmentCharge": "ejecucion",
                "fechaAsignacion": isoEnJornada(a.startMin - 600),
                "fechaFinalizacion": isoOrNull(a.finMin),
                "evidence": dj(["status": "COMPLETED", "progressPct": 100.0, "evidencePhotos": [String]()]),
            ]))
        }
        for (offset, work) in DemoData.olderWork.enumerated() {
            let done = -(work.daysAgo * 1440) + 200 - offset * 30
            items.append(dj([
                "id": work.id,
                "anNumber": DemoStore.folioViejo(work),
                "titulo": work.titulo,
                "estatus": "Finalizada",
                "coreKind": "servicio",
                "assignmentCharge": "ejecucion",
                "fechaAsignacion": isoEnJornada(done - 300),
                "fechaFinalizacion": isoEnJornada(done),
                "evidence": dj(["status": "COMPLETED", "progressPct": 100.0, "evidencePhotos": [String]()]),
            ]))
        }
        return items
    }

    // MARK: «Mis actividades» (`me/activities`)

    func myItemJSON(_ a: DemoActivity, index: Int) -> DemoJSON {
        let creator = DemoData.person(a.creatorId)
        var json = dj([
            "id": a.id,
            "anNumber": a.folio,
            "titulo": a.titulo,
            "descripcion": a.descripcion,
            "estatus": effectiveStatus(a),
            "prioridad": a.prioridad,
            "coreKind": a.kind,
            "assignmentCharge": "ejecucion",
            "fechaInicio": isoPlan(a.startMin),
            "fechaMaxima": isoPlan(a.maxMin),
            "fechaAsignacion": isoEnJornada(a.startMin - 600),
            "tiempoEstimadoMin": a.estimadoMin,
            "tiempoMaximoMin": a.estimadoMin + 60,
            "rol": "EJECUTOR",
            "indicaciones": a.indicaciones,
            "asignadaPor": dj(["id": creator.id, "nombre": creator.nombre]),
            "autoAsignada": a.creatorId == a.ownerId,
            "orden": index + 1,
            "despachador": false,
            "porRepartir": false,
            "aceptacion": "PENDIENTE",
        ])
        if let custom = ticketCustom(a) { json["ticketTypeCustom"] = custom }
        if let sistema = sistemaDemo(a) { json["sistema"] = sistema }
        if let cliente = clientName(a) { json["cliente"] = cliente }
        if let proyecto = projectTitle(a) { json["proyecto"] = proyecto }
        if let started = startedAt[a.id] {
            json["inicioRealAt"] = DemoClock.iso(started)
        } else if let entry = evidence[a.id]?.entryAt {
            json["inicioRealAt"] = DemoClock.iso(entry)
        } else if a.estatus == "En Proceso" {
            // Sembrada ya en curso (5156, la «de ahora» de Inicio): ya la inició y la aceptó.
            // Sin esto el API de mentira le ofrecería «Iniciar» con el reloj corriendo.
            json["inicioRealAt"] = iso(a.startMin)
            json["aceptacion"] = "ACEPTADA"
        }
        if let state = effectiveEvidence(a) { json["evidenceStatus"] = state.status }
        if let note = reorderNote[a.id] {
            json["ordenJustificacion"] = note
            json["ordenActualizadoAt"] = iso(-1)
        }
        if let fin = a.finMin { json["fechaFinalizacion"] = iso(fin) }
        json.merge(sesionJSON(a)) { _, sesion in sesion }
        json.merge(semaforoJSON(a, now: DemoClock.now)) { _, nuevo in nuevo }
        return json
    }

    func fxMyActivities() -> DemoJSON {
        let open = openOrder.compactMap { activity($0) }.filter { !isClosed($0) }
        var done: [DemoJSON] = []
        // «Hechas hoy»: lo que cerró desde la medianoche (el reporte de ayer no cuenta).
        for a in allActivities where a.ownerId == DemoMode.meId
            && a.id != 5154 && isClosed(a) && (a.finMin ?? Int.min) >= DemoData.hora(0, 0) {
            done.append(myItemJSON(a, index: done.count))
        }

        // Seguimiento: el despacho que ya se le pasó a Mariana.
        var follow = myItemJSON(DemoData.activity(5154) ?? DemoData.activities[0], index: 0)
        follow["assignmentCharge"] = "despacho"
        follow["despachador"] = true
        follow["rol"] = "LEAD"
        follow["pasadaA"] = [
            dj([
                "nombre": DemoData.person(101).nombre,
                "rol": "EJECUTOR",
                "at": iso(-30),
                "por": DemoData.me.nombre,
            ]),
        ]
        follow.removeValue(forKey: "aceptacion")

        return dj([
            "canReorder": true,
            "canSelfAssign": false,
            "open": open.enumerated().map { myItemJSON($0.element, index: $0.offset) },
            "seguimiento": [follow],
            "doneToday": done,
        ])
    }

    // MARK: Detalle (`activities/:id`)

    func fxActivityDetail(_ id: Int) -> DemoJSON {
        guard let a = activity(id) else { return fxOlderDetail(id) }
        let owner = DemoData.person(executorId(a))
        let responsable = DemoData.person(a.ownerId)
        let creator = DemoData.person(a.creatorId)
        let isDispatch = DemoStore.dispatchedIds.contains(a.id)
        var assignees: [DemoJSON] = []
        if isDispatch {
            assignees.append(dj([
                "userId": responsable.id,
                "user": dj(["id": responsable.id, "nombre": responsable.nombre]),
                "rol": "LEAD",
                "asignadoPorId": creator.id,
                "indicaciones": a.indicaciones,
            ]))
        }
        var filaEjecutor = dj([
            "userId": owner.id,
            "user": dj(["id": owner.id, "nombre": owner.nombre]),
            "rol": "EJECUTOR",
            "asignadoPorId": isDispatch ? responsable.id : creator.id,
            "indicaciones": a.indicaciones,
        ])
        filaEjecutor.merge(sesionJSON(a)) { _, sesion in sesion }
        assignees.append(filaEjecutor)
        var json = dj([
            "id": a.id,
            "anNumber": a.folio,
            "titulo": a.titulo,
            "descripcion": a.descripcion,
            "estatus": effectiveStatus(a),
            "prioridad": a.prioridad,
            "coreKind": a.kind,
            "assignmentCharge": isDispatch ? "despacho" : "ejecucion",
            "fechaInicio": isoPlan(a.startMin),
            "fechaMaxima": isoPlan(a.maxMin),
            "fechaAsignacion": isoEnJornada(a.startMin - 600),
            "tiempoEstimadoMin": a.estimadoMin,
            "tiempoMaximoMin": a.estimadoMin + 60,
            "indicaciones": a.indicaciones,
            "evidencePhotoRequired": 2,
            "responsableId": responsable.id,
            "responsable": dj(["id": responsable.id, "nombre": responsable.nombre]),
            "creador": dj(["id": creator.id, "nombre": creator.nombre]),
            "assignees": assignees,
        ])
        if let custom = ticketCustom(a) { json["ticketTypeCustom"] = custom }
        if let sistema = sistemaDemo(a) { json["sistema"] = sistema }
        if let comp = complejidadDemo(a) {
            if let elegida = comp.elegida { json["complejidad"] = elegida }
            if let sugerida = comp.sugerida { json["complejidadSugerida"] = sugerida }
        }
        if let name = clientName(a), let client = DemoData.client(serviceId: a.clientServiceId) {
            json["client"] = dj(["id": client.serviceId, "name": name])
        }
        if let title = projectTitle(a), let pid = a.projectId {
            json["project"] = dj(["id": pid, "title": title])
        }
        // A1 «Obra» (20-12): las actividades con cliente o proyecto traen su lugar (`destino`), cerca de la posición
        // demo (`DemoImages.coords`), para que la franja de mapa de «Ahora» tenga qué enseñar. Sin `direccion`, para no
        // cambiar el resumen del detalle.
        if json["client"] != nil || json["project"] != nil {
            let desfase = Double(a.id % 7)
            json["destino"] = dj([
                "lat": DemoImages.coords.latitude + 0.012 + desfase * 0.0006,
                "lng": DemoImages.coords.longitude + 0.009 - desfase * 0.0005,
            ])
        }
        if let fin = a.finMin { json["fechaFinalizacion"] = iso(fin) }
        // Plan y reales del detalle (antes «Plan —» aquí y «Plan 2 h» en Inicio): los mismos campos que la lista.
        json.merge(semaforoJSON(a, now: DemoClock.now)) { actual, _ in actual }
        return json
    }

    // MARK: Complejidad (`ai/complejidad/tiempos` y `ai/complejidad/sugerir`)

    /// Complejidad elegida al asignar y la que sugirió la IA. Varias mías difieren de la
    /// sugerencia para que el detalle enseñe «La IA sugirió …».
    func complejidadDemo(_ a: DemoActivity) -> DemoComplejidad? {
        if let creada = complejidadCreada[a.id] { return creada }
        switch a.id {
        case 5142: return DemoComplejidad(elegida: "COMPLEJA", sugerida: "COMPLEJA")
        case 5143: return DemoComplejidad(elegida: "ESTANDAR", sugerida: "ESTANDAR")
        case 5144: return DemoComplejidad(elegida: "CRITICA", sugerida: "COMPLEJA")
        case 5145: return DemoComplejidad(elegida: "COMPLEJA", sugerida: "ESTANDAR")
        case 5146: return DemoComplejidad(elegida: "ESTANDAR", sugerida: "ESTANDAR")
        case 5150: return DemoComplejidad(elegida: "ESTANDAR", sugerida: "COMPLEJA")
        case 5151: return DemoComplejidad(elegida: "BASICA", sugerida: "BASICA")
        case 5152: return DemoComplejidad(elegida: "ESTANDAR", sugerida: nil)
        case 5154: return DemoComplejidad(elegida: "COMPLEJA", sugerida: "COMPLEJA")
        default: return nil
        }
    }

    /// Mediana en minutos (nivel Estándar) por subtipo de tarea o tipo de servicio.
    private static let medianaPorTipo: [String: Int] = [
        "Instalación": 220, "Cableado y canalización": 260, "Mantenimiento preventivo": 150,
        "Correctivo y diagnóstico": 120, "Levantamiento": 95, "Recolección": 60, "Entrega": 50,
        "Preparación de equipo": 70, "Diseño, CAD y memoria técnica": 180,
        "Configuración y soporte remoto": 90, "Trámite": 75, "Compra de material": 60,
        "Facturación y contabilidad": 80, "Reporte / documentación": 45, "Capacitación": 120,
        "Junta": 60, "Evento o guardia": 240,
        "PREVENTIVO": 150, "CORRECTIVO": 120, "EMERGENCIA": 90, "INSTALACION": 240,
    ]

    /// Mediana de los tipos que no se dividen por subtipo.
    private static let medianaPorKind: [String: Int] = ["proyecto": 180, "obra": 300, "comercial": 75]

    /// Lo típico de un tipo de trabajo. Crítica junta solo 2 anteriores: sin mediana, para que
    /// el formulario enseñe «Aún no hay suficientes de este nivel».
    func fxTiemposTipicos(coreKind: String, tipo: String?) -> DemoJSON {
        let kind = coreKind.lowercased()
        let tipoLimpio = (tipo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let base: Int? = {
            switch kind {
            case "tarea": return tipoLimpio.isEmpty ? nil : (DemoStore.medianaPorTipo[tipoLimpio] ?? 90)
            case "servicio": return DemoStore.medianaPorTipo[tipoLimpio.isEmpty ? "PREVENTIVO" : tipoLimpio] ?? 150
            default: return DemoStore.medianaPorKind[kind]
            }
        }()
        let tipico: (Int, Double?) -> DemoJSON = { muestras, factor in
            guard let base, let factor, muestras >= 3 else { return dj(["muestras": muestras, "medianaMin": NSNull()]) }
            return dj(["muestras": muestras, "medianaMin": max(5, Int((Double(base) * factor / 5).rounded()) * 5)])
        }
        guard base != nil else {
            return dj([
                "clave": NSNull(),
                "total": tipico(0, nil),
                "porComplejidad": dj([
                    "BASICA": tipico(0, nil), "ESTANDAR": tipico(0, nil),
                    "COMPLEJA": tipico(0, nil), "CRITICA": tipico(0, nil),
                ]),
            ])
        }
        return dj([
            "clave": tipoLimpio.isEmpty ? kind : "\(kind):\(tipoLimpio)",
            "total": tipico(20, 1),
            "porComplejidad": dj([
                "BASICA": tipico(5, 0.6),
                "ESTANDAR": tipico(9, 1),
                "COMPLEJA": tipico(4, 1.6),
                "CRITICA": tipico(2, nil),
            ]),
        ])
    }

    /// Sugerencia «de la IA» por palabras del título y las indicaciones (6 letras o más).
    func fxSugerirComplejidad(_ json: DemoJSON) -> DemoJSON {
        let titulo = (json["titulo"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard titulo.count >= 6 else { return dj(["sugerencia": NSNull()]) }
        let texto = "\(titulo) \(json["indicaciones"] as? String ?? "")"
            .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "es_MX"))
            .lowercased()
        let reglas: [(palabras: [String], nivel: String, motivo: String)] = [
            (["caido", "detenid", "urgente", "emergencia", "sin servicio", "no funciona"],
             "CRITICA", "El cliente está detenido o la falla es urgente"),
            (["varios", "todas", "todos", "edificio", "piso", "planta", "puntos", "ampliacion", "completo"],
             "COMPLEJA", "Son varios puntos o más volumen que lo normal"),
            (["revisar", "revision", "junta", "reporte", "recoger", "un solo"],
             "BASICA", "Parece una rutina corta y conocida"),
        ]
        let regla = reglas.first { regla in regla.palabras.contains { texto.contains($0) } }
        return dj([
            "sugerencia": dj([
                "complejidad": regla?.nivel ?? "ESTANDAR",
                "motivo": regla?.motivo ?? "Parece un trabajo normal de este tipo",
            ]),
        ])
    }

    /// `POST me/activities/tiempo-calculado` (y el alta propia, que fija lo mismo): la mediana
    /// del tipo por la complejidad que «lee» `fxSugerirComplejidad`, lo que el título dice de la
    /// cantidad y el traslado si es trabajo de campo. Lo que el título no dice se supone y se
    /// escribe en `supuestos`, como la API.
    func fxTiempoCalculado(_ json: DemoJSON) -> DemoJSON {
        let kind = (json["coreKind"] as? String ?? "tarea").lowercased()
        let ticketType = (json["ticketType"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let custom = (json["ticketTypeCustom"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        // Como `tipoDe` de la API: en servicio cuenta el tipo de servicio; en lo demás, el subtipo.
        let tipo = kind == "servicio" ? (ticketType.isEmpty ? "PREVENTIVO" : ticketType) : custom
        let etiqueta: String = {
            switch kind {
            case "servicio": return CoreActivityRules.servicioLabel[tipo] ?? "Servicio"
            case "tarea": return tipo.isEmpty ? "Tarea" : tipo
            default: return CoreActivityKind(rawValue: kind)?.title ?? "Actividad"
            }
        }()
        let base = DemoStore.medianaPorTipo[tipo] ?? DemoStore.medianaPorKind[kind] ?? 60
        let leida = (fxSugerirComplejidad(json)["sugerencia"] as? DemoJSON)?["complejidad"] as? String
        let nivel = leida ?? "ESTANDAR"
        let factores: [String: Double] = ["BASICA": 0.6, "ESTANDAR": 1, "COMPLEJA": 1.6, "CRITICA": 1.3]
        let factor = factores[nivel] ?? 1
        let titulo = json["titulo"] as? String ?? ""
        let cantidad = titulo
            .split(whereSeparator: { !$0.isNumber })
            .compactMap { Int($0) }
            .first(where: { (1...50).contains($0) })
        let campo: Bool = {
            switch kind {
            case "servicio", "obra", "proyecto": return true
            case "tarea": return CoreTareaTipo.all.first(where: { $0.label == tipo })?.familia == .campo
            default: return false
            }
        }()
        let redondeo5: (Double) -> Int = { max(5, Int(($0 / 5).rounded()) * 5) }

        let porUnidad = redondeo5(Double(base) * factor)
        var desglose: [DemoJSON] = [dj(["concepto": "Base de \(etiqueta)", "minutos": porUnidad])]
        var supuestos: [String] = []
        if let cantidad, cantidad > 1 {
            desglose.append(dj([
                "concepto": "\(cantidad - 1) más del mismo trabajo",
                "minutos": redondeo5(Double(porUnidad * (cantidad - 1)) * 0.5),
            ]))
        } else if cantidad == nil {
            supuestos.append("el título no dice cuántos: se cuenta 1")
        }
        if leida == nil { supuestos.append("complejidad estándar") }
        if campo {
            desglose.append(dj(["concepto": "Traslado ida y vuelta", "minutos": 60]))
            supuestos.append("traslado aproximado (30 min de ida y 30 de vuelta)")
        }
        let total = min(720, desglose.compactMap { $0["minutos"] as? Int }.reduce(0, +))

        let entrega: Any
        if let raw = json["fechaInicio"] as? String, let inicio = ActivityParse.isoDate(raw) {
            entrega = DemoClock.iso(DemoStore.entregaCalculada(inicio: inicio, minutos: total))
        } else {
            entrega = NSNull()
        }
        let unidades: Any
        if let cantidad {
            unidades = dj(["clave": "unidades", "cantidad": cantidad])
        } else {
            unidades = NSNull()
        }
        return dj([
            "tiempoEstandarMin": total,
            "desglose": desglose,
            "supuestos": supuestos,
            "complejidad": nivel,
            "unidades": unidades,
            "fechaEntregaEsperada": entrega,
        ])
    }

    /// `entregaCalculada` de la API: inicio + tiempo, sumando la comida (15–16) si la cruza y sin
    /// pasar de las 18:00 cuando empieza dentro de la jornada; al menos 5 min después del inicio.
    private static func entregaCalculada(inicio: Date, minutos: Int) -> Date {
        let duracion = TimeInterval(max(5, minutos) * 60)
        let comidaDesde = CoreSchedule.at(day: inicio, hhmm: "15:00") ?? inicio
        let comidaHasta = CoreSchedule.at(day: inicio, hhmm: "16:00") ?? inicio
        let salida = CoreSchedule.at(day: inicio, hhmm: "18:00") ?? inicio
        var fin = inicio.addingTimeInterval(duracion)
        if inicio < comidaDesde && fin > comidaDesde {
            fin = fin.addingTimeInterval(comidaHasta.timeIntervalSince(comidaDesde))
        } else if inicio >= comidaDesde && inicio < comidaHasta {
            fin = comidaHasta.addingTimeInterval(duracion)
        }
        if inicio < salida && fin > salida { fin = salida }
        return max(fin, inicio.addingTimeInterval(300))
    }

    /// Actividades viejas del historial: detalle genérico, ya finalizadas.
    func fxOlderDetail(_ id: Int) -> DemoJSON {
        guard let work = DemoData.olderWork.first(where: { $0.id == id }) else { return [:] }
        let owner = DemoData.person(102)
        let finished = -(work.daysAgo * 1440) + 200
        return dj([
            "id": work.id,
            "anNumber": DemoStore.folioViejo(work),
            "titulo": work.titulo,
            "descripcion": "Trabajo concluido y aprobado por la coordinación.",
            "estatus": "Finalizada",
            "prioridad": "media",
            "coreKind": "servicio",
            "assignmentCharge": "ejecucion",
            "fechaInicio": iso(finished - 300),
            "fechaMaxima": iso(finished + 60),
            "fechaAsignacion": iso(finished - 900),
            "fechaFinalizacion": iso(finished),
            "tiempoEstimadoMin": 180,
            "tiempoMaximoMin": 240,
            "evidencePhotoRequired": 2,
            "responsableId": owner.id,
            "responsable": dj(["id": owner.id, "nombre": owner.nombre]),
            "creador": dj(["id": 1, "nombre": DemoData.me.nombre]),
            "assignees": [
                dj([
                    "userId": owner.id,
                    "user": dj(["id": owner.id, "nombre": owner.nombre]),
                    "rol": "EJECUTOR",
                    "asignadoPorId": 1,
                ]),
            ],
        ])
    }

    // MARK: Historial (`activities/:id/timeline`)

    func fxTimeline(_ id: Int) -> [DemoJSON] {
        guard let a = activity(id) else {
            guard let work = DemoData.olderWork.first(where: { $0.id == id }) else { return [] }
            let finished = -(work.daysAgo * 1440) + 200
            return [
                dj(["id": "\(id)-1", "at": iso(finished - 900), "kind": "creada", "title": "Actividad creada",
                    "subtitle": "Por \(DemoData.me.corto)", "icon": "🆕"]),
                dj(["id": "\(id)-2", "at": iso(finished - 300), "kind": "inicio", "title": "Inició el trabajo",
                    "subtitle": DemoData.person(102).corto, "icon": "▶️"]),
                dj(["id": "\(id)-3", "at": iso(finished), "kind": "finalizada", "title": "Actividad finalizada",
                    "subtitle": "Evidencia aprobada", "icon": "✅"]),
            ]
        }
        let executor = DemoData.person(executorId(a))
        // Creada y asignada quedan en el pasado (ayer por la tarde a más tardar): con `isoEnJornada` caían «hoy a las 11:41»,
        // después de las 09:41 del demo.
        var events: [DemoJSON] = [
            dj(["id": "\(id)-1", "at": iso(min(a.startMin - 600, -1031)), "kind": "creada", "title": "Actividad creada",
                "subtitle": "Por \(DemoData.person(a.creatorId).corto)", "icon": "🆕"]),
            dj(["id": "\(id)-2", "at": iso(min(a.startMin - 590, -1021)), "kind": "asignada", "title": "Asignada a \(executor.corto)",
                "subtitle": a.indicaciones, "icon": "👤"]),
        ]
        if DemoStore.dispatchedIds.contains(a.id) {
            events.append(dj(["id": "\(id)-d", "at": iso(-30), "kind": "despacho", "title": "Despachada al equipo",
                              "subtitle": "\(DemoData.me.corto) → \(executor.corto)", "icon": "📤"]))
        }
        if let state = effectiveEvidence(a) {
            if let entry = state.entryAt {
                events.append(dj(["id": "\(id)-3", "at": DemoClock.iso(entry), "kind": "inicio", "title": "Foto de entrada",
                                  "subtitle": "\(executor.corto) inició la actividad", "icon": "▶️"]))
            }
            if let photosAt = state.photosAt {
                events.append(dj(["id": "\(id)-4", "at": DemoClock.iso(photosAt), "kind": "fotos", "title": "Fotos en sitio",
                                  "subtitle": "\(state.photos.count) fotos de evidencia", "icon": "📷"]))
            }
            if let sheetAt = state.sheetAt {
                events.append(dj(["id": "\(id)-5", "at": DemoClock.iso(sheetAt), "kind": "formulario", "title": "Formulario completado",
                                  "subtitle": "Hoja de servicio", "icon": "📝"]))
            }
            if let exitAt = state.exitAt {
                events.append(dj(["id": "\(id)-6", "at": DemoClock.iso(exitAt), "kind": "por_revisar", "title": "Evidencia enviada a revisión",
                                  "subtitle": "Foto de salida registrada", "icon": "🔍"]))
            }
            if let review = reviews[reviewKey(a.id, executorId(a))] {
                let approved = review.decision == "APROBADA"
                events.append(dj(["id": "\(id)-7", "at": DemoClock.iso(review.at), "kind": approved ? "aprobada" : "devuelta",
                                  "title": approved ? "Evidencia aprobada" : "Evidencia devuelta",
                                  "subtitle": review.notes, "icon": approved ? "✅" : "↩️"]))
            }
        }
        return events
    }

    // MARK: Evidencias del equipo (`me/activities/:id/evidencias`)

    func fxTeamEvidence(_ id: Int) -> DemoJSON {
        guard let a = activity(id) else {
            // Historial viejo: una persona, evidencia aprobada.
            guard let work = DemoData.olderWork.first(where: { $0.id == id }) else { return [:] }
            var state = DemoEvidenceState()
            state.status = "COMPLETED"
            state.entryPhoto = DemoImages.dataURL(.entry)
            state.entryAt = at(-work.daysAgo * 1440 - 100)
            state.photos = [DemoImages.dataURL(.work1), DemoImages.dataURL(.work2)]
            state.photosAt = at(-work.daysAgo * 1440 - 60)
            state.exitPhoto = DemoImages.dataURL(.exit)
            state.exitAt = at(-work.daysAgo * 1440)
            state.reviewStatus = "APPROVED"
            let owner = DemoData.person(102)
            return dj([
                "activity": dj(["id": work.id, "titulo": work.titulo, "estatus": "Finalizada", "coreKind": "servicio",
                                "assignmentCharge": "ejecucion", "evidencePhotoRequired": 2]),
                "alcance": "todo",
                "creador": DemoData.me.nombre,
                "responsable": owner.nombre,
                "soloLectura": true,
                "resumen": dj(["ejecutores": 1, "terminaron": 1, "aprobadas": 1, "porRevisarMias": 0]),
                "members": [
                    dj([
                        "userId": owner.id, "nombre": owner.nombre, "puesto": owner.puesto, "rol": "EJECUTOR",
                        "reparte": false, "progressPct": 100.0, "puedoRevisar": false,
                        "evidence": evidenceDataJSON(state),
                    ]),
                ],
            ])
        }

        let executor = DemoData.person(executorId(a))
        let state = effectiveEvidence(a)
        let canReview = executor.id != DemoMode.meId
        let completed = state?.status == "COMPLETED"
        let reviewState = state?.reviewStatus ?? ""
        let pending = canReview && completed && (reviewState == "PENDING" || reviewState.isEmpty)
        var member = dj([
            "userId": executor.id,
            "nombre": executor.nombre,
            "puesto": executor.puesto,
            "rol": "EJECUTOR",
            "reparte": false,
            "asignadoAt": isoEnJornada(a.startMin - 590),
            "asignadoPor": DemoData.person(a.creatorId).nombre,
            "indicaciones": a.indicaciones,
            "progressPct": progressPct(a, state: state),
            "puedoRevisar": canReview,
            "rejectedSteps": state?.rejectedSteps ?? [String](),
        ])
        if let state { member["evidence"] = evidenceDataJSON(state) }
        if let review = reviews[reviewKey(a.id, executorId(a))] {
            member["revisiones"] = [
                dj([
                    "id": 1,
                    "decision": review.decision,
                    "pasos": review.steps,
                    "observaciones": review.notes,
                    "calificacion": review.rating,
                    "at": DemoClock.iso(review.at),
                    "revisor": DemoData.me.nombre,
                ]),
            ]
            if review.decision == "APROBADA" { member["eficienciaScore"] = review.rating }
        }
        let approved = state?.reviewStatus == "APPROVED"
        return dj([
            "activity": dj([
                "id": a.id, "anNumber": a.folio, "titulo": a.titulo, "estatus": effectiveStatus(a),
                "coreKind": a.kind, "assignmentCharge": "ejecucion", "evidencePhotoRequired": 2,
                "fechaFinalizacion": isoOrNull(a.finMin),
            ]),
            "alcance": "todo",
            "creador": DemoData.person(a.creatorId).nombre,
            "responsable": DemoData.person(a.ownerId).nombre,
            "soloLectura": false,
            "resumen": dj([
                "ejecutores": 1,
                "terminaron": completed ? 1 : 0,
                "aprobadas": approved ? 1 : 0,
                "porRevisarMias": pending ? 1 : 0,
            ]),
            "members": [member],
        ])
    }

    // MARK: Captura del ejecutor (`activity-evidence/:id`)

    func fxEvidenceFlow(_ id: Int) -> DemoJSON? {
        // La captura del ejecutor parte de lo ya hecho: lo de esta sesión o, si la actividad venía en curso, lo sembrado.
        guard let a = activity(id), let state = effectiveEvidence(a) else { return nil }
        return evidenceFlowJSON(a, state: state)
    }

    func evidenceFlowJSON(_ a: DemoActivity, state: DemoEvidenceState) -> DemoJSON {
        var json = evidenceDataJSON(state)
        json["id"] = a.id * 10
        json["activityId"] = a.id
        json["userId"] = DemoMode.meId
        json["progressPct"] = progressPct(a, state: state)
        json["assigneeIndicaciones"] = a.indicaciones
        json["campos"] = [DemoJSON]()
        json["activity"] = dj([
            "id": a.id,
            "indicaciones": a.indicaciones,
            "coreKind": a.kind,
            "evidencePhotoRequired": 2,
            "responsableId": DemoMode.meId,
            "estatus": effectiveStatus(a),
        ])
        if !state.rejectedSteps.isEmpty { json["rejectedSteps"] = state.rejectedSteps }
        return json
    }

    /// Paso que sigue al actual, según el tipo (sin PDF si no es servicio).
    func nextEvidenceStep(after step: String, kind: String) -> String {
        let steps = CoreEvidence.steps(for: kind)
        guard let index = steps.firstIndex(of: step), index + 1 < steps.count else { return "COMPLETED" }
        return steps[index + 1]
    }
}
