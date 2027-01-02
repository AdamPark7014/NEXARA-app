import SwiftUI

// MARK: - Perfil premium: «Mis números» del mes (20-12-2026)
//
// Horas trabajadas contra la jornada del mes, puntualidad y actividades, en tres anillos de 64 pt sobre vidrio, con el selector
// de mes (‹ diciembre ›). Salen de `GET me/resumen-mes` (el mismo cálculo de Desempeño: la app no recalcula nada). Las reglas
// (qué se enseña, qué meses se pueden pedir, los textos) viven en `PerfilPremiumRules` y se prueban sin pantalla.
//
//  · `seMide: false` (dirección, RH externa…) o un 403 («Sin empresa activa»): la tarjeta NO se pinta, ni siquiera el título.
//  · Mes futuro: el botón › está apagado (el API contestaría 400 «Ese mes todavía no llega.»).
//  · Un mes anterior sin cifras no esconde la tarjeta (se perdería el selector): dice «Todavía no hay cifras de este mes.».
//  · Cargando = esqueleto con la forma real; error = una frase y «Reintentar»; sin señal lo dice aparte.

struct PerfilPremiumNumeros: View {
    /// Súmale uno para que la tarjeta vuelva a pedir sus datos (jalar para actualizar).
    var recarga: Int = 0
    /// El perfil ya avisó que no cargó: si esta tarjeta tampoco llegó, no repite el aviso (el del perfil la vuelve a pedir).
    var callarError = false

    private enum Estado: Equatable {
        case cargando
        case listo(MiResumenMes)
        case sinCifras
        case oculto
        case error(String)
    }

    private struct IdCarga: Equatable {
        let mes: String
        let recarga: Int
    }

    @State private var mes: String = PerfilPremiumRules.mesDe(NxClock.now, calendario: NxFormat.calendar)
    @State private var estado: Estado = .cargando
    @Environment(\.dynamicTypeSize) private var tamanoDeLetra

    private var mesActual: String { PerfilPremiumRules.mesDe(NxClock.now, calendario: NxFormat.calendar) }

    private var callada: Bool {
        if case .error = estado { return callarError }
        return false
    }

    var body: some View {
        // Contenedor que siempre existe (no `Group`): así el `.task(id:)` sigue vivo aunque la tarjeta esté oculta y la
        // recarga por cambio de mes o por «recarga» no se pierda.
        VStack(spacing: 0) {
            if estado != .oculto, !callada {
                VStack(alignment: .leading, spacing: 8) {
                    encabezado
                    tarjeta
                }
            }
        }
        .task(id: IdCarga(mes: mes, recarga: recarga)) { await cargar() }
    }

    // MARK: Encabezado con el selector de mes

