import Foundation

/// El horario de siempre de una persona, sin pantalla. Gemela de `HorarioDeSiempreRules.kt`; en la web, `HorariosEquipo.tsx`.
/// Vacío no es un error: es «lo de la plantilla».
enum HorarioDeSiempreReglas {
    struct Formulario: Equatable {
        var entra = ""
        var sale = ""
        var dias: Set<Int> = []
        var jornada = ""
        var tolerancia = ""

        var plantilla: Bool { dias.isEmpty && [entra, sale, jornada, tolerancia].allSatisfy { limpio($0).isEmpty } }

        mutating func alternar(_ dia: Int) {
            if dias.contains(dia) { dias.remove(dia) } else { dias.insert(dia) }
        }
    }

    struct Dia: Identifiable {
        let id: Int
        let nombre: String
    }

    /// De lunes a domingo, con el número del servidor (0 domingo).
    static let dias = [
        Dia(id: 1, nombre: "Lun"), Dia(id: 2, nombre: "Mar"), Dia(id: 3, nombre: "Mié"), Dia(id: 4, nombre: "Jue"),
        Dia(id: 5, nombre: "Vie"), Dia(id: 6, nombre: "Sáb"), Dia(id: 0, nombre: "Dom"),
    ]

    private static func limpio(_ texto: String) -> String { texto.trimmingCharacters(in: .whitespacesAndNewlines) }

    static func desde(_ h: HorarioDeSiempre?) -> Formulario {
        var jornada = ""
        if let min = h?.jornadaOrdinariaMin {
            jornada = min % 60 == 0 ? "\(min / 60)" : "\((Double(min) / 60 * 100).rounded() / 100)"
        }
        return Formulario(
            entra: h?.horaEntrada ?? "", sale: h?.horaSalida ?? "", dias: Set(h?.dias ?? []),
            jornada: jornada, tolerancia: h?.graciaMin.map { "\($0)" } ?? ""
        )
    }

    /// «9:30» se guarda «09:30»; `nil` si no es una hora.
    static func hora(_ texto: String) -> String? {
        let t = limpio(texto)
        guard t.range(of: "^[0-9]{1,2}:[0-9]{2}$", options: .regularExpression) != nil else { return nil }
        let partes = t.split(separator: ":").compactMap { Int($0) }
        guard partes.count == 2, partes[0] <= 23, partes[1] <= 59 else { return nil }
        return String(format: "%02d:%02d", partes[0], partes[1])
    }

    private static func minutosDeJornada(_ texto: String) -> Int? {
        guard let h = Double(limpio(texto).replacingOccurrences(of: ",", with: ".")), (1...16).contains(h) else { return nil }
        return Int((h * 60).rounded())
    }

    private static func tolerancia(_ texto: String) -> Int? {
        guard let m = Int(limpio(texto)), (0...180).contains(m) else { return nil }
        return m
    }

    static func falta(_ f: Formulario) -> String? {
        let entra = limpio(f.entra)
        if !entra.isEmpty, hora(entra) == nil { return "Escribe la entrada como 09:30" }
        if !limpio(f.sale).isEmpty, hora(f.sale) == nil { return "Escribe la salida como 18:30" }
        if !entra.isEmpty, hora(entra) == hora(f.sale) { return "La entrada y la salida no pueden ser la misma hora" }
        if !limpio(f.jornada).isEmpty, minutosDeJornada(f.jornada) == nil { return "La jornada va de 1 a 16 horas" }
        if !limpio(f.tolerancia).isEmpty, tolerancia(f.tolerancia) == nil { return "La tolerancia va de 0 a 180 minutos" }
        return nil
    }

    static func cuerpo(userId: Int, _ f: Formulario) -> HorarioDeSiempreCuerpo {
        HorarioDeSiempreCuerpo(
            userId: userId, horaEntrada: hora(f.entra), horaSalida: hora(f.sale), dias: f.dias.sorted(),
            graciaMin: tolerancia(f.tolerancia), jornadaOrdinariaMin: minutosDeJornada(f.jornada)
        )
    }
}
