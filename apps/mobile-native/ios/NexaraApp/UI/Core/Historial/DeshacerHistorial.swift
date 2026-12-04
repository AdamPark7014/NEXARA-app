import SwiftUI

// MARK: - «Deshacer» desde el Historial
//
// Igual que la web y Android: botón en cada cambio de una persona (actividad, proyecto o vehículo), hoja de abajo
// que enseña qué vuelve a como estaba, y el mensaje del API tal cual junto a la entrada. Quién puede y si el valor
// sigue igual lo decide el API (`POST expediente/:tipo/:id/entradas/:entradaId/deshacer`). Nunca va a la cola sin
// conexión: sin señal se dice.

enum TonoDeshacer: Equatable {
    case info
    case aviso
    case error
}

struct AvisoDeshacer: Equatable {
    let tono: TonoDeshacer
    let texto: String
}

struct FalloDeshacer: Equatable {
    let aviso: AvisoDeshacer
    /// El interruptor está apagado (404): no se ofrece el botón.
    var apagado: Bool = false
    var codigo: String? = nil
}

enum DeshacerReglas {
    /// Los tipos que el API sabe devolver (`deshacer-historial-tipos.ts`).
    static let tipos: Set<String> = ["Activity", "OperationalProject", "VehicleAsset"]

    static let sinConexion = "Sin conexión: no se deshizo nada. Revisa tu red e intenta de nuevo."
    static let generico = "No se pudo deshacer este cambio. Intenta de nuevo."
    static let listo = "Cambio deshecho. Quedó en el historial quién lo deshizo."
    private static let mensajeApagado = "todavía no está disponible"

    /// Solo cambios de datos hechos por una persona, en un tipo que el API sabe devolver y que nadie ha deshecho.
    static func puedeOfrecer(tipo: String, entrada e: ExpedienteEntrada) -> Bool {
        tipos.contains(tipo)
            && e.clase == .cambio
            && e.autor != nil
            && (e.origen == .web || e.origen == .app)
            && !e.campos.isEmpty
            && e.deshechaPorId == nil
            && e.id > 0
    }

    /// «Deshecho por Adam Pozo a las 16:40.» o, si la que deshizo no está en la lista, una frase sin nombre.
    static func textoDeshecha(_ e: ExpedienteEntrada, todas: [ExpedienteEntrada]) -> String? {
        guard let id = e.deshechaPorId else { return nil }
        guard let quien = todas.first(where: { $0.id == id }) else { return "Este cambio ya se deshizo." }
        let nombre = quien.autor?.nombre.isEmpty == false ? quien.autor!.nombre : "Nexara"
        guard let fecha = quien.fecha else { return "Deshecho por \(nombre)." }
        return "Deshecho por \(nombre) a las \(HistorialReglas.hora(fecha))."
    }

    /// Código HTTP + cuerpo → lo que se le dice a la persona. Puro, para probarlo sin red.
    static func traducir(estado: Int, cuerpo: String?) -> FalloDeshacer {
        let mensaje = ApiError.parseServerErrorBody(cuerpo)
        let codigo = codigoDe(cuerpo)
        switch estado {
        case 401:
            return FalloDeshacer(aviso: AvisoDeshacer(tono: .error, texto: "Tu sesión venció. Vuelve a entrar."), codigo: codigo)
        case 404 where mensaje?.contains(mensajeApagado) == true:
            return FalloDeshacer(aviso: AvisoDeshacer(tono: .info, texto: mensaje ?? generico), apagado: true, codigo: codigo)
        case 429:
            return FalloDeshacer(aviso: AvisoDeshacer(tono: .error, texto: "Hiciste muchos cambios seguidos. Espera un minuto."), codigo: codigo)
        case 500...599:
            return FalloDeshacer(aviso: AvisoDeshacer(tono: .error, texto: "El servidor tuvo un problema. Intenta en un momento."), codigo: codigo)
        default:
            if codigo == "DESHACER_EN_OBSERVAR" {
                return FalloDeshacer(aviso: AvisoDeshacer(tono: .info, texto: mensaje ?? generico), codigo: codigo)
            }
            let tono: TonoDeshacer = (estado == 409 || estado == 410) ? .aviso : .error
            return FalloDeshacer(aviso: AvisoDeshacer(tono: tono, texto: mensaje ?? generico), codigo: codigo)
        }
    }

    static func traducir(_ error: Error) -> FalloDeshacer {
        if let api = error as? ApiError {
            switch api {
            case .http(let estado, let cuerpo):
                return traducir(estado: estado, cuerpo: cuerpo)
            case .transport:
                return FalloDeshacer(aviso: AvisoDeshacer(tono: .error, texto: sinConexion))
            default:
                return FalloDeshacer(aviso: AvisoDeshacer(tono: .error, texto: generico))
            }
        }
        if error is URLError {
            return FalloDeshacer(aviso: AvisoDeshacer(tono: .error, texto: sinConexion))
        }
        return FalloDeshacer(aviso: AvisoDeshacer(tono: .error, texto: generico))
    }

    /// `"code":"YA_CAMBIO_DESPUES"` del cuerpo, si viene.
    static func codigoDe(_ cuerpo: String?) -> String? {
        guard let cuerpo, let datos = cuerpo.data(using: .utf8),
              let objeto = (try? JSONSerialization.jsonObject(with: datos)) as? [String: Any],
              let codigo = objeto["code"] as? String,
              codigo.range(of: "^[A-Z_]{3,40}$", options: .regularExpression) != nil else { return nil }
        return codigo
    }
}

/// La entrada cuya hoja está abierta.
struct ConfirmacionDeshacer: Identifiable, Equatable {
    let entrada: ExpedienteEntrada
    var id: Int { entrada.id }
}

