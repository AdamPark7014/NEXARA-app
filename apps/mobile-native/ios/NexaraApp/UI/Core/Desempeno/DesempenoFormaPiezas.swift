import SwiftUI

/// La semana día por día (o el mes por semanas): un bloque por actividad, con su color (Android `DiaPorDia`).
struct DesempenoDiaPorDia: View {
    let titulo: String
    let columnas: [DesempenoForma.Columna]

    /// Bloques que caben por columna; lo demás se dice con número.
    private static let tope = 6

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(titulo).font(NxV2Type.cuerpoFuerte).foregroundStyle(NxColors.fg)
            HStack(alignment: .bottom, spacing: 8) {
                ForEach(columnas) { columna($0) }
            }
            HStack(spacing: 14) {
                if columnas.contains(where: { $0.cumplidas > 0 }) || !columnas.contains(where: { $0.total > 0 }) {
                    leyenda("En tiempo y forma", NxColors.success)
                }
                if columnas.contains(where: { $0.porRevisar > 0 }) { leyenda("Por revisar", NxColors.info) }
                if columnas.contains(where: { $0.observadas > 0 }) { leyenda("Con falta", NxColors.warning) }
                if columnas.contains(where: { $0.noCumplidas > 0 }) { leyenda("No cumplida", NxColors.danger) }
            }
            .accessibilityHidden(true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard()
    }

    private func columna(_ c: DesempenoForma.Columna) -> some View {
        let todos: [Color] = Array(repeating: NxColors.danger, count: c.noCumplidas)
            + Array(repeating: NxColors.warning, count: c.observadas)
            + Array(repeating: NxColors.info, count: c.porRevisar)
            + Array(repeating: NxColors.success, count: c.cumplidas)
        let visibles = todos.count > Self.tope ? Array(todos.prefix(Self.tope - 1)) : todos
        let bloques = visibles.isEmpty ? [NxColors.sunken] : visibles
        return VStack(spacing: 3) {
            if todos.count > visibles.count {
                Text("+\(todos.count - visibles.count)").font(NxV2Type.nota).foregroundStyle(NxColors.fg2)
            }
            ForEach(Array(bloques.enumerated()), id: \.offset) { _, color in
                RoundedRectangle(cornerRadius: 3).fill(color).frame(height: 10)
            }
            Text(c.corta).font(NxV2Type.nota).foregroundStyle(NxColors.fg2)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(c.lectura)
    }

    private func leyenda(_ texto: String, _ color: Color) -> some View {
        HStack(spacing: 5) {
            RoundedRectangle(cornerRadius: 2).fill(color).frame(width: 8, height: 8)
            Text(texto).font(NxV2Type.nota).foregroundStyle(NxColors.fg2)
        }
    }
}

/// Qué bajó el periodo; al tocar un motivo salen sus actividades, y cada una se abre.
struct DesempenoQueBajo: View {
    let titulo: String
    let motivos: [DesempenoForma.Motivo]
    let herramientas: [HerramientaTarde]

    @State private var abierto: String?

    private static let claveHerramientas = "herramientas"

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(titulo).font(NxV2Type.secundarioFuerte).foregroundStyle(NxColors.fg2)
            VStack(spacing: 0) {
                ForEach(motivos) { m in
                    if m.clave != motivos.first?.clave { NxAgrupadaDivisor() }
                    renglon(m.clave, m.actividades.count, m.titulo, m.detalle)
                    if abierto == m.clave {
                        ForEach(m.actividades) { a in
                            NavigationLink {
                                ActivityCoreDetailView(activityId: a.id, initialTab: nil)
                                    .nxBrandNavBar(title: "Actividad")
                            } label: {
                                linea(a.titulo, DesempenoForma.linea(m, a), abre: true)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                if !herramientas.isEmpty {
                    if !motivos.isEmpty { NxAgrupadaDivisor() }
                    renglon(Self.claveHerramientas, herramientas.count,
                            herramientas.count == 1 ? "Herramienta devuelta tarde" : "Herramientas devueltas tarde", "No mueve su lugar")
                    if abierto == Self.claveHerramientas {
                        ForEach(herramientas) { linea($0.nombre, DesempenoForma.linea($0), abre: false) }
                    }
                }
            }
            .nxCard(padding: 0)
        }
    }

    private func renglon(_ clave: String, _ cuantas: Int, _ titulo: String, _ detalle: String) -> some View {
        Button {
            withAnimation(.easeOut(duration: 0.2)) { abierto = abierto == clave ? nil : clave }
        } label: {
            HStack(spacing: 12) {
                Text("\(cuantas)").font(NxV2Type.cifra).monospacedDigit().foregroundStyle(NxColors.fg)
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg)
                    Text(detalle).font(NxV2Type.nota).foregroundStyle(NxColors.fg2)
                }
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
                Image(systemName: abierto == clave ? "chevron.up" : "chevron.down")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.fg2)
                    .accessibilityHidden(true)
            }
            .padding(14)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint(abierto == clave ? "Ocultar actividades" : "Ver actividades")
    }

    private func linea(_ titulo: String, _ detalle: String, abre: Bool) -> some View {
        HStack(spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo).font(NxV2Type.secundario).foregroundStyle(NxColors.fg)
                Text(detalle).font(NxV2Type.nota).foregroundStyle(NxColors.fg2)
            }
            .multilineTextAlignment(.leading)
            .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
            if abre {
                Image(systemName: "chevron.right")
                    .font(.system(size: 12, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
        }
        .padding(.leading, 38)
        .padding(.trailing, 14)
        .padding(.vertical, 8)
        .frame(minHeight: NxMetrics.minTap)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}
