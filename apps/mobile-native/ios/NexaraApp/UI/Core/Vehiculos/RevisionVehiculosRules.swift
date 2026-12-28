import SwiftUI

/// Reglas de pantalla de la bandeja «Revisión» de vehículos (gestora de vehículos y dirección). Espejo de
/// `apps/web/lib/vehiculos-revision.ts`, de las constantes de `apps/web/lib/vehiculos-captura.ts` y del
/// `RevisionVehiculosRules.kt` de Android. La regla de negocio vive en la API (`danos-vehiculo.service.ts`):
/// aquí solo se decide qué se enseña y con qué palabras. Todo es puro y se prueba sin pantalla.
enum RevisionVehiculosRules {

    // MARK: Quién ve la bandeja

    /// El permiso que piden `GET vehicles/danos`, `PATCH vehicles/danos/:id` y las rutas de incidencias.
    static let permisoRevisar = "vehicles.review"

    /// `vehicles.review` (o dirección, que lo trae todo: el superadmin pasa cualquier candado). Es una pista
    /// para no ofrecer lo que el servidor va a negar; su 403 sigue mandando.
    static func puedeRevisar(isSuperAdmin: Bool, permisos: [String]) -> Bool {
        if isSuperAdmin { return true }
        return permisos.contains {
            $0.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() == permisoRevisar
        }
    }

    static func puedeRevisar(_ usuario: SessionUser?) -> Bool {
        guard let usuario else { return false }
        return puedeRevisar(isSuperAdmin: usuario.isSuperAdmin, permisos: usuario.permissions)
    }

    /// Cobrarle el daño al responsable lo decide dirección: la API solo lo deja al superadmin.
    static func puedeDecidirCobro(isSuperAdmin: Bool) -> Bool { isSuperAdmin }

    // MARK: Daños que propone la IA

    /// `severidad` de un hallazgo: `leve` · `media` · `grave`. Lo que no se entienda se lee como leve.
    enum Severidad: Equatable {
        case leve, media, grave

        var etiqueta: String {
            switch self {
            case .leve: return "Leve (estético)"
            case .media: return "Media (requiere taller)"
            case .grave: return "Grave (seguridad o uso)"
            }
        }

        /// Para el chip: sin el paréntesis.
        var etiquetaCorta: String {
            switch self {
            case .leve: return "Leve"
            case .media: return "Media"
            case .grave: return "Grave"
            }
        }

        var tono: NxTone {
            switch self {
            case .leve: return .neutral
            case .media: return .warning
            case .grave: return .danger
            }
        }
    }

