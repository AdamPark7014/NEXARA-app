import SwiftUI
import PDFKit

// MARK: - Tiempo

/// Tarjeta «Tiempo» del detalle (web `TiempoActividad.tsx`, 28-10; Android `ActividadTiempoCard`):
/// lo trabajado contra lo planeado y el tope, con un anillo que da la vuelta en el plan. Tarjeta
/// CLARA (capataz 13-12: la oscura era la única de la pantalla y pesaba más que la tarea). «En curso» si el reloj de cualquiera del
/// equipo está corriendo. Sin plan y sin nada trabajado no se pinta.
/// «¿Te tomó…?» (Velocidad Core, Ola 4; web `TiempoDicho.tsx`): quien la ejecutó confirma el reloj o dice
/// otro tiempo, una vez y si quiere. No toca reloj, KPI ni nómina: enseña a los tiempos que se sugieren.
private struct TiempoDichoFila: View {
    let activityId: Int
    let relojMin: Int
    let dichoInicial: Int?
    let preguntar: Bool
    let soyQuienEjecuta: Bool

    @State private var dicho: Int?
    @State private var otro = false
    @State private var horas = ""
    @State private var minutos = ""
    @State private var guardando = false
    @State private var error: String?

    private static let pie = NxColors.muted
    private var escrito: Int { (Int(horas) ?? 0) * 60 + (Int(minutos) ?? 0) }

    var body: some View {
        if let valor = dicho ?? dichoInicial {
            Text("\(soyQuienEjecuta ? "Dijiste" : "Quien la ejecutó dijo") que tomó \(ActividadTiempoRules.formatoMinutos(valor) ?? "")")
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(Self.pie)
        } else if preguntar && soyQuienEjecuta {
            VStack(alignment: .leading, spacing: 8) {
                Divider()
                Text("¿Te tomó \(ActividadTiempoRules.formatoMinutos(relojMin) ?? "")?")
                    .font(NxFont.fijo(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                Text("Así mejoran los tiempos que se sugieren.")
                    .font(NxFont.fijo(size: 12))
                    .foregroundStyle(Self.pie)
                HStack(spacing: 8) {
                    if otro {
                        campo($horas, unidad: "h", etiqueta: "Horas", largo: 3)
                        campo($minutos, unidad: "min", etiqueta: "Minutos", largo: 2)
                        boton("Guardar", principal: true, activo: !guardando && escrito >= 1) { guardar(escrito) }
                    } else {
                        boton("Sí", principal: true, activo: !guardando) { guardar(relojMin) }
                        boton("Fue otro tiempo", principal: false, activo: !guardando) { otro = true }
                    }
                }
                if let error {
                    Text(error).nxSeVe(error)
                        .font(NxFont.fijo(size: 12))
                        .foregroundStyle(NxColors.dangerText)
                }
            }
        }
    }

    private func guardar(_ valor: Int) {
        guardando = true
        error = nil
        Task {
            do {
                try await CoreRepository.shared.decirTiempo(activityId: activityId, minutos: valor)
                dicho = valor
            } catch {
                self.error = "No se pudo guardar. Intenta de nuevo."
            }
            guardando = false
        }
    }

    private func boton(_ texto: String, principal: Bool, activo: Bool, accion: @escaping () -> Void) -> some View {
        Button(action: accion) {
            Text(texto)
                .font(NxFont.fijo(size: 13, weight: .semibold))
                .foregroundStyle(principal ? Color.white : NxColors.brandText)
                .padding(.horizontal, 14)
                .frame(minHeight: NxMetrics.minTap)
                .background(
                    RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                        .fill(principal ? NxColors.brandDeep.opacity(activo ? 1 : 0.45) : Color.clear)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                        .stroke(principal ? Color.clear : NxColors.borderStrong, lineWidth: 1)
                )
                .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        }
        .buttonStyle(.plain)
        .disabled(!activo)
    }

    private func campo(_ valor: Binding<String>, unidad: String, etiqueta: String, largo: Int) -> some View {
        HStack(spacing: 4) {
            TextField("", text: Binding(
                get: { valor.wrappedValue },
                set: { valor.wrappedValue = String($0.filter(\.isNumber).prefix(largo)) }
            ))
            .keyboardType(.numberPad)
            .multilineTextAlignment(.center)
            .font(NxFont.fijo(size: 15))
            .foregroundStyle(NxColors.fg)
            .frame(width: 48, height: NxMetrics.minTap)
            .background(RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous).fill(NxColors.surface))
            .overlay(RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous).stroke(NxColors.borderStrong, lineWidth: 1))
            .accessibilityLabel(etiqueta)
            Text(unidad)
                .font(NxFont.fijo(size: 13))
                .foregroundStyle(NxColors.fg)
        }
    }
}

