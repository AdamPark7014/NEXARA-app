import SwiftUI

/// Hub «Más» (quinta pestaña): tu perfil arriba, los módulos de Core AGRUPADOS POR TEMA (no por
/// «cuándo»: ya no hay un grupo «Hoy») y, al pie, «Cuenta» con Ayuda y Cerrar sesión, y la versión
/// de la app. Va dentro del `NavigationStack` de la pestaña; la barra la pone el shell.
///
/// Cada grupo es UN encabezado de sección (17 seminegrita, `NxSectionHeader`) y UNA tarjeta con sus
/// renglones separados por un hilo: baldosa de icono `NxIconBadge`, nombre en una línea, resumen
/// corto de una línea y flecha, de 56 pt de alto como mínimo. Los módulos salen filtrados por
/// `CoreNavigation.extraModules`.
///
/// A dónde va cada módulo lo decide `CoreExtraDestination`. Solo se enseñan los que ya tienen
/// pantalla nativa (`tienePantallaNativa`): nada de fichas «en la web» ni pantallas a medias.
struct CoreMoreHubView: View {
    let modules: [CoreExtraModule]
    /// Clientes (`erp-clients`) vive aquí desde el rediseño v2.
    var showClientes: Bool = false
    @ObservedObject private var session = SessionStore.shared
    @Environment(\.openURL) private var openURL
    @State private var confirmarSalida = false

