import Foundation

// Ventas de la demostración (`crm/**` y `operativo/prospectos`): cuatro prospectos, tres oportunidades y un seguimiento de hoy.
// Tomar, perder, convertir y mover responden bien sin cambiar la lista, como las demás acciones de la demostración.

extension DemoStore {
    /// Un día contado desde hoy, a la hora de México indicada.
    private func cuandoDemo(_ dias: Int, _ hora: String = "12:00") -> String {
        VentasReglas.instante(dia: VentasReglas.diaEn(dias, hoy: OperativoRules.hoyMexico(NxClock.now)), hora: hora)
    }

    private func seguimientoDemo(_ id: Int, _ tipo: String, _ dias: Int, _ nota: String) -> DemoJSON {
        dj(["id": id, "tipo": tipo, "cuando": cuandoDemo(dias), "nota": nota])
    }

    private var yoDemo: DemoJSON { dj(["id": 1, "nombre": "Tú"]) }

    private func prospectosDemo() -> [DemoJSON] {
        [
            dj(["id": 501, "nombre": "Ana Ruiz", "empresa": "Bodegas del Sur", "telefono": "2221234567", "correo": "ana@ejemplo.mx",
                "origen": "recomendacion", "estado": "NURTURING", "creado": cuandoDemo(-4), "tomadoPor": yoDemo, "mio": true,
                "mensaje": "Necesito cotizar 12 cámaras para la bodega nueva. Quiere verlo antes de fin de mes.",
                "seguimiento": seguimientoDemo(9001, "llamada", 0, "Confirmar el día de la visita")]),
            dj(["id": 502, "nombre": "Marco Peña", "empresa": "Hotel Real de Cholula", "telefono": "2229876543",
                "origen": "visita", "estado": "QUALIFIED", "creado": cuandoDemo(-9), "tomadoPor": yoDemo, "mio": true,
                "mensaje": "Quiere control de acceso en 40 habitaciones.",
                "yaEsCliente": [dj(["vertiente": "proyecto", "id": 7, "nombre": "Hotel Real de Cholula", "por": "nombre"])]]),
        ]
    }

    private func sinDuenoDemo() -> [DemoJSON] {
        [dj(["id": 503, "nombre": "Laura Gil", "correo": "laura@ejemplo.mx", "origen": "contacto-web", "estado": "NEW",
             "creado": cuandoDemo(-1), "mio": false, "mensaje": "¿Dan mantenimiento a cámaras que ya tenemos?"])]
    }

    private func oportunidadDemo(_ id: Int, _ titulo: String, _ quien: String, _ valor: Double, cierra: Int) -> DemoJSON {
        dj(["id": id, "titulo": titulo, "quien": quien, "valor": valor, "cierre": cuandoDemo(cierra), "telefono": "2221234567",
            "lleva": yoDemo, "mia": true])
    }

    /// `crm/resumen`, `crm/prospectos`, `crm/embudo` y `crm/seguimientos`.
    func routeVentas(method: String, parts: [String], query: [String: String], json: DemoJSON) -> (payload: Any, status: Int) {
        guard method == "GET" else {
            if parts.last == "mandar" { return (dj(["destino": json["destino"] ?? "servicio", "id": 0, "folio": "SV-0042"]), 201) }
            return (dj(["id": 501]), 200)
        }
        switch parts.count > 1 ? parts[1] : "" {
        case "resumen":
            return (dj(["prospectosMios": 2, "prospectosSinDueno": 1, "oportunidades": 3, "valorAbierto": 486_000, "seguimientosHoy": 1,
                        "veEquipo": true]), 200)
        case "prospectos":
            guard query["estado"] == "abiertos" else { return (dj(["veEquipo": true, "filas": [DemoJSON]()]), 200) }
            let filas = query["vista"] == "sin_dueno" ? sinDuenoDemo() : query["vista"] == "equipo" ? prospectosDemo() + sinDuenoDemo() : prospectosDemo()
            return (dj(["veEquipo": true, "puedes": dj(["proyecto": true, "servicio": true]), "filas": filas]), 200)
        case "embudo":
            let contacto = [oportunidadDemo(601, "Cámaras para la planta de Huejotzingo", "Luis Mora · Textiles Atlixco", 96_000, cierra: 20)]
            let cotizada = [
                oportunidadDemo(602, "Control de acceso en oficinas", "Karla Díaz · Grupo Loma", 210_000, cierra: 8),
                oportunidadDemo(603, "Renovación de red", "Colegio Benavente", 180_000, cierra: -2),
            ]
            return (dj([
                "veEquipo": true,
                "abierto": dj(["cuantas": 3, "total": 486_000, "esperado": 204_600]),
                "columnas": [
                    dj(["etapa": "DISCOVERY", "etiqueta": "Primer contacto", "cuantas": 1, "total": 96_000, "oportunidades": contacto]),
                    dj(["etapa": "PROPOSAL", "etiqueta": "Cotización enviada", "cuantas": 2, "total": 390_000, "oportunidades": cotizada]),
                ],
                "ganadas": dj(["cuantas": 1, "total": 74_500]),
            ]), 200)
        case "seguimientos":
            var s = seguimientoDemo(9001, "llamada", 0, "Confirmar el día de la visita")
            s["quien"] = "Ana Ruiz · Bodegas del Sur"
            s["telefono"] = "2221234567"
            s["lleva"] = yoDemo
            s["mio"] = true
            return (dj(["filas": [s]]), 200)
        default:
            return (DemoJSON(), 200)
        }
    }

    /// `operativo/prospectos`: los mismos, con a dónde se pueden mandar.
    func fxProspectosDeOperativo() -> DemoJSON {
        dj(["puedes": dj(["proyecto": true, "servicio": true]), "filas": prospectosDemo() + sinDuenoDemo()])
    }
}
