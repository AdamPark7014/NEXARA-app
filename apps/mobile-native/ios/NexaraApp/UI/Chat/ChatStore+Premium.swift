import Foundation

// Reenviar y compartir ubicación (Chat premium, 20-12-2026). Sin endpoints nuevos: los dos son un mensaje NUEVO que se
// manda con `POST chat/channels/:id/messages` (`ChatRepository.postMessage`). Las reglas viven en `ChatPremiumRules.swift`.

/// Cómo salió un reenvío.
enum ChatReenvioResultado: Equatable {
    /// El servidor lo guardó.
    case enviado
    /// Sin señal: quedó en la cola sin conexión y sale solo al volver la conexión.
    case enCola
    /// No salió; el texto dice por qué.
    case fallo(String)
}

extension ChatStore {
    /// Manda `mensaje` al chat `destino` como un mensaje nuevo: «↪ Reenviado de <autor> · <canal>», el texto original y el
    /// adjunto que ya estaba subido (`attachmentUrl` se acepta tal cual). El original no se toca.
    func reenviar(_ mensaje: ChatMessageRow, a destino: ChatChannelRow) async -> ChatReenvioResultado {
        guard ChatReenvio.puedeReenviar(mensaje) else { return .fallo("Este mensaje no se puede reenviar.") }
        let origen = channels.first(where: { $0.id == mensaje.channelId }) ?? selectedChannel
        let plan = ChatReenvio.plan(para: mensaje, canal: origen)
        do {
            let enviado = try await ChatRepository.shared.postMessage(
                channelId: destino.id,
                body: plan.cuerpo,
                attachmentUrl: plan.adjuntoUrl,
                attachmentName: plan.adjuntoNombre,
                duracionMs: plan.duracionMs
            )
            // `id <= 0`: `ApiClient` lo guardó en la cola sin conexión (misma señal que usa `send`).
            if enviado.id <= 0 { return .enCola }
            if selectedChannel?.id == destino.id {
                await refreshMessages(channelId: destino.id)
            }
            await refreshChannels()
            return .enviado
        } catch {
            return .fallo(error.toUserMessage(fallback: "No se pudo reenviar"))
        }
    }

    /// Manda la ubicación como un mensaje de texto con su enlace de Mapas (en el chat abierto). Nunca como respuesta:
    /// `send` toma `replyTo` si hay un «Respondiendo a…» abierto, así que se aparta mientras sale y vuelve si no salió.
    @discardableResult
    func compartirUbicacion(_ punto: ChatUbicacion.Punto) async -> Bool {
        let respondiendoA = replyTo
        replyTo = nil
        let salio = await send(ChatUbicacion.cuerpo(punto))
        // Con el aviso del guardia de sala abierto no vuelve: «Enviar así» tomaría `replyTo` y saldría como respuesta.
        if ChatUbicacion.debeRestaurarRespuesta(
            salio: salio, yaHayRespuesta: replyTo != nil, hayGuardiaPendiente: guardiaPendiente != nil
        ) {
            replyTo = respondiendoA
        }
        return salio
    }
}

// MARK: - Lectura de la ubicación para el chat

/// Pide el permiso si hace falta y lee el punto del teléfono con el mismo proveedor de la checada (`DeviceLocation`),
/// sin guardar nada. Permiso negado o ubicación apagada: un aviso claro, no un error.
@MainActor
enum ChatUbicacionLector {
    struct Lectura {
        let punto: ChatUbicacion.Punto?
        /// Lo que se le dice a la persona cuando no hay punto.
        let aviso: String?
    }

    static func leer() async -> Lectura {
        if let aviso = await AvisoUbicacionChecada.revisar() {
            let falla = aviso == .apagada ? UbicacionFalla.ubicacionApagada : UbicacionFalla.permisoNegado
            return Lectura(punto: nil, aviso: ChatUbicacion.aviso(falla: falla))
        }
        let lectura = await DeviceLocation.shared.lecturaChecada()
        if let punto = ChatUbicacion.punto(de: lectura.coords) {
            return Lectura(punto: punto, aviso: nil)
        }
        let aviso = ChatUbicacion.aviso(falla: lectura.falla) ?? "No se pudo leer tu ubicación. Vuelve a intentar."
        return Lectura(punto: nil, aviso: aviso)
    }
}
