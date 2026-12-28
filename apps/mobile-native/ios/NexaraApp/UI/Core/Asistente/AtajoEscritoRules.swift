import Foundation

// «Escribe el atajo» (Adam, 20-12-2026: «debes poder tu escribir un atajo y ver si te lo interpreta bien»): se elige a
// la persona, se escribe el encargo en una línea, la IA lo interpreta (`POST ai/asistente/interpretar`, la misma ruta de
// «Asignar con IA»), la app dice «Entendí: …» y UN toque en «Aplicar» crea la actividad. Sin red ni SwiftUI: se prueba en
// `AtajoEscritoRulesTests`. Espejo de `apps/web/lib/atajo-ia.ts` y `AtajoEscrito.tsx`.
//
// Lo que la web hace después de crear y esta app todavía no (igual que «Asignar con IA» de iOS): fijar los campos de
// evidencia y las herramientas de la propuesta.

enum AtajoEscritoRules {
    /// Menos de esto no es un encargo, es un toque sin querer.
    static let minLargo = 6
    /// Un atajo es una línea; la API admite 2000 en total (con «Que Fulano: » delante).
    static let maxLargo = 600

    static let mensajeSinPersona = "Elige primero a quién se la asignas"
    static let mensajeCorto = "Escribe qué quieres asignar, por ejemplo: instalación de 6 cámaras en Toks el lunes"
    static let mensajeLargo = "Máximo \(maxLargo) caracteres"
    static let mensajeNoEntendi = "No entendí qué actividad es. Prueba con más detalle: qué, dónde y cuándo."
    static let mensajeCambioPersona = "Cambiaste de persona: vuelve a interpretar para ella."
    static let ejemplo = "Ej. instalación de 6 cámaras en Toks el lunes"

    /// Lo que se manda a interpretar: «Que Diego: instalación de 6 cámaras…». La persona va dicha por el nombre de la
    /// lista, así la IA no tiene que adivinarla.
    static func textoParaPersona(nombre: String, texto: String) -> String {
        let quien = AsistenteIaRules.limpio(nombre)
        let encargo = compacto(texto)
        let completo = quien.isEmpty ? encargo : "Que \(quien): \(encargo)"
        return String(completo.prefix(AsistenteIaRules.maxTexto))
    }

    /// El texto con los espacios y saltos de línea juntos.
    static func compacto(_ texto: String) -> String {
        texto.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }

    /// Qué falta antes de poder interpretar; nil = se puede.
    static func faltaParaInterpretar(texto: String, personaNombre: String?) -> String? {
        if AsistenteIaRules.limpio(personaNombre).isEmpty { return mensajeSinPersona }
        let largo = compacto(texto).count
        if largo < minLargo { return mensajeCorto }
        if largo > maxLargo { return mensajeLargo }
        return nil
    }

    /// Las propuestas de la respuesta con la persona elegida como responsable (el atajo es PARA ella: la IA no decide
    /// a quién se le asigna).
    static func propuestas(_ respuesta: AsistenteRespuestaDto, persona: AsistentePersona) -> [AsistentePropuesta] {
        var lista: [AsistentePropuesta] = []
        for tarjeta in AsistenteIaRules.tarjetas(respuesta) {
            lista.append(paraPersona(tarjeta, persona: persona))
        }
        return lista
    }

    static func paraPersona(_ propuesta: AsistentePropuesta, persona: AsistentePersona) -> AsistentePropuesta {
        var nueva = propuesta
        nueva.responsableId = persona.id
        nueva.responsableNombre = persona.nombre
        nueva.textoResponsable = nil
        // La hora que era «la entrada de quien ejecuta» cambia con la persona (igual que en la tarjeta).
        if nueva.horaPorEntrada && !nueva.horaDicha { nueva.hora = nil }
        return nueva
    }

    /// Por qué esta propuesta NO se crea con un toque; vacío = lista. Son los bloqueos de «Asignar con IA» más el cliente
    /// que falta dar de alta. Lo que sí se crea es solo lo que no tiene motivos: lo demás se termina en el formulario.
    static func motivos(
        _ propuesta: AsistentePropuesta,
        persona: AsistentePersona?,
        permitidos: [CoreActivityKind]?
    ) -> [String] {
        var lista = AsistenteIaRules.bloqueos(
            propuesta,
            permitidos: permitidos,
            destinoEmail: persona?.email,
            paraMi: false
        )
        // El servicio ya dice lo del cliente nuevo en sus bloqueos; en lo demás, la API no lo da de alta sola.
        if propuesta.tipo != .servicio || propuesta.unico != nil, propuesta.clienteId == nil, let nuevo = propuesta.clienteNuevo {
            lista.append("Falta dar de alta al cliente «\(nuevo)».")
        }
        if propuesta.proyectoId == nil, let nuevo = propuesta.proyectoNuevo {
            lista.append("Falta crear el proyecto «\(nuevo)».")
        }
        return lista
    }

    /// El sistema que la IA puso en la propuesta (su `payload.sistema`), ya legible; vacío si no puso ninguno.
    static func sistemaDe(_ propuesta: AsistentePropuesta) -> String {
        SistemasActividadRules.visible(propuesta.payload["sistema"]?.stringValue)
    }

    /// «Entendí: …»: el título y, abajo, lo que se entendió (tipo, sistema, cliente o proyecto, cuándo, cuánto dura).
    static func lineaEntendida(_ propuesta: AsistentePropuesta, hoy: String) -> (titulo: String, detalle: String) {
        let titulo = AsistenteIaRules.limpio(propuesta.titulo)
        var partes: [String] = [propuesta.tipoNombre ?? propuesta.tipo.title]
        let sistema = sistemaDe(propuesta)
        if !sistema.isEmpty { partes.append(sistema) }
        let dondeEs = [propuesta.proyectoNombre, propuesta.clienteNombre, propuesta.clienteNuevo, propuesta.textoCliente]
            .map { AsistenteIaRules.limpio($0) }
            .first { !$0.isEmpty }
        if let dondeEs { partes.append(dondeEs) }
        partes.append(AsistenteIaRules.textoCuando(dia: propuesta.dia, hora: propuesta.hora, hoy: hoy))
        if let minutos = propuesta.duracionMin, minutos > 0 { partes.append(AsistenteIaRules.textoDuracion(minutos)) }
        return (titulo.isEmpty ? "Actividad" : titulo, partes.joined(separator: " · "))
    }

    /// El texto del botón: «Aplicar» o «Aplicar 2 actividades».
    static func textoAplicar(listas: Int) -> String {
        listas > 1 ? "Aplicar \(listas) actividades" : "Aplicar"
    }

    /// «Listo: 2 actividades para Diego.»
    static func textoListo(creadas: Int, persona: String) -> String {
        let nombre = AsistenteIaRules.limpio(persona)
        let paraQuien = nombre.isEmpty ? "" : " para \(nombre)"
        return creadas == 1 ? "Listo: 1 actividad\(paraQuien)." : "Listo: \(creadas) actividades\(paraQuien)."
    }

    /// Lo que quedó sin crear: «Falta revisar 1: ábrela en el formulario de Diego.»
    static func textoPendientes(_ cuantas: Int, persona: String) -> String {
        let nombre = AsistenteIaRules.limpio(persona)
        let donde = nombre.isEmpty ? "en el formulario" : "en el formulario de \(nombre)"
        return cuantas == 1
            ? "Falta revisar 1 actividad: termínala \(donde)."
            : "Faltan por revisar \(cuantas) actividades: termínalas \(donde)."
    }
}
