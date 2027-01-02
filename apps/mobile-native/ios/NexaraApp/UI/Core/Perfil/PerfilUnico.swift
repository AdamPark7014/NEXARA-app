import SwiftUI

// Perfil único de instaladores y soporte (reestructura 6.6). Espejo de `apps/web/lib/perfil-unico.ts`: la API junta en
// UNA respuesta (`GET me/perfil`) sus actividades, viáticos, vehículo, herramienta, kit y rendimiento; aquí solo se
// decide qué dice cada renglón. Si la API no pudo leer una parte, llega en `sinLeer` y se dice, en vez de un cero falso.

struct PerfilUnico: Decodable, Equatable {
    var campo: Bool?
    var actividades: Actividades?
    var viaticos: Viaticos?
    var vehiculo: Vehiculo?
    var herramienta: Herramienta?
    var kit: Kit?
    var rendimiento: Rendimiento?
    var sinLeer: [String]?

    struct Actividad: Decodable, Equatable {
        var id: Int?
        var titulo: String?
        var lugar: String?
    }

    struct Actividades: Decodable, Equatable {
        var abiertas: Int?
        var vencidas: Int?
        var enCurso: Actividad?
        var proximas: [Actividad]?
        /// Entregadas que esperan a su jefe; no cuentan como abiertas.
        var enRevision: Int?
    }

    struct Viaticos: Decodable, Equatable {
        var porComprobar: Double?
        var porComprobarCuantos: Int?
        var enTramite: Int?
        var enTramiteMonto: Double?
    }

    struct Vehiculo: Decodable, Equatable {
        var nombre: String?
        var placas: String?
        var estado: String?
        var hasta: String?
        /// Lo pidió y todavía nadie lo aprueba.
        var porAutorizar: Bool?
    }

    struct Pieza: Decodable, Equatable {
        var nombre: String?
        var devolverEl: String?
        var vencida: Bool?
    }

    struct Herramienta: Decodable, Equatable {
        var enMiPoder: Int?
        var vencidas: Int?
        var piezas: [Pieza]?
    }

    struct Kit: Decodable, Equatable {
        var piezas: Int?
        var nombres: [String]?
        var proximaInspeccion: String?
        var inspeccionVencida: Bool?
    }

    struct Rendimiento: Decodable, Equatable {
        var nivel: String?
        var medidas: Int?
        var noCumplidas: Int?
    }
}

extension MyProfileRepository {
    /// `GET me/perfil`: lo mío en una sola llamada.
    func perfilUnico() async throws -> PerfilUnico {
        let data = try await ApiClient.shared.get("me/perfil")
        return try JSONDecoder().decode(PerfilUnico.self, from: data)
    }
}

enum PerfilUnicoRules {
    enum Parte: String, CaseIterable {
        case actividades, viaticos, vehiculo, herramienta, kit, rendimiento

        var titulo: String {
            switch self {
            case .actividades: return "Actividades"
            case .viaticos: return "Viáticos"
            case .vehiculo: return "Vehículo"
            case .herramienta: return "Herramienta"
            case .kit: return "Kit"
            case .rendimiento: return "Rendimiento"
            }
        }
    }

    struct Renglon: Equatable, Identifiable {
        let parte: Parte
        let valor: String
        let detalle: String
        var aviso: String? = nil
        var tono: NxTone = .neutral
        var sinLeer = false
        var id: String { parte.rawValue }
    }

    private static let meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

