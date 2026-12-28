import Foundation

// MARK: - Lo que se guarda

/// Hora y lugar de una foto o cuadro, tal como los pide la API (`meta`).
struct TomaGuardada: Codable, Equatable {
    var capturedAt: Date
    var lat: Double?
    var lng: Double?
}

/// El video de la vuelta: cuándo empezó la grabación, cuánto duró y cuánto pesa.
struct VideoGuardado: Codable, Equatable {
    var capturedAt: Date
    var duracionSeg: Double
    var bytes: Int
}

/// El avance de una captura guiada que se guarda en el teléfono: sin señal, junto a la unidad, nadie debe perder
/// una vuelta y cuatro fotos porque la red se cayó o la app se cerró. Los archivos (el video y las fotos) van aparte,
/// en la misma carpeta; aquí solo lo que los explica.
struct BorradorCapturaGuiada: Codable, Equatable {
    var version = 1
    var clave: String
    var guardadoEn: Date
    /// El paso en que iba (0 a 4).
    var indice: Int
    var odometro: String
    /// `E`, `1/4`, `1/2`, `3/4` o `F`.
    var combustible: String?
    /// La persona tecleó el km (la lectura de la IA ya no lo pisa).
    var odometroEscrito: Bool
    var nivelEscrito: Bool
    /// Lo que leyó la IA antes de que la persona confirmara; la API lo guarda junto al valor final.
    var lecturaKm: Int?
    var lecturaPct: Int?
    var actividadId: Int?
    var actividadTitulo: String?
    var video: VideoGuardado?
    /// Hora y lugar por slot (los ocho cuadros y las cuatro fotos).
    var tomas: [String: TomaGuardada]

    /// La hora de lo más viejo que lleva capturado; `nil` si todavía no hay nada.
    var primeraCaptura: Date? {
        var horas: [Date] = tomas.values.map { $0.capturedAt }
        if let video { horas.append(video.capturedAt) }
        return horas.min()
    }

    func vigente(ahora: Date) -> Bool {
        CapturaGuiadaFlujoRules.borradorVigente(primeraCaptura: primeraCaptura, ahora: ahora)
    }
}

/// Un avance leído del disco, con sus archivos.
struct BorradorCargado {
    let borrador: BorradorCapturaGuiada
    /// JPEG por slot de los que sí están en el disco.
    let imagenes: [String: Data]
    /// El video, si su archivo sigue ahí.
    let video: URL?
}

// MARK: - Almacén

/// Guarda y recupera el avance de la captura guiada en `Application Support/CapturaGuiada/<clave>/`. Una carpeta por
/// persona y por movimiento; fuera de la copia de seguridad (son fotos de trabajo, no de la persona).
///
/// Todo es de mejor esfuerzo: si el disco no deja escribir, la captura sigue en memoria y solo se pierde la
/// posibilidad de retomar. Las pruebas pasan una carpeta propia en `init(base:)`.
final class CapturaGuiadaBorradorStore {
    static let shared = CapturaGuiadaBorradorStore()

    private let base: URL
    private let archivos = FileManager.default

    init(base: URL? = nil) {
        if let base {
            self.base = base
        } else {
            let soporte = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first
                ?? URL(fileURLWithPath: NSTemporaryDirectory(), isDirectory: true)
            self.base = soporte.appendingPathComponent("CapturaGuiada", isDirectory: true)
        }
    }

    private static let nombreAvance = "avance.json"
    private static let nombreVideo = "vuelta.mp4"

    func carpeta(_ clave: String) -> URL {
        base.appendingPathComponent(clave, isDirectory: true)
    }

    private func archivoAvance(_ clave: String) -> URL {
        carpeta(clave).appendingPathComponent(Self.nombreAvance)
    }

    func urlVideo(_ clave: String) -> URL {
        carpeta(clave).appendingPathComponent(Self.nombreVideo)
    }

    private func urlImagen(_ clave: String, slot: String) -> URL {
        carpeta(clave).appendingPathComponent("\(slot).jpg")
    }

