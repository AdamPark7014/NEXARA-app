import SwiftUI

// MARK: - Pantalla de módulo compacta (Ola 1 del rediseño, 19-12-2026)
//
// Adam calificó la app en 2/10: «los módulos se ven excesivamente equis». La receta de una pantalla de módulo:
//  1. Título GRANDE nativo con la tinta del módulo (`nxBrandNavBar(…, modulo:)`), igual que las pestañas.
//  2. Cifras, filtros y búsqueda en un solo encabezado (`NxEncabezadoDeModulo`), el mismo que Android (24-12-2026): cifras
//     sin ceros, una fila de chips con la lupa al final, o el buscador completo si no hay chips.
//  3. Las pestañas de un módulo con varias vistas van fijas bajo la barra (`nxEncabezadoFijo`).
//  4. La primera fila de la lista a la vista en un iPhone chico.
// Aplicada a Viáticos, Gastos, Proyectos y Herramientas (Ola 1), a Cotizaciones, Vehículos, Nómina y Desempeño (Ola 2) y a
// Almacén y Aprobaciones (Ronda 3).

enum NxModuloCompacto {
    /// Claves (`CoreExtraModule.rawValue`) de los módulos cuya raíz ya sigue la receta y por eso abre con título grande.
    /// Los demás siguen con la barra compacta hasta que se conviertan (un título grande sobre una pantalla que apila su
    /// cabecera fuera del scroll no se encoge y se come ~50 pt para siempre).
    static let conTituloGrande: Set<String> = [
        CoreExtraModule.viaticos.rawValue,
        CoreExtraModule.gastos.rawValue,
        CoreExtraModule.proyectos.rawValue,
        CoreExtraModule.herramientas.rawValue,
        // Ola 2 (19-12-2026):
        CoreExtraModule.cotizaciones.rawValue,
        CoreExtraModule.vehiculos.rawValue,
        CoreExtraModule.pagosEmpleados.rawValue,
        CoreExtraModule.kpisEquipo.rawValue,
        // Ronda 3 (19-12-2026): sus pestañas ya van fijas (`nxEncabezadoFijo`) o no existen; el título deja de ser el compacto
        // con ícono que ningún otro módulo usaba.
        CoreExtraModule.almacen.rawValue,
        CoreExtraModule.aprobaciones.rawValue,
        CoreExtraModule.facturas.rawValue,
        CoreExtraModule.reuniones.rawValue,
    ]

    static func usaTituloGrande(_ clave: String) -> Bool { conTituloGrande.contains(clave) }
}

/// Una cifra de la franja de arriba («$297,134.00» y debajo «Por cerrar · MXN»). `valor` va ya escrito.
struct NxCifraCompacta: Identifiable {
    let id: String
    let valor: String
    let etiqueta: String
    /// Color del número cuando significa algo (ámbar = pide una acción).
    var color: Color? = nil
    /// Con acción la cifra filtra la lista.
    var onTap: (() -> Void)? = nil

    /// «$0.00», «0 h», «—» o vacío: una cifra en cero no informa y no se pinta (Android `nxCifraVacia`).
    static func vacia(_ valor: String) -> Bool { !valor.contains { $0.isNumber && $0 != "0" } }
}

/// La tira de cifras (maqueta v4): una tarjeta de una línea con el número y su etiqueta, separadas por un filo; hasta tres a lo
/// ancho y con más se desliza. Es la misma de Android (`NxCifrasCompactas`). Sin cifras que mostrar no dibuja nada.
struct NxCifrasCompactas: View {
    let cifras: [NxCifraCompacta]
    /// La que manda en lo que se ve abajo: lleva el fondo suave (como en Android).
    var seleccion: String?

    private var visibles: [NxCifraCompacta] { cifras.filter { !NxCifraCompacta.vacia($0.valor) } }

