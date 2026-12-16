import Foundation

/// Cómo está el asistente, para que se le note en su presencia (`EstadoPresencia` de la web y de Android):
///  - `reposo`: respira despacio.
///  - `atento`: la persona está escribiendo; se acerca un poco.
///  - `pensando`: busca la respuesta; una luz le da la vuelta.
///  - `hablando`: acaba de contestar; suelta dos ondas.
enum ChatEstadoPresencia: Equatable {
    case reposo, atento, pensando, hablando
}

/// Un renglón de la conversación privada con el asistente: lo que la persona preguntó o lo que él contestó.
struct ChatTurnoPrivado: Identifiable, Equatable {
    /// Estable en pantalla: `g-<id>` para lo guardado, `l-<n>` para lo de esta sesión.
    let clave: String
    /// Id en la conversación guardada; `nil` en lo que aún no se guardó (o no se pudo).
    var guardadoId: Int64? = nil
    /// Lo escribió la persona (si no, el asistente).
    let mio: Bool
    let texto: String
    let createdAt: String
    var fuente: String? = nil
    /// Se preguntó arrobando al asistente en este canal y se contestó en privado.
    var canalId: Int64? = nil
    /// Lo que solo trae una respuesta recién dada: propuestas, a quién preguntarle, sugerencias.
    var vivo: ChatRespuestaAsistente? = nil
    /// Pregunta que no se pudo contestar: se queda a la vista con su error y «Reintentar».
    var error: String? = nil

    var id: String { clave }
}

/// La conversación privada con el Asistente NEXARA, sin pantalla: cómo cambia la lista de renglones con cada cosa que
/// pasa. Es la misma lógica de `apps/web/components/chat/AsistenteChat.tsx` y de Android `AsistenteConversacion.kt`,
/// para que el teléfono y la web cuenten lo mismo. La API (`chat/asistente/conversacion`) guarda y decide; aquí solo
/// se acomoda lo que se ve.
enum AsistenteConversacion {

    private static func deGuardado(_ m: ChatMensajeAsistente) -> ChatTurnoPrivado {
        ChatTurnoPrivado(
            clave: "g-\(m.id)",
            guardadoId: m.id,
            mio: m.rol != "asistente",
            texto: m.texto,
            createdAt: m.createdAt,
            fuente: m.fuente,
            canalId: m.canalId
        )
    }

    /// Lo que estaba guardado, del más viejo al más nuevo (así lo manda la API).
    static func deGuardados(_ mensajes: [ChatMensajeAsistente]) -> [ChatTurnoPrivado] {
        mensajes.map(deGuardado)
    }

    /// «Ver mensajes anteriores»: lo más viejo va arriba; lo que ya estaba no se repite.
    static func conAnteriores(_ actuales: [ChatTurnoPrivado], viejos: [ChatMensajeAsistente]) -> [ChatTurnoPrivado] {
        let ya = Set(actuales.map(\.clave))
        return viejos.map(deGuardado).filter { !ya.contains($0.clave) } + actuales
    }

    /// Id del renglón guardado más viejo que hay en pantalla: desde ahí se piden los anteriores.
    static func masViejoGuardado(_ turnos: [ChatTurnoPrivado]) -> Int64? {
        turnos.first(where: { $0.guardadoId != nil })?.guardadoId
    }

    /// La pregunta se ve en cuanto se manda, antes de que el asistente conteste.
    static func conPregunta(_ turnos: [ChatTurnoPrivado], clave: String, texto: String, ahora: String) -> [ChatTurnoPrivado] {
        turnos + [
            ChatTurnoPrivado(
                clave: clave,
                mio: true,
                texto: texto.trimmingCharacters(in: .whitespacesAndNewlines),
                createdAt: ahora
            ),
        ]
    }

