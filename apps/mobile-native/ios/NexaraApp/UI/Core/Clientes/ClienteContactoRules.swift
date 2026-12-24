import Foundation

/// Reglas puras de «Editar contacto» de un cliente (tanda 2 de «funciones que faltan», 20-12-2026). El API deja corregir
/// SOLO el teléfono, el correo y la dirección fiscal (`PATCH ventas/clientes/:id`) a quien edita el padrón y al vendedor, y
/// al vendedor únicamente en los clientes de su cartera (los suyos o los que no tienen encargado). Aquí vive lo que se
/// puede decidir sin red: si se ofrece el botón, qué falta para guardar y qué campos viajan. Se prueban en
/// `ClienteContactoEdicionTests`; la autoridad sigue siendo el servidor (su 400 o 403 se enseña tal cual).
enum ClienteContactoRules {

    /// Topes de lo que se teclea (el API no los pone; son para que un pegado enorme no viaje).
    static let maximoTelefono = 30
    static let maximoCorreo = 120
    static let maximoDireccion = 300

    /// ¿Se ofrece «Editar contacto»? Con `puedeEditarContacto` del API; quien edita el padrón (`puedeEditarPadron`) corrige
    /// cualquier cliente y quien solo corrige el contacto (el vendedor) solo los de su cartera: sin encargado o suyos. Es
    /// una pista para no ofrecer lo que el API va a negar con 403.
    static func puedeOfrecer(puedeEditarContacto: Bool, puedeEditarPadron: Bool, encargadoId: Int?, miId: Int?) -> Bool {
        guard puedeEditarContacto else { return false }
        if puedeEditarPadron { return true }
        guard let encargadoId else { return true }
        return encargadoId == miId
    }

    /// El texto sin espacios ni saltos de línea en los bordes.
    static func limpio(_ texto: String?) -> String {
        (texto ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Un teléfono vacío se acepta (borra el dato); si hay texto, 7 dígitos como mínimo (lo mismo que hace falta para marcarlo).
    static func errorTelefono(_ texto: String) -> String? {
        let t = limpio(texto)
        if t.isEmpty { return nil }
        return OperativoRules.marcar(t) == nil ? "Escribe un teléfono de 7 dígitos o más" : nil
    }

    /// Un correo vacío se acepta (borra el dato); si hay texto, debe parecer un correo (`ContactoRules.correoValido`).
    static func errorCorreo(_ texto: String) -> String? {
        let t = limpio(texto)
        if t.isEmpty { return nil }
        return ContactoRules.correoValido(t) == nil ? "Escribe un correo como nombre@empresa.com" : nil
    }

    /// Los campos que cambiaron respecto de lo guardado, listos para el `PATCH`. Lo que queda igual no viaja. Un campo que se
    /// deja vacío viaja como cadena vacía y borra el dato. El correo se compara y se manda en minúsculas (el teclado suele
    /// poner la primera en mayúscula y los correos no distinguen).
    static func cambios(
        original: ContactoDatos,
        telefono: String,
        correo: String,
        direccion: String,
        fiscales: (antes: DatosFiscales, ahora: DatosFiscales)? = nil
    ) -> ClienteContactoCambios {
        var resultado = ClienteContactoCambios()
        let nuevoTelefono = limpio(telefono)
        if nuevoTelefono != limpio(original.telefono) { resultado.billingPhone = nuevoTelefono }
        let nuevoCorreo = limpio(correo).lowercased()
        if nuevoCorreo != limpio(original.correo).lowercased() { resultado.billingEmail = nuevoCorreo }
        let nuevaDireccion = limpio(direccion)
        if nuevaDireccion != limpio(original.direccion) { resultado.fiscalAddress = nuevaDireccion }
        if let fiscales { resultado = DatosFiscalesReglas.sumar(resultado, original: fiscales.antes, fiscales.ahora) }
        return resultado
    }

    /// Por qué «Guardar» está apagado (lo dice la hoja en vez de quedarse gris y callada); `nil` = se puede guardar.
    static func falta(
        original: ContactoDatos,
        telefono: String,
        correo: String,
        direccion: String,
        fiscales: (antes: DatosFiscales, ahora: DatosFiscales)? = nil
    ) -> String? {
        if let fiscales, let e = DatosFiscalesReglas.primerError(original: fiscales.antes, fiscales.ahora) { return e }
        if let e = errorTelefono(telefono) { return e }
        if let e = errorCorreo(correo) { return e }
        let cambio = cambios(original: original, telefono: telefono, correo: correo, direccion: direccion, fiscales: fiscales)
        return cambio.estaVacio ? "Cambia algún dato para guardar" : nil
    }

    /// Lo que dice la hoja bajo los campos.
    static let pieDeLaHoja = "Solo se corrige el contacto. Un dato que dejes vacío se borra. La razón social y el RFC los cambia quien administra el padrón de clientes."
}
