import Foundation

/// Cifras de los cuadros grandes de «Módulos» (fila 1.3, maqueta «Inicio» aprobada por Adam el 16-12-2026): cada
/// cuadro trae tres números, de las mismas llamadas que ya usa cada módulo. Igual que la web
/// (`apps/web/lib/inicio-cifras.ts`). Sin datos no hay número: nunca un cero falso.
enum CifrasDeVertientes {
    struct Cifras: Equatable {
        /// «12 en obra · 2 por cerrar · 1 en riesgo».
        let linea: String
        /// Operativo: cuántas de cada tipo («Proyecto 8 · Traslado 2 · Tarea 5»); nil si no hay.
        var detalle: String? = nil
    }

    static func proyectos(_ filas: [ProyectoResumenFila]) -> Cifras {
        let activos = filas.filter { $0.status == "ACTIVE" }
        let porCerrar = activos.filter { ($0.resumen?.avance?.porcentaje ?? 0) >= 90 }.count
        let enRiesgo = activos.filter { p in
            let salud = p.resumen?.salud ?? ""
            return p.resumen?.enRiesgo == true || salud == "RETRASADO" || salud == "EN_RIESGO"
        }.count
        return Cifras(linea: "\(activos.count) en obra · \(porCerrar) por cerrar · \(enRiesgo) en riesgo")
    }

    /// nil si el panel no trae clientes (técnico o API vieja).
    static func servicios(_ panel: ServiciosPanel) -> Cifras? {
        guard let clientes = panel.clientes else { return nil }
        let tickets = clientes.reduce(0) { $0 + ($1.abiertos ?? 0) }
        var partes = ["\(clientes.count) \(clientes.count == 1 ? "cliente" : "clientes")", "\(tickets) \(tickets == 1 ? "ticket abierto" : "tickets abiertos")"]
        if let archivados = panel.archivados { partes.append("\(archivados) \(archivados == 1 ? "anterior" : "anteriores")") }
        return Cifras(linea: partes.joined(separator: " · "))
    }

    static func operativo(_ tablero: TeamBoardResponse) -> Cifras {
        var unicas: [Int: TeamBoardOpenActivity] = [:]
        var orden: [Int] = []
        var porRevisar = 0
        for u in tablero.users {
            porRevisar += u.enEsperaAprobacion ?? 0
            for a in u.openActivities ?? [] where unicas[a.id] == nil {
                unicas[a.id] = a
                orden.append(a.id)
            }
        }
        let abiertas = orden.compactMap { unicas[$0] }
        let tarde = abiertas.filter { $0.atrasada == true }.count
        var porTipo: [ClaseDeActividad: Int] = [:]
        for a in abiertas { porTipo[ClaseDeActividad.deQueEs(a) ?? .tarea, default: 0] += 1 }
        let tipos: [ClaseDeActividad] = [.proyecto, .servicio, .traslado, .tarea]
        let detalle = tipos.compactMap { t -> String? in
            guard let n = porTipo[t], n > 0 else { return nil }
            return "\(t.etiqueta) \(n)"
        }.joined(separator: " · ")
        return Cifras(
            linea: "\(abiertas.count) \(abiertas.count == 1 ? "abierta" : "abiertas") · \(porRevisar) por revisar · \(tarde) van tarde",
            detalle: detalle.isEmpty ? nil : detalle
        )
    }
}
