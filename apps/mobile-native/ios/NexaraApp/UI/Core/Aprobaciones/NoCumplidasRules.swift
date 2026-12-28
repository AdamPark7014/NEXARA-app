import Foundation

/// «No cumplidas por reprogramar» en la bandeja (plan a 10, ola 2, 20-12-2026): hoy solo 1 de cada 84 actividades no
/// cumplidas se reprogramaba porque el jefe tenía que abrirlas una por una. Aquí elige varias y les da un motivo: cada una
/// pasa al siguiente día laborable a la hora que tenía (la API decide la fecha y quién puede). Espejo de
/// `NoCumplidasRules.kt` (Android) y de `apps/web/components/ops/NoCumplidasPorReprogramar.tsx`.
///
/// Reglas puras: las prueba `NoCumplidasTests` en el CI.
enum NoCumplidasRules {
    static let titulo = "No cumplidas por reprogramar"
    static let subtitulo = "Elige cuáles reabrir: pasan al siguiente día laborable a la misma hora."
    static let minimoMotivo = 10
    static let sinConexion = "Sin conexión. Reprogramar se hace solo con señal."
    static let avisoHoja = "Pasan al siguiente día laborable a la hora que tenía cada una. El incumplimiento queda registrado y a cada persona le llega el aviso."

    struct Item: Identifiable, Hashable {
        let id: Int
        let titulo: String
        let responsable: String?
        var responsableId: Int? = nil
        let avatarUrl: String?
        let causa: String?
        let era: String
        let pasaA: String
    }

    static func items(_ dtos: [NoCumplidaDto]) -> [Item] {
        dtos.map { d in
            let titulo = (d.titulo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            return Item(
                id: d.id,
                titulo: titulo.isEmpty ? "Actividad \(d.id)" : titulo,
                responsable: limpio(d.responsable?.nombre),
                responsableId: d.responsable?.id,
                avatarUrl: d.responsable?.avatarUrl,
                causa: limpio(d.causaEtiqueta),
                era: cuando(d.fecha),
                pasaA: cuando(d.fechaSugerida)
            )
        }
    }

    private static let zona = TimeZone(identifier: "America/Mexico_City") ?? .current

    private static let formato: DateFormatter = {
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = zona
        f.dateFormat = "EEE d MMM, HH:mm"
        return f
    }()

    private static func fecha(_ iso: String) -> Date? {
        let conFraccion = ISO8601DateFormatter()
        conFraccion.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = conFraccion.date(from: iso) { return d }
        return ISO8601DateFormatter().date(from: iso)
    }

    /// «lun 21 dic, 10:30 a.m.» en la hora de la empresa; «sin fecha» si no se entiende.
    static func cuando(_ iso: String?) -> String {
        guard let iso, !iso.trimmingCharacters(in: .whitespaces).isEmpty, let d = fecha(iso) else { return "sin fecha" }
        return formato.string(from: d).replacingOccurrences(of: ".,", with: ",")
    }

    /// Lo que dice la fila bajo el título: persona y causa.
    static func linea(_ item: Item) -> String {
        [item.responsable, item.causa].compactMap { $0 }.joined(separator: " · ")
    }

    static func fechas(_ item: Item) -> String { "Era \(item.era) → \(item.pasaA)" }

    static func motivoValido(_ motivo: String?) -> Bool {
        (motivo ?? "").trimmingCharacters(in: .whitespacesAndNewlines).count >= minimoMotivo
    }

    static func textoBoton(_ elegidas: Int) -> String { elegidas > 0 ? "Reprogramar (\(elegidas))" : "Reprogramar" }

    static func tituloHoja(_ elegidas: Int) -> String {
        elegidas == 1 ? "Reprogramar 1 actividad" : "Reprogramar \(elegidas) actividades"
    }

    static func textoTodas(elegidas: Int, total: Int) -> String {
        total > 0 && elegidas == total ? "Quitar todas" : "Elegir todas"
    }

    /// Lo que dice el aviso al volver el lote: cuántas se movieron y, si alguna no, cuál y por qué.
    static func mensajeResultado(_ r: ReprogramarLoteRespuesta, items: [Item]) -> String {
        let resultados = r.resultados ?? []
        let hechas = r.reprogramadas ?? resultados.filter { $0.ok == true }.count
        let fallas = resultados.filter { $0.ok != true }
        let base = hechas == 1 ? "Se reprogramó 1 actividad." : "Se reprogramaron \(hechas) actividades."
        if fallas.isEmpty { return base }
        let detalle = fallas.map { f -> String in
            let nombre = items.first { $0.id == f.id }?.titulo ?? "Actividad \(f.id.map(String.init) ?? "?")"
            return "\(nombre) (\(f.error ?? "sin detalle"))"
        }.joined(separator: "; ")
        return "\(base) No se pudieron \(fallas.count): \(detalle)"
    }

    /// Las que fallaron se quedan elegidas para reintentar.
    static func fallidas(_ r: ReprogramarLoteRespuesta) -> Set<Int> {
        Set((r.resultados ?? []).filter { $0.ok != true }.compactMap(\.id))
    }

    private static func limpio(_ s: String?) -> String? {
        let t = (s ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }
}
