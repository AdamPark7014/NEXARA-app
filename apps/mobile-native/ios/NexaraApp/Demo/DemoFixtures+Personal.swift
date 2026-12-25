import Foundation

// Personal en la demostración: altas y bajas (`users/delegated`, `users/bajas`) y los registros de `hr/*`. Sin datos reales.

extension DemoStore {
    private func fxEmpleado(_ p: DemoPerson) -> DemoJSON { dj(["id": p.id, "nombre": p.nombre, "isActive": true]) }

    /// `nil` = no es de personal: lo contesta quien sigue.
    func fxPersonal(method: String, parts: [String]) -> Any? {
        let sub = parts.count > 1 ? parts[1] : ""
        switch sub {
        case "delegated":
            if parts.count > 2, parts[2] == "contexto" {
                return dj([
                    "formulario": "completo", "puede": true, "telefonoObligatorio": false,
                    "tipos": [
                        dj(["roleKey": "arquitecto", "etiqueta": "Arquitecto (encargado de obra)",
                            "partes": ["erp-proyectos", "erp-videovigilancia", "erp-cotizaciones", "erp-vehiculos", "viatics-admin"]]),
                        dj(["roleKey": "tecnico", "etiqueta": "Técnico", "partes": ["erp-vehiculos", "viatics-admin"]]),
                        dj(["roleKey": "soporte", "etiqueta": "Soporte", "partes": ["erp-vehiculos", "viatics-admin"]]),
                    ],
                    "partes": [
                        dj(["id": "erp-proyectos", "etiqueta": "Proyectos", "ayuda": "Fechas, cronograma, equipo y documentos de cada proyecto"]),
                        dj(["id": "erp-videovigilancia", "etiqueta": "Diseños de cámaras", "ayuda": "Cámaras sobre el plano, cobertura y propuesta"]),
                        dj(["id": "erp-cotizaciones", "etiqueta": "Cotizaciones", "ayuda": "Hacer, enviar y seguir propuestas"]),
                        dj(["id": "erp-vehiculos", "etiqueta": "Vehículos", "ayuda": "Pedir un vehículo, entregarlo y recibirlo"]),
                        dj(["id": "viatics-admin", "etiqueta": "Viáticos", "ayuda": "Pedir, repartir y comprobar viáticos"]),
                    ],
                    "departamentos": [dj(["id": 20, "nombre": "Operaciones"]), dj(["id": 21, "nombre": "Soporte"])],
                    "jefes": DemoData.people.map { fxEmpleado($0) },
                    "equipo": DemoData.people.dropFirst().map { p in
                        dj(["id": p.id, "nombre": p.nombre, "telefono": "222 000 0000", "roleKey": "tecnico", "departmentId": 20, "activo": true])
                    },
                ])
            }
            return dj(["id": 990, "nombre": "Persona nueva", "email": "persona.nueva@aurora.example"])
        case "bajas": return method == "GET" ? [DemoJSON]() as Any : dj(["ok": true])
        case "orgchart":
            func rama(_ jefe: Int?) -> [DemoJSON] {
                DemoData.people.filter { $0.managerId == jefe }.map { p in
                    dj(["id": p.id, "nombre": p.nombre, "puesto": p.puesto, "managerId": p.managerId as Any? ?? NSNull(),
                        "department": dj(["id": 20, "nombre": p.departamento]), "children": rama(p.id)])
                }
            }
            return rama(nil)
        case "hr-staff": return DemoData.people.map { fxEmpleado($0) }
        default:
            guard parts.count > 2, Int(sub) != nil else { return nil }
            return dj(["ok": true, "cotizaciones": [DemoJSON]()])
        }
    }

