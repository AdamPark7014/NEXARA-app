import Foundation

/// Lo que se está escribiendo de un día. Se guarda completo: el servidor lo reemplaza.
struct BorradorFestivo: Equatable, Identifiable {
    let id = UUID()
    /// Día de la empresa que aún no existe: se eligen fecha y nombre.
    var nuevo: Bool
    var deLey: Bool
    /// Dirección ya lo había marcado: se puede quitar.
    var guardado: Bool
    var fecha: String
    var nombre: String
    var modo: String
    var horaEntrada: String
    var horaSalida: String
    var soloAlgunos: Bool
    var personas: Set<Int>
    var pagoDoble: Bool
    var avisar: Bool
    var nota: String
}

/// Textos y reglas del calendario de festivos, los mismos que la web (`FestivosPanel.tsx`). Gemelo de
/// `CalendarioFestivosRules.kt`. Las fechas son `AAAA-MM-DD` y se calculan en UTC (`GuardiasReglas`).
enum CalendarioFestivosReglas {
    static let noSeLabora = "NO_SE_LABORA"
    static let horario = "HORARIO"
    static let completa = "COMPLETA"
    static let nombreMax = 120
    static let notaMax = 300
    static let diasDeAviso = 3

    /// Modo, título y qué implica.
    static let modos: [(modo: String, titulo: String, detalle: String)] = [
        (noSeLabora, "No se labora", "Descanso pagado para todos. Nadie checa ni recibe recordatorio."),
        (horario, "Con horario propio", "Medio día u horario corto. El retardo se mide con este horario."),
        (completa, "Jornada completa", "Cada quien con su horario de siempre; solo cambia el pago."),
    ]

    private static func formato(_ patron: String) -> DateFormatter {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = TimeZone(identifier: "UTC") ?? .current
        f.dateFormat = patron
        return f
    }

    /// «lunes 16 de noviembre».
    static func fechaLarga(_ fecha: String) -> String {
        GuardiasReglas.fecha(fecha).map { formato("EEEE d 'de' MMMM").string(from: $0).lowercased() } ?? fecha
    }

    /// «lun 16 nov 2026»: la lista cruza de año.
    static func fechaCorta(_ fecha: String?) -> String {
        GuardiasReglas.fecha(fecha).map {
            formato("EEE d MMM yyyy").string(from: $0).replacingOccurrences(of: ".", with: "").lowercased()
        } ?? fecha ?? ""
    }

    static func seLabora(_ f: DiaFestivo) -> Bool {
        f.finDeSemana != true && (f.modo == horario || f.modo == completa)
    }

    static func comoSeTrabaja(_ f: DiaFestivo) -> String {
        if f.finDeSemana == true { return "Cae en fin de semana" }
        if f.modo == horario, let e = f.horaEntrada, let s = f.horaSalida { return "Se labora \(e) a \(s)" }
        return f.modo == completa ? "Se labora completo" : "No se labora"
    }

    static func quienTrabaja(_ f: DiaFestivo) -> String {
        if f.finDeSemana == true { return "Solo quien tenga guardia" }
        if !seLabora(f) { return "Todo el equipo descansa" }
        switch (f.personas ?? []).count {
        case 0: return "Trabaja todo el equipo"
        case 1: return "Trabaja 1 persona, el resto descansa"
        case let n: return "Trabajan \(n) personas, el resto descansa"
        }
    }

    static func minutos(_ entrada: String, _ salida: String) -> Int? {
        func m(_ v: String) -> Int? {
            let p = v.split(separator: ":", omittingEmptySubsequences: false)
            guard p.count == 2, p[0].count == 2, p[1].count == 2, let h = Int(p[0]), let min = Int(p[1]),
                  (0...23).contains(h), (0...59).contains(min) else { return nil }
            return h * 60 + min
        }
        guard let e = m(entrada), let s = m(salida), s > e else { return nil }
        return s - e
    }

    static func borrador(_ f: DiaFestivo?, hoy: String) -> BorradorFestivo {
        BorradorFestivo(
            nuevo: f == nil,
            deLey: f?.origen == "LEY",
            guardado: f?.guardado == true,
            fecha: f?.fecha.map { String($0.prefix(10)) } ?? GuardiasReglas.sumar(hoy, 1),
            nombre: f?.nombre ?? "",
            modo: f?.modo ?? noSeLabora,
            horaEntrada: f?.horaEntrada ?? "10:00",
            horaSalida: f?.horaSalida ?? "14:00",
            soloAlgunos: !(f?.personas ?? []).isEmpty,
            personas: Set(f?.personas ?? []),
            pagoDoble: f?.pagoDoble ?? true,
            avisar: f?.avisar ?? true,
            nota: f?.nota ?? ""
        )
    }

    /// Por qué todavía no se puede guardar; nil = listo. `existentes` son las fechas que ya están en el calendario.
    static func falta(_ b: BorradorFestivo, hoy: String, existentes: Set<String>) -> String? {
        guard GuardiasReglas.fecha(b.fecha) != nil else { return "Elige la fecha" }
        let labora = !GuardiasReglas.esFinDeSemana(b.fecha) && b.modo != noSeLabora
        if b.nuevo && b.fecha < hoy { return "Elige un día de hoy en adelante" }
        // Guardar encima reemplazaría sin avisar lo que ya se había decidido de ese día.
        if b.nuevo && existentes.contains(b.fecha) { return "Ese día ya está en la lista: edítalo ahí" }
        if !b.deLey && limpio(b.nombre) == nil { return "Escribe el nombre del día" }
        if labora && b.modo == horario && minutos(b.horaEntrada, b.horaSalida) == nil { return "La salida va después de la entrada" }
        if labora && b.soloAlgunos && b.personas.isEmpty { return "Elige quién trabaja" }
        return nil
    }

    /// En fin de semana siempre es descanso: el servidor rechaza cualquier otro modo.
    static func cuerpo(_ b: BorradorFestivo) -> GuardarFestivoBody {
        let modo = GuardiasReglas.esFinDeSemana(b.fecha) ? noSeLabora : b.modo
        return GuardarFestivoBody(
            nombre: limpio(b.nombre),
            modo: modo,
            horaEntrada: modo == horario ? b.horaEntrada : nil,
            horaSalida: modo == horario ? b.horaSalida : nil,
            personas: modo != noSeLabora && b.soloAlgunos ? b.personas.sorted() : [],
            pagoDoble: b.pagoDoble,
            avisar: b.avisar,
            nota: limpio(b.nota)
        )
    }

    static func etiquetaQuitar(deLey: Bool) -> String { deLey ? "Volver a «no se labora»" : "Quitar el día" }

    static func textoQuitar(_ b: BorradorFestivo) -> String {
        b.deLey
            ? "El \(fechaLarga(b.fecha)) vuelve a ser descanso para todo el equipo."
            : "El \(fechaLarga(b.fecha)) deja de ser descanso: se trabaja como cualquier día."
    }

    private static func limpio(_ texto: String) -> String? {
        let t = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }
}
