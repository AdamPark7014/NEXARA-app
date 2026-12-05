import Foundation

// La captura guiada de vehículos en la demostración: el interruptor, los pasos, el bloque «Vehículo» de la actividad y
// la bandeja «Revisión» (daños que propuso la IA e incidencias). Las formas salen de `CapturaGuiadaRepository.swift` y
// de `apps/api/src/vehicles/danos-vehiculo.service.ts`. Nada es real.
//
// El interruptor `vehiculos.captura_guiada` está APAGADO en producción, así que el demo también lo está por omisión:
// las capturas de tienda enseñan lo que ve la gente hoy. Con `NEXARA_DEMO_CAPTURA_GUIADA=1` en el entorno de
// lanzamiento se prende y salen la fila «Revisión», el bloque «Vehículo» y la salida/regreso en 5 pasos.
//
// Las horas son relativas al reloj del demo (hoy 09:41 de México): lo de ayer ya pasó, la NP300 salió hace 51 minutos.

/// Lo que el usuario «hace» en estas pantallas. Vive fuera de `DemoStore` para no tocar su `seed()`: se vuelve a
/// sembrar cuando cambia el epoch (cada entrada al demo) y solo se usa con `DemoStore.lock` tomado.
private final class VehiculosRevisionDemoEstado {
    static let shared = VehiculosRevisionDemoEstado()
    var epoch: Date?
    var danos: [DemoJSON] = []
    var incidencias: [DemoJSON] = []
    var siguienteId = 8300
}

extension DemoStore {

    /// ¿Está prendido el interruptor en el demo? Solo con `NEXARA_DEMO_CAPTURA_GUIADA=1`.
    static var demoCapturaGuiadaPrendida: Bool {
        ProcessInfo.processInfo.environment["NEXARA_DEMO_CAPTURA_GUIADA"] == "1"
    }

    // MARK: Ruteo

    /// `GET vehicles/captura-guiada`, `GET vehicles/por-actividad/:id`, `GET/PATCH vehicles/danos`,
    /// `GET/PATCH vehicles/incidencias`. `nil` si la ruta es de otra pantalla.
    func routeVehiculosRevision(method: String, parts: [String], json: DemoJSON) -> DemoRespuesta? {
        guard parts.first == "vehicles", parts.count >= 2 else { return nil }
        revisionAsegurar()
        let estado = VehiculosRevisionDemoEstado.shared
        let id = parts.count > 2 ? Int(parts[2]) : nil
        switch (method, parts[1]) {
        case ("GET", "captura-guiada"):
            return (200, revisionCapturaGuiada())
        case ("GET", "por-actividad"):
            return (200, revisionPorActividad(id ?? 0))
        case ("GET", "danos"):
            return (200, dj(["hallazgos": estado.danos]))
        case ("PATCH", "danos"):
            return revisionDecidirDano(id: id, json: json)
        case ("GET", "incidencias"):
            return (200, dj(["incidencias": estado.incidencias]))
        case ("PATCH", "incidencias"):
            return revisionActualizarIncidencia(id: id, cobro: parts.count > 3 && parts[3] == "cobro", json: json)
        default:
            return nil
        }
    }

    // MARK: Siembra

    private func revisionAsegurar() {
        let estado = VehiculosRevisionDemoEstado.shared
        guard estado.epoch != epoch else { return }
        estado.epoch = epoch
        estado.danos = revisionSembrarDanos()
        estado.incidencias = revisionSembrarIncidencias()
        estado.siguienteId = 8300
    }

    private func revisionUnidadDatos(_ id: Int) -> (nombre: String, placas: String) {
        switch id {
        case 11: return (nombre: "Ford Ranger", placas: "DEM-123-A")
        case 12: return (nombre: "Nissan NP300", placas: "DEM-456-B")
        case 13: return (nombre: "Chevrolet Aveo", placas: "DEM-789-C")
        default: return (nombre: "Toyota Hilux", placas: "DEM-321-D")
        }
    }

    private func revisionUnidad(_ id: Int) -> DemoJSON {
        let datos = revisionUnidadDatos(id)
        return dj(["id": id, "nombre": datos.nombre, "placas": datos.placas])
    }

    private func revisionPersona(_ id: Int) -> DemoJSON {
        dj(["id": id, "nombre": DemoData.person(id).nombre])
    }

    private func revisionActividadDatos(_ id: Int) -> (folio: String, titulo: String)? {
        switch id {
        case 5145: return (folio: "AN-0145", titulo: "Cableado estructurado · Bodega Norte")
        case 5148: return (folio: "AN-0148", titulo: "Configuración de red y NVR · Grupo Textil del Valle")
        case 5154: return (folio: "AN-0154", titulo: "Instalación de luminarias · Bodega Norte")
        default: return nil
        }
    }

