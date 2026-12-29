import SwiftUI

// MARK: - Datos de la Asistencia «Obra» (20-12-2026)
//
// Los dos modelos de lectura que usan las pantallas nuevas. Nada escribe: leen lo que el API ya manda (`lunch-breaks/mi-dia`) y la posición que el sistema ya tiene. Un fallo deja el dato vacío y la pantalla no lo pinta
// (la jornada sirve igual sin la línea del día).

/// Dónde está la persona y con qué precisión, para el mapa de «Registrar entrada» y de «Tu salida». Lee la última
/// posición guardada sin pedir permiso (como el punto azul de Inicio) y, si la persona toca «Actualizar», hace una
/// lectura de máxima precisión.
@MainActor
final class AsistenciaPosicionModelo: ObservableObject {
    @Published private(set) var punto: InicioMapaReglas.Punto?
    @Published private(set) var precisionM: Double?
    @Published private(set) var permiso: Bool
    @Published private(set) var actualizando = false

    init() {
        permiso = DemoMode.isActive || DeviceLocation.shared.hasPermission
    }

    /// La última posición que el sistema guardó. Sin permiso o con una lectura vieja o simulada, nada.
    func leerGuardada() {
        permiso = DemoMode.isActive || DeviceLocation.shared.hasPermission
        aplicar(DeviceLocation.shared.ultimaConocida())
    }

    /// «Actualizar»: una lectura nueva de máxima precisión (hasta 12 s). Sin permiso no pide nada: eso lo hace el aviso.
    func actualizar() async {
        guard !actualizando else { return }
        actualizando = true
        defer { actualizando = false }
        let lectura = await DeviceLocation.shared.lecturaChecada(previaVacia: true)
        permiso = DemoMode.isActive || DeviceLocation.shared.hasPermission
        aplicar(lectura.coords)
    }

    /// Mientras la pantalla está a la vista: al abrir y cada 20 s. Con permiso pero sin ninguna lectura guardada (la hoja «Tu
    /// salida» no tiene «Actualizar») pide una lectura nueva al abrir y, si sigue sin haberla, otra cada minuto: «Buscando
    /// ubicación…» no se queda esperando una lectura que nadie hace.
    func seguir() async {
        var vuelta = 0
        while !Task.isCancelled {
            leerGuardada()
            if permiso && punto == nil && vuelta % 3 == 0 {
                await actualizar()
            }
            vuelta += 1
            try? await Task.sleep(nanoseconds: 20_000_000_000)
        }
    }

    private func aplicar(_ coords: DeviceCoords?) {
        let nuevo = InicioMapaReglas.posicionPropia(coords)
        if nuevo != punto { punto = nuevo }
        let precision: Double? = nuevo == nil ? nil : coords?.accuracyM
        if precision != precisionM { precisionM = precision }
    }
}

/// Lo que «Mi jornada» sabe de hoy además de las checadas: la comida.
@MainActor
final class AsistenciaDiaStore: ObservableObject {
    @Published private(set) var comida: AsistenciaPremiumReglas.Comida?
    /// «15:00 a 16:00», si a esta persona le toca registrar comida.
    @Published private(set) var ventanaComida: String?
    /// A qué hora acaba esa ventana hoy.
    @Published private(set) var finComida: Date?

    func cargar() async {
        if let dia = try? await LunchCoreRepository.shared.myDay() {
            ventanaComida = dia.debeRegistrar ? dia.windowText : nil
            finComida = CoreFormat.date(dia.ventana?.fin)
            if let registro = dia.registro, let salida = CoreFormat.date(registro.checkinTime) {
                comida = AsistenciaPremiumReglas.Comida(desde: salida, hasta: CoreFormat.date(registro.checkoutTime))
            } else {
                comida = nil
            }
        }
    }
}