    @discardableResult
    private func asegurarCarpeta(_ clave: String) -> Bool {
        do {
            try archivos.createDirectory(at: carpeta(clave), withIntermediateDirectories: true)
            var raiz = base
            var valores = URLResourceValues()
            valores.isExcludedFromBackup = true
            try? raiz.setResourceValues(valores)
            return true
        } catch {
            return false
        }
    }

    // MARK: Escribir

    @discardableResult
    func guardarImagen(_ jpeg: Data, slot: String, clave: String) -> Bool {
        guard asegurarCarpeta(clave) else { return false }
        do {
            try jpeg.write(to: urlImagen(clave, slot: slot), options: .atomic)
            return true
        } catch {
            return false
        }
    }

    /// Pasa el video grabado a la carpeta del avance (lo mueve; si no se puede, lo copia) y devuelve su nueva ubicación.
    func guardarVideo(desde origen: URL, clave: String) -> URL? {
        guard asegurarCarpeta(clave) else { return nil }
        let destino = urlVideo(clave)
        if origen.standardizedFileURL == destino.standardizedFileURL { return destino }
        try? archivos.removeItem(at: destino)
        do {
            try archivos.moveItem(at: origen, to: destino)
            return destino
        } catch {
            do {
                try archivos.copyItem(at: origen, to: destino)
                return destino
            } catch {
                return nil
            }
        }
    }

    @discardableResult
    func guardar(_ borrador: BorradorCapturaGuiada) -> Bool {
        guard asegurarCarpeta(borrador.clave) else { return false }
        do {
            let datos = try JSONEncoder().encode(borrador)
            try datos.write(to: archivoAvance(borrador.clave), options: .atomic)
            return true
        } catch {
            return false
        }
    }

    // MARK: Leer

    func existe(clave: String) -> Bool {
        archivos.fileExists(atPath: archivoAvance(clave).path)
    }

    /// El avance guardado, si existe y todavía sirve. Uno vencido (la API rechaza fotos de más de 12 horas) se borra.
    /// Lo que falte en el disco (una foto que ya no está) se quita del avance para no prometer lo que no hay.
    func cargar(clave: String, ahora: Date = Date()) -> BorradorCargado? {
        guard let datos = try? Data(contentsOf: archivoAvance(clave)),
              var borrador = try? JSONDecoder().decode(BorradorCapturaGuiada.self, from: datos) else {
            return nil
        }
        guard borrador.vigente(ahora: ahora) else {
            borrar(clave: clave)
            return nil
        }
        var imagenes: [String: Data] = [:]
        for slot in borrador.tomas.keys {
            if let jpeg = try? Data(contentsOf: urlImagen(clave, slot: slot)) {
                imagenes[slot] = jpeg
            }
        }
        borrador.tomas = borrador.tomas.filter { imagenes[$0.key] != nil }
        var video: URL?
        if borrador.video != nil {
            if archivos.fileExists(atPath: urlVideo(clave).path) {
                video = urlVideo(clave)
            } else {
                borrador.video = nil
            }
        }
        return BorradorCargado(borrador: borrador, imagenes: imagenes, video: video)
    }

    // MARK: Borrar

    func borrar(clave: String) {
        try? archivos.removeItem(at: carpeta(clave))
    }

    /// Quita los avances que ya vencieron (de cualquier persona o movimiento). Se llama al abrir el flujo.
    func limpiarVencidos(ahora: Date = Date()) {
        let carpetas = (try? archivos.contentsOfDirectory(at: base, includingPropertiesForKeys: nil)) ?? []
        for carpeta in carpetas {
            let archivo = carpeta.appendingPathComponent(Self.nombreAvance)
            guard let datos = try? Data(contentsOf: archivo) else {
                try? archivos.removeItem(at: carpeta)
                continue
            }
            if let borrador = try? JSONDecoder().decode(BorradorCapturaGuiada.self, from: datos),
               borrador.vigente(ahora: ahora) {
                continue
            }
            try? archivos.removeItem(at: carpeta)
        }
    }
}