    /// «Reintentar»: la misma pregunta vuelve a salir, sin su error y sin repetirse en pantalla.
    static func sinError(_ turnos: [ChatTurnoPrivado], clave: String) -> [ChatTurnoPrivado] {
        turnos.map { turno in
            guard turno.clave == clave else { return turno }
            var copia = turno
            copia.error = nil
            return copia
        }
    }

    /// Llegó la respuesta. Solo la más reciente conserva sus sugerencias: las de antes ya no vienen al caso.
    static func conRespuesta(
        _ turnos: [ChatTurnoPrivado],
        clave: String,
        respuesta: ChatRespuestaAsistente,
        ahora: String
    ) -> [ChatTurnoPrivado] {
        let anteriores: [ChatTurnoPrivado] = turnos.map { turno in
            guard turno.vivo != nil else { return turno }
            var copia = turno
            copia.vivo?.sugerencias = []
            return copia
        }
        return anteriores + [
            ChatTurnoPrivado(
                clave: clave,
                guardadoId: respuesta.id,
                mio: false,
                texto: respuesta.texto,
                createdAt: ahora,
                fuente: respuesta.fuente,
                vivo: respuesta
            ),
        ]
    }

    /// La pregunta no se pudo contestar: se queda donde está, con el porqué.
    static func conError(_ turnos: [ChatTurnoPrivado], clave: String, error: String) -> [ChatTurnoPrivado] {
        turnos.map { turno in
            guard turno.clave == clave else { return turno }
            var copia = turno
            copia.error = error
            return copia
        }
    }

    static func presencia(esperando: Bool, hablo: Bool, escribiendo: Bool) -> ChatEstadoPresencia {
        if esperando { return .pensando }
        if hablo { return .hablando }
        if escribiendo { return .atento }
        return .reposo
    }

    /// Clave del último renglón del asistente: el único que lleva su presencia al lado.
    static func ultimoDelAsistente(_ turnos: [ChatTurnoPrivado]) -> String? {
        turnos.last(where: { !$0.mio })?.clave
    }

    /// Al volver a abrir el chat manda lo guardado (ahí ya está lo que se preguntó arrobándolo en un canal). Lo que
    /// se contestó en esta sesión conserva sus propuestas y sugerencias, que la conversación guardada no trae.
    static func alRecargar(_ actuales: [ChatTurnoPrivado], guardados: [ChatMensajeAsistente]) -> [ChatTurnoPrivado] {
        var vivos: [Int64: ChatRespuestaAsistente] = [:]
        for turno in actuales {
            if let id = turno.guardadoId, let vivo = turno.vivo { vivos[id] = vivo }
        }
        return guardados.map { mensaje in
            var turno = deGuardado(mensaje)
            if let vivo = vivos[mensaje.id] { turno.vivo = vivo }
            return turno
        }
    }

    /// Una respuesta vacía no es respuesta: se trata como que el asistente no contestó.
    static func sirve(_ respuesta: ChatRespuestaAsistente?) -> Bool {
        guard let respuesta else { return false }
        return !respuesta.texto.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// Una fila de la pantalla: el separador de un día (`dia` es su clave y `fecha` la del primer renglón de ese
    /// día, para escribir «Hoy», «Ayer» o la fecha) o un renglón de la conversación (`turno`).
    struct Fila: Identifiable, Equatable {
        let id: String
        var dia: String? = nil
        var fecha: String? = nil
        var turno: ChatTurnoPrivado? = nil
    }

    /// La conversación con un separador al empezar cada día. `diaDe` saca la clave del día de una fecha ISO.
    static func conDias(_ turnos: [ChatTurnoPrivado], diaDe: (String) -> String) -> [Fila] {
        var filas: [Fila] = []
        var ultimo: String?
        for turno in turnos {
            let dia = diaDe(turno.createdAt)
            if dia != ultimo {
                filas.append(Fila(id: "dia-\(dia)", dia: dia, fecha: turno.createdAt))
                ultimo = dia
            }
            filas.append(Fila(id: turno.clave, turno: turno))
        }
        return filas
    }
}