    /// «17 dic», en el día de México (las fechas llegan en UTC).
    static func diaMes(_ iso: String?) -> String {
        guard let iso, !iso.isEmpty else { return "" }
        let conFraccion = ISO8601DateFormatter()
        conFraccion.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let sinFraccion = ISO8601DateFormatter()
        let fecha = conFraccion.date(from: iso) ?? sinFraccion.date(from: iso)
            ?? (iso.count >= 10 ? sinFraccion.date(from: String(iso.prefix(10)) + "T12:00:00Z") : nil)
        guard let fecha else { return "" }
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "America/Mexico_City") ?? .current
        let c = cal.dateComponents([.day, .month], from: fecha)
        guard let d = c.day, let m = c.month else { return "" }
        return "\(d) \(meses[m - 1])"
    }

    private static func plural(_ n: Int, _ uno: String, _ varios: String) -> String { "\(n) \(n == 1 ? uno : varios)" }

    private static func unir(_ partes: [String?]) -> String {
        partes.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
    }

    /// Los seis renglones, siempre en el mismo orden. Lo vencido ya lo marca la API.
    static func renglones(_ p: PerfilUnico) -> [Renglon] {
        let sinLeer = Set(p.sinLeer ?? [])
        return Parte.allCases.map { parte in
            if !sinLeer.contains(parte.rawValue), let r = cuerpo(parte, p) { return r }
            return Renglon(parte: parte, valor: "—", detalle: "No se pudo leer", sinLeer: true)
        }
    }

    /// Sin vehículo, herramienta o kit no hay nada que ver: esos renglones no se pintan. Lo que no se pudo leer, sí.
    static func visibles(_ lista: [Renglon]) -> [Renglon] {
        lista.filter { r in
            switch r.parte {
            case .vehiculo: return r.valor != "Ninguno"
            case .herramienta: return r.valor != "0"
            case .kit: return r.valor != "Sin kit"
            default: return true
            }
        }
    }

    /// El módulo que abre cada renglón, el mismo que en Android.
    static func modulo(_ parte: Parte) -> CoreExtraModule? {
        switch parte {
        case .viaticos: return .viaticos
        case .vehiculo: return .vehiculos
        case .herramienta, .kit: return .herramientas
        case .actividades, .rendimiento: return nil
        }
    }

    private static func cuerpo(_ parte: Parte, _ p: PerfilUnico) -> Renglon? {
        switch parte {
        case .actividades:
            guard let a = p.actividades else { return nil }
            let vencidas = a.vencidas ?? 0
            let detalle: String
            if let c = a.enCurso {
                detalle = unir(["En curso: \(c.titulo ?? "")", c.lugar])
            } else if let s = a.proximas?.first {
                detalle = unir(["Sigue: \(s.titulo ?? "")", s.lugar])
            } else if let n = a.enRevision, n > 0 {
                detalle = "\(n) en revisión"
            } else {
                detalle = "Sin actividades abiertas"
            }
            return Renglon(parte: parte, valor: String(a.abiertas ?? 0), detalle: detalle,
                           aviso: vencidas > 0 ? plural(vencidas, "vencida", "vencidas") : nil,
                           tono: vencidas > 0 ? .danger : .neutral)
        case .viaticos:
            guard let v = p.viaticos else { return nil }
            let monto = v.porComprobar ?? 0
            let cuantos = v.porComprobarCuantos ?? 0
            let tramite = v.enTramite ?? 0
            let partes = [cuantos > 0 ? "\(cuantos) por comprobar" : nil, tramite > 0 ? "\(tramite) en trámite" : nil]
            let detalle = unir(partes)
            // Sin nada por comprobar, «$0.00» junto a «1 en trámite» parecía que pidió cero.
            return Renglon(parte: parte, valor: Dinero.pesos(Dinero.deApi(monto > 0 ? monto : v.enTramiteMonto ?? 0)), detalle: detalle.isEmpty ? "Nada por comprobar" : detalle,
                           tono: monto > 0 ? .warning : .neutral)
        case .vehiculo:
            guard let v = p.vehiculo else { return Renglon(parte: parte, valor: "Ninguno", detalle: "Sin vehículo a tu nombre") }
            let estado: String
            switch v.estado {
            case "EN_USO": estado = v.hasta.map { "En uso hasta el \(diaMes($0))" } ?? "En uso"
            case "POR_RECOGER": estado = v.porAutorizar == true ? "Pedido, espera autorización" : "Por recoger"
            default: estado = "Asignado a tu nombre"
            }
            return Renglon(parte: parte, valor: v.nombre ?? "Vehículo", detalle: unir([v.placas, estado]))
        case .herramienta:
            guard let h = p.herramienta else { return nil }
            let enMiPoder = h.enMiPoder ?? 0
            guard enMiPoder > 0, let primera = h.piezas?.first else {
                return Renglon(parte: parte, valor: "0", detalle: "Sin herramienta prestada")
            }
            let vencidas = h.vencidas ?? 0
            if vencidas > 0 {
                return Renglon(parte: parte, valor: String(enMiPoder), detalle: "Devolver ya: \(primera.nombre ?? "")",
                               aviso: plural(vencidas, "vencida", "vencidas"), tono: .danger)
            }
            return Renglon(parte: parte, valor: String(enMiPoder),
                           detalle: "\(primera.nombre ?? ""), se devuelve el \(diaMes(primera.devolverEl))")
        case .kit:
            guard let k = p.kit else { return Renglon(parte: parte, valor: "Sin kit", detalle: "No tienes kit asignado") }
            let valor = plural(k.piezas ?? 0, "pieza", "piezas")
            if k.inspeccionVencida == true, let prox = k.proximaInspeccion {
                return Renglon(parte: parte, valor: valor, detalle: "Inspección pendiente desde el \(diaMes(prox))", tono: .warning)
            }
            let nombres = (k.nombres ?? []).prefix(3).joined(separator: ", ")
            let inspeccion = k.proximaInspeccion.map { "inspección el \(diaMes($0))" }
            let detalle = unir([nombres, inspeccion])
            return Renglon(parte: parte, valor: valor, detalle: detalle.isEmpty ? "Kit asignado" : detalle)
        case .rendimiento:
            guard let r = p.rendimiento else { return nil }
            let etiqueta: String?
            switch r.nivel {
            case "ALTO": etiqueta = "Alto"
            case "EN_TIEMPO": etiqueta = "En tiempo"
            case "BAJO": etiqueta = "Bajo"
            default: etiqueta = nil
            }
            let medidas = r.medidas ?? 0
            guard let etiqueta, medidas > 0 else {
                return Renglon(parte: parte, valor: "Sin medir", detalle: "Aún no hay actividades medidas esta semana")
            }
            let no = r.noCumplidas ?? 0
            return Renglon(parte: parte, valor: etiqueta,
                           detalle: unir(["\(plural(medidas, "medida", "medidas")) esta semana",
                                          no > 0 ? plural(no, "no cumplida", "no cumplidas") : nil]),
                           tono: r.nivel == "BAJO" ? .warning : .neutral)
        }
    }
}

