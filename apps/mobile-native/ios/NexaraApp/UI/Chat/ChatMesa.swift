import Foundation

/// Mesa de clientes dentro del Chat (Adam, 16-12-2026; paridad con la web `lib/mesa-clientes.ts` +
/// `components/chat/MesaClientes.tsx` y con Android `ui/chat/ChatMesa.kt`).
///
/// Cada prospecto que deja sus datos en el asistente del sitio abre un hilo en el canal «Prospectos». El hilo es la
/// conversación interna de quien lo atiende: lo ven gerencia y quien gerencia agregue. Al prospecto se le contesta
/// por WhatsApp, con un toque. La API (`chat/mesa-clientes`) decide quién ve cada hilo y rechaza cualquier mensaje
/// suelto en el canal; aquí solo van las reglas de lo que se pinta. La pantalla está en `ChatMesaViews.swift`.
enum ChatMesa {
    /// Slug del canal: uno por empresa.
    static let slug = "mesa-clientes"

    static let vacioTitulo = "Aún no hay prospectos"
    static let vacioTexto =
        "Cuando alguien deje sus datos en el asistente del sitio, aquí se abre su hilo con lo que preguntó."
    static let placeholderNota = "Escribe una nota para el equipo"
    static let quienVe = "Quién ve este hilo"
    static let ayudaAgregar =
        "Entra al chat de prospectos y ve solo este hilo. En el CRM el prospecto queda a su nombre si no tenía a nadie."
    static let soloGerencia =
        "Gerencia decide quién entra a cada hilo. Si hace falta alguien más, pídeselo por aquí mismo."

    static func esMesa(_ slug: String?) -> Bool { slug == ChatMesa.slug }

    /// Quién atiende, en palabras, y si ya hay alguien (sin nadie, la fila lo marca).
    struct Atiende: Equatable {
        let texto: String
        let asignado: Bool
    }

    private static func palabras(_ texto: String?) -> [String] {
        (texto ?? "").split(whereSeparator: { $0.isWhitespace }).map(String.init)
    }

    private static func limpio(_ texto: String?) -> String? {
        texto?.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
    }

    static func dePila(_ nombre: String?) -> String {
        palabras(nombre).first ?? "Alguien"
    }

    /// Gerencia está en todos los hilos: no cuenta como quien atiende.
    static func quienAtiende(_ personas: [ChatMesaPersona]) -> Atiende {
        let atienden = personas.filter { !$0.gerencia }.map { dePila($0.nombre) }
        switch atienden.count {
        case 0: return Atiende(texto: "Sin asignar", asignado: false)
        case 1: return Atiende(texto: "Atiende \(atienden[0])", asignado: true)
        case 2: return Atiende(texto: "Atienden \(atienden[0]) y \(atienden[1])", asignado: true)
        default: return Atiende(texto: "Atienden \(atienden[0]) y \(atienden.count - 1) más", asignado: true)
        }
    }

    /// El dato de contacto que se enseña: el teléfono (ya viene legible), si no el correo, si no se dice que falta.
    static func contacto(_ hilo: ChatMesaHilo) -> String {
        limpio(hilo.telefono) ?? limpio(hilo.correo) ?? "Sin datos de contacto"
    }

    static func iniciales(_ nombre: String?) -> String {
        let partes = palabras(nombre)
        guard !partes.isEmpty else { return "?" }
        return partes.prefix(2).map { String($0.prefix(1)).uppercased() }.joined()
    }

    /// Lo último del hilo, en una línea para la fila de la lista.
    static func resumenDeUltimo(_ hilo: ChatMesaHilo) -> String {
        guard let ultimo = hilo.ultimo else { return "Sin notas todavía" }
        let primera = ultimo.texto.components(separatedBy: "\n").first ?? ""
        let linea = primera.trimmingCharacters(in: .whitespacesAndNewlines)
        if let de = ultimo.de, de != ChatAsistente.nombre { return "\(dePila(de)): \(linea)" }
        // La ficha del asistente repite el nombre que la fila ya trae: se queda en de dónde llegó.
        if linea.hasPrefix("Prospecto nuevo desde el sitio") { return "Nuevo, llegó del sitio" }
        if linea.hasSuffix("volvió a escribir desde el sitio.") { return "Volvió a escribir desde el sitio" }
        return linea
    }