    var body: some View {
        if visibles.count > 3 {
            ScrollView(.horizontal, showsIndicators: false) { fila }
                .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                .nxVidrio()
        } else if visibles.count == 1, visibles[0].onTap == nil {
            // Una sola cifra va en un renglón, sin tarjeta: a todo lo ancho quedaba un recuadro casi vacío.
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                NxDinero.texto(
                    visibles[0].valor,
                    fuente: NxFont.texto(17, weight: .bold, relativeTo: .headline),
                    centavos: NxFont.texto(12, weight: .bold, relativeTo: .caption)
                )
                .foregroundStyle(visibles[0].color ?? NxColors.fg)
                Text(visibles[0].etiqueta)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
            }
            .padding(.horizontal, 4)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(visibles[0].etiqueta): \(visibles[0].valor)")
        } else if !visibles.isEmpty {
            fila
                .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                .nxVidrio()
        }
    }

    private var fila: some View {
        HStack(alignment: .top, spacing: 0) {
            ForEach(Array(visibles.enumerated()), id: \.element.id) { i, cifra in
                celda(cifra)
                    .frame(maxWidth: visibles.count > 3 ? nil : .infinity, alignment: .leading)
                    .background(cifra.id == seleccion ? NxColors.brandSoft : Color.clear)
                    .overlay(alignment: .leading) {
                        if i > 0 { Rectangle().fill(NxColors.borderSubtle).frame(width: 1) }
                    }
            }
        }
    }

    @ViewBuilder
    private func celda(_ cifra: NxCifraCompacta) -> some View {
        if let onTap = cifra.onTap {
            Button(action: onTap) { textos(cifra) }.buttonStyle(NxPressableStyle())
        } else {
            textos(cifra)
        }
    }

    private func textos(_ cifra: NxCifraCompacta) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            NxDinero.texto(
                cifra.valor,
                fuente: NxFont.texto(17, weight: .bold, relativeTo: .headline),
                centavos: NxFont.texto(12, weight: .bold, relativeTo: .caption)
            )
            .foregroundStyle(cifra.color ?? NxColors.fg)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            Text(cifra.etiqueta)
                .font(NxV2Type.nota)
                .foregroundStyle(cifra.id == seleccion ? NxColors.fg : NxColors.muted)
                .lineLimit(1)
                .minimumScaleFactor(0.85)
        }
        .fixedSize(horizontal: visibles.count > 3, vertical: false)
        .padding(.horizontal, 12)
        .padding(.vertical, 11)
        .frame(minWidth: visibles.count > 3 ? 104 : nil, maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(cifra.etiqueta): \(cifra.valor)")
        .accessibilityAddTraits(cifra.id == seleccion ? .isSelected : [])
    }
}

/// La lupa de una lista: abre el campo de búsqueda y, ya abierto, lo cierra con una X (Android `NxLupa`).
struct NxLupa: View {
    let abierta: Bool
    let onTap: () -> Void

    @Environment(\.nxAcentoModulo) private var acento

    var body: some View {
        Button {
            NxHaptics.tick()
            onTap()
        } label: {
            Image(systemName: abierta ? "xmark" : "magnifyingglass")
                .font(.system(size: 18, weight: .semibold))
                .foregroundStyle(abierta ? (acento ?? NxColors.brandText) : NxColors.fg2)
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(abierta ? "Cerrar la búsqueda" : "Buscar")
        .accessibilityIdentifier("nx-lupa")
    }
}

/// El título de una sección con su lupa a la derecha y, abierta, el campo debajo. `consulta: nil` = pocos renglones, sin lupa.
struct NxTituloConLupa: View {
    let titulo: String
    var subtitulo: String? = nil
    var consulta: Binding<String>? = nil
    var placeholder = "Buscar…"

    @State private var abierta = false

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let consulta {
                let buscando = abierta || !consulta.wrappedValue.isEmpty
                NxSectionHeader(title: titulo, subtitle: subtitulo) {
                    NxLupa(abierta: buscando) {
                        if buscando { consulta.wrappedValue = "" ; abierta = false } else { abierta = true }
                    }
                }
                if buscando { NxSearchField(text: consulta, placeholder: placeholder, tomaFoco: true) }
            } else {
                NxSectionHeader(title: titulo, subtitle: subtitulo)
            }
        }
    }
}

/// Lo de arriba de TODA lista de módulo, igual que en Android (`NxEncabezadoDeModulo`) y en este orden: cifras → una fila de
/// filtros con la lupa al final → el campo de búsqueda solo si se abrió (o ya hay texto). Vive dentro de la lista y se va con
/// ella al desplazar. `consulta: nil` = no hay búsqueda. Va dentro de un contenedor con el margen lateral de la pantalla.
struct NxEncabezadoDeModulo: View {
    var cifras: [NxCifraCompacta] = []
    var pastillas: [PastillaDeConsulta] = []
    var consulta: Binding<String>? = nil
    var placeholder = "Buscar…"
    /// Debajo de unas pestañas: el filtro es un solo botón («Abiertos ⌄»), para que nunca haya dos filas de chips.
    var comoMenu = false