    private func revisionActividad(_ id: Int) -> DemoJSON {
        let datos = revisionActividadDatos(id)
        return dj(["id": id, "anNumber": datos?.folio ?? "", "titulo": datos?.titulo ?? ""])
    }

    /// El uso de unidad al que pertenece un hallazgo (`control`).
    private func revisionControl(
        id: Int,
        unidad: Int,
        persona: Int,
        actividad: Int,
        finMin: Int,
        kmSalida: Int,
        kmRegreso: Int,
        kmEsperados: Int
    ) -> DemoJSON {
        let datos = revisionUnidadDatos(unidad)
        return dj([
            "id": id,
            "nombreVehiculo": datos.nombre,
            "placasVehiculo": datos.placas,
            "fechaFin": iso(finMin),
            "odometroInicio": kmSalida,
            "odometroFin": kmRegreso,
            "kmEsperados": kmEsperados,
            "vehiculo": revisionUnidad(unidad),
            "solicitante": revisionPersona(persona),
            "encargado": revisionPersona(persona),
            "actividad": revisionActividad(actividad),
        ])
    }

    private func revisionSembrarDanos() -> [DemoJSON] {
        [
            dj([
                "id": 8101,
                "controlId": 7301,
                "zona": "puerta-delantera-derecha",
                "etiquetaZona": "Puerta delantera derecha",
                "descripcion": "Rayón largo sobre la puerta; no estaba en la foto de salida.",
                "severidad": "media",
                "confianza": 0.87,
                "fotoSalidaUrl": DemoImages.dataURL(.work1),
                "fotoDevolucionUrl": DemoImages.dataURL(.work2),
                "estatus": "PROPUESTO",
                "motivoDescarte": NSNull(),
                "createdAt": iso(-940),
                "control": revisionControl(
                    id: 7301, unidad: 14, persona: 102, actividad: 5145,
                    finMin: -946, kmSalida: 88120, kmRegreso: 88240, kmEsperados: 110
                ),
                "incidencia": NSNull(),
            ]),
            dj([
                "id": 8102,
                "controlId": 7302,
                "zona": "defensa-trasera",
                "etiquetaZona": "Defensa trasera",
                "descripcion": "Golpe leve en la esquina izquierda; puede ser sombra.",
                "severidad": "leve",
                "confianza": 0.64,
                "fotoSalidaUrl": DemoImages.dataURL(.work3),
                "fotoDevolucionUrl": DemoImages.dataURL(.work1),
                "estatus": "PROPUESTO",
                "motivoDescarte": NSNull(),
                "createdAt": iso(-1380),
                "control": revisionControl(
                    id: 7302, unidad: 12, persona: 106, actividad: 5148,
                    finMin: -1385, kmSalida: 62940, kmRegreso: 63120, kmEsperados: 170
                ),
                "incidencia": NSNull(),
            ]),
        ]
    }

    private func revisionIncidencia(
        id: Int,
        tipo: String,
        descripcion: String,
        estatus: String,
        quienPaga: String,
        cobro: Any,
        estimado: Any,
        real: Any,
        unidad: Int,
        persona: Int,
        controlId: Int,
        actividad: Int,
        creadaMin: Int
    ) -> DemoJSON {
        dj([
            "id": id,
            "tipo": tipo,
            "descripcion": descripcion,
            "estatus": estatus,
            "quienPaga": quienPaga,
            "cobroEstatus": cobro,
            "costoEstimado": estimado,
            "costoReal": real,
            "fotos": [String](),
            "createdAt": iso(creadaMin),
            "vehiculo": revisionUnidad(unidad),
            "responsable": revisionPersona(persona),
            "control": dj(["id": controlId, "actividad": revisionActividad(actividad)]),
        ])
    }

    private func revisionSembrarIncidencias() -> [DemoJSON] {
        [
            revisionIncidencia(
                id: 8201, tipo: "DANO", descripcion: "Parabrisas estrellado en la esquina del copiloto.",
                estatus: "ABIERTA", quienPaga: "RESPONSABLE", cobro: "PENDIENTE", estimado: 3500.0, real: NSNull(),
                unidad: 11, persona: 104, controlId: 7290, actividad: 5154, creadaMin: -2900
            ),
            revisionIncidencia(
                id: 8202, tipo: "MULTA", descripcion: "Multa de tránsito por exceso de velocidad en la autopista.",
                estatus: "ABIERTA", quienPaga: "EMPRESA", cobro: NSNull(), estimado: 1450.0, real: NSNull(),
                unidad: 13, persona: 106, controlId: 7288, actividad: 5148, creadaMin: -4300
            ),
            revisionIncidencia(
                id: 8203, tipo: "FALLA", descripcion: "No arrancó: batería descargada; se cambió en taller.",
                estatus: "CERRADA", quienPaga: "EMPRESA", cobro: NSNull(), estimado: 2600.0, real: 2890.0,
                unidad: 14, persona: 102, controlId: 7261, actividad: 5145, creadaMin: -9800
            ),
        ]
    }

