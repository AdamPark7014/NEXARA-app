import Foundation

/// Campo «Sistema» de la actividad (Adam, 20-12-2026: «muchos sub apartados necesitan el campo otro y debes de poder
/// especificar por escrito otro tipo»). Espejo de `apps/web/lib/sistemas-actividad.ts` y de la API
/// (`apps/api/src/activities/sistemas-actividad.ts`, commit 96ec38a97): la API valida y es la que manda; aquí solo se
/// arma el valor, se avisa antes de mandar y se lee lo guardado.
///
/// Valor guardado: uno de los ocho sistemas tal cual, o `Otro: <texto>` (3 a 60 caracteres) cuando no está en la lista.
enum SistemasActividadRules {
    /// Los ocho sistemas, por si la API es vieja o no se pudo leer el catálogo (`GET activities/tipos` → `sistemas`).
    static let respaldo: [String] = [
        "Cámaras (CCTV)", "Control de acceso", "Red y cableado", "Alarma e intrusión",
        "Detección de incendio", "Videoportero e interfon", "Audio y voceo", "Energía y UPS",
    ]

    static let otroPrefijo = "Otro: "
    /// «Otro:» sin el espacio: así se reconoce aunque el texto quede vacío y los espacios finales se recorten.
    private static let otroMarca = "otro:"
    static let otroEtiqueta = "Otro…"
    static let otroMin = 3
    static let otroMax = 60

    /// Valor del selector cuando se eligió «Otro…» (nunca viaja a la API).
    static let opcionOtro = "__otro__"

    /// La lista que se pinta: la de la API si trae algo; si no, el respaldo.
    static func lista(_ catalogo: CatalogoTipos?) -> [String] {
        let api = (catalogo?.sistemas ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        return api.isEmpty ? respaldo : api
    }

    static func prefijo(_ catalogo: CatalogoTipos?) -> String {
        let p = catalogo?.sistemaOtro?.prefijo ?? ""
        return p.isEmpty ? otroPrefijo : p
    }

    static func etiquetaOtro(_ catalogo: CatalogoTipos?) -> String {
        let e = catalogo?.sistemaOtro?.etiqueta ?? ""
        return e.isEmpty ? otroEtiqueta : e
    }

    static func minimo(_ catalogo: CatalogoTipos?) -> Int {
        max(1, catalogo?.sistemaOtro?.min ?? otroMin)
    }

    static func maximo(_ catalogo: CatalogoTipos?) -> Int {
        max(minimo(catalogo), catalogo?.sistemaOtro?.max ?? otroMax)
    }

    // MARK: Leer lo guardado

    /// `true` si el valor guardado es «Otro: algo».
    static func esOtro(_ valor: String?) -> Bool {
        let v = (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return v.lowercased().hasPrefix(otroMarca)
    }

    /// El texto de «Otro: <texto>»; vacío si no es de ese tipo.
    static func nombreOtro(_ valor: String?) -> String {
        guard esOtro(valor) else { return "" }
        let v = (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        // Varios espacios juntos quedan en uno, como al guardarlo.
        return String(v.dropFirst(otroMarca.count)).split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }

    /// Cómo se lee en pantalla: «Otro: Cercas eléctricas» se ve «Cercas eléctricas»; sin valor, vacío.
    static func visible(_ valor: String?) -> String {
        let v = (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if v.isEmpty { return "" }
        let otro = nombreOtro(v)
        return esOtro(v) ? (otro.isEmpty ? "Otro" : otro) : v
    }

    // MARK: Armar el valor

    /// Lo que el selector muestra para un valor guardado: el sistema de la lista, `opcionOtro` si era «Otro: …» (o si
    /// no está en la lista), o vacío si no hay.
    static func opcion(de valor: String?, lista: [String]) -> String {
        let v = (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if v.isEmpty { return "" }
        if esOtro(v) { return opcionOtro }
        if let igual = lista.first(where: { $0.caseInsensitiveCompare(v) == .orderedSame }) { return igual }
        return opcionOtro
    }

    /// `Otro: <texto>` (el texto sin espacios de más). Con el texto vacío queda «Otro: »: sigue siendo «Otro…» elegido y
    /// `validar` pide el texto (no se confunde con «sin sistema»).
    static func deOtro(_ texto: String, prefijo: String = otroPrefijo) -> String {
        let t = texto.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
        return prefijo + t
    }

    /// El aviso de lo que falta o sobra; `nil` = bien. Solo mira «Otro…»: un sistema de la lista siempre es válido y
    /// «sin sistema» (vacío) también.
    static func validar(_ valor: String?, minimo: Int = otroMin, maximo: Int = otroMax) -> String? {
        guard let valor, !valor.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
        let v = valor.trimmingCharacters(in: .whitespacesAndNewlines)
        if v.lowercased() == "otro" || v.lowercased() == "otro…" || v.lowercased() == "otro..." {
            return "Escribe qué sistema es (al menos \(minimo) caracteres)"
        }
        guard esOtro(v) else { return nil }
        let texto = nombreOtro(v)
        if texto.count < minimo { return "Escribe qué sistema es (al menos \(minimo) caracteres)" }
        if texto.count > maximo { return "Máximo \(maximo) caracteres" }
        return nil
    }

    /// El valor que viaja en `sistema`: nil = no se manda (sin sistema o tipo que no lo pide).
    static func paraGuardar(_ valor: String?) -> String? {
        let v = (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if v.isEmpty { return nil }
        if esOtro(v) {
            let t = nombreOtro(v)
            return t.isEmpty ? nil : otroPrefijo + t
        }
        return v
    }

    /// Para el selector: junta la opción elegida y el texto de «Otro…» en el valor que se guarda.
    static func armar(opcion: String, textoOtro: String, prefijo: String = otroPrefijo) -> String {
        if opcion == opcionOtro { return deOtro(textoOtro, prefijo: prefijo) }
        return opcion
    }
}

/// «Otro…» con texto libre en cualquier lista corta (Adam, 20-12-2026): se guarda como `Otro: <texto>`, de 3 a 60
/// caracteres, igual que el subtipo de la tarea y el sistema. Lo usa la hoja «¿Qué tarea es?» de Asignar con IA.
enum OtroLibreRules {
    static let prefijo = "Otro: "
    static let min = 3
    static let max = 60

    /// El texto sin espacios de más (varios espacios juntos quedan en uno).
    static func limpio(_ texto: String) -> String {
        texto.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
    }

    /// `true` si el texto cabe en 3–60 caracteres.
    static func valido(_ texto: String) -> Bool {
        let n = limpio(texto).count
        return n >= min && n <= max
    }

    /// `Otro: <texto>` para guardar; nil si el texto no vale.
    static func armar(_ texto: String) -> String? {
        valido(texto) ? prefijo + limpio(texto) : nil
    }

    /// El texto de un valor guardado «Otro: algo»; vacío si el valor no es de ese tipo.
    static func nombre(_ valor: String?) -> String {
        let v = (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        guard v.lowercased().hasPrefix("otro:") else { return "" }
        return String(v.dropFirst(5)).trimmingCharacters(in: .whitespacesAndNewlines)
    }
}
