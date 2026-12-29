import SwiftUI

/// Inicio de dirección general (canvas «App · Inicio CEO», 29-10). Espejo de
/// `InicioCeoSection.kt` de Android: la banda oscura con el equipo de hoy, «Esperan tu aprobación», el
/// desempeño de 7 días y «Por atender». Lo que no llegue no se pinta. Superficies PLANAS (SISTEMA-APPS: ningún
/// degradado ni sombra): la banda es la tarjeta oscura del token (`nxDarkCard`) y el resto, tarjetas de radio 16.
/// Una sola acción por pantalla: toda la banda abre la pizarra; ningún botón lleno.
struct InicioCeoContenido: View {
    let ceo: CeoInicio
    let onPizarra: () -> Void
    /// Clave del renglón de «Requiere tu atención» (`InicioCeoRules.clave*`).
    let onPendiente: (String) -> Void
    let onDesempeno: () -> Void
    let onPersona: (Int) -> Void

    var body: some View {
        // El reloj de la app (en el demo, las 09:41 fijas), no el del teléfono.
        let ahora = NxClock.now
        let equipo = ceo.equipo ?? []
        let pendientes = InicioCeoRules.pendientes(
            revisiones: ceo.revisiones,
            aprobaciones: ceo.aprobaciones,
            pagos: ceo.pagos,
            ahora: ahora
        )
        let atender = InicioCeoRules.paraAtender(equipo, ahora: ahora)
        VStack(alignment: .leading, spacing: 12) {
            if let hoy = InicioCeoRules.equipoHoy(equipo) {
                InicioCeoBanda(equipo: hoy, onPizarra: onPizarra)
            }
            if !pendientes.isEmpty {
                InicioCeoTitulo(texto: "Esperan tu aprobación")
                InicioCeoPendientesCard(pendientes: pendientes, onTap: onPendiente)
            }
            if let desempeno = InicioCeoRules.desempeno(ceo.kpis) {
                InicioCeoDesempenoCard(desempeno: desempeno, onTap: onDesempeno)
            }
            if !atender.isEmpty {
                InicioCeoTitulo(texto: "Por atender")
                InicioCeoAtenderCard(renglones: atender, onPersona: onPersona)
            }
        }
    }
}

// MARK: - Piezas

/// Título de sección del tablero: el encabezado único del sistema (17 seminegrita).
private struct InicioCeoTitulo: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.titleMedium)
            .foregroundStyle(NxColors.fg)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.top, 6)
            .accessibilityAddTraits(.isHeader)
    }
}

/// La banda oscura (Android `EquipoHoyBanda`): «EN JORNADA» y «Ver equipo ›», cuántos registraron entrada en
/// grande y tres cifras (Trabajando · Sin actividad · Atrasadas) que suman el equipo. Toda la banda abre la
/// pizarra. Superficie plana del token oscuro: sin resplandor ni sombra.
private struct InicioCeoBanda: View {
    let equipo: InicioCeoRules.EquipoHoy
    let onPizarra: () -> Void

    /// Texto secundario sobre la banda (#C9CED8).
    private static let tenue = NxTokens.Dark.fg2

    var body: some View {
        Button(action: onPizarra) {
            VStack(alignment: .leading, spacing: 14) {
                HStack(alignment: .center, spacing: 8) {
                    Text("EN JORNADA")
                        .font(NxFont.fijo(size: 12, weight: .semibold))
                        .tracking(0.5)
                        .foregroundStyle(Self.tenue)
                        .lineLimit(1)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Text("Ver equipo ›")
                        .font(NxFont.fijo(size: 13, weight: .semibold))
                        .foregroundStyle(Color.white)
                        .lineLimit(1)
                }
                HStack(alignment: .lastTextBaseline, spacing: 8) {
                    Text("\(equipo.enJornada)")
                        .font(NxFont.display(size: 44))
                        .monospacedDigit()
                        .foregroundStyle(Color.white)
                        .lineLimit(1)
                    Text("de \(equipo.total) registraron entrada")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(Self.tenue)
                        .lineLimit(2)
                        .minimumScaleFactor(0.85)
                }
                .accessibilityElement(children: .combine)
                HStack(alignment: .top, spacing: 8) {
                    InicioCeoCifra(n: equipo.trabajando, etiqueta: "Trabajando")
                    InicioCeoCifra(n: equipo.sinActividad, etiqueta: "Sin actividad")
                    InicioCeoCifra(
                        n: equipo.atrasadas,
                        etiqueta: "Atrasadas",
                        color: equipo.atrasadas > 0 ? NxTokens.Dark.warningText : Color.white
                    )
                }
            }
            .nxDarkCard(padding: NxSpacing.l)
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityHint("Abre el equipo del día")
    }
}

/// Una cifra de la banda (Android `Cifra`): número en seminegrita 22 y su etiqueta, sobre
/// una baldosa blanca al 8 %.
private struct InicioCeoCifra: View {
    let n: Int
    let etiqueta: String
    var color: Color = .white

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text("\(n)")
                .font(NxFont.display(size: 22))
                .monospacedDigit()
                .foregroundStyle(color)
                .lineLimit(1)
            Text(etiqueta)
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(NxTokens.Dark.fg2)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(etiqueta): \(n)")
    }
}

