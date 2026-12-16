import Foundation

/// El ritmo de la presencia del Asistente NEXARA, sin pantalla: cuánto respira, cuánto giran sus luces y cuándo late
/// el emblema, a partir del tiempo en segundos. Son los tiempos y tamaños de la web
/// (`apps/web/components/asistente/presencia.module.css`) y de Android (`ui/chat/PresenciaRitmo.kt`), para que el
/// orbe se mueva igual en el teléfono. Lo dibuja `PresenciaAsistente`.
///
/// `t` es el tiempo desde que el orbe apareció y `tEstado` el tiempo desde que cambió de estado.
enum PresenciaRitmo {

    /// Onda que suelta al hablar: cuánto se abre respecto de la esfera y qué tan visible está.
    struct Onda: Equatable {
        let escala: Double
        let opacidad: Double
    }

    private static let latido = 0.09
    private static let latidoAlHablar = 0.55
    private static let latidosAlHablar = 4.0
    private static let segundosDeOnda = 1.1
    private static let ondas = 2.0

    /// Va de 0 a 1 y regresa a 0 en un periodo, suave en los dos extremos.
    private static func vaiven(_ t: Double, periodo: Double) -> Double {
        0.5 - 0.5 * cos(2.0 * Double.pi * (t / periodo))
    }

    private static func vuelta(_ t: Double, segundosPorVuelta: Double) -> Double {
        (t / segundosPorVuelta * 360.0).truncatingRemainder(dividingBy: 360.0)
    }

    /// Segundos de una respiración completa: tranquila en reposo, más viva cuando atiende y cuando piensa.
    static func periodoRespiro(_ estado: ChatEstadoPresencia) -> Double {
        switch estado {
        case .pensando: return 2.0
        case .atento: return 3.2
        case .reposo, .hablando: return 4.8
        }
    }

    /// 0 = sin aire, 1 = lleno.
    static func respiro(_ estado: ChatEstadoPresencia, t: Double) -> Double {
        vaiven(t, periodo: periodoRespiro(estado))
    }

    static func escalaEsfera(respiro: Double) -> Double { 1.0 + 0.06 * respiro }

    static func escalaHalo(respiro: Double) -> Double { 1.0 + 0.22 * respiro }

    static func opacidadHalo(respiro: Double) -> Double { 0.42 + 0.36 * respiro }

    /// Grados de la rueda de color del borde: una vuelta cada 16 s.
    static func giroBorde(t: Double) -> Double { vuelta(t, segundosPorVuelta: 16.0) }

    /// La segunda luz del borde gira al revés, una vuelta cada 11 s.
    static func giroBordeContrario(t: Double) -> Double { -vuelta(t, segundosPorVuelta: 11.0) }

    /// La luz blanca de «pensando»: una vuelta cada segundo y medio.
    static func giroLuz(tEstado: Double) -> Double { vuelta(tEstado, segundosPorVuelta: 1.5) }

    static func escalaEmblema(_ estado: ChatEstadoPresencia, tEstado: Double) -> Double {
        switch estado {
        case .reposo:
            return 1.0
        case .atento:
            return 1.06
        case .pensando:
            return 1.0 + latido * vaiven(tEstado, periodo: 1.0)
        case .hablando:
            if tEstado >= latidoAlHablar * latidosAlHablar { return 1.0 }
            return 1.0 + latido * vaiven(tEstado, periodo: latidoAlHablar)
        }
    }

    /// Solo al hablar, y solo dos ondas: después el orbe vuelve a respirar tranquilo.
    static func onda(_ estado: ChatEstadoPresencia, tEstado: Double) -> Onda? {
        guard estado == .hablando, tEstado >= 0, tEstado < segundosDeOnda * ondas else { return nil }
        let avance = tEstado.truncatingRemainder(dividingBy: segundosDeOnda) / segundosDeOnda
        return Onda(escala: 1.0 + 0.9 * avance, opacidad: 0.55 * (1.0 - avance))
    }
}
