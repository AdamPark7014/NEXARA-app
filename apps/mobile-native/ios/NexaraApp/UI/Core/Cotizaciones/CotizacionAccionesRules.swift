import Foundation

/// Las acciones de seguimiento que la web ofrece en la ficha de una cotización y la app no tenía (`planDeAcciones` de
/// `apps/web/lib/cotizaciones-detalle.ts`): marcar como revisada, pasar a un compañero, retomar como borrador y
/// descartar. La API ya las soporta (`POST cotizaciones/:id/revisar`, `GET cotizaciones/companeros` y
/// `POST cotizaciones/:id/asignar`, `PUT cotizaciones/:id { status: "BORRADOR" }` y `POST cotizaciones/:id/rechazar`) y
/// decide en última instancia: un 400 o un 403 se enseña tal cual. Aquí solo se ordena qué se ofrece en cada estado.
///
/// Crear una revisión y editar partidas siguen siendo de la computadora: sin editor en el teléfono, retomar una
/// cotización solo sirve para pasarla a un compañero o para que se edite allá, y la pantalla lo dice.
enum CotizacionAccionesRules {

    enum Accion: String, CaseIterable, Identifiable {
        case pasar
        case revisar
        case retomar
        case descartar

        var id: String { rawValue }

        /// Las palabras de la web (`ETIQUETA` de `DetalleCotizacion.tsx`).
        var titulo: String {
            switch self {
            case .pasar: return "Pasar a un compañero"
            case .revisar: return "Marcar como revisada"
            case .retomar: return "Retomar como borrador"
            case .descartar: return "Descartar"
            }
        }

        var subtitulo: String {
            switch self {
            case .pasar: return "Le llega el aviso; el folio no cambia."
            case .revisar: return "Queda registrado que la revisaste."
            case .retomar: return "Vuelve a borrador; se edita desde la computadora."
            case .descartar: return "Nunca salió: queda con su motivo."
            }
        }

        var icono: String {
            switch self {
            case .pasar: return "person.crop.circle.badge.arrow.right"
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
    static func acciones(_ detalle: CotizacionDetalle) -> [Accion] {
        switch CotizacionesRules.estado(detalle.estado) {
        case .borrador: return [.pasar, .revisar, .descartar]
        case .enviada: return [.revisar]
        case .rechazada, .vencida: return [.retomar, .revisar]
        case .aprobada, .desconocido: return []
        }
    }

    // MARK: Avisos

    static let avisoRevisada = "Quedaste registrado como «Revisó»."
    static let avisoPasada = "Se la pasaste a tu compañero y ya le llegó el aviso."
    static let avisoRetomada = "Quedó como borrador. Para editarla, usa la computadora."
    static let avisoDescartada = "Cotización descartada."

    // MARK: Pasar a un compañero

    /// El servidor deja la nota en 500 letras (`MAX_NOTA`).
    static let notaMaxima = 500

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