    // MARK: Interruptor y pasos

    private func revisionCapturaGuiada() -> DemoJSON {
        let pasos: [DemoJSON] = CapturaGuiadaRules.pasos.map { paso in
            dj(["paso": paso.paso, "id": paso.id, "etiqueta": paso.etiqueta, "instruccion": paso.instruccion])
        }
        let vistas: [DemoJSON] = CapturaGuiadaRules.vistasVuelta.map { dj(["slot": $0.slot, "etiqueta": $0.etiqueta]) }
        let fotos: [DemoJSON] = CapturaGuiadaRules.fotosGuiadas.map { dj(["slot": $0.slot, "etiqueta": $0.etiqueta]) }
        return dj([
            "exigida": DemoStore.demoCapturaGuiadaPrendida,
            "pasos": pasos,
            "vistasVuelta": vistas,
            "fotos": fotos,
            "campoVideo": CapturaGuiadaRules.campoVideo,
            "duracionVueltaSeg": dj(["min": CapturaGuiadaRules.duracionMinSeg, "max": CapturaGuiadaRules.duracionMaxSeg]),
            "ultimoRegistro": dj(["km": 48210, "en": iso(-1500), "origen": "regreso"]),
        ])
    }

    // MARK: Bloque «Vehículo» de la actividad

    private func revisionPorActividad(_ actividadId: Int) -> DemoJSON {
        let estado = VehiculosRevisionDemoEstado.shared
        let datos = revisionActividadDatos(actividadId)
        var usos: [DemoJSON] = []
        if actividadId == 5145 {
            // La Hilux: ya regresó y la IA vio un posible rayón (y hay una falla ya cerrada).
            let propuestos = estado.danos.filter { ($0["controlId"] as? Int) == 7301 }.count
            usos.append(dj([
                "id": 7301,
                "estatus": "Devuelto",
                "aprobacion": "Aprobado",
                "capturaVersion": 2,
                "unidad": revisionUnidad(14),
                "solicitante": revisionPersona(102),
                "encargado": revisionPersona(102),
                "regresoPrevisto": iso(-930),
                "salida": dj([
                    "en": iso(-1500), "km": 88120, "combustiblePct": 75,
                    "fotos": [DemoJSON](), "videoUrl": NSNull(),
                ]),
                "devolucion": dj([
                    "en": iso(-946), "km": 88240, "combustiblePct": 50,
                    "fotos": [DemoJSON](), "videoUrl": NSNull(),
                ]),
                "kmRecorridos": 120,
                "kmEsperados": 110,
                "alertasKm": [
                    dj([
                        "tipo": "KM_DE_MAS",
                        "km": 10,
                        "mensaje": "Recorrió 10 km más de lo esperado para esta actividad.",
                        "en": iso(-946),
                    ]),
                ],
                "firmas": NSNull(),
                "danos": dj(["estatus": propuestos > 0 ? "PROPUESTO" : "REVISADO", "propuestos": propuestos, "confirmados": 0]),
                "incidencias": [
                    dj([
                        "id": 8203, "tipo": "FALLA", "estatus": "CERRADA",
                        "descripcion": "No arrancó: batería descargada; se cambió en taller.",
                        "quienPaga": "EMPRESA", "costo": 2890.0,
                    ]),
                ],
                "costoIncidencias": 2890.0,
                "costoViaje": 1180.5,
            ]))
        } else if actividadId == 5154 {
            // La NP300: salió esta mañana y sigue fuera.
            usos.append(dj([
                "id": 7310,
                "estatus": "En uso",
                "aprobacion": "Aprobado",
                "capturaVersion": 2,
                "unidad": revisionUnidad(12),
                "solicitante": revisionPersona(104),
                "encargado": revisionPersona(104),
                "regresoPrevisto": iso(300),
                "salida": dj([
                    "en": iso(-51), "km": 63120, "combustiblePct": 50,
                    "fotos": [DemoJSON](), "videoUrl": NSNull(),
                ]),
                "devolucion": NSNull(),
                "kmRecorridos": NSNull(),
                "kmEsperados": 80,
                "alertasKm": [DemoJSON](),
                "firmas": NSNull(),
                "danos": dj(["estatus": NSNull(), "propuestos": 0, "confirmados": 0]),
                "incidencias": [DemoJSON](),
                "costoIncidencias": NSNull(),
                "costoViaje": NSNull(),
            ]))
        }
        return dj([
            "actividad": dj([
                "id": actividadId,
                "folio": datos?.folio ?? "",
                "titulo": datos?.titulo ?? "",
                "estatus": "En Proceso",
            ]),
            "usos": usos,
        ])
    }

