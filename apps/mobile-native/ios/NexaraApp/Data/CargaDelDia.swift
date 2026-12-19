import Foundation

/// La carga de hoy de cada persona al sumar equipo (web `cargaDelDia` de `apps/web/lib/linea-del-dia.ts`; Android
/// `CargaDelDiaRules`): «Libre desde 10:40», «2 abiertas · 3 h planeadas · trabajando», «Sin checar hoy», «Ya salió».
enum CargaDelDiaRules {
    enum Tono { case neutro, libre, ocupado }
    struct Abierta { let fechaInicio: String?; let minutosPlan: Double?; let enCurso: Bool }
    struct Carga: Equatable { let texto: String; let libre: Bool }

    private static let mx = TimeZone(identifier: "America/Mexico_City")!
    private static func ms(_ iso: String?) -> Date? {
        guard let iso, !iso.isEmpty else { return nil }
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso)
    }
    private static func dia(_ d: Date) -> String {
        var c = Calendar(identifier: .gregorian); c.timeZone = mx
        let k = c.dateComponents([.year, .month, .day], from: d)
        return String(format: "%04d-%02d-%02d", k.year ?? 0, k.month ?? 0, k.day ?? 0)
    }
    private static func hhmm(_ d: Date) -> String {
        var c = Calendar(identifier: .gregorian); c.timeZone = mx
        let k = c.dateComponents([.hour, .minute], from: d)
        return String(format: "%02d:%02d", k.hour ?? 0, k.minute ?? 0)
    }
    private static func duracion(_ minutos: Double) -> String {
        let h = Int(minutos / 60)
        let m = Int((minutos.truncatingRemainder(dividingBy: 60)).rounded())
        if h <= 0 { return "\(m) min" }
        return m > 0 ? "\(h) h \(m)" : "\(h) h"
    }

    /// nil con la API vieja (no manda la jornada de hoy): no se inventa.
    static func carga(
        traeJornada: Bool, entradaHoyAt: String?, salidaHoyAt: String?, status: String?,
        idleSinceAt: String?, abiertas: [Abierta], ahora: Date = Date()
    ) -> Carga? {
        guard traeJornada else { return nil }
        if let s = salidaHoyAt, !s.isEmpty { return Carga(texto: "Ya salió", libre: false) }
        let hoy = dia(ahora)
        guard let entrada = ms(entradaHoyAt), dia(entrada) == hoy else { return Carga(texto: "Sin checar hoy", libre: false) }
        let deHoy = abiertas.filter { a in
            guard let i = ms(a.fechaInicio) else { return true }
            return dia(i) <= hoy
        }
        if deHoy.isEmpty || status == "libre" {
            if let desde = ms(idleSinceAt), dia(desde) == hoy { return Carga(texto: "Libre desde \(hhmm(desde))", libre: true) }
            return Carga(texto: "Libre", libre: true)
        }
        let minutos = deHoy.reduce(0.0) { $0 + max(0, $1.minutosPlan ?? 0) }
        var texto = "\(deHoy.count) \(deHoy.count == 1 ? "abierta" : "abiertas")"
        if minutos > 0 { texto += " · \(duracion(minutos)) planeadas" }
        if deHoy.contains(where: \.enCurso) { texto += " · trabajando" }
        return Carga(texto: texto, libre: false)
    }

    static func carga(_ u: TeamBoardUser, ahora: Date = Date()) -> Carga? {
        carga(
            traeJornada: u.traeJornadaHoy, entradaHoyAt: u.entradaHoyAt, salidaHoyAt: u.salidaHoyAt, status: u.status,
            idleSinceAt: u.idleSinceAt,
            abiertas: (u.openActivities ?? []).map { Abierta(fechaInicio: $0.fechaInicio, minutosPlan: $0.minutosPlan?.value, enCurso: $0.enCurso ?? false) },
            ahora: ahora
        )
    }
}
