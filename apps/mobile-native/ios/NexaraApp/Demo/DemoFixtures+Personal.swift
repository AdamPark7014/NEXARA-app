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
                    "tipos": [dj(["roleKey": "tecnico", "etiqueta": "Técnico"]), dj(["roleKey": "soporte", "etiqueta": "Soporte"])],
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
}