enum PerfilUnicoEstado: Equatable {
    case cargando
    /// La API dice que no es de campo (dirección, administración): el bloque no se dibuja.
    case noAplica
    case listo([PerfilUnicoRules.Renglon])
    case error(String)
}

/// «Lo tuyo hoy»: seis renglones (actividades, viáticos, vehículo, herramienta, kit, rendimiento) arriba del perfil de
/// quien es de campo, como la web.
struct PerfilUnicoView: View {
    let estado: PerfilUnicoEstado
    /// `nil` = esta cuenta no abre ese módulo: el renglón se lee, pero no se toca.
    var abrir: (CoreExtraModule) -> (() -> Void)? = { _ in nil }
    var onReintentar: () -> Void = {}

    var body: some View {
        switch estado {
        // Mientras llega no se pinta nada: a dirección y administración (no son de campo) no les parpadea un bloque.
        case .noAplica, .cargando:
            EmptyView()
        case .error(let mensaje):
            NxAgrupada(titulo: "Lo tuyo hoy") {
                // Un toque vuelve a leer todo lo que falló en la pantalla, y al volver la señal se lee solo.
                NxFila(titulo: "No se pudo leer", subtitulo: mensaje, tituloColor: NxColors.fg, chevron: true, onClick: NxReintento.pedir) {
                    Text("Reintentar").font(NxType.bodySmall).foregroundStyle(NxColors.brand)
                }
            }
            .nxReintentaSolo(onReintentar)
        case .listo(let renglones):
            NxAgrupada(titulo: "Lo tuyo hoy") {
                ForEach(PerfilUnicoRules.visibles(renglones)) { r in
                    // Actividades no es un módulo de «Módulos» sino una pestaña: se entra por el mismo camino que un aviso.
                    let accion: (() -> Void)? = r.parte == .actividades
                        ? DeepLinkParser.parseWebPath("/erp/actividades?vista=mias").map { d in { DeepLinkCoordinator.shared.ingest(destination: d) } }
                        : PerfilUnicoRules.modulo(r.parte).flatMap { abrir($0) }
                    NxFila(titulo: "\(r.parte.titulo) · \(r.valor)", subtitulo: r.detalle,
                           tituloColor: r.sinLeer ? NxColors.muted : NxColors.fg,
                           chevron: accion != nil, onClick: accion) {
                        if let aviso = r.aviso {
                            NxStatusChip(text: aviso, tone: r.tono).fixedSize()
                        } else if r.tono == .warning {
                            Image(systemName: "exclamationmark.circle.fill")
                                .foregroundStyle(NxTone.warning.fg)
                                .accessibilityLabel("Pide atención")
                        }
                    }
                }
            }
            .accessibilityIdentifier("perfil-unico")
        }
    }
}
