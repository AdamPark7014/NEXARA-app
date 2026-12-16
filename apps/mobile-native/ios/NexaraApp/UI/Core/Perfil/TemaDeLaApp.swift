import SwiftUI
import UIKit

// Tema de la app (16-12-2026): las maquetas aprobadas están en claro y en oscuro. Por omisión sigue al teléfono; en
// «Mi perfil» se puede fijar claro u oscuro, como Android (`NxTema.AUTO`). Se aplica a la VENTANA, así también la barra
// de estado y las hojas del sistema siguen el tema. El demo de las capturas (`NEXARA_DEMO_TEMA`) manda sobre esto.

enum TemaDeLaApp: String, CaseIterable, Identifiable {
    case automatico, claro, oscuro

    static let clave = "nx-tema"

    var id: String { rawValue }

    var etiqueta: String {
        switch self {
        case .automatico: return "Automático"
        case .claro: return "Claro"
        case .oscuro: return "Oscuro"
        }
    }

    var estilo: UIUserInterfaceStyle {
        switch self {
        case .automatico: return .unspecified
        case .claro: return .light
        case .oscuro: return .dark
        }
    }

    static var guardado: TemaDeLaApp {
        TemaDeLaApp(rawValue: UserDefaults.standard.string(forKey: clave) ?? "") ?? .automatico
    }

    /// Pone el tema elegido a todas las ventanas. Con el demo forzando un tema no hace nada.
    @MainActor
    static func aplicar(_ tema: TemaDeLaApp = guardado) {
        guard DemoMode.temaForzado == nil else { return }
        for escena in UIApplication.shared.connectedScenes {
            guard let ventanas = (escena as? UIWindowScene)?.windows else { continue }
            for ventana in ventanas where ventana.overrideUserInterfaceStyle != tema.estilo {
                ventana.overrideUserInterfaceStyle = tema.estilo
            }
        }
    }
}

/// «Tema» en Mi perfil: Automático (el del teléfono), Claro u Oscuro.
struct PerfilTemaView: View {
    @AppStorage(TemaDeLaApp.clave) private var guardado: String = TemaDeLaApp.automatico.rawValue

    private var tema: Binding<TemaDeLaApp> {
        Binding(
            get: { TemaDeLaApp(rawValue: guardado) ?? .automatico },
            set: { nuevo in
                guardado = nuevo.rawValue
                TemaDeLaApp.aplicar(nuevo)
            }
        )
    }

    var body: some View {
        NxAgrupada(titulo: "Tema", pie: "Automático sigue al tema de tu iPhone.") {
            Picker("Tema", selection: tema) {
                ForEach(TemaDeLaApp.allCases) { t in
                    Text(t.etiqueta).tag(t)
                }
            }
            .pickerStyle(.segmented)
            .padding(16)
            .accessibilityIdentifier("perfil-tema")
        }
    }
}