@MainActor
final class DeshacerHistorialModelo: ObservableObject {
    let tipo: String
    let registroId: Int

    @Published var apagado = false
    @Published var ocupadoId: Int?
    @Published var confirmando: ConfirmacionDeshacer?
    @Published var avisos: [Int: AvisoDeshacer] = [:]
    /// Texto para el aviso de abajo cuando algo se deshizo.
    @Published var listo: String?

    init(tipo: String, registroId: Int) {
        self.tipo = tipo
        self.registroId = registroId
    }

    func ofrece(_ e: ExpedienteEntrada) -> Bool {
        !apagado && DeshacerReglas.puedeOfrecer(tipo: tipo, entrada: e)
    }

    func pedir(_ e: ExpedienteEntrada) {
        guard ocupadoId == nil, ofrece(e) else { return }
        avisos[e.id] = nil
        confirmando = ConfirmacionDeshacer(entrada: e)
    }

    /// Manda la orden. Devuelve `true` si hay que volver a leer la lista (se deshizo, o ya cambió después).
    func confirmar() async -> Bool {
        guard let e = confirmando?.entrada, ocupadoId == nil else { return false }
        ocupadoId = e.id
        defer { ocupadoId = nil }
        do {
            try await ExpedienteRepository.shared.deshacer(tipo: tipo, registroId: registroId, entradaId: e.id)
            confirmando = nil
            listo = DeshacerReglas.listo
            return true
        } catch {
            let fallo = DeshacerReglas.traducir(error)
            confirmando = nil
            if fallo.apagado {
                apagado = true
            } else {
                avisos[e.id] = fallo.aviso
            }
            return fallo.codigo == "YA_CAMBIO_DESPUES"
        }
    }
}

// MARK: - Vistas

/// Debajo de una entrada: «Deshecho por…», el botón y el mensaje del API. Aparte del bloque que lee VoiceOver.
struct DeshacerPie: View {
    let deshechaTexto: String?
    let ofrecer: Bool
    let ocupado: Bool
    let aviso: AvisoDeshacer?
    let quien: String
    let onDeshacer: () -> Void

    var body: some View {
        if deshechaTexto != nil || ofrecer || aviso != nil {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                if let deshechaTexto {
                    Text(deshechaTexto)
                        .font(.caption)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if ofrecer {
                    NxSecondaryButton("Deshacer", systemImage: "arrow.uturn.backward", loading: ocupado, enabled: !ocupado, action: onDeshacer)
                        .accessibilityHint("Devuelve los datos de este cambio de \(quien) a como estaban")
                }
                if let aviso {
                    Text(aviso.texto)
                        .font(.footnote)
                        .foregroundStyle(tinta(aviso.tono))
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.horizontal, NxSpacing.m)
                        .padding(.vertical, NxSpacing.s)
                        .background(fondo(aviso.tono), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            // Alineado con el texto de la entrada: margen de pantalla + sello de 32 + hueco.
            .padding(.leading, NxSpacing.screenH + 32 + NxSpacing.m)
            .padding(.trailing, NxSpacing.screenH)
            .padding(.bottom, NxSpacing.m)
            .background(NxColors.card)
        }
    }

    private func tinta(_ tono: TonoDeshacer) -> Color {
        switch tono {
        case .info: return NxColors.infoText
        case .aviso: return NxColors.warningText
        case .error: return NxColors.dangerText
        }
    }

    private func fondo(_ tono: TonoDeshacer) -> Color {
        switch tono {
        case .info: return NxColors.infoSoft
        case .aviso: return NxColors.warningSoft
        case .error: return NxColors.dangerSoft
        }
    }
}

/// Hoja de abajo: lo de hoy tachado → lo que vuelve, y la confirmación al alcance del pulgar.
struct HojaDeshacer: View {
    let entrada: ExpedienteEntrada
    let ocupado: Bool
    let onConfirmar: () -> Void
    let onCancelar: () -> Void

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("¿Deshacer este cambio de \(entrada.autor?.nombre ?? "Nexara")?")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                Text(entrada.fecha.map { "Estos datos vuelven a como estaban antes de las \(HistorialReglas.hora($0))." }
                    ?? "Estos datos vuelven a como estaban.")
                    .font(.subheadline)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                VStack(alignment: .leading, spacing: NxSpacing.s) {
                    ForEach(Array(entrada.campos.enumerated()), id: \.offset) { indice, campo in
                        if indice > 0 { Divider() }
                        VStack(alignment: .leading, spacing: 2) {
                            Text(campo.etiqueta).font(.caption).foregroundStyle(NxColors.muted)
                            (Text(campo.despues ?? "Sin dato").strikethrough(campo.despues != nil).foregroundColor(NxColors.muted)
                                + Text("  →  ").foregroundColor(NxColors.muted)
                                + Text(campo.antes ?? "Sin dato").fontWeight(.semibold).foregroundColor(NxColors.fg))
                                .font(.subheadline)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                        .accessibilityElement(children: .ignore)
                        .accessibilityLabel("\(campo.etiqueta): vuelve a \(campo.antes ?? "sin dato"), deja de ser \(campo.despues ?? "sin dato")")
                    }
                }
                .padding(NxSpacing.m)
                .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).strokeBorder(NxColors.borderSubtle, lineWidth: 1))
                Text("Queda en el historial que tú lo deshiciste.")
                    .font(.footnote)
                    .foregroundStyle(NxColors.muted)
                NxPrimaryButton("Deshacer cambio", loading: ocupado, enabled: !ocupado, action: onConfirmar)
                NxSecondaryButton("Cancelar", enabled: !ocupado, fullWidth: true, action: onCancelar)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.l)
            .padding(.bottom, NxSpacing.m)
        }
        .background(NxColors.card)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .interactiveDismissDisabled(ocupado)
    }
}
