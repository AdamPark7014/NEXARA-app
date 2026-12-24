import Foundation

// Horarios por día y pago semanal — espejo de `HorariosRepository.kt` y `PagoSemanalRepository.kt`.
// Quién ve y quién cambia a quién lo decide el servidor (`puedeProgramar`, `puedeRegistrar`).
// Todo opcional: un campo que el servidor deje de mandar no tumba la pantalla.

// MARK: - Horarios

/// Lo nulo es «lo de la plantilla»: 10:00 a 18:00, lunes a viernes, 8 h y 15 min de tolerancia.
struct HorarioDeSiempre: Decodable, Equatable {
    var userId: Int?
    var horaEntrada: String?
    var horaSalida: String?
    /// 0 domingo … 6 sábado.
    var dias: [Int]?
    var graciaMin: Int?
    var jornadaOrdinariaMin: Int?
}

struct HorarioDeSiempreCuerpo: Encodable, Equatable {
    let userId: Int
    let horaEntrada: String?
    let horaSalida: String?
    let dias: [Int]
    let graciaMin: Int?
    let jornadaOrdinariaMin: Int?
}

struct HorarioCitado: Decodable, Hashable {
    var horaEntrada: String?
    var horaSalida: String?
    var motivo: String?
}

struct DiaHorario: Decodable, Hashable {
    /// `AAAA-MM-DD`.
    var fecha: String?
    var horario: HorarioCitado?
    var programado: Bool?
    var trabaja: Bool?
    var extraMin: Int?
    var loPuso: String?
    /// `programar` · `extender` · `recortar`.
    var ajuste: String?
    /// Vacaciones o permiso autorizado de ese día. Sin horas, el día completo.
    var ausencia: AusenciaDelDia?
}

struct AusenciaDelDia: Decodable, Hashable {
    var etiqueta: String?
    var horaDesde: String?
    var horaHasta: String?
}

struct AvisoHorario: Decodable, Hashable {
    var fechaA: String?
    var fechaB: String?
    var desde: String?
    var hasta: String?
    var horasDescanso: Double?
    var dias: Int?
    var minutosExtraEst: Int?
    var tope: Int?
}

struct AvisosHorario: Decodable, Hashable {
    var solapes: [AvisoHorario]?
    var descansoCorto: [AvisoHorario]?
    var masDe6Seguidos: [AvisoHorario]?
    var extraSobreTope: [AvisoHorario]?
}

struct MiHorario: Decodable {
    var hoy: String?
    var entradaHoyAt: String?
    var dias: [DiaHorario]?
}

struct PersonaHorario: Decodable, Identifiable, Hashable {
    var id: Int
    var nombre: String?
    var puesto: String?
    var puedeProgramar: Bool?
    var entradaHoyAt: String?
    var dias: [DiaHorario]?
}

struct HorariosEquipo: Decodable {
    var hoy: String?
    var personas: [PersonaHorario]?
}

/// Leer puede salir de lo último guardado; cambiar el horario de alguien **no se encola**
/// (`ApiClient.isOnlineOnly`): llegaría tarde y ya no sería lo que el jefe decidió.
final class HorariosRepository {
    static let shared = HorariosRepository()

    private init() {}

    func mio(desde: String, hasta: String) async throws -> MiHorario {
        let data = try await ApiClient.shared.get("attendance/horarios/mio", query: ["from": desde, "to": hasta])
        return try JSONDecoder().decode(MiHorario.self, from: data)
    }

    func equipo(dia: String) async throws -> HorariosEquipo {
        let data = try await ApiClient.shared.get("attendance/horarios", query: ["from": dia, "to": dia])
        return try JSONDecoder().decode(HorariosEquipo.self, from: data)
    }