    /// Sobre la caja de la nota: el prospecto no lee el hilo; se le contesta por fuera.
    static func avisoInterno(_ hilo: ChatMesaHilo) -> String {
        let como: String
        if limpio(hilo.whatsapp) != nil {
            como = "Contéstale por WhatsApp y anota aquí en qué quedaron."
        } else if limpio(hilo.correo) != nil {
            como = "Contéstale por correo y anota aquí en qué quedaron."
        } else {
            como = "Anota aquí lo que se vaya sabiendo."
        }
        return "\(dePila(hilo.nombre)) no lee este hilo. \(como)"
    }

    /// A quién puede agregar gerencia: el personal que todavía no está en el hilo.
    static func porAgregar(_ personal: [ChatMesaPersonal], hilo: ChatMesaHilo) -> [ChatMesaPersonal] {
        let dentro = Set(hilo.personas.map(\.id))
        return personal.filter { !dentro.contains($0.id) }
    }

    /// Solo quien lleva la mesa saca gente de un hilo, y a gerencia no se le saca.
    static func sePuedeQuitar(lleva: Bool, persona: ChatMesaPersona) -> Bool {
        lleva && !persona.gerencia
    }

    /// El hilo abierto, buscado en la lista más reciente: así un prospecto nuevo que llega no cambia el hilo que se
    /// está leyendo, y si a la persona la sacaron del hilo, deja de verlo.
    static func hiloVigente(_ hilos: [ChatMesaHilo], elegido: Int64?) -> ChatMesaHilo? {
        guard let elegido else { return nil }
        return hilos.first(where: { $0.leadId == elegido })
    }

    /// Una fila del hilo: el separador de un día (`dia` es su clave y `fecha` la de su primera nota, para escribir
    /// «Hoy», «Ayer» o la fecha) o una nota.
    struct Fila: Identifiable, Equatable {
        let id: String
        var dia: String? = nil
        var fecha: String? = nil
        var nota: ChatMesaMensaje? = nil
    }

    /// Las notas con un separador al empezar cada día. `diaDe` saca la clave del día de una fecha ISO.
    static func conDias(_ notas: [ChatMesaMensaje], diaDe: (String) -> String) -> [Fila] {
        var filas: [Fila] = []
        var ultimo: String?
        for nota in notas {
            let dia = diaDe(nota.cuando)
            if dia != ultimo {
                filas.append(Fila(id: "dia-\(dia)", dia: dia, fecha: nota.cuando))
                ultimo = dia
            }
            filas.append(Fila(id: "nota-\(nota.id)", nota: nota))
        }
        return filas
    }

    /// La ficha la deja el asistente (a nombre de alguien de gerencia): nunca cuenta como nota propia.
    static func esMia(_ nota: ChatMesaMensaje, yoId: Int64) -> Bool {
        guard !nota.asistente, let autor = nota.autorId else { return false }
        return autor == yoId
    }

    /// La nota recién guardada entra al final; si el refresco ya la había traído, no se repite.
    static func trasGuardar(_ notas: [ChatMesaMensaje]?, nueva: ChatMesaMensaje) -> [ChatMesaMensaje] {
        let actuales = notas ?? []
        return actuales.contains(where: { $0.id == nueva.id }) ? actuales : actuales + [nueva]
    }

    static func tituloQuitar(_ persona: ChatMesaPersona) -> String {
        "¿Quitar a \(limpio(persona.nombre) ?? "esta persona") del hilo?"
    }

    static func textoQuitar(_ persona: ChatMesaPersona) -> String {
        "\(dePila(persona.nombre)) dejará de ver este hilo. Lo que ya escribió se queda."
    }

    static func yaVe(_ nombre: String?) -> String { "\(dePila(nombre)) ya ve este hilo." }

    static func yaNoVe(_ nombre: String?) -> String { "\(dePila(nombre)) ya no ve este hilo." }

    /// Una persona en la lista de «Agregar a alguien»: nombre y puesto.
    static func renglonDePersonal(_ persona: ChatMesaPersonal) -> String {
        let nombre = limpio(persona.nombre) ?? "Persona \(persona.id)"
        if let puesto = limpio(persona.puesto) { return "\(nombre) · \(puesto)" }
        return nombre
    }
}
