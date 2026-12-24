import Foundation

/// Servicios y papeles de una unidad, con los nombres y topes de la web. Espejo: `MantenimientoRules.kt`.
enum MantenimientoReglas {
    /// El manual se sube en la web, donde además se lee.
    static let papeles: [(clave: String, nombre: String)] = [
        ("TARJETA", "Tarjeta de circulación"),
        ("POLIZA", "Póliza de seguro"),
        ("VERIFICACION", "Verificación"),
        ("OTRO", "Otro"),
    ]

    static func nombreDePapel(_ tipo: String?, _ nombre: String?) -> String {
        if let nombre = limpio(nombre) { return nombre }
        if let papel = papeles.first(where: { $0.clave == tipo }) { return papel.nombre }
        return tipo == "MANUAL" ? "Manual del propietario" : "Documento"
    }

    /// `dia`: la fecha ya escrita; vacía si el papel no vence.
    static func vencimiento(_ estado: String?, dia: String) -> String {
        if dia.isEmpty { return "Sin vencimiento" }
        return estado == "VENCIDO" ? "Venció el \(dia)" : "Vence el \(dia)"
    }

    /// Qué se le hizo: lo escrito manda; si no, lo marcado del programa.
    static func concepto(_ escrito: String, programa: [ConceptoDePrograma], marcados: Set<Int>) -> String {
        let texto = limpio(escrito) ?? programa.filter { marcados.contains($0.id) }.compactMap(\.concepto).joined(separator: ", ")
        return String(texto.prefix(200))
    }

    /// «48,210» → 48210. `nil` si no es un número entero.
    static func kilometros(_ texto: String) -> Int? {
        guard let km = Int(texto.filter { $0 != "," && !$0.isWhitespace }), km >= 0 else { return nil }
        return km
    }

    static func faltaServicio(concepto: String, fecha: String, odometro: String) -> String? {
        if concepto.isEmpty { return "Marca qué se le hizo o escríbelo." }
        if limpio(fecha) == nil { return "Elige la fecha." }
        if limpio(odometro) != nil, kilometros(odometro) == nil { return "Escribe el kilometraje solo con números." }
        return nil
    }

    /// Lo que viaja: un campo vacío no se manda.
    static func camposDeServicio(
        fecha: String, concepto: String, odometro: String, costo: String?, taller: String, marcados: Set<Int>
    ) -> [String: String] {
        var campos = ["fecha": fecha, "concepto": concepto]
        if let km = kilometros(odometro) { campos["odometro"] = String(km) }
        if let costo { campos["costo"] = costo }
        if let taller = limpio(taller) { campos["proveedor"] = taller }
        if !marcados.isEmpty { campos["planIds"] = marcados.sorted().map { String($0) }.joined(separator: ",") }
        return campos
    }

    static func faltaPapel(tipo: String, nombre: String, hayArchivo: Bool) -> String? {
        if tipo == "OTRO", limpio(nombre) == nil { return "Escribe qué documento es." }
        return hayArchivo ? nil : "Agrega la foto o el PDF."
    }

    static func camposDePapel(tipo: String, nombre: String, venceEl: String) -> [String: String] {
        var campos = ["tipo": tipo, "nombre": tipo == "OTRO" ? (limpio(nombre) ?? "") : nombreDePapel(tipo, nil)]
        if let fecha = limpio(venceEl) { campos["venceEl"] = fecha }
        return campos
    }

    static func faltaDato(nombre: String, placas: String) -> String? {
        guard let nombre = limpio(nombre) else { return "Escribe el nombre." }
        if nombre.count > 100 { return "El nombre lleva hasta 100 letras." }
        if (limpio(placas) ?? "").count > 20 { return "Las placas llevan hasta 20 letras." }
        return nil
    }

    private static func limpio(_ texto: String?) -> String? {
        let t = (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return t.isEmpty ? nil : t
    }
}
