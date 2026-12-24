import Foundation

/// Lo que se teclea de la parte fiscal en la ficha del cliente: hace falta completa para facturarle.
struct DatosFiscales: Equatable {
    var nombre = ""
    var razonSocial = ""
    var rfc = ""
    var codigoPostal = ""
    var regimen = ""
}

/// Datos fiscales del cliente desde el teléfono. Solo quien edita el padrón (`puedeEditar`); el servidor rechaza a los demás.
/// Lo que ya estaba guardado y no se toca no se vuelve a revisar: un RFC viejo mal escrito no impide corregir el teléfono.
/// Prueba: `DatosFiscalesReglasTests`. Espejo Android: `DatosFiscalesRules.kt`.
enum DatosFiscalesReglas {
    static let nombreMaximo = 160
    static let rfcMaximo = 13

    /// Clave, nombre, si vale para persona moral y si vale para persona física (`apps/web/lib/sat-fiscal.ts`).
    private static let regimenes: [(clave: String, nombre: String, moral: Bool, fisica: Bool)] = [
        ("601", "General de Ley Personas Morales", true, false),
        ("603", "Personas Morales con Fines no Lucrativos", true, false),
        ("605", "Sueldos y Salarios e Ingresos Asimilados a Salarios", false, true),
        ("606", "Arrendamiento", false, true),
        ("607", "Enajenación o Adquisición de Bienes", false, true),
        ("608", "Demás ingresos", false, true),
        ("610", "Residentes en el Extranjero sin Establecimiento Permanente", true, true),
        ("611", "Ingresos por Dividendos", false, true),
        ("612", "Actividades Empresariales y Profesionales", false, true),
        ("614", "Ingresos por intereses", false, true),
        ("615", "Obtención de premios", false, true),
        ("616", "Sin obligaciones fiscales", false, true),
        ("620", "Sociedades Cooperativas de Producción", true, false),
        ("621", "Incorporación Fiscal", false, true),
        ("622", "Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras", true, false),
        ("623", "Opcional para Grupos de Sociedades", true, false),
        ("624", "Coordinados", true, false),
        ("625", "Ingresos por Plataformas Tecnológicas", false, true),
        ("626", "Simplificado de Confianza", true, true),
    ]

    private static func limpio(_ valor: String?) -> String {
        (valor ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private static func rfcValido(_ rfc: String) -> Bool {
        rfc.range(of: "^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$", options: .regularExpression) != nil
    }

    static func normalizarRfc(_ valor: String?) -> String {
        limpio(valor).uppercased().filter { $0 != " " && $0 != "-" }
    }

    /// «R601» es como lo guardan algunas facturas viejas; aquí va la clave sola.
    static func clave(_ regimen: String?) -> String {
        let r = limpio(regimen).uppercased()
        return r.hasPrefix("R") ? String(r.dropFirst()) : r
    }

    /// «601 · General de Ley Personas Morales»; una clave desconocida se enseña tal cual y sin clave no hay texto.
    static func etiqueta(_ regimen: String?) -> String? {
        let c = clave(regimen)
        guard !c.isEmpty else { return nil }
        guard let r = regimenes.first(where: { $0.clave == c }) else { return c }
        return "\(r.clave) · \(r.nombre)"
    }

    /// Las claves que le tocan a ese RFC: 12 caracteres es empresa, 13 es persona; si el RFC no se entiende, todas.
    static func regimenesPara(_ rfc: String) -> [String] {
        let r = normalizarRfc(rfc)
        let valido = rfcValido(r)
        return regimenes.filter {
            if valido && r.count == 12 { return $0.moral }
            if valido && r.count == 13 { return $0.fisica }
            return true
        }.map { $0.clave }
    }

    static func errorDeNombre(original: DatosFiscales, _ d: DatosFiscales) -> String? {
        let n = limpio(d.nombre)
        return n != limpio(original.nombre) && n.count < 2 ? "Escribe el nombre (mínimo 2 letras)" : nil
    }

    static func errorDeRfc(original: DatosFiscales, _ d: DatosFiscales) -> String? {
        let r = normalizarRfc(d.rfc)
        if r.isEmpty || r == normalizarRfc(original.rfc) || rfcValido(r) { return nil }
        return "El RFC lleva 12 caracteres si es empresa o 13 si es persona"
    }

    static func errorDeCodigoPostal(original: DatosFiscales, _ d: DatosFiscales) -> String? {
        let cp = limpio(d.codigoPostal)
        if cp.isEmpty || cp == limpio(original.codigoPostal) { return nil }
        return cp.range(of: "^[0-9]{5}$", options: .regularExpression) != nil ? nil : "El código postal lleva 5 dígitos"
    }

    static func primerError(original: DatosFiscales, _ d: DatosFiscales) -> String? {
        errorDeNombre(original: original, d) ?? errorDeRfc(original: original, d) ?? errorDeCodigoPostal(original: original, d)
    }

    /// Agrega a lo que ya se iba a mandar del contacto solo lo fiscal que cambió.
    static func sumar(_ cambios: ClienteContactoCambios, original: DatosFiscales, _ d: DatosFiscales) -> ClienteContactoCambios {
        var r = cambios
        if limpio(d.nombre) != limpio(original.nombre) { r.name = limpio(d.nombre) }
        if limpio(d.razonSocial) != limpio(original.razonSocial) { r.legalName = limpio(d.razonSocial) }
        if normalizarRfc(d.rfc) != normalizarRfc(original.rfc) { r.taxId = normalizarRfc(d.rfc) }
        if limpio(d.codigoPostal) != limpio(original.codigoPostal) { r.fiscalZipCode = limpio(d.codigoPostal) }
        if clave(d.regimen) != clave(original.regimen) { r.fiscalRegime = clave(d.regimen) }
        return r
    }

    /// Lo que todavía falta para poder facturarle, en palabras; `nil` si está completo.
    static func faltaParaFacturar(_ d: DatosFiscales) -> String? {
        var faltan: [String] = []
        if limpio(d.razonSocial).isEmpty { faltan.append("razón social") }
        if normalizarRfc(d.rfc).isEmpty { faltan.append("RFC") }
        if limpio(d.codigoPostal).isEmpty { faltan.append("código postal") }
        if clave(d.regimen).isEmpty { faltan.append("régimen") }
        guard let ultimo = faltan.last else { return nil }
        let lista = faltan.count == 1 ? ultimo : faltan.dropLast().joined(separator: ", ") + " y " + ultimo
        return "Para facturarle falta: \(lista)."
    }
}
