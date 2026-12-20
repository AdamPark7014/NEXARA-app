import Foundation

/// Recibos de nómina firmados (docs/RECIBOS-NOMINA.md) — espejo de `RecibosNominaApi.kt` de Android:
///
/// | Pantalla                    | Endpoint                                                          |
/// |-----------------------------|-------------------------------------------------------------------|
/// | Mis recibos (+ por firmar)  | `GET me/recibos-nomina`                                           |
/// | Detalle                     | `GET me/recibos-nomina/:id`                                       |
/// | PDF                         | `GET me/recibos-nomina/:id/pdf`                                   |
/// | Firmar                      | `POST me/recibos-nomina/:id/firmar` (multipart `firma` + `acepto`) |
/// | Correo tal como salió       | `GET me/recibos-nomina/:id/correos/:correoId/html`                |
/// | Los de la semana (dirección)| `GET employee-payments/control-semanal/recibos?semana=`           |
/// | Emitir / Reenviar / Anular  | `POST …/recibos/emitir`, `…/recibos/:id/reenviar`, `…/anular`     |
///
/// La regla de negocio vive en el API; aquí no se recalcula nada. Firmar y todo lo de dirección es del momento: **no se
/// encola** (`ApiClient.isOnlineOnly`: `me/recibos-nomina/*/firmar` y `employee-payments/*`) y además se pide señal antes.
final class RecibosNominaRepository {
    static let shared = RecibosNominaRepository()

    private let api = ApiClient.shared
    private let propios = "me/recibos-nomina"
    private let deSemana = "employee-payments/control-semanal/recibos"

    private init() {}

    private func decodificar<T: Decodable>(_ tipo: T.Type, de data: Data) throws -> T {
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        do {
            return try JSONDecoder().decode(T.self, from: data)
        } catch {
            throw ApiError.decoding(error)
        }
    }

    // MARK: - Lo propio

    /// Mis recibos y cuántos faltan por firmar. Los correos vienen vacíos en la lista; están en el detalle.
    func mios() async throws -> MisRecibosNomina {
        let data = try await api.get(propios)
        return try decodificar(MisRecibosNomina.self, de: data)
    }

    /// El recibo completo (con sus correos). El API de paso pregunta a Brevo por los que aún no se sabe si llegaron.
    func detalle(id: Int) async throws -> ReciboNomina {
        let data = try await api.get("\(propios)/\(id)")
        return try decodificar(ReciboNomina.self, de: data)
    }

    /// El PDF tal como está en el servidor (emitido, o el firmado cuando ya se firmó).
    func pdf(id: Int) async throws -> Data {
        try await api.getBinary("\(propios)/\(id)/pdf")
    }

    /// El correo tal como salió, para enseñarlo embebido (WebView sin JavaScript).
    func correoHtml(reciboId: Int, correoId: Int) async throws -> String {
        let data = try await api.getBinary("\(propios)/\(reciboId)/correos/\(correoId)/html")
        return String(data: data, encoding: .utf8) ?? String(decoding: data, as: UTF8.self)
    }

    /// Firma de conformidad. `png` es el trazo; el API vuelve a revisar todo (acepto, PNG de verdad, tamaño). Un 409 es
    /// «ya está firmado» o «se anuló»: la pantalla enseña su mensaje tal cual.
    func firmar(id: Int, png: Data) async throws -> ReciboNomina {
        try await CoreRepository.requireOnline()
        let data = try await api.uploadMultipartFiles(
            "\(propios)/\(id)/firmar",
            fields: ["acepto": "true"],
            files: [(field: "firma", data: png, fileName: "firma.png", mimeType: "image/png")]
        )
        return try decodificar(ReciboNomina.self, de: data)
    }

    // MARK: - Dirección y contabilidad

    /// Los recibos de una semana (lunes `AAAA-MM-DD`). Solo dirección y contabilidad con montos.
    func deLaSemana(_ lunes: String) async throws -> RecibosDeSemana {
        try await CoreRepository.requireOnline()
        let data = try await api.get(deSemana, query: ["semana": lunes])
        return try decodificar(RecibosDeSemana.self, de: data)
    }

    private struct CuerpoEmitir: Encodable {
        let semana: String
        let userId: Int
    }

    private struct CuerpoAnular: Encodable {
        let motivo: String
    }

    private struct CuerpoVacio: Encodable {}

    /// Emite el recibo de una persona con la semana ya pagada completa. Solo el director general.
    func emitir(semana: String, userId: Int) async throws -> ReciboNomina {
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON("\(deSemana)/emitir", body: CuerpoEmitir(semana: semana, userId: userId))
        return try decodificar(ReciboNomina.self, de: data)
    }

    /// Manda otra vez el correo que toca (para firma, o ya firmado).
    func reenviar(id: Int) async throws -> ReciboNomina {
        try await CoreRepository.requireOnline()
        let data = try await api.postJSON("\(deSemana)/\(id)/reenviar", body: CuerpoVacio())
        return try decodificar(ReciboNomina.self, de: data)
    }

    /// Anula el recibo. El motivo es obligatorio (al menos 5 letras; el API lo vuelve a revisar).
    func anular(id: Int, motivo: String) async throws -> ReciboNomina {
        try await CoreRepository.requireOnline()
        let limpio = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await api.postJSON("\(deSemana)/\(id)/anular", body: CuerpoAnular(motivo: limpio))
        return try decodificar(ReciboNomina.self, de: data)
    }
}
