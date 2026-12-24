import Foundation

/// Un tramo del audio de la llamada, listo para subirse.
struct ParteLlamada: Sendable {
    let numero: Int
    let inicioMs: Int64
    let duracionMs: Int64
    let audio: Data
}

/// Las reglas de la minuta y de la sala de espera, iguales que en la web (`LlamadasProvider.tsx`) y Android
/// (`LlamadaMinuta.kt`): todos los aparatos calculan lo mismo, así que nunca graban dos a la vez ni se queda una llamada
/// sin quien la grabe.
enum LlamadaMinuta {
    /// Graba el primero del equipo que entró y sigue dentro, sea en la web o en el teléfono.
    static func meTocaGrabar(_ l: LlamadaDto?, yoId: Int64, minuta: Bool) -> Bool {
        guard minuta, l?.estado == "EN_CURSO" else { return false }
        let primero = (l?.participantes ?? [])
            .filter { $0.estado == "DENTRO" && $0.userId != nil && $0.id != nil }
            .min { ($0.id ?? .max) < ($1.id ?? .max) }
        return primero?.userId == yoId
    }

    /// El número sale del tiempo (uno cada 6 s): si a media llamada sigue grabando otra persona, no se encima.
    static func numeroDeParte(ahoraMs: Int64, contestadaMs: Int64) -> Int {
        Int(min(max(ahoraMs - contestadaMs, 0) / 6_000 + 1, 9_999))
    }

    /// Invitados del enlace que esperan a que alguien de dentro los deje pasar.
    static func esperando(_ l: LlamadaDto?) -> [LlamadaParticipanteDto] {
        (l?.participantes ?? []).filter { $0.rol == "INVITADO" && $0.estado == "ESPERANDO" && $0.id != nil }
    }

    /// «de Farmacias Aurora pide entrar con el enlace de invitados»: va después del nombre.
    static func pideEntrar(_ p: LlamadaParticipanteDto) -> String {
        [p.empresa?.nilSiVacio.map { "de \($0)" }, "pide entrar con el enlace de invitados"].compactMap { $0 }.joined(separator: " ")
    }

    /// Lo que se va acordando, sin repetir y con lo más nuevo arriba.
    static func notasEnVivo(_ notas: [LlamadaGrabacionDto.Nota]?, max tope: Int = 8) -> [String] {
        var salida: [String] = []
        func agregar(_ t: String) { if !salida.contains(t) { salida.append(t) } }
        for n in (notas ?? []).reversed() {
            guard let t = n.notas else { continue }
            (t.decisiones ?? []).forEach { agregar("Decisión: \($0)") }
            for a in t.acuerdos ?? [] {
                guard let que = a.que?.nilSiVacio else { continue }
                agregar("Acuerdo: \(que)" + (a.responsable?.nilSiVacio.map { " (\($0))" } ?? ""))
            }
            for tema in t.temas ?? [] { (tema.puntos ?? []).prefix(2).forEach { agregar("\(tema.titulo ?? ""): \($0)") } }
            (t.pendientes ?? []).forEach { agregar("Pendiente: \($0)") }
        }
        return Array(salida.prefix(tope))
    }
}

/// El resumen corto que se le manda al cliente después de su llamada: mismas reglas y textos que la web.
enum ResumenClienteRules {
    static let maximo = 2_000
    private static let minimo = 10

    static func sePuedeMandar(_ texto: String) -> Bool { texto.trimmingCharacters(in: .whitespacesAndNewlines).count >= minimo }

    /// El guardia vio algo delicado (precios, contraseñas, notas internas): se pregunta si se manda así.
    static func esGuardia(_ codigo: Int?, _ mensaje: String?) -> Bool { codigo == 409 && !(mensaje ?? "").contains("ya se mandó") }

    static func explicacion(_ minuta: String?) -> String {
        minuta == "LISTA"
            ? "Sale de la minuta. Revísalo: el cliente lo verá en su sala; la minuta completa se queda interna."
            : "La minuta aún no está lista; puedes esperar a que termine o mandarlo así."
    }

    /// `nil` si todavía no se le manda.
    static func yaSeMando(enviadoAt: String?, carril: String?, zona: TimeZone = .current) -> String? {
        if let carril = carril?.nilSiVacio { return "Ya se le mandó en «\(carril)»." }
        guard let enviadoAt = enviadoAt?.nilSiVacio else { return nil }
        guard let fecha = LlamadaTextos.fecha(enviadoAt) else { return "Ya se le mandó." }
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = zona
        f.dateFormat = "d MMM yyyy, H:mm"
        return "Ya se le mandó el \(f.string(from: fecha).replacingOccurrences(of: ".", with: ""))."
    }
}
