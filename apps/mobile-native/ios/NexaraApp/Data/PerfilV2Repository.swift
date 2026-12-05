import Foundation

/// Lo que el Perfil v2 le pide a la API además del perfil de siempre (`MyProfileRepository`).
///
/// | Bloque              | Fuente                                                          |
/// |---------------------|-----------------------------------------------------------------|
/// | Tu semana           | `GET attendance/range?from&to` (lo propio: `days` en la raíz)   |
/// | Tu impacto          | **API pendiente**: nada cuenta lo decidido por semana todavía   |
/// | Cuando no esté      | **API pendiente**: no hay delegación de aprobaciones            |
///
/// Las cifras vienen de la API y no se recalculan aquí. Donde falta el dato la pantalla no lo pinta (misma
/// regla que Android: `PerfilFirma(resumen = null)`), así que fuera del demo el impacto no sale.
final class PerfilV2Repository {
    static let shared = PerfilV2Repository()
    private init() {}

    /// Los días de lunes a viernes de la semana de `hoy` (zona de México), con los minutos que checó cada uno.
    func semana(hoy: Date = NxClock.now) async throws -> [PerfilV2Rules.DiaAsistencia] {
        let lunes = PerfilV2Rules.lunesDe(hoy)
        let viernes = NxFormat.calendar.date(byAdding: .day, value: 4, to: lunes) ?? lunes
        let rango = try await ConsoleRepository.shared.attendanceRangeItem(
            from: NxFormat.apiDay(lunes),
            to: NxFormat.apiDay(viernes),
            hierarchy: false
        )
        return PerfilV2Rules.diasDeRango(rango.raw)
    }

    /// Lo que dirección destrabó esta semana. **API pendiente** (ver arriba): fuera del demo no hay de dónde
    /// sacarlo y se devuelve `nil`. En el demo trae el resumen de muestra, para que la pantalla se vea completa
    /// en capturas.
    func impactoSemana() async -> PerfilV2Rules.ImpactoSemana? {
        if DemoMode.isActive { return DemoPerfilV2.impacto }
        return nil
    }
}