    // MARK: Decisiones

    private func revisionError(_ status: Int, _ mensaje: String) -> DemoRespuesta {
        (status, dj(["statusCode": status, "message": mensaje]))
    }

    /// `PATCH vehicles/danos/:id`: confirmar abre una incidencia; descartar la quita de la bandeja.
    private func revisionDecidirDano(id: Int?, json: DemoJSON) -> DemoRespuesta {
        let estado = VehiculosRevisionDemoEstado.shared
        guard let id, let indice = estado.danos.firstIndex(where: { ($0["id"] as? Int) == id }) else {
            return revisionError(404, "Daño no encontrado")
        }
        let hallazgo = estado.danos[indice]
        let accion = json["accion"] as? String ?? ""
        if accion == "descartar" {
            let motivos = RevisionVehiculosRules.motivosDescarte.map { $0.valor }
            guard let motivo = json["motivo"] as? String, motivos.contains(motivo) else {
                return revisionError(400, "Elige por qué se descarta: ya estaba, reflejo o suciedad, no es daño u otro")
            }
            estado.danos.remove(at: indice)
            return (200, dj(["id": id, "estatus": "DESCARTADO", "motivoDescarte": motivo]))
        }
        guard accion == "confirmar" else {
            return revisionError(400, "Acción inválida: confirmar o descartar")
        }
        let pagadores = RevisionVehiculosRules.quienPaga.map { $0.valor }
        let pide = json["quienPaga"] as? String ?? ""
        let quienPaga = pagadores.contains(pide) ? pide : "EMPRESA"
        var estimado: Any = NSNull()
        if let monto = (json["costoEstimado"] as? NSNumber)?.doubleValue { estimado = monto }
        var cobroInicial: Any = NSNull()
        if quienPaga == "RESPONSABLE" { cobroInicial = "PENDIENTE" }
        let control = hallazgo["control"] as? DemoJSON ?? [:]
        let responsable = control["encargado"] as? DemoJSON ?? control["solicitante"] as? DemoJSON ?? [:]
        let zona = hallazgo["etiquetaZona"] as? String ?? "Daño"
        let queVio = hallazgo["descripcion"] as? String ?? ""
        estado.siguienteId += 1
        let nueva = dj([
            "id": estado.siguienteId,
            "tipo": "DANO",
            "descripcion": zona + ": " + queVio,
            "estatus": "ABIERTA",
            "quienPaga": quienPaga,
            "cobroEstatus": cobroInicial,
            "costoEstimado": estimado,
            "costoReal": NSNull(),
            "fotos": [hallazgo["fotoSalidaUrl"] as? String ?? "", hallazgo["fotoDevolucionUrl"] as? String ?? ""],
            "createdAt": DemoClock.iso(DemoClock.now),
            "vehiculo": control["vehiculo"] as? DemoJSON ?? [:],
            "responsable": responsable,
            "control": dj(["id": control["id"] as? Int ?? 0, "actividad": control["actividad"] as? DemoJSON ?? [:]]),
        ])
        estado.incidencias.insert(nueva, at: 0)
        estado.danos.remove(at: indice)
        return (200, nueva)
    }

    /// `PATCH vehicles/incidencias/:id` (estatus, costos, quién paga) y `.../cobro` (solo dirección).
    private func revisionActualizarIncidencia(id: Int?, cobro: Bool, json: DemoJSON) -> DemoRespuesta {
        let estado = VehiculosRevisionDemoEstado.shared
        guard let id, let indice = estado.incidencias.firstIndex(where: { ($0["id"] as? Int) == id }) else {
            return revisionError(404, "Incidencia no encontrada")
        }
        if cobro {
            guard let decision = json["decision"] as? String, ["APROBADO", "RECHAZADO"].contains(decision) else {
                return revisionError(400, "decision debe ser APROBADO o RECHAZADO")
            }
            estado.incidencias[indice]["cobroEstatus"] = decision
            if decision == "RECHAZADO" { estado.incidencias[indice]["quienPaga"] = "EMPRESA" }
            return (200, estado.incidencias[indice])
        }
        if let siguiente = json["estatus"] as? String {
            guard ["ABIERTA", "EN_REPARACION", "CERRADA"].contains(siguiente) else {
                return revisionError(400, "Estatus inválido")
            }
            estado.incidencias[indice]["estatus"] = siguiente
        }
        if let estimado = (json["costoEstimado"] as? NSNumber)?.doubleValue {
            estado.incidencias[indice]["costoEstimado"] = estimado
        }
        if let real = (json["costoReal"] as? NSNumber)?.doubleValue {
            estado.incidencias[indice]["costoReal"] = real
        }
        if let pagador = json["quienPaga"] as? String {
            estado.incidencias[indice]["quienPaga"] = pagador
        }
        return (200, estado.incidencias[indice])
    }
}