struct ActivityTiempoCard: View {
    let medidor: ActividadTiempoRules.Medidor
    let enCurso: Bool
    let tiempoMaximoMin: Double?
    let minutosEstandar: Double?
    /// «¿Te tomó…?»: sin actividad no se pinta.
    var activityId: Int?
    var dichoMin: Int?
    var preguntar = false
    var soyQuienEjecuta = false
    /// Pasos de evidencia hechos de los que lleva (el trazo interior del anillo) y su texto «2/4» para el centro.
    var avanceEvidencia: Double?
    var pasosTexto: String?

    private static let tenue = NxColors.muted
    private static let pie = NxColors.muted

    var body: some View {
        if ActividadTiempoRules.visible(medidor) {
            tarjeta
        }
    }

    /// Píldora de estado: verde en tiempo, ámbar cerca del tope, rojo excedida.
    private var tono: (pildora: Color, texto: Color) {
        switch medidor.estado {
        case .enTiempo: return (NxColors.brandText.opacity(0.22), NxColors.brandText)
        case .cerca: return (NxColors.warningText.opacity(0.2), NxColors.warningText)
        case .excedida: return (NxColors.dangerText.opacity(0.2), NxColors.dangerText)
        case .sinPlan: return (NxColors.surface, NxColors.muted)
        }
    }