    @State private var abierta = false

    private var buscando: Bool { consulta.map { abierta || !$0.wrappedValue.isEmpty } ?? false }

    var body: some View {
        VStack(alignment: .leading, spacing: pastillas.isEmpty ? 12 : 6) {
            NxCifrasCompactas(cifras: cifras)
            // Sin chips, el buscador va a la vista completo (maqueta v4): una lupa sola en su renglón no decía nada.
            if pastillas.isEmpty {
                if let consulta { NxSearchField(text: consulta, placeholder: placeholder) }
            } else {
                HStack(spacing: 0) {
                    if comoMenu {
                        NxFiltroEnMenu(pastillas: pastillas)
                        Spacer(minLength: 0)
                    } else if consulta == nil {
                        FilaDePastillasDeConsulta(pastillas: pastillas, alBorde: true)
                    } else {
                        // El chip que no cabe se desvanece junto a la lupa: cortado a cuchillo parecía un error.
                        FilaDePastillasDeConsulta(pastillas: pastillas)
                            .mask {
                                HStack(spacing: 0) {
                                    Color.black
                                    LinearGradient(colors: [.black, .clear], startPoint: .leading, endPoint: .trailing).frame(width: 28)
                                }
                            }
                    }
                    if let consulta {
                        NxLupa(abierta: buscando) {
                            if buscando { consulta.wrappedValue = "" ; abierta = false } else { abierta = true }
                        }
                    }
                }
            }
            if !pastillas.isEmpty, buscando, let consulta {
                NxSearchField(text: consulta, placeholder: placeholder, tomaFoco: true)
            }
        }
    }
}

/// El filtro de una lista que ya tiene pestañas arriba: un botón con lo elegido y su cuenta; al tocarlo, las opciones.
struct NxFiltroEnMenu: View {
    let pastillas: [PastillaDeConsulta]

    private func texto(_ p: PastillaDeConsulta) -> String {
        p.conteo.map { "\(p.etiqueta) \($0)" } ?? p.etiqueta
    }

    var body: some View {
        if let elegida = pastillas.first(where: { $0.seleccionada }) ?? pastillas.first {
            Menu {
                ForEach(pastillas) { p in
                    Button(action: p.onClick) {
                        if p.seleccionada {
                            Label(texto(p), systemImage: "checkmark")
                        } else {
                            Text(texto(p))
                        }
                    }
                }
            } label: {
                HStack(spacing: 4) {
                    Text(texto(elegida))
                        .font(NxFont.texto(15, weight: .semibold, relativeTo: .subheadline))
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    Image(systemName: "chevron.down")
                        .font(.system(.caption2, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                }
                .padding(.horizontal, 4)
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
            }
            .accessibilityLabel("Filtro: \(texto(elegida))")
        }
    }
}

extension View {
    /// Fija `encabezado` (pestañas, fila de filtros) justo bajo la barra de navegación. A diferencia de apilarlo en un
    /// `VStack` sobre el `ScrollView`, deja al scroll tocando la barra y el título grande se encoge con él.
    func nxEncabezadoFijo<Encabezado: View>(@ViewBuilder _ encabezado: () -> Encabezado) -> some View {
        let fijo = encabezado()
        return safeAreaInset(edge: .top, spacing: 0) {
            fijo
                .frame(maxWidth: .infinity)
                .background(NxFondoDeCabecera())
        }
    }
}

extension View {
    /// En las pantallas sin barra superior (Inicio): lo que se desplaza se esconde al llegar a la hora, en vez de encimarse.
    func nxTapaLaHora() -> some View {
        overlay(alignment: .top) {
            NxFondoDeCabecera().frame(height: 0)
        }
    }
}

/// Fondo de lo que va fijo arriba: tapa la lista que pasa por debajo y pinta el mismo trozo de luz que tiene la pantalla en ese
/// lugar, así la cabecera y el contenido se ven de una pieza (con el color liso quedaba una raya).
struct NxFondoDeCabecera: View {
    @Environment(\.nxMarcoDelFondo) private var fondo

    var body: some View {
        GeometryReader { geo in
            let marco = geo.frame(in: .global)
            NxFondoProfundo()
                .frame(width: marco.width, height: fondo?.alto ?? UIScreen.main.bounds.height)
                .offset(y: (fondo?.arriba ?? 0) - marco.minY)
                .frame(width: marco.width, height: marco.height, alignment: .top)
                .clipped()
        }
        .ignoresSafeArea(.container, edges: .top)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}
