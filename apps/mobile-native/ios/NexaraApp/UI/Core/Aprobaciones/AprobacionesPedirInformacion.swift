import SwiftUI

/// «Pedir más información» en el detalle de una aprobación (tanda 1 de «funciones que faltan», 20-12-2026): abre el chat
/// con quien hizo la solicitud, con el folio ya escrito, para preguntar sin salir a buscarlo ni decidir a ciegas.
/// La web lo tiene como «Pedir más info» en cada aprobación.
extension AprobacionesRules {

    /// Se ofrece cuando se sabe quién pidió y no soy yo (no tiene sentido escribirse a uno mismo).
    static func puedePedirInformacion(_ fila: Pendiente, miUsuarioId: Int?) -> Bool {
        guard let solicita = fila.solicitaId, solicita > 0 else { return false }
        return solicita != miUsuarioId
    }

    /// El texto que queda escrito (sin enviar) en el chat: «Hola, sobre «Orden de compra · Folio 1187»
    /// (OC-1187 · Distribuidora): necesito más información antes de decidir.»
    static func mensajeParaPedirInformacion(_ fila: Pendiente) -> String {
        ChatAtajos.borradorPedirInformacion(solicitud: fila.tituloCompleto, concepto: fila.concepto)
    }
}

/// El botón del detalle. Se esconde solo si no se sabe quién pidió, si lo pedí yo o si no hay módulo de Chat; si el chat no
/// abre, dice por qué debajo del botón.
struct PedirInformacionBoton: View {
    let fila: AprobacionesRules.Pendiente
    /// Con otra decisión en camino el botón también espera: abrir el chat saldría de la pantalla a media decisión.
    var enabled: Bool = true

    @ObservedObject private var sesion = SessionStore.shared
    @State private var abriendo = false
    @State private var error: String?

    /// ¿Sale el botón para esta sesión? Lo usa también el detalle, para no dejar un hueco cuando no sale.
    static func visible(_ fila: AprobacionesRules.Pendiente, usuario: SessionUser?) -> Bool {
        AprobacionesRules.puedePedirInformacion(fila, miUsuarioId: usuario.flatMap { Int($0.id) })
            && ChatAtajos.sesionTieneChat(usuario)
    }

    private var permitido: Bool { Self.visible(fila, usuario: sesion.currentUser) }

    var body: some View {
        if permitido {
            VStack(alignment: .leading, spacing: 4) {
                NxSecondaryButton(
                    "Pedir más información",
                    systemImage: "bubble.left",
                    loading: abriendo,
                    enabled: enabled && !abriendo,
                    fullWidth: true
                ) {
                    abrir()
                }
                .accessibilityHint("Abre el chat con \(fila.solicita) con el folio escrito")
                .accessibilityIdentifier("aprobacion-pedir-informacion")
                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func abrir() {
        guard let solicita = fila.solicitaId, !abriendo else { return }
        abriendo = true
        error = nil
        let borrador = AprobacionesRules.mensajeParaPedirInformacion(fila)
        Task { @MainActor in
            error = await ChatAtajos.escribir(a: solicita, borrador: borrador)
            abriendo = false
        }
    }
}
