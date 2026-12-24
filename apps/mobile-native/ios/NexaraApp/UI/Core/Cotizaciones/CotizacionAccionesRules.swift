import Foundation

/// Las acciones de seguimiento que la web ofrece en la ficha de una cotización y la app no tenía (`planDeAcciones` de
/// `apps/web/lib/cotizaciones-detalle.ts`): marcar como revisada, pasar a un compañero, retomar como borrador y
/// descartar. La API ya las soporta (`POST cotizaciones/:id/revisar`, `GET cotizaciones/companeros` y
/// `POST cotizaciones/:id/asignar`, `PUT cotizaciones/:id { status: "BORRADOR" }` y `POST cotizaciones/:id/rechazar`) y
/// decide en última instancia: un 400 o un 403 se enseña tal cual. Aquí solo se ordena qué se ofrece en cada estado.
///
/// Editar vive en `EditarCotizacionRules` (24-12-2026): una retomada queda como borrador y se edita aquí mismo.
enum CotizacionAccionesRules {

    enum Accion: String, CaseIterable, Identifiable {
        case pasar
        case apoyo
        case crearProyecto
        case revisar
        case retomar
        case descartar

        var id: String { rawValue }

        /// Las palabras de la web (`ETIQUETA` de `DetalleCotizacion.tsx`).
        var titulo: String {
            switch self {
            case .pasar: return "Pasar a un compañero"
            case .apoyo: return "Pedirle apoyo a alguien"
            case .crearProyecto: return "Crear proyecto"
            case .revisar: return "Marcar como revisada"
            case .retomar: return "Retomar como borrador"
            case .descartar: return "Descartar"
            }
        }

        var subtitulo: String {
            switch self {
            case .pasar: return "Le llega el aviso; el folio no cambia."
            case .apoyo: return "Le llega como actividad, solo para esta cotización."
            case .crearProyecto: return "Con las partidas como alcance; de él sale la factura."
            case .revisar: return "Queda registrado que la revisaste."
            case .retomar: return "Vuelve a borrador, para editarla y volver a mandarla."
            case .descartar: return "Nunca salió: queda con su motivo."
            }
        }

        var icono: String {
            switch self {
            case .pasar: return "person.2"
            case .apoyo: return "person.badge.plus"
            case .crearProyecto: return "folder.badge.plus"
            case .revisar: return "eye"
            case .retomar: return "arrow.uturn.backward.circle"
            case .descartar: return "trash"
            }
        }

        /// Lo que no se puede deshacer de un toque se pinta como destructivo.
        var esDestructiva: Bool { self == .descartar }
    }

    /// Qué se ofrece según el estado, en el orden de la web: un borrador se pasa, se revisa o se descarta; una enviada
    /// solo se revisa (lo suyo es «La ganamos» / «La perdimos»); una perdida o vencida se retoma; una ganada ya no
    /// cambia.
    /// `puedeAsignar`: pedir apoyo deja una actividad, y el servidor solo se lo permite a quien reparte trabajo.
    static func acciones(_ detalle: CotizacionDetalle, puedeAsignar: Bool = false) -> [Accion] {
        porEstado(detalle).filter { $0 != .apoyo || puedeAsignar }
    }

    /// Como `puedeGestionarActividades` del servidor.
    static func puedeAsignar(superAdmin: Bool, permisos: [String], rol: String?) -> Bool {
        superAdmin || permisos.contains("activities.manage") || permisos.contains("console.admin")
            || (rol ?? "").trimmingCharacters(in: .whitespaces).lowercased() == "enc_soporte"
    }

    private static func porEstado(_ detalle: CotizacionDetalle) -> [Accion] {
        switch CotizacionesRules.estado(detalle.estado) {
        case .borrador: return [.pasar, .apoyo, .revisar, .descartar]
        case .enviada: return [.revisar]
        case .rechazada, .vencida: return [.retomar, .revisar]
        // Si su proyecto no se pudo crear al ganarla, se crea ahora (como en la web).
        case .aprobada:
            if let hilo = detalle.hilo, hilo.proyecto == nil { return [.crearProyecto] }
            return []
        case .desconocido: return []
        }
    }

    // MARK: Avisos

    static let avisoRevisada = "Quedaste registrado como «Revisó»."
    static let avisoPasada = "Se la pasaste a tu compañero y ya le llegó el aviso."
    static let avisoApoyo = "Le llegó la actividad, con esta cotización abierta."
    static func avisoDeProyecto(_ error: String?) -> String {
        let motivo = (error ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return motivo.isEmpty ? "Se creó su proyecto." : "El proyecto no se pudo crear: \(motivo)"
    }

    static let avisoRetomada = "Quedó como borrador. Ya puedes editarla."
    static let avisoDescartada = "Cotización descartada."

    // MARK: Pasar a un compañero

    /// El servidor deja la nota en 500 letras (`MAX_NOTA`).
    static let notaMaxima = 500
    /// Lo que se le pide a quien apoya va como indicaciones de su actividad.
    static let notaDeApoyoMaxima = 1_000

    /// Por qué «Pasar» está apagado (la hoja lo dice), o `nil` si ya puede.
    static func faltaParaPasar(elegido: Int?, hayCompaneros: Bool) -> String? {
        if !hayCompaneros { return "No hay nadie más que pueda cotizar ahora mismo." }
        return elegido == nil ? "Elige a quién se la pasas." : nil
    }

    /// «Ana López · Ventas», o solo el nombre.
    static func lineaDeCompanero(_ companero: CotizacionCompanero) -> String {
        let puesto = (companero.puesto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return puesto.isEmpty ? companero.nombre : "\(companero.nombre) · \(puesto)"
    }

    // MARK: Descartar

    /// El mismo mínimo de la API para rechazar (`RechazarCotizacionDto`): 5 letras.
    static func faltaParaDescartar(motivo: String) -> String? {
        CotizacionesRules.motivoDeDescarteValido(motivo)
            ? nil
            : "Escribe el motivo (al menos \(CotizacionesRules.motivoMinimoDePerdida) letras)."
    }
}

extension CotizacionesRules {
    /// Descartar un borrador usa el mismo `rechazar` que «La perdimos», con un motivo escrito.
    static func motivoDeDescarteValido(_ motivo: String) -> Bool {
        motivoDePerdidaValido(motivo)
    }
}