    static func severidad(_ clave: String?) -> Severidad {
        switch (clave ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased() {
        case "grave": return .grave
        case "media": return .media
        default: return .leve
        }
    }

    /// Por qué no es un daño nuevo (`PATCH vehicles/danos/:id` con `accion = descartar`).
    static let motivosDescarte: [(valor: String, etiqueta: String)] = [
        (valor: "YA_ESTABA", etiqueta: "Ya estaba al salir"),
        (valor: "REFLEJO_O_SUCIEDAD", etiqueta: "Reflejo, sombra o suciedad"),
        (valor: "NO_ES_DANO", etiqueta: "No es un daño"),
        (valor: "OTRO", etiqueta: "Otro"),
    ]

    /// Quién paga un daño confirmado.
    static let quienPaga: [(valor: String, etiqueta: String)] = [
        (valor: "EMPRESA", etiqueta: "Empresa"),
        (valor: "RESPONSABLE", etiqueta: "Responsable (lo aprueba dirección)"),
        (valor: "SEGURO", etiqueta: "Seguro"),
    ]

    /// Lo que se manda si la persona no elige otra cosa.
    static let quienPagaPorOmision = "EMPRESA"

    /// «Responsable (lo aprueba dirección)» → «Responsable»: la explicación sobra en una fila.
    static func etiquetaQuienPaga(_ valor: String?) -> String {
        guard let encontrada = quienPaga.first(where: { $0.valor == valor })?.etiqueta else {
            return limpio(valor) ?? "—"
        }
        return encontrada.components(separatedBy: " (").first ?? encontrada
    }

    /// «1 daño por revisar», «3 daños por revisar» o «Nada por revisar».
    static func encabezadoDanos(_ cantidad: Int) -> String {
        switch cantidad {
        case ...0: return "Nada por revisar"
        case 1: return "1 daño por revisar"
        default: return "\(cantidad) daños por revisar"
        }
    }

    /// «1 cobro por aprobar» / «3 cobros por aprobar»; `nil` si no hay ninguno.
    static func cobrosPorAprobarTexto(_ cantidad: Int) -> String? {
        switch cantidad {
        case ...0: return nil
        case 1: return "1 cobro por aprobar"
        default: return "\(cantidad) cobros por aprobar"
        }
    }

    /// «Confianza 87 %» (la IA puede equivocarse: la persona decide). `nil` si no hay cifra legible.
    static func confianzaTexto(_ confianza: Double?) -> String? {
        guard let confianza, confianza.isFinite, confianza >= 0, confianza <= 1 else { return nil }
        return "Confianza \(NxFormat.percent(Int((confianza * 100).rounded())))"
    }

    /// La unidad del hallazgo: la ficha viva o, si ya no está, el nombre que quedó en el control.
    static func unidadTexto(_ h: HallazgoDanoVehiculo) -> String {
        limpio(h.control?.vehiculo?.nombre) ?? limpio(h.control?.nombreVehiculo) ?? "Unidad"
    }

    /// «TXA-12-34 · Diego Ramírez · 4 dic, 09:30».
    static func contextoHallazgo(_ h: HallazgoDanoVehiculo, ahora: Date = NxClock.now) -> String {
        let control = h.control
        let partes: [String?] = [
            limpio(control?.vehiculo?.placas) ?? limpio(control?.placasVehiculo),
            limpio(control?.encargado?.nombre) ?? limpio(control?.solicitante?.nombre),
            FlotillaRules.fechaHora(iso: control?.fechaFin ?? h.createdAt, ahora: ahora),
        ]
        return partes.compactMap { $0 }.joined(separator: " · ")
    }

    /// «Parte frontal: rayón en la salpicadera».
    static func descripcionHallazgo(_ h: HallazgoDanoVehiculo) -> String {
        [limpio(h.etiquetaZona), limpio(h.descripcion)].compactMap { $0 }.joined(separator: ": ")
    }

    /// «AN-1042 · Cambio de cámaras»: la actividad del hallazgo, si la hay.
    static func actividadTexto(_ h: HallazgoDanoVehiculo) -> String? {
        let partes = [limpio(h.control?.actividad?.anNumber), limpio(h.control?.actividad?.titulo)].compactMap { $0 }
        return partes.isEmpty ? nil : partes.joined(separator: " · ")
    }

    /// Quien llevó la unidad: a él se le abre la incidencia al confirmar.
    static func responsableTexto(_ h: HallazgoDanoVehiculo) -> String {
        limpio(h.control?.encargado?.nombre) ?? limpio(h.control?.solicitante?.nombre) ?? "quien llevó la unidad"
    }

    /// El responsable por defecto de un daño confirmado (el servidor usa el mismo si no se manda).
    static func responsableId(_ h: HallazgoDanoVehiculo) -> Int? {
        h.control?.encargado?.id ?? h.control?.solicitante?.id
    }

    /// Lo que lee VoiceOver de toda la tarjeta de un daño.
    static func resumenAccesible(_ h: HallazgoDanoVehiculo) -> String {
        "\(unidadTexto(h)), \(severidad(h.severidad).etiqueta). \(descripcionHallazgo(h))"
    }

    // MARK: Costo escrito

    /// Costo escrito → pesos. «1,250.50», «$1250» o vacío; negativos y basura → `nil` (vacío también: es opcional).
    static func costoOpcional(_ texto: String) -> Double? {
        guard let centavos = Dinero.parsearCentavos(texto) else { return nil }
        return Dinero.aApi(centavos)
    }

    /// ¿Lo escrito en «Costo» sirve? Vacío vale (es opcional); basura no.
    static func costoValido(_ texto: String) -> Bool {
        texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || Dinero.parsearCentavos(texto) != nil
    }

    static let errorCosto = "Escribe el costo como un importe, por ejemplo 1,250.50"

    // MARK: Lo que falta para decidir

    /// Por qué «Confirmar y abrir incidencia» está apagado (nada apagado sin decir por qué); `nil` si se puede.
    static func faltaParaConfirmar(costo: String) -> String? {
        costoValido(costo) ? nil : errorCosto
    }

    /// Por qué «Descartar» está apagado; `nil` si se puede.
    static func faltaParaDescartar(motivo: String?) -> String? {
        let elegido = (motivo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return elegido.isEmpty ? "Elige por qué se descarta." : nil
    }

    // MARK: Incidencias

    static let tiposIncidencia: [(valor: String, etiqueta: String)] = [
        (valor: "DANO", etiqueta: "Daño"),
        (valor: "MULTA", etiqueta: "Multa"),
        (valor: "FALLA", etiqueta: "Falla mecánica"),
        (valor: "KM_SIN_REGISTRO", etiqueta: "Km sin registro"),
        (valor: "RETRASO", etiqueta: "Retraso en devolución"),
        (valor: "OTRO", etiqueta: "Otro"),
    ]

    static func etiquetaTipo(_ tipo: String?) -> String {
        tiposIncidencia.first(where: { $0.valor == tipo })?.etiqueta ?? limpio(tipo) ?? "Incidencia"
    }

    static func etiquetaEstatus(_ estatus: String?) -> String {
        switch estatus {
        case "ABIERTA": return "Abierta"
        case "EN_REPARACION": return "En reparación"
        case "CERRADA": return "Cerrada"
        default: return limpio(estatus) ?? "—"
        }
    }

    static func tonoEstatus(_ estatus: String?) -> NxTone {
        switch estatus {
        case "CERRADA": return .neutral
        case "EN_REPARACION": return .info
        default: return .warning
        }
    }

    /// Abierta → en reparación → cerrada. Cerrada no avanza.
    static func siguienteEstatus(_ estatus: String?) -> String? {
        switch estatus {
        case "ABIERTA": return "EN_REPARACION"
        case "EN_REPARACION": return "CERRADA"
        default: return nil
        }
    }

    /// El botón de la fila: lo que se hará al tocarlo.
    static func accionSiguiente(_ estatus: String?) -> String? {
        switch estatus {
        case "ABIERTA": return "A reparación"
        case "EN_REPARACION": return "Cerrar"
        default: return nil
        }
    }

    static func visibles(_ incidencias: [IncidenciaVehiculo], verCerradas: Bool) -> [IncidenciaVehiculo] {
        incidencias.filter { verCerradas || $0.estatus != "CERRADA" }
    }

    static func cobrosPendientes(_ incidencias: [IncidenciaVehiculo]) -> Int {
        incidencias.filter { $0.cobroEstatus == "PENDIENTE" }.count
    }

    /// «Cobro por aprobar», «Cobro aprobado» o `nil` (no se le cobra a nadie o ya se rechazó).
    static func cobroTexto(_ i: IncidenciaVehiculo) -> String? {
        switch i.cobroEstatus {
        case "PENDIENTE": return "Cobro por aprobar"
        case "APROBADO": return "Cobro aprobado"
        default: return nil
        }
    }

    /// El costo que se enseña: el real si ya hay y, si no, el estimado. `nil` = sin cifra (nunca «$0.00»).
    static func costoTexto(_ i: IncidenciaVehiculo) -> String? {
        guard let monto = i.costoReal ?? i.costoEstimado, monto.isFinite, monto >= 0 else { return nil }
        return Dinero.pesos(Dinero.deApi(monto))
    }

    /// «Nissan Frontier · TXA-12-34».
    static func unidadDeIncidencia(_ i: IncidenciaVehiculo) -> String {
        let partes = [limpio(i.vehiculo?.nombre), limpio(i.vehiculo?.placas)].compactMap { $0 }
        return partes.isEmpty ? "Sin unidad" : partes.joined(separator: " · ")
    }

    /// Lo que dice la segunda línea de una incidencia: qué pasó y de quién es.
    static func detalleIncidencia(_ i: IncidenciaVehiculo) -> String {
        [
            limpio(i.descripcion),
            limpio(i.responsable?.nombre).map { "Responsable: \($0)" },
        ].compactMap { $0 }.joined(separator: " · ")
    }

    /// «Paga: Empresa» y, si toca, el estado del cobro.
    static func pagaTexto(_ i: IncidenciaVehiculo) -> String {
        [ "Paga: \(etiquetaQuienPaga(i.quienPaga))", cobroTexto(i) ].compactMap { $0 }.joined(separator: " · ")
    }

    /// Lo que se dice al avanzar una incidencia: «Incidencia en reparación».
    static func avisoAvance(_ nuevoEstatus: String) -> String {
        "Incidencia \(etiquetaEstatus(nuevoEstatus).lowercased())"
    }

    // MARK: Entrada en «Vehículos»

    /// La segunda línea de la fila «Revisión» de la pantalla Vehículos: lleva el recuento para no abrirla a ciegas.
    static func subtituloAcceso(porRevisar: Int?) -> String {
        guard let porRevisar else { return "Daños que vio la IA e incidencias abiertas" }
        return porRevisar == 0 ? "Sin daños por revisar. Toca para ver las incidencias" : encabezadoDanos(porRevisar)
    }

    // MARK: Auxiliar

    private static func limpio(_ texto: String?) -> String? {
        guard let t = texto?.trimmingCharacters(in: .whitespacesAndNewlines), !t.isEmpty else { return nil }
        return t
    }
}
