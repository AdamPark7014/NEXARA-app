import Foundation

/// La clave con la que sale cada cambio DESDE EL PRIMER ENVÍO (gemelo de `ClavesDeEnvio.kt`).
///
/// Con mala señal pasa que el servidor sí guardó y lo que se perdió fue la respuesta: la pantalla dice «no se pudo», la persona
/// toca «Enviar» otra vez y quedan dos viáticos. Aquí el mismo envío repetido (misma ruta y mismo contenido) lleva la misma
/// clave, y el servidor contesta lo que ya había guardado. En cuanto hay respuesta la clave se olvida: el siguiente envío, aunque
/// diga lo mismo, es otro.
final class ClavesDeEnvio {
    /// El servidor lo reconoce (`PREFIJO_PRIMER_ENVIO`).
    static let prefijo = "envio-"
    /// Pasado este rato, repetir lo mismo ya es otra decisión.
    static let vidaSeg: Double = 5 * 60
    private static let cuerpoMaximo = 1_000_000
    /// Con fotos se compara más; un video de la vuelta ya no.
    private static let archivosMaximo = 15_000_000
    private static let cambian: Set<String> = ["POST", "PUT", "PATCH", "DELETE"]
    /// Ni la sesión ni lo que sale solo cada rato (ubicación, leídos): el servidor guarda cada clave un día.
    private static let sinClave = ["/auth/", "/login", "/devices/", "/gps/", "/trayectos/punto", "/read", "/vista-previa", "/llamadas"]
    /// Leer un audio o una foto no guarda nada, y las partes de una grabación ya llevan su número.
    private static let archivoSinClave = ["/voz/", "leer-foto", "/grabaciones-reuniones/"]

    /// El envío completo, no su resumen: aquí no hace falta una huella criptográfica.
    struct Envio: Hashable {
        let metodo: String
        let url: String
        let quien: String
        let cuerpo: Data
    }

    private struct Guardada {
        let clave: String
        var vence: Double
    }

    private let lock = NSLock()
    private var guardadas: [Envio: Guardada] = [:]
    private let ahora: () -> Double
    private let nueva: () -> String

    init(
        ahora: @escaping () -> Double = { Date().timeIntervalSince1970 },
        nueva: @escaping () -> String = { ClavesDeEnvio.prefijo + UUID().uuidString.lowercased() }
    ) {
        self.ahora = ahora
        self.nueva = nueva
    }

    /// ¿A este envío se le pone clave? Los que llevan archivo también: así salen un viático, un gasto y un pago.
    static func lleva(metodo: String, ruta: String, contentType: String?) -> Bool {
        cambian.contains(metodo.uppercased())
            && !sinClave.contains { ruta.contains($0) }
            && !(conArchivos(contentType) && archivoSinClave.contains { ruta.contains($0) })
    }

    private static func conArchivos(_ contentType: String?) -> Bool {
        (contentType ?? "").lowercased().hasPrefix("multipart/")
    }

    /// El formulario sin su separador, que cambia en cada intento y no dice nada del contenido.
    private static func sinSeparador(_ cuerpo: Data, _ contentType: String?) -> Data? {
        guard let contentType, let marca = contentType.range(of: "boundary=") else { return nil }
        let separador = Data(contentType[marca.upperBound...].trimmingCharacters(in: CharacterSet(charactersIn: "\" ")).utf8)
        guard !separador.isEmpty else { return nil }
        var limpio = Data(capacity: cuerpo.count)
        var desde = cuerpo.startIndex
        while let hallado = cuerpo.range(of: separador, in: desde..<cuerpo.endIndex) {
            limpio.append(cuerpo[desde..<hallado.lowerBound])
            desde = hallado.upperBound
        }
        limpio.append(cuerpo[desde...])
        return limpio
    }

    static func envio(metodo: String, url: String, ruta: String, contentType: String?, quien: String, cuerpo: Data?) -> Envio? {
        let cuerpo = cuerpo ?? Data()
        guard lleva(metodo: metodo, ruta: ruta, contentType: contentType) else { return nil }
        if conArchivos(contentType) {
            guard cuerpo.count <= archivosMaximo, let limpio = sinSeparador(cuerpo, contentType) else { return nil }
            return Envio(metodo: metodo.uppercased(), url: url, quien: quien, cuerpo: limpio)
        }
        guard cuerpo.count <= cuerpoMaximo else { return nil }
        // `JSONEncoder` no promete el mismo orden de llaves cada vez: se compara el contenido, no el texto.
        var parejo = cuerpo
        if let objeto = try? JSONSerialization.jsonObject(with: cuerpo),
           let ordenado = try? JSONSerialization.data(withJSONObject: objeto, options: [.sortedKeys]) {
            parejo = ordenado
        }
        return Envio(metodo: metodo.uppercased(), url: url, quien: quien, cuerpo: parejo)
    }

    func para(_ envio: Envio) -> String {
        lock.lock()
        defer { lock.unlock() }
        let t = ahora()
        guardadas = guardadas.filter { $0.value.vence > t }
        var g = guardadas[envio] ?? Guardada(clave: nueva(), vence: 0)
        g.vence = t + Self.vidaSeg
        guardadas[envio] = g
        return g.clave
    }

    /// Llegó respuesta: si el servidor ya decidió, la clave se olvida. Un 5xx, 408, 425 o 429 deja la duda y se conserva.
    func contesto(_ envio: Envio, estado: Int) {
        if estado >= 500 || [408, 425, 429].contains(estado) { return }
        lock.lock()
        defer { lock.unlock() }
        guardadas[envio] = nil
    }
}