    func fxRegistrosPersonal(method: String, parts: [String], now: Date) -> Any {
        let gente = DemoData.people
        func quien(_ i: Int) -> DemoJSON { fxEmpleado(gente[i % gente.count]) }
        guard method == "GET" else {
            return parts[1] == "archivos" ? dj(["url": "/uploads/user-docs/rh-demo.pdf"]) : dj(["ok": true, "id": 9700, "aplicadas": 1])
        }
        let hoy = DemoClock.iso(now)
        switch parts[1] {
        case "expediente":
            return dj([
                "laborales": dj(["puesto": "Técnico de CCTV", "area": "Operaciones", "tipoContrato": "Planta", "estadoRRHH": "Activo",
                                 "fechaIngreso": "2025-03-03T12:00:00.000Z", "manager": quien(0)]),
                "sensibles": dj(["telefono": "222 000 0000", "rfc": "XAXX010101000", "sueldoSemanal": "2800", "ciudad": "Puebla"]),
                "documentos": [dj(["id": 9731, "tipo": "INE", "archivoUrl": "/uploads/user-docs/rh-demo.pdf", "expiresAt": "2030-12-31T12:00:00.000Z"])],
                "timeline": [dj(["id": 9741, "tipo": "ALTA", "createdAt": hoy, "actor": quien(0)])],
                "solicitudesPendientes": [dj(["id": 9751, "tipo": "AJUSTE_SUELDO", "payload": dj(["sueldoAnterior": 2800, "sueldoNuevo": 3200])])],
                "permisosVista": dj(["sensibles": true, "puedeEditar": true]),
            ])
        case "incidencias":
            return [
                dj(["id": 9701, "userId": gente[1].id, "fecha": hoy, "tipo": "RETARDO", "concepto": "Llegó 25 minutos tarde", "estado": "REGISTRADA", "user": quien(1)]),
                dj(["id": 9702, "userId": gente[2].id, "fecha": hoy, "tipo": "BONO", "concepto": "Apoyo en sábado", "monto": "500", "estado": "APLICADA", "user": quien(2)]),
            ]
        case "medidas-disciplinarias":
            return [dj(["id": 9711, "tipo": "AMONESTACION_ESCRITA", "estado": "NOTIFICADA", "createdAt": hoy, "user": quien(2),
                        "hechos": "No usó el casco ni el arnés durante la instalación en altura."])]
        case "reviews":
            return [
                dj(["id": 9761, "period": "QUARTERLY", "reviewDate": hoy, "overallRating": 4, "status": "DRAFT", "user": quien(1), "reviewer": quien(0),
                    "strengths": "Entrega limpio y a tiempo.", "goals": "Certificarse en fibra óptica."]),
                dj(["id": 9762, "period": "QUARTERLY", "reviewDate": hoy, "overallRating": 5, "status": "SUBMITTED", "user": quien(2), "reviewer": quien(0),
                    "strengths": "Explica bien al cliente lo que se hizo."]),
            ]
        case "cargos-perdida":
            return [dj(["id": 9721, "montoTotal": "1200", "estado": "PENDIENTE_DIRECCION", "createdAt": hoy, "user": quien(1),
                        "hechos": "Se extravió un multímetro del kit en la obra.", "descargo": "Lo dejé en la caja de la camioneta.",
                        "planCuotasJson": dj(["cuotas": [dj(["semanaIso": "2026-12-28", "monto": 600.0]), dj(["semanaIso": "2027-01-04", "monto": 600.0])]])])]
        default: return [DemoJSON]()
        }
    }

    /// Incidencias y sanciones: el tablero, las propias y una por dentro (la misma forma que contesta el servidor).
    func fxIncidenciasRh(method: String, parts: [String], now: Date) -> Any {
        let gente = DemoData.people
        let hoy = NxHoraMexico.hoy()
        func persona(_ i: Int) -> DemoJSON {
            let p = gente[i % gente.count]
            return dj(["id": p.id, "nombre": p.nombre, "jefe": "Luis"])
        }
        func fila(_ id: Int, _ i: Int, _ titulo: String, _ clave: String, _ texto: String, _ tono: String) -> DemoJSON {
            dj(["id": id, "titulo": titulo, "fecha": hoy, "persona": persona(i), "conVersion": id == 9781,
                "situacion": dj(["clave": clave, "texto": texto, "tono": tono])])
        }
        let abiertas = [
            fila(9781, 1, "Llegó 45 minutos tarde", "POR_DECIDIR", "Por decidir", "warning"),
            fila(9782, 2, "Faltó sin avisar", "CON_DIRECCION", "Con Dirección", "info"),
            fila(9783, 3, "Actividad sin cerrar", "CERRADA", "Solo registro", "neutral"),
        ]
        if method == "GET", parts.last == "tablero" {
            return dj(["mes": String(hoy.prefix(7)), "acceso": dj(["autoriza": true, "yo": 0]), "incidencias": abiertas])
        }
        if method == "GET", parts.count == 2 {
            return dj(["mes": String(hoy.prefix(7)), "tieneGente": true, "mias": [DemoJSON](), "equipo": abiertas])
        }
        return dj([
            "id": 9781, "titulo": "Llegó 45 minutos tarde", "fecha": hoy, "levanto": "la levantó Asistencia", "persona": persona(1),
            "situacion": dj(["clave": "POR_DECIDIR", "texto": "Por decidir", "tono": "warning"]),
            "hechos": [dj(["at": DemoClock.iso(now), "titulo": "Registró su entrada", "texto": "45 minutos después de las 10:00"])],
            "en90Dias": 2, "delMismoTipo": 1, "versionPedida": true,
            "version": dj(["pedidaAt": DemoClock.iso(now), "texto": "Hubo un choque en la autopista y avisé por el chat."]),
            "laVen": ["Luis", "Dirección", "tú"], "autoriza": true,
            "puede": dj(["decidir": true, "pedirVersion": false]),
            "opciones": [
                dj(["clave": "SOLO_REGISTRO", "titulo": "Solo dejarla registrada", "texto": "Queda en su expediente."]),
                dj(["clave": "LLAMADA_ATENCION", "titulo": "Llamada de atención por escrito", "texto": "Se prepara la hoja para su firma."]),
                dj(["clave": "DESCUENTO", "titulo": "Descuento", "texto": "", "noProcede": "Un retardo no se descuenta: sí trabajó ese día."]),
            ],
        ])
    }
}
