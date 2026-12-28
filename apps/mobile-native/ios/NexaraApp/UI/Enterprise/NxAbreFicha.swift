import SwiftUI

/// Lo que se puede abrir desde donde se nombra (Adam, 28-12-2026: «si la aprietas… abre cierta información a detalle»).
/// Mismo criterio que `AbrirFicha` de Android: si la cuenta no abre ese módulo, el texto se lee igual y no hace nada.
enum NxFicha: Hashable {
    case proyecto(Int)
    case cotizacion(Int)
    case factura(Int)
    case viatico(Int)
    case clienteComercial(Int)
    case actividad(Int)

    private var id: Int {
        switch self {
        case .proyecto(let id), .cotizacion(let id), .factura(let id), .viatico(let id), .clienteComercial(let id), .actividad(let id):
            return id
        }
    }

    var titulo: String {
        switch self {
        case .proyecto: return "Proyecto"
        case .cotizacion: return "Cotización"
        case .factura: return "Factura"
        case .viatico: return "Viático"
        case .clienteComercial: return "Cliente"
        case .actividad: return "Actividad"
        }
    }

    @MainActor
    var seAbre: Bool {
        guard id > 0 else { return false }
        let user = SessionStore.shared.currentUser
        switch self {
        case .proyecto: return CoreNavigation.canOpenExtra(user, .proyectos)
        case .cotizacion: return CoreNavigation.canOpenExtra(user, .cotizaciones)
        case .factura: return CoreNavigation.canOpenExtra(user, .facturas)
        case .viatico: return CoreNavigation.canOpenExtra(user, .viaticos)
        case .clienteComercial:
            guard let user else { return false }
            let permisos: Set<String> = ["sales.view", "panel.ventas", "activities.view", "activities.manage"]
            return user.isSuperAdmin || !permisos.isDisjoint(with: user.permissions)
        // El servidor solo les abre las suyas: en lo de otros el toque acababa en «Esta actividad no es tuya».
        case .actividad: return CoreNavigation.modules(for: user).contains(.actividades) && !SoloSusTareasRules.soloAbreLasSuyas(user)
        }
    }

    @MainActor
    @ViewBuilder
    var destino: some View {
        switch self {
        case .proyecto(let id): ProyectoDetalleView(proyectoId: id).nxBrandNavBar(title: titulo)
        case .cotizacion(let id): CotizacionDetalleView(cotizacionId: id).nxBrandNavBar(title: titulo)
        case .factura(let id): FacturaDetalleView(facturaId: id).nxBrandNavBar(title: titulo)
        case .viatico(let id): ViaticoDetalleView(viaticoId: id).nxBrandNavBar(title: titulo)
        case .clienteComercial(let id): ClienteDetailView(clientId: id).environmentObject(SessionStore.shared).nxBrandNavBar(title: titulo)
        case .actividad(let id): ActivityCoreDetailView(activityId: id, initialTab: nil).nxBrandNavBar(title: titulo)
        }
    }
}

/// Envuelve lo que nombra algo y lo vuelve un toque a su ficha. `label` recibe si se abre, para pintar o no la flecha.
/// Dentro de una hoja (`enHoja`) la ficha sale encima, porque ahí no hay a dónde empujarla.
struct NxAbreFicha<Etiqueta: View>: View {
    let ficha: NxFicha?
    var enHoja = false
    @ViewBuilder let label: (Bool) -> Etiqueta

    @State private var abierta = false

    var body: some View {
        if let ficha, ficha.seAbre {
            if enHoja {
                Button { abierta = true } label: { label(true).contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .accessibilityHint("Abre su ficha")
                    .sheet(isPresented: $abierta) {
                        NavigationStack {
                            ficha.destino
                                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { abierta = false } } }
                        }
                    }
            } else {
                NavigationLink { ficha.destino } label: { label(true).contentShape(Rectangle()) }
                    .buttonStyle(.plain)
                    .accessibilityHint("Abre su ficha")
            }
        } else {
            label(false)
        }
    }
}

/// «Actividad / Instalar cámaras ›»: el renglón que abre la ficha de lo que nombra (Android `NxRenglonFicha`).
struct NxRenglonFicha: View {
    let etiqueta: String
    let valor: String
    let ficha: NxFicha?
    var enHoja = false

    var body: some View {
        NxAbreFicha(ficha: ficha, enHoja: enHoja) { abre in
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 0) {
                    Text(etiqueta).font(NxV2Type.nota).foregroundStyle(NxColors.muted)
                    Text(valor)
                        .font(NxV2Type.cuerpo)
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .lineLimit(2)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if abre {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
            }
            .frame(minHeight: abre ? 44 : nil)
            .accessibilityElement(children: .combine)
        }
    }
}

/// Una foto o un comprobante que al tocarlo se ve en grande.
struct NxFotoQueAbre<Etiqueta: View>: View {
    let url: String?
    let titulo: String
    @ViewBuilder let label: () -> Etiqueta

    @State private var abierta = false

    var body: some View {
        if let url, !url.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            Button { abierta = true } label: { label().contentShape(Rectangle()) }
                .buttonStyle(.plain)
                .accessibilityHint("Se ve en grande")
                .sheet(isPresented: $abierta) { VisorDeComprobantes(archivos: [url], titulo: titulo) }
        } else {
            label()
        }
    }
}
