import Foundation

// Lo que está pasando, la agenda, los acuerdos abiertos y «Aprobar y repartir» (24-12-2026). Mismo contrato que la web
// (`lib/meetings-api.ts`) y que `ReunionesApi.kt`. Los servidores anteriores no tienen estas rutas: cada lectura cae a lo que sí
// había, y lo que ese servidor no sabe no se inventa.

/// A quien le falta entrar a la videollamada; `sonando` si su teléfono está timbrando ahora mismo.
struct FaltanteReunion: Decodable, Hashable {
    var id: Int? = nil
    var nombre: String? = nil
    var avatarUrl: String? = nil
    var sonando: Bool? = nil
}

struct EsperandoReunion: Decodable, Hashable {
    var participanteId: Int? = nil
    var nombre: String? = nil
    var empresa: String? = nil
}

struct PuedeAhora: Decodable, Hashable {
    var entrar: Bool? = nil
    var timbrar: Bool? = nil
    var admitir: Bool? = nil
}

/// Lo que está pasando ahora: una videollamada abierta, una llamada o una junta que se graba.
struct AhoraReunion: Decodable, Hashable, Identifiable {
    var id: Int = 0
    var titulo: String? = nil
    var horaInicio: String? = nil
    var convoco: String? = nil
    var medio: String? = nil
    /// Desde cuándo; nada mientras solo suena.
    var desde: String? = nil
    var llamadaId: Int? = nil
    var sonando: Bool? = nil
    var grabando: Bool? = nil
    var dentro: [PersonaBreve]? = nil
    var faltan: [FaltanteReunion]? = nil
    var esperando: [EsperandoReunion]? = nil
    var salaCodigo: String? = nil
    var yoDentro: Bool? = nil
    var puede: PuedeAhora? = nil
}

struct AccesoTablero: Decodable, Hashable {
    var convocar: Bool? = nil
}

struct CifrasReuniones: Decodable, Hashable {
    var reunionesHoy: Int? = nil
    var llamadasAtendidasHoy: Int? = nil
    var minutasPorAprobar: Int? = nil
    var acuerdosAbiertos: Int? = nil
}

struct TableroReuniones: Decodable, Hashable {
    /// Hoy en México, AAAA-MM-DD.
    var hoy: String? = nil
    var acceso: AccesoTablero? = nil
    var cifras: CifrasReuniones? = nil
    var ahora: [AhoraReunion]? = nil
    /// De hoy en adelante, por día y hora.
    var agenda: [ReunionFila]? = nil
}

extension ReunionesRepository {
    /// Un servidor anterior al 24-12-2026 no conoce la ruta (404) o la confunde con un id de reunión (400).
    private func esServidorAnterior(_ error: Error) -> Bool {
        guard case ApiError.http(let codigo, _) = error else { return false }
        return codigo == 400 || codigo == 404
    }

    /// Lo de hoy. Sin señal no se enseña lo que «está pasando ahora»: ya no se sabe.
    func tablero(convoca: Bool) async throws -> (datos: TableroReuniones, sinSenal: Bool) {
        let enLinea = await NetworkMonitor.shared.isOnline
        let sinSenal = !DemoMode.isActive && !enLinea
        do {
            var t: TableroReuniones = try ApiClient.decodeOne(try await ApiClient.shared.get("reuniones/tablero"))
            if sinSenal { t.ahora = [] }
            return (t, sinSenal)
        } catch {
            // Sin tablero (servidor anterior, o sin señal y sin nada guardado) la agenda sale de la lista de siempre.
            guard esServidorAnterior(error) || sinSenal else { throw error }
            guard let lista = try? await reuniones() else { throw error }
            let acuerdos = (try? await misAcuerdos()).map { AcuerdosReunionRules.deRespaldo($0).total ?? 0 } ?? 0
            return (ReunionesTablero.deRespaldo(lista, acuerdosAbiertos: acuerdos, hoy: NxHoraMexico.hoy(), convoca: convoca), sinSenal)
        }
    }

    /// Los que siguen abiertos. Un servidor anterior solo sabe decir cuáles son míos.
    func acuerdosAbiertos() async throws -> MisAcuerdos {
        do {
            return try ApiClient.decodeOne(try await ApiClient.shared.get("reuniones/acuerdos/abiertos"))
        } catch {
            guard esServidorAnterior(error) else { throw error }
            return AcuerdosReunionRules.deRespaldo(try await misAcuerdos())
        }
    }

    func lecciones(_ texto: String) async throws -> [AcuerdoReunion] {
        let q = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        return try ApiClient.decodeList(try await ApiClient.shared.get("reuniones/lecciones", query: q.isEmpty ? [:] : ["q": q]))
    }

    /// La minuta para quien no conduce; `nil` si el servidor es anterior y no la da.
    func minutaParaLeer(id: Int) async throws -> MinutaParaLeer? {
        do {
            return MinutaParaLeer(mapa: ReunionLectura.mapa(try await ApiClient.shared.get("reuniones/\(id)/minuta")))
        } catch {
            guard case ApiError.http(404, _) = error else { throw error }
            return nil
        }
    }

    private func enLinea(_ data: Data) throws -> Data {
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return data
    }

    /// `POST …/aprobar`: en 10 segundos el servidor guarda, crea las actividades y manda el correo.
    func aprobar(reunionId: Int, acuerdos: [MinutaAcuerdoCuerpo], correo: Bool) async throws -> GrabacionEstado {
        struct Cuerpo: Encodable { let acuerdos: [MinutaAcuerdoCuerpo]; let correo: Bool }
        try await CoreRepository.requireOnline()
        let data = try enLinea(try await ApiClient.shared.postJSON("grabaciones-reuniones/\(reunionId)/aprobar", body: Cuerpo(acuerdos: acuerdos, correo: correo)))
        return GrabacionEstado(mapa: ReunionLectura.mapa(data))
    }

    func deshacerAprobacion(reunionId: Int) async throws -> GrabacionEstado {
        struct Vacio: Encodable {}
        try await CoreRepository.requireOnline()
        let data = try enLinea(try await ApiClient.shared.postJSON("grabaciones-reuniones/\(reunionId)/aprobar/deshacer", body: Vacio()))
        return GrabacionEstado(mapa: ReunionLectura.mapa(data))
    }

    /// Corregir un acuerdo guardado o cambiar en qué va.
    @discardableResult
    func editarAcuerdo(reunionId: Int, acuerdoId: Int, _ cambio: ReunionAcuerdoCambio) async throws -> AcuerdoReunion {
        try await CoreRepository.requireOnline()
        return try ApiClient.decodeOne(try enLinea(try await ApiClient.shared.patchJSON("reuniones/\(reunionId)/acuerdos/\(acuerdoId)", body: cambio)))
    }

    /// «Crear actividad» en un acuerdo que se guardó sin ella.
    func actividadParaAcuerdo(reunionId: Int, acuerdoId: Int) async throws -> AcuerdoReunion {
        struct Vacio: Encodable {}
        try await CoreRepository.requireOnline()
        return try ApiClient.decodeOne(try enLinea(try await ApiClient.shared.postJSON("reuniones/\(reunionId)/acuerdos/\(acuerdoId)/actividad", body: Vacio())))
    }
}
