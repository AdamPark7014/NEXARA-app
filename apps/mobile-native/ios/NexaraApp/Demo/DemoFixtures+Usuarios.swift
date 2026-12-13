import Foundation

// Usuarios de la demostración (`GET users`, solo consulta): una cuenta para cada foco de `/erp/users`.

extension DemoStore {
    /// Cada persona del demo con un acceso distinto: hoy, ayer, nunca, hace 45 días, bloqueada y riesgo alto.
    func fxCuentas(now: Date) -> [DemoJSON] {
        let hora: TimeInterval = 3_600
        let dia: TimeInterval = 86_400
        return DemoData.people.enumerated().map { i, p in
            var cuenta: DemoJSON = [
                "id": p.id,
                "nombre": p.nombre,
                "email": p.email,
                "isActive": true,
                "employeeNumber": String(format: "NX-%03d", p.id % 1000),
                "role": ["id": 10 + i, "nombre": p.puesto],
                "department": ["id": 20 + i, "nombre": p.departamento],
                "mfaEnabled": i % 3 == 0,
                "riskLevel": "low",
                "activeSessions": i % 2,
            ]
            if let jefe = p.managerId { cuenta["manager"] = ["id": jefe, "nombre": DemoData.person(jefe).nombre] }
            switch i % 6 {
            case 0: cuenta["lastLoginAt"] = DemoClock.iso(now.addingTimeInterval(-2 * hora)); cuenta["lastLoginDevice"] = "iPhone"
            case 1: cuenta["lastLoginAt"] = DemoClock.iso(now.addingTimeInterval(-dia)); cuenta["lastLoginDevice"] = "Android"
            case 2: break // Nunca ha entrado.
            case 3: cuenta["lastLoginAt"] = DemoClock.iso(now.addingTimeInterval(-45 * dia))
            case 4:
                cuenta["lastLoginAt"] = DemoClock.iso(now.addingTimeInterval(-3 * dia))
                cuenta["lockedUntil"] = DemoClock.iso(now.addingTimeInterval(2 * hora))
            default:
                cuenta["lastLoginAt"] = DemoClock.iso(now.addingTimeInterval(-5 * hora))
                cuenta["riskLevel"] = "high"
            }
            return cuenta
        }
    }
}