    private var grupos: [MoreHubGrupo] {
        let visibles = modules.filter { CoreExtraDestination.tienePantallaNativa($0) }
        let rol = RolDelMenu.de(session.currentUser)
        return MoreHubTema.allCases.compactMap { (tema: MoreHubTema) -> MoreHubGrupo? in
            var items: [MoreHubItem] = []
            if tema == .ventas && showClientes {
                items.append(
                    MoreHubItem(
                        id: "more-clientes",
                        destino: .clientes,
                        icono: "person.2",
                        titulo: "Clientes",
                        resumen: "Fichas y sucursales"
                    )
                )
            }
            for modulo in tema.orden where visibles.contains(modulo) {
                items.append(
                    MoreHubItem(
                        id: "more-\(modulo.rawValue)",
                        destino: .modulo(modulo),
                        icono: Self.icono(modulo),
                        titulo: modulo.title,
                        resumen: Self.resumen(modulo, rol: rol)
                    )
                )
            }
            return items.isEmpty ? nil : MoreHubGrupo(titulo: tema.titulo, items: items)
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if let user = session.currentUser {
                    NavigationLink {
                        MyProfileView()
                            .nxBrandNavBar(title: CoreModule.perfil.title)
                    } label: {
                        CoreMoreHubProfileCard(user: user)
                    }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityIdentifier("more-profile")
                }
                ForEach(grupos) { grupo in
                    VStack(alignment: .leading, spacing: 8) {
                        NxSectionHeader(title: grupo.titulo)
                        VStack(spacing: 0) {
                            ForEach(Array(grupo.items.enumerated()), id: \.offset) { indice, item in
                                if indice > 0 { separador }
                                fila(item)
                            }
                        }
                        .nxCardSurface(elevation: 1)
                    }
                }
                cuenta
                NxAppMetaFooter(mostrarPrivacidad: false, mostrarSoporte: false)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.m)
            .padding(.bottom, NxSpacing.sectionGap)
        }
        .nxScreenBackground()
        .alert("¿Cerrar sesión?", isPresented: $confirmarSalida) {
            Button("Cancelar", role: .cancel) {}
            Button("Cerrar sesión", role: .destructive) { AuthRepository.shared.logout() }
        } message: {
            Text("Tendrás que volver a entrar con tu correo y contraseña.")
        }
    }

    // MARK: Piezas

    /// Hilo entre renglones, alineado con el texto (después de la baldosa de 36 + márgenes).
    private var separador: some View {
        NxRowDivider().padding(.leading, NxSpacing.screenH + 36 + 12)
    }

    @ViewBuilder
    private func fila(_ item: MoreHubItem) -> some View {
        NavigationLink {
            destino(item)
        } label: {
            MoreHubFilaContenido(systemImage: item.icono, titulo: item.titulo, resumen: item.resumen)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier(item.id)
        .accessibilityHint("Abre el módulo")
    }

    @ViewBuilder
    private func destino(_ item: MoreHubItem) -> some View {
        switch item.destino {
        case .clientes:
            ClientesHomeView()
                .nxBrandNavBar(title: CoreModule.clientes.title)
        case .modulo(let modulo):
            CoreExtraDestination(module: modulo)
                .nxBrandNavBar(title: modulo.title)
        }
    }

    /// «Cuenta»: ayuda (abre la página de contacto) y cerrar sesión, con la misma confirmación
    /// que Mi perfil (`AuthRepository.logout`). Rojo de texto solo en el renglón destructivo.
    private var cuenta: some View {
        VStack(alignment: .leading, spacing: 8) {
            NxSectionHeader(title: "Cuenta")
            VStack(spacing: 0) {
                Button { openURL(NxAppMeta.soporteURL) } label: {
                    MoreHubFilaContenido(
                        systemImage: "questionmark.circle",
                        titulo: "Ayuda",
                        resumen: "Contacto y soporte",
                        trailingSymbol: "arrow.up.right"
                    )
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityIdentifier("more-help")
                .accessibilityHint("Abre la página de contacto")
                separador
                Button { confirmarSalida = true } label: {
                    MoreHubFilaContenido(
                        systemImage: "rectangle.portrait.and.arrow.right",
                        titulo: "Cerrar sesión",
                        resumen: "",
                        tint: NxColors.dangerText,
                        tituloColor: NxColors.dangerText,
                        trailingSymbol: nil
                    )
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityIdentifier("more-logout")
            }
            .nxCardSurface(elevation: 1)
        }
    }

    // MARK: Textos del hub

    /// Icono de LÍNEA (SISTEMA-APPS): el SF Symbol del módulo sin su variante rellena.
    private static func icono(_ modulo: CoreExtraModule) -> String {
        modulo.systemImage.replacingOccurrences(of: ".fill", with: "")
    }

    /// Una sola línea corta por módulo (≈ 32 letras como máximo a 13 pt), dicha según lo que esa
    /// persona hace en él: a dirección, Herramientas no le dice «Pide herramienta».
    private static func resumen(_ modulo: CoreExtraModule, rol: RolDelMenu) -> String {
        switch modulo {
        case .cotizaciones:
            return rol == .direccion ? "Propuestas y su aprobación" : "Propuestas y seguimiento"
        case .proyectos:
            return "Fechas, equipo y presupuesto"
        case .aprobaciones:
            return "Lo que espera tu aprobación"
        case .kpisEquipo:
            return "Cumplimiento y horas del equipo"
        case .almacen:
            switch rol {
            case .direccion: return "Existencias y movimientos"
            case .administra: return "Entradas, salidas y altas"
            case .personal: return "Qué hay en existencia"
            }
        case .herramientas:
            switch rol {
            case .direccion: return "Préstamos e inventario"
            case .administra: return "Préstamos, entregas y altas"
            case .personal: return "Tu kit y tus préstamos"
            }
        case .vehiculos:
            switch rol {
            case .direccion: return "Flotilla, costos y pendientes"
            case .administra: return "Salidas, regresos y altas"
            case .personal: return "Saca, regresa y carga gasolina"
            }
        case .gastos:
            return rol == .direccion ? "Por autorizar o pagar" : "Captura y autorización"
        case .pagosEmpleados:
            return "Pagos al personal"
        case .viaticos:
            return rol == .direccion ? "Autoriza y asigna viáticos" : "Pide y comprueba con tu ticket"
        case .control:
            return "Estado y avisos del sistema"
        }
    }
}

// MARK: - Modelo del hub

/// Temas del hub, en orden. Cada módulo de `CoreExtraModule` vive en uno solo.
private enum MoreHubTema: CaseIterable {
    case ventas, equipo, operacion, finanzas, plataforma

    var titulo: String {
        switch self {
        case .ventas: return "Clientes y proyectos"
        case .equipo: return "Equipo"
        case .operacion: return "Operación"
        case .finanzas: return "Finanzas"
        case .plataforma: return "Plataforma"
        }
    }

    /// Módulos del tema, en el orden en que se enseñan.
    var orden: [CoreExtraModule] {
        switch self {
        case .ventas: return [.cotizaciones, .proyectos]
        case .equipo: return [.aprobaciones, .kpisEquipo]
        case .operacion: return [.almacen, .herramientas, .vehiculos]
        case .finanzas: return [.gastos, .pagosEmpleados, .viaticos]
        case .plataforma: return [.control]
        }
    }
}

private struct MoreHubItem: Identifiable {
    enum Destino {
        case clientes
        case modulo(CoreExtraModule)
    }

    /// También es el `accessibilityIdentifier` del renglón (`more-clientes`, `more-<clave>`).
    let id: String
    let destino: Destino
    let icono: String
    let titulo: String
    let resumen: String
}

private struct MoreHubGrupo: Identifiable {
    let titulo: String
    let items: [MoreHubItem]

    var id: String { titulo }
}

// MARK: - Renglones

/// Renglón del hub: baldosa de 36 con el icono de línea, nombre 15 seminegrita y resumen 13 en UNA
/// línea cada uno, y flecha. 56 pt de alto como mínimo; toda la fila se toca.
private struct MoreHubFilaContenido: View {
    let systemImage: String
    let titulo: String
    let resumen: String
    var tint: Color = NxColors.brandText
    var tituloColor: Color = NxColors.fg
    var trailingSymbol: String? = "chevron.right"

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            NxIconBadge(systemName: systemImage, tint: tint, size: 36)
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(tituloColor)
                    .lineLimit(1)
                if !resumen.isEmpty {
                    Text(resumen)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let trailingSymbol {
                Image(systemName: trailingSymbol)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// Quién eres, arriba del todo: foto o iniciales en círculo de marca, nombre 17 seminegrita, tu
/// puesto en una línea y flecha. «Más» hace de menú de cuenta.
private struct CoreMoreHubProfileCard: View {
    let user: SessionUser

    private var puesto: String {
        MyProfileView.rolLegible(
            esSuperAdmin: user.isSuperAdmin,
            esCliente: user.isClient,
            esSucursal: user.isBranchUser,
            puestoPerfil: nil,
            rolSesion: user.role
        )
    }

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            NxAvatar(nombre: user.nombre, url: user.avatarUrl, size: 52, estilo: .marca)
            VStack(alignment: .leading, spacing: 2) {
                Text(user.nombre.isEmpty ? "Tu cuenta" : user.nombre)
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                Text(puesto)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Image(systemName: "chevron.right")
                .font(.system(size: 13, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .accessibilityHidden(true)
        }
        .padding(NxSpacing.m)
        .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
        .nxCardSurface(elevation: 1)
        .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityHint("Abre tu perfil")
    }
}
