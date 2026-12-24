import Foundation

// Calendario de días festivos — espejo de `FestivosApi.kt` (`apps/api/src/festivos`). Los de ley vienen solos como
// «no se labora»; dirección los cambia y agrega los que da la empresa. Quién edita lo decide el servidor (`puedeEditar`).

struct PersonaFestivo: Decodable, Identifiable, Hashable {
    var id: Int
    var nombre: String?
    var puesto: String?
}

struct DiaFestivo: Decodable, Hashable {
    /// `AAAA-MM-DD`.
    var fecha: String?
    var nombre: String?
    /// LEY | EMPRESA
    var origen: String?
    /// NO_SE_LABORA | HORARIO | COMPLETA
    var modo: String?
    var horaEntrada: String?
    var horaSalida: String?
    /// Si se labora: vacío = todo el equipo.
    var personas: [Int]?
    var pagoDoble: Bool?
    var avisar: Bool?
    var nota: String?
    /// Dirección lo marcó o lo cambió.
    var guardado: Bool?
    var finDeSemana: Bool?
}

struct FestivosRango: Decodable {
    var hoy: String?
    var puedeEditar: Bool?
    var personas: [PersonaFestivo]?
    var items: [DiaFestivo]?
}

/// Reemplaza el día completo: lo que no va (nil) queda vacío en el servidor.
struct GuardarFestivoBody: Encodable, Equatable {
    var nombre: String?
    var modo: String
    var horaEntrada: String?
    var horaSalida: String?
    var personas: [Int]
    var pagoDoble: Bool
    var avisar: Bool
    var nota: String?
}

/// Guardar y quitar **no se encolan**: cambian la nómina y los avisos de todo el equipo, mejor que dirección vea el
/// error y lo repita.
final class CalendarioFestivosRepository {
    static let shared = CalendarioFestivosRepository()

    private init() {}

    func listar() async throws -> FestivosRango {
        try JSONDecoder().decode(FestivosRango.self, from: try await ApiClient.shared.get("festivos"))
    }

    func guardar(fecha: String, body: GuardarFestivoBody) async throws {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.putJSON("festivos/\(fecha)", body: body, soloEnLinea: true)
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    func quitar(fecha: String) async throws {
        try await CoreRepository.requireOnline()
        try await ApiClient.shared.delete("festivos/\(fecha)")
    }
}