    func cambiarSalida(userId: Int, fecha: String, hasta: String, motivo: String, extender: Bool) async throws {
        struct Cuerpo: Encodable {
            let userId: Int
            let fecha: String
            let hasta: String
            let motivo: String?
        }
        try await CoreRepository.requireOnline()
        let limpio = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await ApiClient.shared.postJSON(
            "attendance/horarios/" + (extender ? "extender" : "recortar"),
            body: Cuerpo(userId: userId, fecha: fecha, hasta: hasta, motivo: limpio.isEmpty ? nil : limpio)
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }

    /// Pone entrada y salida de ese día. Con avisos y sin `forzar` el servidor no guarda: los devuelve para leerlos y confirmar.
    /// Vacío = quedó guardado.
    func programar(userId: Int, fecha: String, entrada: String, salida: String, motivo: String, forzar: Bool) async throws -> [String] {
        struct Cuerpo: Encodable {
            let userIds: [Int]
            let fechas: [String]
            let horaEntrada: String
            let horaSalida: String
            let motivo: String?
            let forzarSolapes: Bool
        }
        struct Respuesta: Decodable {
            var requiereConfirmacion: Bool?
            var avisos: AvisosHorario?
        }
        try await CoreRepository.requireOnline()
        let limpio = motivo.trimmingCharacters(in: .whitespacesAndNewlines)
        let data = try await ApiClient.shared.postJSON("attendance/horarios/programar", body: Cuerpo(
            userIds: [userId], fechas: [fecha], horaEntrada: entrada, horaSalida: salida,
            motivo: limpio.isEmpty ? nil : limpio, forzarSolapes: forzar
        ))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        let r = try JSONDecoder().decode(Respuesta.self, from: data)
        guard r.requiereConfirmacion == true else { return [] }
        let textos = HorariosReglas.avisos(r.avisos)
        return textos.isEmpty ? ["Ese horario se encima con otro. Revísalo antes de dejarlo."] : textos
    }

    /// El horario de siempre de una persona; `nil` si lleva el de la plantilla. Con señal: guardar encima de uno viejo borraría
    /// lo que otro puso.
    func deSiempre(userId: Int) async throws -> HorarioDeSiempre? {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.get("me/kpis/horarios")
        return try JSONDecoder().decode([HorarioDeSiempre].self, from: data).first { $0.userId == userId }
    }

    /// Con todo vacío regresa a la plantilla.
    func guardarDeSiempre(_ cuerpo: HorarioDeSiempreCuerpo) async throws {
        _ = try await ApiClient.shared.postJSON("me/kpis/horarios", body: cuerpo, soloEnLinea: true)
    }

    /// Quita lo puesto para ese día: vuelve su horario de siempre.
    func quitar(userId: Int, fecha: String) async throws {
        struct Cuerpo: Encodable {
            let userId: Int
            let fecha: String
        }
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.postJSON("attendance/horarios/quitar", body: Cuerpo(userId: userId, fecha: fecha))
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
    }
}

// MARK: - Pago semanal

struct SaldoPago: Decodable, Hashable {
    var sugerido: Double?
    var ajustes: Double?
    var final: Double?
    var pagado: Double?
    var saldo: Double?
}

struct PagoFila: Decodable, Hashable, Identifiable {
    var userId: Int
    var nombre: String?
    var saldo: SaldoPago?
    /// `sin_monto` · `por_pagar` · `parcial` · `pagado`.
    var estado: String?

    var id: Int { userId }
}

struct PagoSemana: Decodable {
    var montosOcultos: Bool?
    var puedeRegistrar: Bool?
    var filas: [PagoFila]?
    var totales: SaldoPago?
}

struct RenglonPago: Decodable, Hashable {
    var titulo: String?
    var monto: Double?
    var detalle: String?
}

struct MovimientoPago: Decodable, Hashable {
    var id: String?
    /// `ajuste` · `pago`.
    var tipo: String?
    var monto: Double?
    var motivo: String?
    var forma: String?
    var fecha: String?
    var autorNombre: String?
}

struct PagoRegistrado: Decodable {
    /// El pago quedó, pero falta algo (su póliza).
    var aviso: String?
    /// Con este pago la persona completó su semana y el servidor le emitió su recibo de nómina para firma
    /// (`RecibosNominaService`): el id del recibo. `nil` si todavía falta pagar o no se emitió.
    var reciboId: Int?

    init(aviso: String? = nil, reciboId: Int? = nil) {
        self.aviso = aviso
        self.reciboId = reciboId
    }
}

struct PagoDetalle: Decodable {
    var puedeRegistrar: Bool?
    var saldo: SaldoPago?
    var extraPendienteMin: Int?
    var comoSeCalculo: [RenglonPago]?
    var movimientos: [MovimientoPago]?
}

/// Mueve dinero: solo con señal, también para leer. Un saldo viejo haría pagar dos veces.
final class PagoSemanalRepository {
    static let shared = PagoSemanalRepository()

    private init() {}

    private let base = "employee-payments/control-semanal"

    func semana(_ lunes: String) async throws -> PagoSemana {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.get(base + "/pago", query: ["semana": lunes])
        return try JSONDecoder().decode(PagoSemana.self, from: data)
    }

    func detalle(_ lunes: String, userId: Int) async throws -> PagoDetalle {
        try await CoreRepository.requireOnline()
        let data = try await ApiClient.shared.get(
            base + "/como-se-calculo",
            query: ["semana": lunes, "userId": String(userId)]
        )
        return try JSONDecoder().decode(PagoDetalle.self, from: data)
    }

    func registrar(
        lunes: String,
        userId: Int,
        centavos: Int,
        forma: String,
        fecha: String,
        comprobante: ComprobanteAdjunto?
    ) async throws -> PagoRegistrado {
        try await CoreRepository.requireOnline()
        var archivos: [(field: String, data: Data, fileName: String, mimeType: String)] = []
        // Foto, imagen de la galería o el PDF de la transferencia (20-12-2026), con su tipo real.
        if let comprobante {
            archivos.append(comprobante.parte(campo: "comprobante"))
        }
        let data = try await ApiClient.shared.uploadMultipartFiles(
            base + "/registrar-pago",
            fields: [
                "semana": lunes,
                "userId": String(userId),
                "monto": Dinero.textoApi(centavos),
                "forma": forma,
                "fecha": fecha,
            ],
            files: archivos
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        return (try? JSONDecoder().decode(PagoRegistrado.self, from: data)) ?? PagoRegistrado()
    }
}
