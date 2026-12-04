import SwiftUI

/// «Registrar pago»: a quién, cuánto, de qué, qué periodo cubre, una nota y el comprobante.
///
/// Nace en borrador: el dinero no se mueve hasta que alguien lo marque pagado, con su
/// confirmación. Solo se manda con señal y la lista se relee con lo que diga el servidor;
/// mientras falle, la hoja se queda con lo que se escribió y enseña su mensaje.
///
/// Es una `NxSheet` (SISTEMA-APPS, ronda 2): título «Registrar pago» centrado, «Cancelar» arriba a la
/// izquierda y «Registrar» arriba a la derecha, que dice por qué está apagado («Elige a quién se le
/// paga»). La persona se elige en una `NxChoiceList` (filas con separador, la elegida con paloma y fondo
/// suave) con su búsqueda arriba; el periodo es un grupo de dos filas.
///
/// Espejo de `AsignarViaticoView` (elegir persona) y `NuevoViaticoView` (la foto).
struct RegistrarPagoView: View {
    let onRegistrado: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var personas: [PersonaAsignable] = []
    @State private var cargandoPersonas = true
    @State private var consulta = ""
    @State private var persona: PersonaAsignable?
    @State private var importe = ""
    @State private var concepto = ""
    @State private var desde = NxClock.now
    @State private var hasta = NxClock.now
    @State private var nota = ""
    @State private var comprobante: CapturedGeoPhoto?
    @State private var camara = false
    @State private var enviando = false
    @State private var error: String?

    private var centavos: Int { Dinero.parsearCentavos(importe) ?? 0 }

    private var falta: String? {
        PagosRules.faltaParaRegistrar(
            personaId: persona?.id,
            centavos: centavos,
            concepto: concepto,
            desde: desde,
            hasta: hasta
        )
    }

    var body: some View {
        NxSheet(
            title: "Registrar pago",
            actionLabel: "Registrar",
            actionEnabled: falta == nil && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { registrar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                quien

                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    CampoImporte(titulo: "¿Cuánto?", crudo: $importe, ayuda: nil, error: nil, habilitado: !enviando)
                    CampoDelineado(
                        etiqueta: "Concepto",
                        texto: $concepto,
                        ayuda: "Por ejemplo: quincena, bono o anticipo.",
                        habilitado: !enviando,
                        maxLargo: 255
                    )
                }

                periodo

                CampoDelineado(
                    etiqueta: "Nota (opcional)",
                    texto: $nota,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !enviando,
                    maxLargo: 500
                )

                comprobanteDelPago

                if let error {
                    Text(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }

                Text("Queda en borrador: el dinero no se mueve hasta que lo marques pagado.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .task {
            if personas.isEmpty {
                personas = await CoreRepository.shared.personasAsignables()
                    .sorted { $0.nombre.localizedCaseInsensitiveCompare($1.nombre) == .orderedAscending }
            }
            cargandoPersonas = false
        }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Comprobante",
                confirmLabel: "Usar esta foto",
                // El comprobante se fotografía donde sea: la ubicación no bloquea el pago.
                requireLocation: false,
                onConfirm: { foto in
                    comprobante = foto
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    // MARK: Piezas

    /// La persona: con ninguna elegida, su búsqueda y la lista para elegir (selección VISIBLE); elegida, una
    /// sola fila con «Cambiar» que la deshace.
    @ViewBuilder
    private var quien: some View {
        if let persona {
            NxFormGroup(header: "¿A quién?") {
                NxFormRow(persona.nombre, onClick: { self.persona = nil }) {
                    Text("Cambiar")
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.brandText)
                }
                .disabled(enviando)
            }
        } else {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                NxSearchField(text: $consulta, placeholder: "Buscar persona")
                NxFormGroup(header: "¿A quién?") {
                    if cargandoPersonas {
                        NxSkeletonList(itemCount: 3, itemHeight: 40)
                            .padding(NxSpacing.s)
                    } else if personas.isEmpty {
                        Text("No se pudo leer la lista de personas. Cierra esta hoja e intenta de nuevo.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(NxSpacing.screenH)
                    } else {
                        let coinciden = AsignarViaticoRules.filtrar(personas, consulta: consulta)
                        if coinciden.isEmpty {
                            Text("Nadie coincide con «\(consulta)».")
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.muted)
                                .padding(NxSpacing.screenH)
                        } else {
                            NxChoiceList(
                                opciones: coinciden.map { NxOpcion(id: $0.id, titulo: $0.nombre) },
                                seleccion: persona?.id,
                                habilitado: !enviando
                            ) { id in
                                persona = personas.first { $0.id == id }
                            }
                        }
                    }
                }
            }
        }
    }

    /// «Periodo que cubre»: dos filas (desde y hasta), cada una con su selector de fecha, separadas por una línea.
    private var periodo: some View {
        NxFormGroup(header: "Periodo que cubre") {
            filaDeFecha("Desde", seleccion: $desde, rango: nil)
            NxInsetDivider()
            filaDeFecha("Hasta", seleccion: $hasta, rango: desde...)
        }
    }

    private func filaDeFecha(_ titulo: String, seleccion: Binding<Date>, rango: PartialRangeFrom<Date>?) -> some View {
        HStack(spacing: NxSpacing.s) {
            Text(titulo)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg)
            Spacer(minLength: 0)
            Group {
                if let rango {
                    DatePicker(titulo, selection: seleccion, in: rango, displayedComponents: .date)
                } else {
                    DatePicker(titulo, selection: seleccion, displayedComponents: .date)
                }
            }
            .labelsHidden()
            .tint(NxColors.brand)
            .environment(\.locale, Locale(identifier: "es_MX"))
            .environment(\.timeZone, NxFormat.zone)
            .disabled(enviando)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 4)
        .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
    }

    /// La foto del comprobante (opcional): la miniatura si ya hay y la fila que abre la cámara.
    private var comprobanteDelPago: some View {
        NxFormGroup(header: "Comprobante (opcional)", footer: "La foto de la transferencia o el recibo.") {
            if let comprobante {
                Image(uiImage: comprobante.image)
                    .resizable()
                    .scaledToFill()
                    .frame(maxWidth: .infinity)
                    .frame(height: 160)
                    .clipped()
                    .accessibilityLabel("Foto tomada: comprobante")
                NxInsetDivider()
            }
            NxFormRow(comprobante == nil ? "Tomar foto" : "Tomar otra", onClick: { camara = true }) {
                Image(systemName: "camera")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(NxColors.brandText)
                    .accessibilityHidden(true)
            }
            .disabled(enviando)
        }
    }

    private func registrar() {
        guard falta == nil, let persona, !enviando else { return }
        enviando = true
        error = nil
        let usuarioId = persona.id
        let cifra = centavos
        let texto = concepto
        let inicio = desde
        let fin = hasta
        let observacion = nota
        let foto = comprobante
        Task { @MainActor in
            do {
                try await PagosEmpleadosRepository.shared.registrar(
                    usuarioId: usuarioId,
                    centavos: cifra,
                    concepto: texto,
                    desde: inicio,
                    hasta: fin,
                    nota: observacion,
                    comprobante: foto
                )
                enviando = false
                onRegistrado()
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo registrar el pago")
            }
        }
    }
}
