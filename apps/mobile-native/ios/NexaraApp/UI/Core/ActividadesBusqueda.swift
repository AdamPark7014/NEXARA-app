import Foundation

/// Buscar y filtrar en «Mis actividades» y «Mi equipo» (tanda 1 de «funciones que faltan», 20-12-2026).
///
/// Reglas puras, sin pantalla (se prueban en `ActividadesBusquedaTests`):
/// - tocar una cifra de la tira («Por atender», «Hechas hoy», «En seguimiento») deja solo esa lista; tocarla otra
///   vez, o tocar una que ya no existe, vuelve a verlo todo;
/// - la búsqueda no distingue mayúsculas ni acentos y pide que estén TODAS las palabras escritas (en cualquier orden)
///   en el título, el cliente, el proyecto, el folio o la descripción de la actividad; o, en una persona, en su nombre,
///   puesto o correo.
enum ActividadesFiltro {

    /// Cuántos renglones hacen falta para que valga la pena un buscador: con menos, buscar cuesta más que mirar.
    static let minimoParaBuscador = 4

    // MARK: Cifras de la tira

    /// Qué partes de «Mis actividades» se ven con cada cifra elegida.
    struct Partes: Equatable {
        var cola: Bool
        var seguimiento: Bool
        var hechas: Bool
    }

    /// Sin cifra elegida (o con una que no se conoce) se ve todo; con una, solo su lista.
    static func partes(seleccion: String?) -> Partes {
        let todo = Partes(cola: true, seguimiento: true, hechas: true)
        guard let clave = seleccion else { return todo }
        if clave == ActividadesUx.metricaPorHacer || clave == ActividadesListaReglas.chipProximas { return Partes(cola: true, seguimiento: false, hechas: false) }
        if clave == ActividadesUx.metricaSeguimiento { return Partes(cola: false, seguimiento: true, hechas: false) }
        if clave == ActividadesUx.metricaHechas { return Partes(cola: false, seguimiento: false, hechas: true) }
        return todo
    }

    /// Tocar la cifra elegida la suelta; tocar otra cambia de elección.
    static func alternar(_ actual: String?, _ tocada: String) -> String? {
        actual == tocada ? nil : tocada
    }

    /// La elección solo vale mientras su cifra siga en la tira (el seguimiento se vacía al terminarse).
    static func seleccionVigente(_ seleccion: String?, claves: [String]) -> String? {
        guard let seleccion, claves.contains(seleccion) else { return nil }
        return seleccion
    }

    /// El aviso de una lista elegida que no tiene nada: título y una línea que dice qué hacer.
    static func vacioDe(seleccion: String?) -> (titulo: String, detalle: String) {
        if seleccion == ActividadesUx.metricaHechas {
            return ("Aún no terminas ninguna hoy", "Cuando cierres una actividad aparecerá aquí.")
        }
        if seleccion == ActividadesUx.metricaSeguimiento {
            return ("Nada en seguimiento", "Las actividades que repartes aparecen aquí.")
        }
        return ("Nada por atender", "Cuando te asignen algo aparecerá aquí.")
    }

    // MARK: Buscador

    /// El buscador sale con cuatro renglones o más, y se queda mientras haya algo escrito (si no, desaparecería
    /// justo cuando una búsqueda deja pocos resultados).
    static func muestraBuscador(total: Int, consulta: String) -> Bool {
        !palabras(consulta).isEmpty || total >= minimoParaBuscador
    }

    /// Sin mayúsculas ni acentos y sin espacios en los bordes.
    static func normalizar(_ texto: String) -> String {
        texto
            .folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "es_MX"))
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Las palabras de la consulta, normalizadas. Vacío = no se está buscando nada.
    static func palabras(_ consulta: String) -> [String] {
        normalizar(consulta)
            .components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }
    }

    /// ¿Están todas las palabras buscadas en alguno de estos textos? Sin consulta, todo coincide.
    static func coincide(_ campos: [String?], consulta: String) -> Bool {
        let buscadas = palabras(consulta)
        if buscadas.isEmpty { return true }
        let pajar = normalizar(campos.compactMap { $0 }.joined(separator: " "))
        return buscadas.allSatisfy { pajar.contains($0) }
    }

    static func coincide(_ actividad: MyActivityItem, _ consulta: String) -> Bool {
        coincide(
            [actividad.titulo, actividad.cliente, actividad.proyecto, actividad.anNumber, actividad.descripcion],
            consulta: consulta
        )
    }

    static func coincide(_ persona: TeamBoardUser, _ consulta: String) -> Bool {
        coincide([persona.nombre, persona.puesto, persona.email], consulta: consulta)
    }

    static func buscar(_ lista: [MyActivityItem], _ consulta: String) -> [MyActivityItem] {
        lista.filter { coincide($0, consulta) }
    }

    static func buscar(_ lista: [TeamBoardUser], _ consulta: String) -> [TeamBoardUser] {
        lista.filter { coincide($0, consulta) }
    }
}
