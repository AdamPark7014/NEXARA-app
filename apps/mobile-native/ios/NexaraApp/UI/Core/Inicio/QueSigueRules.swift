import Foundation

/// Lo que decide «¿Qué sigue?» en el teléfono. Espejo de `QueSigueRules.kt`. Sin SwiftUI: lógica pura.
enum QueSigueRules {
    static let largoPendiente = 200

    enum Boton { case empezar, abrirActividad, abrirActividades, abrirModulo, ninguno }

    /// Solo cuando no trae nada corriendo: con el reloj andando, estorba.
    static func mostrar(algoCorriendo: Bool) -> Bool { !algoCorriendo }

    static func actividadDe(_ href: String?) -> Int? {
        guard let href, href.hasPrefix("/erp/actividades/") else { return nil }
        let resto = href.dropFirst("/erp/actividades/".count)
        return Int(resto.prefix { $0.isNumber })
    }

    /// El módulo del teléfono que abre la liga («/erp/vehiculos»); una pantalla más adentro que solo está en la web, no.
    static func modulo(de href: String?, modulos: [CoreExtraModule]) -> CoreExtraModule? {
        modulos.first { $0.webPath == href }
    }

    /// Lo que ya debe la persona (recoger su vehículo, comprobar su viático, lo que espera a su puesto), no una idea para llenar el rato.
    static func esSuya(_ s: SugerenciaQueSigue) -> Bool { s.tipo == "viatico" || s.tipo == "vehiculo" || s.tipo == "puesto" }

    /// Todo lo que ya es suyo: además, su actividad abierta y lo que anotó en sus pendientes.
    static func esTrabajoSuyo(_ s: SugerenciaQueSigue) -> Bool { esSuya(s) || s.tipo == "abierta" || s.tipo == "pendiente" }

    /// La evidencia de su equipo ya sale en «Te toca decidir», en esta misma pantalla: aquí se repetía con otro botón.
    static func saleArriba(_ s: SugerenciaQueSigue) -> Bool { s.tipo == "revisar" }

    /// Lo de Mesa contable y Obra vive en la web: en el teléfono se lee, sin botón que no lleve a ningún lado.
    static func boton(de s: SugerenciaQueSigue, modulos: [CoreExtraModule] = []) -> Boton {
        if s.accion == "empezar" { return .empezar }
        if actividadDe(s.href) != nil { return .abrirActividad }
        if s.href?.hasPrefix("/erp/pizarra") == true { return .abrirActividades }
        if modulo(de: s.href, modulos: modulos) != nil { return .abrirModulo }
        return .ninguno
    }

    static func pendienteValido(_ texto: String) -> Bool {
        let limpio = texto.trimmingCharacters(in: .whitespacesAndNewlines)
        return !limpio.isEmpty && limpio.count <= largoPendiente
    }

    /// El renglón de Inicio con lo que pidió y nadie ha decidido. Lo que dice de cada cosa lo arma la API.
    static let tituloEnEspera = "Falta que te autoricen"

    /// El dibujo de su módulo: lo que pidió se reconoce igual que en Módulos y en los accesos rápidos.
    static func dibujoDeEspera(_ tipo: String?) -> String {
        switch tipo ?? "" {
        case "vehiculo": return "vehiculo"
        case "herramienta": return "herramientas"
        case "material": return "almacen"
        case "viatico": return "maleta"
        default: return "aprobaciones"
        }
    }

    /// Todo de lo mismo lleva su dibujo; cosas distintas, el de las autorizaciones.
    static func dibujoDelRenglon(_ espera: EnEsperaQueSigue) -> String {
        let dibujos = Set(espera.filas.map { dibujoDeEspera($0.tipo) })
        guard dibujos.count == 1, let unico = dibujos.first else { return "aprobaciones" }
        return unico
    }

    /// El módulo de la liga de lo que pidió, sin su `?tab=`.
    static func moduloDeEspera(_ href: String?, modulos: [CoreExtraModule]) -> CoreExtraModule? {
        guard let href else { return nil }
        return modulo(de: String(href.prefix { $0 != "?" }), modulos: modulos)
    }

    /// La pestaña que pide la liga (`?tab=myloans`, `?tab=material`): en Herramientas, donde está su préstamo o su material.
    static func pestanaDeEspera(_ href: String?) -> HerramientasReglas.Vista? {
        guard let href, let marca = href.range(of: "?tab=") else { return nil }
        let tab = href[marca.upperBound...].prefix { $0 != "&" }
        return HerramientasReglas.vistaDeEnlace(String(tab))
    }
}

/// La foto de la comida: todos, de su escritorio; quien no está en oficina, la personal diciendo por qué
/// (Adam, 04-11). Espejo de `ComidasRules.kt`.
enum ComidasFotoRules {
    static let motivosFuera = ["En obra", "Con un cliente", "En ruta", "Trabajando en casa"]
    static let minMotivoFuera = 3

    static func motivoValido(_ texto: String) -> Bool {
        texto.trimmingCharacters(in: .whitespacesAndNewlines).count >= minMotivoFuera
    }

    static func fotoTipo(enOficina: Bool) -> String { enOficina ? "escritorio" : "personal" }

    static func titulo(checkIn: Bool, enOficina: Bool) -> String {
        if enOficina { return checkIn ? "Foto de tu escritorio limpio" : "Foto de tu escritorio en orden" }
        return checkIn ? "Tu foto de salida a comer" : "Tu foto de regreso"
    }

    static func subtitulo(checkIn: Bool, enOficina: Bool) -> String {
        if enOficina {
            return checkIn ? "Déjalo en orden antes de salir: se guarda con la hora en que sales." : "Al volver a tu lugar: se guarda con la hora en que regresas."
        }
        return checkIn ? "Acomódate y toma la foto: se guarda con la hora en que sales." : "Toma la foto al volver a tu lugar: se guarda con la hora en que regresas."
    }
}
