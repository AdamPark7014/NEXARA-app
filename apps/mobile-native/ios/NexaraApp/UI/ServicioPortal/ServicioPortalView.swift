import SwiftUI

/// Las tres pestañas del portal de servicio.
enum ServicioPortalPestana: Hashable {
    case tickets, mensajes, caja
}

/// Lo que se empuja encima de la lista de tickets.
enum ServicioPortalRuta: Hashable {
    case nuevo
    case ticket(Int)
}

/// Portal de servicio en la app (18-12-2026) — Android `ServicioPortalNavHost`, web `/servicio`. Tres pestañas pensadas para
/// el teléfono: Tickets, Mensajes (la sala del cliente) y Caja fuerte. La cuenta del cliente ve todas sus sucursales; la
/// sucursal, solo lo suyo. Lo que se administra (sucursales nuevas, contraseña de la caja, accesos) sigue en la web: es
/// trabajo de escritorio.
///
/// La sesión es de `ServicioPortalRules.esSesion`: sin renovación de token, sin el socket del personal y sin avisos al
/// teléfono (`SessionStore`, `PushManager`).
struct ServicioPortalView: View {
    let onExit: () -> Void

    @StateObject private var modelo = ServicioPortalModel()
    @State private var pestana: ServicioPortalPestana = .tickets
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        TabView(selection: $pestana) {
            ServicioPortalTicketsTab(modelo: modelo, onExit: onExit)
                .tabItem { Label("Tickets", systemImage: "ticket") }
                .tag(ServicioPortalPestana.tickets)
            ServicioPortalMensajesTab(modelo: modelo, onExit: onExit, visible: pestana == .mensajes)
                .tabItem { Label("Mensajes", systemImage: "bubble.left.and.bubble.right") }
                .tag(ServicioPortalPestana.mensajes)
            ServicioPortalCajaTab(modelo: modelo, onExit: onExit, visible: pestana == .caja)
                .tabItem { Label("Caja fuerte", systemImage: "lock") }
                .tag(ServicioPortalPestana.caja)
        }
        .tint(NxColors.brand)
        // Las pantallas que se empujan usan `portalChrome` (la misma barra verde con «Cerrar sesión» del portal de clientes).
        .environment(\.portalLogout, onExit)
        .task { await modelo.arrancar() }
        .task(id: scenePhase == .active) {
            if scenePhase == .active { await modelo.vigilarLlamadas() }
        }
    }
}

// MARK: - Barra verde de las pestañas

/// Barra de arriba de cada pestaña: el nombre de la sucursal o del cliente, debajo de quién es el servicio, y «Salir» a
/// la derecha (Android `TopAppBar` de `ServicioPortalNavHost`).
private struct ServicioPortalBarra: ViewModifier {
    @ObservedObject var modelo: ServicioPortalModel
    let onExit: () -> Void

    func body(content: Content) -> some View {
        VStack(spacing: 0) {
            // Arriba de las tres pestañas, como en la web; la ve la cuenta del cliente, no sus sucursales.
            if !modelo.esSucursal { ServicioPortalInvitaciones(lista: modelo.invitaciones) }
            content
        }
        .nxScreenBackground()
        .nxBrandNavBar(title: nil, estilo: .portal)
        .toolbar {
            ToolbarItem(placement: .principal) {
                VStack(spacing: 0) {
                    Text(modelo.tituloBarra)
                        .font(NxFont.fijo(size: 16, weight: .semibold))
                        .foregroundStyle(Color.white)
                        .lineLimit(1)
                        .truncationMode(.tail)
                        .accessibilityAddTraits(.isHeader)
                    if let sub = modelo.subtituloBarra {
                        Text(sub)
                            .font(NxFont.fijo(size: 12, weight: .regular))
                            .foregroundStyle(Color.white.opacity(0.8))
                            .lineLimit(1)
                            .truncationMode(.tail)
                    }
                }
            }
            ToolbarItem(placement: .topBarTrailing) {
                Button(action: onExit) {
                    Image(systemName: "rectangle.portrait.and.arrow.right")
                        .foregroundStyle(Color.white)
                }
                .tint(Color.white)
                .accessibilityLabel("Salir")
                .accessibilityIdentifier("portal-salir")
            }
        }
    }
}

extension View {
    fileprivate func servicioPortalBarra(modelo: ServicioPortalModel, onExit: @escaping () -> Void) -> some View {
        modifier(ServicioPortalBarra(modelo: modelo, onExit: onExit))
    }
}

// MARK: - Pestaña Tickets

struct ServicioPortalTicketsTab: View {
    @ObservedObject var modelo: ServicioPortalModel
    let onExit: () -> Void
    @State private var ruta: [ServicioPortalRuta] = []

    var body: some View {
        NavigationStack(path: $ruta) {
            ServicioPortalTicketsLista(
                modelo: modelo,
                abrir: { ruta.append(.ticket($0)) },
                nuevo: { ruta.append(.nuevo) }
            )
            .servicioPortalBarra(modelo: modelo, onExit: onExit)
            .navigationDestination(for: ServicioPortalRuta.self) { destino in
                switch destino {
                case .nuevo:
                    ServicioPortalNuevoView(modelo: modelo) { id in
                        // El formulario se cambia por la ficha del ticket nuevo: «atrás» regresa a la lista.
                        ruta = [.ticket(id)]
                    }
                    .portalChrome("Levantar ticket")
                case .ticket(let id):
                    ServicioPortalTicketView(modelo: modelo, id: id)
                }
            }
        }
    }
}

// MARK: - Pestaña Mensajes

struct ServicioPortalMensajesTab: View {
    @ObservedObject var modelo: ServicioPortalModel
    let onExit: () -> Void
    /// ¿Es la pestaña que se está viendo?
    let visible: Bool
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        NavigationStack {
            ServicioPortalMensajesView(modelo: modelo)
                .servicioPortalBarra(modelo: modelo, onExit: onExit)
        }
        // Pregunta por lo nuevo solo con la pestaña a la vista y la app en primer plano; al cambiar cualquiera de las dos,
        // SwiftUI cancela la tarea y el sondeo se detiene.
        .task(id: visible && scenePhase == .active) {
            if visible && scenePhase == .active { await modelo.sondear() }
        }
    }
}

// MARK: - Pestaña Caja fuerte

struct ServicioPortalCajaTab: View {
    @ObservedObject var modelo: ServicioPortalModel
    let onExit: () -> Void
    let visible: Bool

    var body: some View {
        NavigationStack {
            ServicioPortalCajaView(modelo: modelo, visible: visible)
                .servicioPortalBarra(modelo: modelo, onExit: onExit)
        }
    }
}
