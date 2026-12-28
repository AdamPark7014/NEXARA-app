import SwiftUI

/// «Equipo y su papel» y «Dinero del proyecto» del Resumen (maqueta de la ficha, tanda 2; web 4be40bc,
/// `apps/web/app/(panels)/erp/proyectos/_componentes/EquipoYDinero.tsx`).
enum ProyectoEquipoYDinero {
    struct Fila: Equatable, Identifiable {
        let id: String
        let persona: ProyectoRefPersona
        let hace: String
        let papel: String
        let responsable: Bool
    }

    /// El responsable arriba (si no está en el equipo igual sale, «Lleva el proyecto»); cada quien con lo que hace
    /// (notas, si no su puesto, si no «Falta decir qué hará») y su papel.
    static func equipo(miembros: [ProyectoMiembro], responsable: ProyectoRefPersona?) -> [Fila] {
        func esResp(_ m: ProyectoMiembro) -> Bool {
            m.role == "RESPONSABLE" || (responsable != nil && (m.userId ?? m.user?.id) == responsable?.id)
        }
        let ordenados = miembros.enumerated().sorted { a, b in
            let ra = esResp(a.element), rb = esResp(b.element)
            return ra != rb ? ra : a.offset < b.offset
        }.map(\.element)
        var filas: [Fila] = []
        if let r = responsable, r.id != 0, !miembros.contains(where: { ($0.userId ?? $0.user?.id) == r.id }) {
            filas.append(Fila(id: "resp", persona: r, hace: "Lleva el proyecto", papel: "Responsable", responsable: true))
        }
        for m in ordenados {
            guard let u = m.user else { continue }
            let hace = m.notas?.nilSiVacio ?? u.puesto?.nilSiVacio ?? "Falta decir qué hará"
            let resp = esResp(m)
            filas.append(Fila(id: String(m.id), persona: u, hace: hace,
                              papel: resp ? "Responsable" : ProyectoDetalleRules.etiquetaRol(m), responsable: resp))
        }
        return filas
    }

    struct Dinero: Equatable {
        let real: Double
        let cotizado: Double?
        let consumido: Int?
        let avance: Int?
        /// El gasto va más de 10 puntos arriba del avance: la barra en ámbar.
        var pasado: Bool {
            guard let consumido, let avance else { return false }
            return consumido > avance + 10
        }
        var nota: String {
            guard cotizado != nil, let consumido else { return "Sin cotización ligada: no hay contra qué comparar." }
            if let avance { return "Vas en \(consumido) % de lo cotizado con \(avance) % de avance." }
            return "Vas en \(consumido) % de lo cotizado."
        }
    }

    static func dinero(_ c: CostosDelProyectoResumen) -> Dinero {
        let real = c.directo?.real ?? 0
        let cotizado = (c.directo?.cotizado ?? 0) > 0 ? c.directo?.cotizado : nil
        let consumido = cotizado.map { Int((real / $0 * 100).rounded()) }
        return Dinero(real: real, cotizado: cotizado, consumido: consumido, avance: c.avance.map { Int($0.rounded()) })
    }
}

struct ProyectoEquipoCard: View {
    let filas: [ProyectoEquipoYDinero.Fila]
    let onAgregar: () -> Void

    var body: some View {
        NxAgrupada(titulo: "Equipo y su papel") {
            VStack(spacing: 0) {
                if filas.isEmpty {
                    Text("Todavía no hay nadie en el equipo.")
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(16)
                }
                ForEach(Array(filas.enumerated()), id: \.element.id) { i, f in
                    if i > 0 { NxAgrupadaDivisor() }
                    HStack(spacing: 12) {
                        NxAvatar(nombre: f.persona.nombre, url: f.persona.avatarUrl, size: 40, estilo: .persona).nxCaraAbre(f.persona.id)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(f.persona.nombre)
                                .font(NxV2Type.cuerpoFuerte)
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(1)
                            Text(f.hace)
                                .font(NxV2Type.nota)
                                .foregroundStyle(NxColors.fg2)
                                .lineLimit(2)
                        }
                        Spacer(minLength: 0)
                        Text(f.papel)
                            .font(NxV2Type.notaFuerte)
                            .foregroundStyle(f.responsable ? NxColors.infoText : NxColors.neutralText)
                            .padding(.horizontal, 10)
                            .padding(.vertical, 4)
                            .background(NxColors.seleccion, in: Capsule())
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .accessibilityElement(children: .combine)
                }
                NxAgrupadaDivisor()
                Button {
                    NxHaptics.tick()
                    onAgregar()
                } label: {
                    Label("Agregar persona", systemImage: "plus")
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("proyecto-equipo-agregar")
            }
        }
        .accessibilityIdentifier("proyecto-equipo-papel")
    }
}

struct ProyectoDineroCard: View {
    let dinero: ProyectoEquipoYDinero.Dinero

    var body: some View {
        NxAgrupada(titulo: "Dinero del proyecto") {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .firstTextBaseline) {
                    Text("Costo de obra")
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                    Spacer(minLength: 8)
                    Text(HorariosReglas.pesos(dinero.real))
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .monospacedDigit()
                    if let cotizado = dinero.cotizado {
                        Text("de \(HorariosReglas.pesos(cotizado))")
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.fg2)
                            .monospacedDigit()
                    }
                }
                if dinero.cotizado != nil {
                    GeometryReader { geo in
                        ZStack(alignment: .leading) {
                            Capsule().fill(NxColors.seleccion)
                            Capsule()
                                .fill(dinero.pasado ? NxColors.warningText : NxColors.fg)
                                .frame(width: geo.size.width * CGFloat(min(100, max(0, dinero.consumido ?? 0))) / 100)
                        }
                    }
                    .frame(height: 6)
                    .accessibilityHidden(true)
                }
                Text(dinero.nota)
                    .font(NxV2Type.nota)
                    .foregroundStyle(dinero.pasado ? NxColors.warningText : NxColors.fg2)
                Label {
                    Text("Venta y margen: en Costos, en la computadora. Son confidenciales.")
                } icon: {
                    Image(systemName: "lock")
                }
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
            }
            .padding(16)
        }
        .accessibilityIdentifier("proyecto-dinero")
    }
}