    private var tarjeta: some View {
        let colores = tono
        return VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .center, spacing: 16) {
                if medidor.plan != nil {
                    // Por fuera el tiempo contra el plan; por dentro, la evidencia (si la actividad la lleva).
                    NxAnilloBrillo(
                        avanceTiempo: medidor.avance ?? 0,
                        avanceEvidencia: avanceEvidencia,
                        excedida: medidor.estado == .excedida,
                        tamano: 72
                    ) {
                        if let pasosTexto {
                            Text(pasosTexto)
                                .font(NxFont.display(size: 15))
                                .monospacedDigit()
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(1)
                        }
                    }
                    .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 2) {
                    HStack(alignment: .center, spacing: 8) {
                        Text(ActividadTiempoRules.realTexto(medidor))
                            .font(NxFont.display(size: 24))
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                            .minimumScaleFactor(0.7)
                        if enCurso {
                            Text("En curso")
                                .font(NxFont.fijo(size: 12, weight: .bold))
                                .foregroundStyle(NxColors.brandText)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 2)
                                .background(NxColors.brandText.opacity(0.25), in: Capsule())
                        }
                    }
                    Text(ActividadTiempoRules.contraTexto(medidor))
                        .font(NxFont.fijo(size: 13))
                        .foregroundStyle(Self.tenue)
                        .lineLimit(2)
                    // Sin empezar no hay nada que calificar: «0 min · dentro de lo planeado» sonaba a trabajo hecho.
                    if medidor.real > 0 {
                        Text(medidor.texto)
                            .font(NxFont.fijo(size: 12, weight: .semibold))
                            .foregroundStyle(colores.texto)
                            .padding(.horizontal, 9)
                            .padding(.vertical, 2)
                            .background(colores.pildora, in: Capsule())
                            .padding(.top, 4)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            if let estandar = ActividadTiempoRules.pieEstandar(minutosEstandar, medidor) {
                Text(estandar)
                    .font(NxFont.fijo(size: 12))
                    .foregroundStyle(Self.pie)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let tope = ActividadTiempoRules.pieTope(medidor, tiempoMaximoMin: tiempoMaximoMin) {
                Text(tope)
                    .font(NxFont.fijo(size: 12))
                    .foregroundStyle(Self.pie)
            }
            if let activityId {
                TiempoDichoFila(
                    activityId: activityId,
                    relojMin: medidor.real,
                    dichoInicial: dichoMin,
                    preguntar: preguntar,
                    soyQuienEjecuta: soyQuienEjecuta
                )
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCardSurface()
        // Con la pregunta hay botones: si se combina, VoiceOver no llega a ellos.
        .accessibilityElement(children: preguntar && soyQuienEjecuta ? .contain : .combine)
        .accessibilityLabel("Tiempo\(enCurso ? ", en curso" : ""). \(ActividadTiempoRules.etiquetaAccesible(medidor))\(pasosTexto.map { ". Evidencia \($0)" } ?? "")")
    }
}

// MARK: - Costo directo

/// «Costo directo» (web `CostoActividad.tsx`): viáticos imputados, material del almacén y total.
/// El detalle lo carga y decide si se ve (`ActividadCostoRules.puedeVer` y `visible`).
struct ActivityCostoCard: View {
    let costo: ActividadCostoRules.Costo

    var body: some View {
        NxPanelShell(spacing: 10) {
            Text(ActividadCostoRules.titulo)
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            VStack(alignment: .leading, spacing: 8) {
                renglon(ActividadCostoRules.etiquetaViaticos(costo), ActividadCostoRules.pesos(costo.viaticosCentavos))
                renglon(ActividadCostoRules.etiquetaMaterial(costo), ActividadCostoRules.pesos(costo.materialCentavos))
                Rectangle()
                    .fill(NxColors.borderSubtle)
                    .frame(height: 1)
                renglon("Total", ActividadCostoRules.pesos(costo.totalCentavos), total: true)
            }
            Text(ActividadCostoRules.nota)
                .font(NxFont.fijo(size: 12))
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func renglon(_ etiqueta: String, _ monto: String, total: Bool = false) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Text(etiqueta)
                .font(NxFont.fijo(size: 15, weight: total ? .semibold : .regular))
                .foregroundStyle(total ? NxColors.fg : NxColors.fg2)
                .frame(maxWidth: .infinity, alignment: .leading)
            Text(monto)
                .font(NxFont.fijo(size: 15, weight: total ? .semibold : .medium))
                .monospacedDigit()
                .foregroundStyle(NxColors.fg)
        }
        .accessibilityElement(children: .combine)
    }
}

// MARK: - Cotización ligada

/// La cotización ligada de una actividad comercial (web `CotizacionDeActividad.tsx` y
/// `PropuestaEmbebida.tsx`): folio · estado · total, y la propuesta en PDF abierta dentro de la
/// app (`GET cotizaciones/:id/pdf`) con Guardar y Compartir. Con 403: «No tienes acceso a cotizaciones».
struct ActivityCotizacionCard: View {
    let cotizacion: ActividadCotizacionLigada

    @State private var abriendo = false
    @State private var error: String?
    @State private var abierto: CotizacionPdfAbierto?

    var body: some View {
        NxPanelShell(spacing: 6) {
            Text(ActividadCotizacionRules.titulo)
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            NxAbreFicha(ficha: .cotizacion(cotizacion.id)) { abre in
                HStack(spacing: 8) {
                    Text(ActividadCotizacionRules.linea(cotizacion))
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    if abre {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                }
                .frame(minHeight: abre ? 44 : nil)
            }
            Text(ActividadCotizacionRules.nota)
                .font(NxFont.fijo(size: 13))
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            Button {
                Task { await abrir() }
            } label: {
                HStack(spacing: 8) {
                    if abriendo {
                        ProgressView()
                    } else {
                        Image(systemName: "doc.richtext")
                    }
                    Text(abriendo ? ActividadCotizacionRules.abriendo : ActividadCotizacionRules.boton)
                }
            }
            .buttonStyle(NxSecondaryButtonStyle())
            .disabled(abriendo)
            .padding(.top, 4)
            if let error {
                Text(error).nxSeVe(error)
                    .font(NxFont.fijo(size: 13))
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .fullScreenCover(item: $abierto) { pdf in
            NavigationStack {
                PDFViewerScreen(title: pdf.titulo, data: pdf.data)
                    .nxBrandNavBar(title: pdf.titulo, showsBell: false)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Cerrar") { abierto = nil }
                        }
                    }
            }
        }
    }

    @MainActor
    private func abrir() async {
        guard !abriendo else { return }
        abriendo = true
        error = nil
        defer { abriendo = false }
        do {
            let bytes = try await CotizacionesRepository.shared.pdf(id: cotizacion.id)
            // Lo que llegó tiene que ser un PDF de verdad: un visor en blanco no avisa de nada.
            guard !bytes.isEmpty, PDFDocument(data: bytes) != nil else {
                error = ActividadCotizacionRules.fallo
                return
            }
            let nombre = CotizacionesRules.nombreArchivoPdf(id: cotizacion.id, folio: cotizacion.quoteNumber)
            let titulo = nombre.hasSuffix(".pdf") ? String(nombre.dropLast(4)) : nombre
            abierto = CotizacionPdfAbierto(titulo: titulo, data: bytes)
        } catch {
            if Task.isCancelled || error is CancellationError { return }
            var prohibido = false
            if let api = error as? ApiError, case .http(let codigo, _) = api {
                prohibido = codigo == 403
            }
            self.error = ActividadCotizacionRules.error(
                prohibido: prohibido,
                mensaje: error.toUserMessage(fallback: ActividadCotizacionRules.fallo)
            )
        }
    }
}
