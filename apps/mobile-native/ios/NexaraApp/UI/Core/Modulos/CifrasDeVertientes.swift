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

    /// Las partes de una línea de cifras que NO valen cero (Ola 2, 19-12-2026: «0 en obra · 0 por cerrar · 0 en riesgo» no
    /// informa nada): «0 en obra · 2 por cerrar · 0 en riesgo» → [«2 por cerrar»]. Una parte que no empieza con número se
    /// conserva. Vacía si todo vale cero: quien llama pone entonces su frase de siempre.
    static func sinCeros(_ linea: String) -> [String] {
        linea.components(separatedBy: " · ")
            .map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { parte in
                guard let primera = parte.split(separator: " ").first else { return false }
                return Int(primera) != 0
            }
    }

    /// Lo mismo, listo para escribirse: «2 por cerrar · 1 en riesgo»; nil si todo vale cero.
    static func lineaSinCeros(_ linea: String) -> String? {
        let partes = sinCeros(linea)
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    static func proyectos(_ filas: [ProyectoResumenFila]) -> Cifras {
        let activos = filas.filter { $0.status == "ACTIVE" }
        let porCerrar = activos.filter { ($0.resumen?.avance?.porcentaje ?? 0) >= 90 }.count
        let enRiesgo = activos.filter { p in
            let salud = p.resumen?.salud ?? ""
            return p.resumen?.enRiesgo == true || salud == "RETRASADO" || salud == "EN_RIESGO"
        }.count
        // Sin fechas no se sabe si va en riesgo: «0 en riesgo» sonaba a que todo iba bien.
        // A quien ve la ficha completa le llega INCOMPLETO en vez de SIN_PLAN: es la misma obra sin fecha.
        let sinFecha = activos.filter { p in
            let salud = p.resumen?.salud ?? ""
            return salud == "SIN_PLAN" || (salud == "INCOMPLETO" && (p.endDate ?? "").isEmpty)
        }.count
        let ultima = enRiesgo == 0 && sinFecha > 0 ? "\(sinFecha) sin fecha" : "\(enRiesgo) en riesgo"
        return Cifras(linea: "\(activos.count) en obra · \(porCerrar) por cerrar · \(ultima)")
    }

    /// nil si el panel no trae clientes (técnico o API vieja).
    static func servicios(_ panel: ServiciosPanel) -> Cifras? {
        guard let clientes = panel.clientes else { return nil }
        let tickets = clientes.reduce(0) { $0 + ($1.abiertos ?? 0) }
        var partes = ["\(clientes.count) \(clientes.count == 1 ? "cliente" : "clientes")", "\(tickets) \(tickets == 1 ? "ticket abierto" : "tickets abiertos")"]
        if let archivados = panel.archivados { partes.append("\(archivados) \(archivados == 1 ? "anterior" : "anteriores")") }
        return Cifras(linea: partes.joined(separator: " · "))
    }

    /// Comercial (18-12-2026), del resumen del módulo Operativo: «12 clientes finales · 4 ventas abiertas · 0 prospectos».
    static func comercial(_ r: OperativoResumen) -> Cifras {
        let c = r.clientesFinales ?? 0, v = r.comercialAbiertas ?? 0, p = r.prospectos ?? 0
        return Cifras(linea: "\(c) \(c == 1 ? "cliente final" : "clientes finales") · \(v) \(v == 1 ? "venta abierta" : "ventas abiertas") · \(p) \(p == 1 ? "prospecto" : "prospectos")")
    }

    /// Operativo cuenta lo interno, como la web desde el 18-12: tareas (las abiertas del módulo si llegan), traslados
    /// y lo que va tarde; el detalle sigue diciendo cuántas hay de cada tipo.
    static func operativo(_ tablero: TeamBoardResponse, tareasAbiertas: Int? = nil) -> Cifras {
        var unicas: [Int: TeamBoardOpenActivity] = [:]
        var orden: [Int] = []
        for u in tablero.users {
            for a in u.openActivities ?? [] where unicas[a.id] == nil {
                unicas[a.id] = a
                orden.append(a.id)
            }
        }
        let abiertas = orden.compactMap { unicas[$0] }
        var tarde = 0
        var porTipo: [ClaseDeActividad: Int] = [:]
        var trasladosInternos = 0
        for a in abiertas {
            let tipo = ClaseDeActividad.deQueEs(a) ?? .tarea
            porTipo[tipo, default: 0] += 1
            // Un traslado de un proyecto o cliente va en su área: Operativo cuenta solo los internos (como la web).
            let interna = (a.vertiente ?? "OPERATIVO").uppercased() == "OPERATIVO" && (tipo == .traslado || tipo == .tarea)
            if tipo == .traslado && interna { trasladosInternos += 1 }
            // Lo atrasado de un proyecto, un servicio o una venta se ve en su área: aquí mandaba a una lista donde no estaba.
            if interna && a.deQueEs?.uppercased() != "COMERCIAL" && a.atrasada == true { tarde += 1 }
        }
        let tipos: [ClaseDeActividad] = [.proyecto, .servicio, .traslado, .tarea]
        let detalle = tipos.compactMap { t -> String? in
            guard let n = porTipo[t], n > 0 else { return nil }
            return "\(t.etiqueta) \(n)"
        }.joined(separator: " · ")
        let tareas = tareasAbiertas ?? porTipo[.tarea] ?? 0
        let traslados = trasladosInternos
        return Cifras(
            linea: "\(tareas) \(tareas == 1 ? "tarea" : "tareas") · \(traslados) \(traslados == 1 ? "traslado" : "traslados") · \(tarde) \(tarde == 1 ? "va" : "van") tarde",
            detalle: detalle.isEmpty ? nil : detalle
        )
    }
}