    @ViewBuilder
    private var encabezado: some View {
        if tamanoDeLetra.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 4) {
                titulo
                selectorDeMes
            }
        } else {
            HStack(alignment: .center, spacing: NxSpacing.s) {
                titulo
                Spacer(minLength: 0)
                selectorDeMes
            }
        }
    }

    private var titulo: some View {
        Text("Mis números")
            .font(NxFont.titulo(19, relativeTo: .title3))
            .foregroundStyle(NxColors.fg)
            .accessibilityAddTraits(.isHeader)
    }

    private var selectorDeMes: some View {
        let anterior = PerfilPremiumRules.mesAnterior(mes)
        let siguiente = PerfilPremiumRules.mesSiguiente(mes, mesActual: mesActual)
        return HStack(spacing: 0) {
            botonDeMes(simbolo: "chevron.left", destino: anterior, etiqueta: "Mes anterior", id: "perfil-mes-anterior")
            Text(PerfilPremiumRules.etiquetaMes(mes, mesActual: mesActual))
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(NxColors.fg2)
                .monospacedDigit()
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .padding(.horizontal, 4)
                .accessibilityLabel("Mes: \(PerfilPremiumRules.etiquetaMes(mes, mesActual: mesActual))")
                .accessibilityIdentifier("perfil-mes-actual")
            botonDeMes(simbolo: "chevron.right", destino: siguiente, etiqueta: "Mes siguiente", id: "perfil-mes-siguiente")
        }
    }

    private func botonDeMes(simbolo: String, destino: String?, etiqueta: String, id: String) -> some View {
        Button {
            guard let destino else { return }
            NxHaptics.tick()
            estado = .cargando
            mes = destino
        } label: {
            Image(systemName: simbolo)
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(destino == nil ? NxColors.muted.opacity(0.5) : NxColors.brandText)
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(destino == nil)
        .accessibilityLabel(etiqueta)
        .accessibilityIdentifier(id)
    }

    // MARK: Tarjeta

    @ViewBuilder
    private var tarjeta: some View {
        switch estado {
        case .cargando:
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                HStack(spacing: NxSpacing.m) {
                    ForEach(0..<3, id: \.self) { _ in
                        // La forma de lo que llega: tres cifras planas, no los anillos de antes.
                        VStack(alignment: .leading, spacing: 6) {
                            NxSkeletonBlock(height: 26).frame(width: 56)
                            NxSkeletonBlock(height: 12)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            .padding(NxSpacing.m)
            .frame(maxWidth: .infinity)
            .nxVidrio()
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Cargando tus números del mes")
        case .listo(let resumen):
            listo(resumen)
        case .sinCifras:
            Text("Todavía no hay cifras de este mes.")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                .padding(NxSpacing.m)
                .frame(maxWidth: .infinity, alignment: .leading)
                .nxVidrio()
        case .error(let mensaje):
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                Text(mensaje)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                // Un toque vuelve a leer todo lo que falló en la pantalla, y al volver la señal se lee solo.
                NxSecondaryButton("Reintentar", systemImage: "arrow.clockwise", action: NxReintento.pedir)
            }
            .padding(NxSpacing.m)
            .frame(maxWidth: .infinity, alignment: .leading)
            .nxVidrio()
            .nxReintentaSolo({ Task { await cargar() } })
        case .oculto:
            EmptyView()
        }
    }

    private func listo(_ resumen: MiResumenMes) -> some View {
        let numeros = PerfilPremiumRules.numeros(resumen)
        let detalle = PerfilPremiumRules.detalleActividades(resumen)
        let nombreDelMes = PerfilPremiumRules.etiquetaMes(mes, mesActual: mesActual)
        var lectura = "Tus números de \(nombreDelMes). " + PerfilPremiumRules.descripcionNumeros(numeros)
        if let detalle { lectura += ". " + detalle }
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            if tamanoDeLetra.isAccessibilitySize {
                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    ForEach(numeros) { numero in
                        HStack(alignment: .center, spacing: NxSpacing.m) {
                            PerfilMiniAnillo(numero: numero)
                            textos(numero, centrado: false)
                        }
                    }
                }
            } else {
                // Maqueta v4 (21-12): tres cifras planas, grandes y separadas por una línea fina; sin anillos.
                HStack(alignment: .top, spacing: 0) {
                    ForEach(Array(numeros.enumerated()), id: \.element.id) { i, numero in
                        if i > 0 {
                            Rectangle().fill(NxColors.borderSubtle).frame(width: 1).padding(.vertical, 2)
                        }
                        cifraPlana(numero)
                            .padding(.horizontal, i == 0 ? 0 : 12)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
            if let detalle {
                Text(detalle)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(NxSpacing.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(lectura)
        .accessibilityIdentifier("perfil-mis-numeros")
    }

    private func cifraPlana(_ numero: PerfilPremiumRules.NumeroMes) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(numero.clave == "horas" ? "\(numero.valor) h" : numero.valor)
                .font(NxFont.titulo(26, relativeTo: .title2))
                .monospacedDigit()
                .foregroundStyle(numero.clave == "puntualidad" && numero.fraccion >= 0.8 ? NxColors.brandText : NxColors.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
            Text(numero.titulo.lowercased())
                .font(NxV2Type.notaFuerte)
                .foregroundStyle(NxColors.fg2)
                .lineLimit(1)
            if !numero.pie.isEmpty {
                Text(numero.pie)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func textos(_ numero: PerfilPremiumRules.NumeroMes, centrado: Bool) -> some View {
        VStack(alignment: centrado ? .center : .leading, spacing: 2) {
            Text(numero.titulo)
                .font(NxV2Type.notaFuerte)
                .foregroundStyle(NxColors.fg)
            if !numero.pie.isEmpty {
                Text(numero.pie)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .multilineTextAlignment(centrado ? .center : .leading)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    // MARK: Carga

    @MainActor
    private func cargar() async {
        let pedido = mes
        // Lo que no se pudo leer vuelve a su esqueleto mientras se pide otra vez; con cifras en pantalla, se conservan.
        if case .error = estado { estado = .cargando }
        do {
            let resumen = try await MiPerfilRepository.shared.resumenMes(pedido)
            if Task.isCancelled || pedido != mes { return }
            if PerfilPremiumRules.seMide(resumen) {
                estado = .listo(resumen)
            } else {
                // Sin cifras del mes en curso = la cuenta no se mide: no hay tarjeta. De un mes anterior: se dice, y el selector queda.
                estado = (pedido == mesActual) ? .oculto : .sinCifras
            }
        } catch {
            if Task.isCancelled || pedido != mes { return }
            if PerfilPremiumRules.esSinPermiso(error) {
                estado = .oculto
            } else {
                estado = .error(PerfilPremiumRules.errorDeLectura(error, quePedia: "tus números"))
            }
        }
    }
}

// MARK: Mini anillo

/// Un anillo de 64 pt con la cifra en el centro. El trazo crece al aparecer (no con «Reducir movimiento»).
struct PerfilMiniAnillo: View {
    let numero: PerfilPremiumRules.NumeroMes

    @State private var mostrado = false
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento

    private var colores: [Color] {
        switch numero.clave {
        case "puntualidad":
            return [NxColors.rgb(NxAnilloMedidas.cieloClaro), NxColors.rgb(NxAnilloMedidas.cielo)]
        case "actividades":
            return [NxColors.success, NxColors.success]
        default:
            return [NxSpectrum.teal, NxColors.brand]
        }
    }

    var body: some View {
        let grosor: CGFloat = 6
        let llegada = CGFloat(min(max(numero.fraccion, 0), 1))
        ZStack {
            Circle().stroke(NxColors.borderStrong.opacity(0.30), lineWidth: grosor)
            Circle()
                .trim(from: 0, to: (mostrado || reducirMovimiento) ? llegada : 0)
                .stroke(
                    AngularGradient(colors: colores, center: .center),
                    style: StrokeStyle(lineWidth: grosor, lineCap: .round)
                )
                .rotationEffect(.degrees(-90))
            Text(numero.valor)
                .font(NxV2Type.cuerpoFuerte)
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .padding(.horizontal, 8)
        }
        .padding(grosor / 2)
        .frame(width: 64, height: 64)
        .onAppear {
            guard !reducirMovimiento else { return }
            withAnimation(.easeOut(duration: 0.8)) { mostrado = true }
        }
        .accessibilityHidden(true)
    }
}