/// «Esperan tu aprobación»: un renglón por pendiente, con su número a la derecha.
private struct InicioCeoPendientesCard: View {
    let pendientes: [InicioCeoRules.Pendiente]
    let onTap: (String) -> Void

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(pendientes.enumerated()), id: \.element.id) { index, p in
                if index > 0 { NxRowDivider() }
                Button { onTap(p.clave) } label: {
                    HStack(alignment: .center, spacing: 12) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(p.titulo)
                                .font(NxFont.fijo(size: 15, weight: .semibold))
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(1)
                            Text(p.detalle)
                                .font(NxFont.fijo(size: 13))
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(1)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .multilineTextAlignment(.leading)
                        Text("\(p.cuenta)")
                            .font(NxType.titleMedium)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 13)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
            }
        }
        .nxCardSurface()
    }
}

/// «Desempeño · 7 días»: el anillo del índice v2 y sus pilares en dos renglones; abre los
/// KPI del equipo.
private struct InicioCeoDesempenoCard: View {
    let desempeno: InicioCeoRules.Desempeno
    let onTap: () -> Void

    var body: some View {
        Button(action: onTap) {
            HStack(alignment: .center, spacing: 16) {
                InicioCeoAnillo(
                    pct: desempeno.indicePct,
                    descripcion: InicioCeoRules.descripcionAnillo(desempeno),
                    color: desempeno.tono.color
                )
                VStack(alignment: .leading, spacing: 4) {
                    Text("Desempeño · 7 días")
                        .font(NxFont.fijo(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                    ForEach(desempeno.renglones, id: \.self) { renglon in
                        Text(renglon)
                            .font(NxFont.fijo(size: 13))
                            .foregroundStyle(NxColors.fg2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .multilineTextAlignment(.leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg4)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxCardSurface()
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
    }
}

/// Anillo de 76 con trazo de 8 (Android `Anillo`; plano, sin degradado): pista #EEF0F4 y el avance desde las 12 en
/// el color del semáforo del índice (`semaforoIndice` del API; sin él, el corte 90/75); el
/// índice al centro (0–100, sin «%», como la web), o «—» sin nada que medir.
private struct InicioCeoAnillo: View {
    let pct: Int?
    let descripcion: String
    let color: Color

    var body: some View {
        ZStack {
            Circle()
                .stroke(NxColors.borderSubtle, lineWidth: 8)
                .padding(4)
            if let pct, pct > 0 {
                Circle()
                    .trim(from: 0, to: CGFloat(min(pct, 100)) / 100)
                    .stroke(color, style: StrokeStyle(lineWidth: 8, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                    .padding(4)
            }
            Text(pct.map { "\($0)" } ?? "—")
                .font(NxType.titleMedium)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
        }
        .frame(width: 76, height: 76)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(descripcion)
    }
}

/// «Por atender»: hasta cuatro personas con el punto de su grupo; cada una abre su ficha.
private struct InicioCeoAtenderCard: View {
    let renglones: [InicioCeoRules.Atender]
    let onPersona: (Int) -> Void

    private func color(_ grupo: String) -> Color {
        switch grupo {
        case "atrasados": return NxColors.rojo
        case "sin-nada": return NxColors.naranja
        default: return NxColors.fg4
        }
    }

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(renglones.enumerated()), id: \.element.id) { index, r in
                if index > 0 { NxRowDivider() }
                Button { onPersona(r.personaId) } label: {
                    HStack(alignment: .center, spacing: 12) {
                        Circle()
                            .fill(color(r.grupo))
                            .frame(width: 8, height: 8)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text(r.titulo)
                                .font(NxFont.fijo(size: 15, weight: .semibold))
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(1)
                            if let detalle = r.detalle {
                                Text(detalle)
                                    .font(NxFont.fijo(size: 13))
                                    .foregroundStyle(NxColors.muted)
                                    .lineLimit(1)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .multilineTextAlignment(.leading)
                    }
                    .padding(.horizontal, 16)
                    .padding(.vertical, 12)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
            }
        }
        .nxCardSurface()
    }
}
