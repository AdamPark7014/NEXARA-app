import Foundation

/// El interruptor `vehiculos.captura_guiada` de la API (apagado en producción hasta que Adam lo prenda).
///
/// La app no tiene otro modo de saberlo que preguntar `GET vehicles/captura-guiada`, cuyo campo `exigida` ES el
/// interruptor. Prendido: la salida solo entra con la captura de 5 pasos, aparece la bandeja «Revisión» para
/// quien tiene `vehicles.review` y el bloque «Vehículo» en el detalle de la actividad. Apagado, o si la API no
/// contesta, TODO sigue como antes: el check list de siete fotos y ninguna pantalla nueva.
///
/// Se guarda la última respuesta un minuto para no preguntar en cada pantalla. Sin respuesta se conserva lo último
/// que se supo y, si nunca se supo, apagado: lo viejo nunca se rompe por una red caída.
actor CapturaGuiadaInterruptor {
    static let shared = CapturaGuiadaInterruptor()

    /// Cuánto vale una lectura antes de volver a preguntar.
    static let vigenciaSeg: TimeInterval = 60

    private var valor = false
    private var leidoEn: Date?
    /// El demo y la cuenta real no comparten lecturas.
    private var leidoEnDemo = false

    /// ¿Está prendido? `forzar` ignora la memoria (al jalar para refrescar).
    func activa(forzar: Bool = false, ahora: Date = Date()) async -> Bool {
        let enDemo = DemoMode.isActive
        if enDemo != leidoEnDemo {
            valor = false
            leidoEn = nil
            leidoEnDemo = enDemo
        }
        if !forzar, CapturaGuiadaInterruptor.vigente(leidoEn: leidoEn, ahora: ahora) { return valor }
        do {
            let info = try await CapturaGuiadaRepository.shared.info(vehiculoId: nil)
            valor = info.esExigida
            leidoEn = ahora
        } catch {
            // Sin respuesta: se queda lo último que se supo (apagado si nunca se supo).
        }
        return valor
    }

    /// ¿La lectura de `leidoEn` todavía sirve? Nunca si no hay lectura o si el reloj fue hacia atrás.
    static func vigente(leidoEn: Date?, ahora: Date) -> Bool {
        guard let leidoEn else { return false }
        let edad = ahora.timeIntervalSince(leidoEn)
        return edad >= 0 && edad < vigenciaSeg
    }

    /// Al cerrar sesión: la siguiente cuenta vuelve a preguntar.
    func olvidar() {
        valor = false
        leidoEn = nil
    }
}
