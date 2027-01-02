import SwiftUI

// MARK: - Qué se decide sobre un daño

/// Confirmar o descartar un daño que propuso la IA; identifica la hoja que se abre desde el detalle.
struct DecisionDano: Identifiable {
    enum Tipo { case confirmar, descartar }

    let tipo: Tipo
    let hallazgo: HallazgoDanoVehiculo

    var id: String { "\(tipo == .confirmar ? "confirmar" : "descartar")-\(hallazgo.id)" }
}

// MARK: - Entrada desde «Vehículos»

/// La fila «Revisión» de la pantalla Vehículos (solo para quien tiene `vehicles.review` y con la captura guiada
/// prendida): lleva el recuento de daños por revisar para que nadie la abra a ciegas.
struct RevisionVehiculosAcceso: View {
    /// `nil` = todavía no se sabe (o no se pudo leer).
    let porRevisar: Int?

    var body: some View {
        NxAgrupada { RevisionVehiculosFila(porRevisar: porRevisar) }
    }
}

/// El mismo renglón sin su tarjeta, para el grupo «Administrar la flotilla».
struct RevisionVehiculosFila: View {
    /// `nil` = todavía no se sabe (o no se pudo leer).
    let porRevisar: Int?

    private var subtitulo: String { RevisionVehiculosRules.subtituloAcceso(porRevisar: porRevisar) }

    var body: some View {
        NavigationLink {
            RevisionVehiculosView()
                .nxBrandNavBar(title: "Revisión")
        } label: {
            NxFila(
                titulo: "Revisión",
                subtitulo: subtitulo,
                chevron: true,
                leading: {
                    NxIconoColorCuadro(clave: "vehiculo", lado: 40)
                },
                trailing: { EmptyView() }
            )
        }
        .buttonStyle(.plain)
        .accessibilityLabel("Revisión de vehículos. \(subtitulo)")
        .accessibilityHint("Abre la bandeja de daños e incidencias")
        .accessibilityIdentifier("vehiculos-revision-acceso")
    }
}

// MARK: - Bandeja

/// «Revisión» de vehículos (la bandeja de quien gestiona los vehículos y de dirección): arriba lo que la IA vio al
/// regreso de cada unidad y abajo las incidencias abiertas. Confirmar un daño abre una incidencia; descartarlo
/// le enseña a la IA. Cobrar al responsable lo aprueba dirección (la API lo cuida; aquí solo se ofrece a quien
/// puede). Va dentro del `NavigationStack` del shell.
struct RevisionVehiculosView: View {
    @StateObject private var modelo = RevisionVehiculosModelo()
    @ObservedObject private var session = SessionStore.shared
    @State private var pestana = 0

    private var puedeRevisar: Bool { RevisionVehiculosRules.puedeRevisar(session.currentUser) }
    private var puedeCobrar: Bool {
        RevisionVehiculosRules.puedeDecidirCobro(isSuperAdmin: session.currentUser?.isSuperAdmin ?? false)
    }

    var body: some View {
        Group {
            if puedeRevisar {
                contenido
            } else {
                ScrollView {
                    NxEmptyState(
                        title: "Solo quien revisa vehículos",
                        subtitle: "Esta bandeja es de quien gestiona los vehículos y de dirección.",
                        systemImage: "lock"
                    )
                }
            }
        }
        .nxScreenBackground()
        .task { if puedeRevisar { await modelo.arrancar() } }
        .avisoSnackbar($modelo.aviso)
    }

    private var contenido: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                resumen
                if modelo.cargando && !modelo.cargado {
                    NxEsqueletoAgrupada(filas: 3)
                } else if let error = modelo.error, !modelo.cargado {
                    NxErrorBlock(message: error, onRetry: { modelo.reintentar() })
                } else {
                    if let errorRefresco = modelo.errorRefresco {
                        NxRefreshErrorBanner(message: errorRefresco, onRetry: { modelo.reintentar() })
                    }
                    if pestana == 0 {
                        danos
                    } else {
                        incidencias
                    }
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.top, NxSpacing.listGap)
            .padding(.bottom, NxSpacing.screenH)
        }
        .nxRecargable { await modelo.refrescar() }
    }

    /// Una frase, los recuentos y el segmentado de las dos vistas.
    private var resumen: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            Text("Lo que la IA vio al regreso de cada unidad y lo que sigue abierto.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            // Los recuentos solo se dicen cuando ya se leyó: «Nada por revisar» mientras carga sería mentira.
            if modelo.cargado {
                HStack(spacing: 8) {
                    NxStatusChip(
                        text: RevisionVehiculosRules.encabezadoDanos(modelo.danos.count),
                        tone: modelo.danos.isEmpty ? .success : .warning
                    )
                    if let cobros = RevisionVehiculosRules.cobrosPorAprobarTexto(modelo.cobrosPendientes) {
                        NxStatusChip(text: cobros, tone: .warning)
                    }
                }
            }
            NxSegmented(
                options: modelo.cargado
                    ? ["Daños \(modelo.danos.count)", "Incidencias \(modelo.visibles.count)"]
                    : ["Daños", "Incidencias"],
                selectedIndex: pestana,
                onSelect: { pestana = $0 }
            )
        }
    }

    // MARK: Daños

    @ViewBuilder
    private var danos: some View {
        if modelo.danos.isEmpty {
            NxEmptyState(
                title: "Nada por revisar",
                subtitle: "Cuando la IA vea algo nuevo al regreso de una unidad, aparece aquí.",
                systemImage: "checkmark.seal"
            )
        } else {
            NxAgrupada {
                ForEach(Array(modelo.danos.enumerated()), id: \.element.id) { indice, hallazgo in
                    if indice > 0 { NxAgrupadaDivisor() }
                    NavigationLink {
                        DanoDetalleView(hallazgoId: hallazgo.id, modelo: modelo)
                            .nxBrandNavBar(title: "Daño")
                    } label: {
                        TarjetaDano(hallazgo: hallazgo)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(RevisionVehiculosRules.resumenAccesible(hallazgo))
                    .accessibilityHint("Abre el detalle para confirmar o descartar")
                }
            }
        }
    }

    // MARK: Incidencias

    @ViewBuilder
    private var incidencias: some View {
        if modelo.visibles.isEmpty {
            NxEmptyState(
                title: "Sin incidencias abiertas",
                subtitle: "Aquí aparecen al confirmar un daño o registrar una multa, falla o retraso.",
                systemImage: "car"
            )
        } else {
            NxAgrupada {
                ForEach(Array(modelo.visibles.enumerated()), id: \.element.id) { indice, incidencia in
                    if indice > 0 { NxAgrupadaDivisor() }
                    FilaIncidencia(
                        incidencia: incidencia,
                        ocupada: modelo.incidenciaOcupada == incidencia.id,
                        puedeCobrar: puedeCobrar,
                        onAvanzar: { modelo.avanzar(incidencia) },
                        onCobro: { aprobar in modelo.decidirCobro(incidencia, aprobar: aprobar) }
                    )
                }
            }
        }
        Button(modelo.verCerradas ? "Ocultar cerradas" : "Ver cerradas") {
            modelo.alternarCerradas()
        }
        .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong, fullWidth: true))
    }
}

// MARK: - Un daño en la lista

/// El renglón del daño (en la lista agrupada, sin borde): unidad, severidad, antes y después lado a lado y qué vio la IA. La decisión vive en el
/// detalle (una sola acción por pantalla): la tarjeta solo lleva «Revisar ›».
private struct TarjetaDano: View {
    let hallazgo: HallazgoDanoVehiculo

    var body: some View {
        let severidad = RevisionVehiculosRules.severidad(hallazgo.severidad)
        let contexto = RevisionVehiculosRules.contextoHallazgo(hallazgo)
        let descripcion = RevisionVehiculosRules.descripcionHallazgo(hallazgo)
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(RevisionVehiculosRules.unidadTexto(hallazgo))
                        .font(NxType.titleMedium)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                    if !contexto.isEmpty {
                        Text(contexto)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                NxStatusChip(text: severidad.etiquetaCorta, tone: severidad.tono)
            }
            HStack(spacing: 8) {
                FotoDeDano(titulo: "Salida", url: hallazgo.fotoSalidaUrl, descripcion: "\(hallazgo.etiquetaZona ?? "Zona") al salir")
                FotoDeDano(titulo: "Regreso", url: hallazgo.fotoDevolucionUrl, descripcion: "\(hallazgo.etiquetaZona ?? "Zona") al regresar")
            }
            if !descripcion.isEmpty {
                Text(descripcion)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
            HStack(alignment: .center) {
                if let confianza = RevisionVehiculosRules.confianzaTexto(hallazgo.confianza) {
                    Text("\(confianza) · la IA puede equivocarse")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 8)
                Text("Revisar ›")
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: NxMetrics.minTap)
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }
}

/// Una foto del antes o del después, con su rótulo debajo; sin foto, lo dice.
private struct FotoDeDano: View {
    let titulo: String
    let url: String?
    let descripcion: String
    var alto: CGFloat = 110
    var modo: ContentMode = .fill

    private var hayFoto: Bool {
        !(url ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ZStack {
                NxColors.sunken
                if hayFoto {
                    if modo == .fit {
                        // En el detalle, la foto se ve en grande; en la lista el renglón ya abre el detalle.
                        NxFotoQueAbre(url: url, titulo: descripcion) {
                            AuthenticatedImage(url: url, contentMode: modo, background: NxColors.sunken)
                                .accessibilityLabel(descripcion)
                        }
                    } else {
                        AuthenticatedImage(url: url, contentMode: modo, background: NxColors.sunken)
                            .accessibilityLabel(descripcion)
                    }
                } else {
                    VStack(spacing: 4) {
                        Image(systemName: "photo")
                            .font(.system(size: 20, weight: .regular))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                        Text("Sin foto")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                    }
                }
            }
            .frame(maxWidth: .infinity)
            .frame(height: alto)
            .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            Text(titulo)
                .font(NxType.labelMedium)
                .foregroundStyle(NxColors.fg2)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Una incidencia

private struct FilaIncidencia: View {
    let incidencia: IncidenciaVehiculo
    let ocupada: Bool
    let puedeCobrar: Bool
    let onAvanzar: () -> Void
    let onCobro: (Bool) -> Void

    var body: some View {
        let costo = RevisionVehiculosRules.costoTexto(incidencia)
        let accion = RevisionVehiculosRules.accionSiguiente(incidencia.estatus)
        let decideCobro = puedeCobrar && incidencia.cobroEstatus == "PENDIENTE"
        let detalle = [
            RevisionVehiculosRules.etiquetaTipo(incidencia.tipo),
            RevisionVehiculosRules.detalleIncidencia(incidencia),
        ].filter { !$0.isEmpty }.joined(separator: " · ")

        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: NxSpacing.s) {
                // El responsable con su cara al inicio de la fila (paridad Android ronda 8).
                if let nombre = incidencia.responsable?.nombre?.trimmingCharacters(in: .whitespacesAndNewlines), !nombre.isEmpty {
                    NxAvatar(nombre: nombre, url: incidencia.responsable?.avatarUrl?.nilIfEmpty, size: 40, estilo: .persona).nxCaraAbre(incidencia.responsable?.id)
                        .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(RevisionVehiculosRules.unidadDeIncidencia(incidencia))
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                    Text(detalle)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(3)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .trailing, spacing: 4) {
                    if let costo {
                        Text(costo)
                            .font(NxFont.fijo(size: 15, weight: .semibold).monospacedDigit())
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(1)
                    }
                    NxStatusChip(
                        text: RevisionVehiculosRules.etiquetaEstatus(incidencia.estatus),
                        tone: RevisionVehiculosRules.tonoEstatus(incidencia.estatus)
                    )
                }
            }
            Text(RevisionVehiculosRules.pagaTexto(incidencia))
                .font(NxType.bodySmall)
                .foregroundStyle(incidencia.cobroEstatus == "PENDIENTE" ? NxColors.warningText : NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            if decideCobro {
                HStack(spacing: NxSpacing.s) {
                    Button("No cobrar") { onCobro(false) }
                        .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.dangerText, border: NxColors.borderStrong, fullWidth: true))
                    Button("Aprobar cobro") { onCobro(true) }
                        .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong, fullWidth: true))
                }
                .disabled(ocupada)
            }
            if let accion {
                Button(accion) { onAvanzar() }
                    .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong, fullWidth: true))
                    .disabled(ocupada)
            }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Detalle de un daño

/// El daño con sus dos fotos grandes, lo que vio la IA y las dos decisiones. Confirmar y descartar abren una
/// `NxSheet` (motivo, costo, quién paga y nota). Si el daño ya no está (otra persona lo revisó), lo dice y se vuelve.
struct DanoDetalleView: View {
    let hallazgoId: Int
    @ObservedObject var modelo: RevisionVehiculosModelo

    @Environment(\.dismiss) private var dismiss
    @State private var decision: DecisionDano?

    private var hallazgo: HallazgoDanoVehiculo? { modelo.hallazgo(id: hallazgoId) }
    private var yaNoEsta: Bool { modelo.cargado && hallazgo == nil }

    var body: some View {
        Group {
            if let hallazgo {
                ScrollView {
                    contenido(hallazgo)
                        .padding(NxSpacing.screenH)
                }
            } else {
                ScrollView {
                    VStack(spacing: NxSpacing.l) {
                        NxEmptyState(
                            title: "Este daño ya se revisó",
                            subtitle: "Otra persona lo confirmó o lo descartó. La bandeja ya está al día.",
                            systemImage: "checkmark.seal"
                        )
                        NxSecondaryButton("Volver a la bandeja", fullWidth: true) { dismiss() }
                            .padding(.horizontal, NxSpacing.screenH)
                    }
                }
            }
        }
        .nxScreenBackground()
        .sheet(item: $decision, onDismiss: { if yaNoEsta { dismiss() } }) { elegida in
            HojaDecisionDano(
                decision: elegida,
                modelo: modelo,
                onListo: { decision = nil },
                onCancelar: { decision = nil }
            )
        }
    }

    private func contenido(_ hallazgo: HallazgoDanoVehiculo) -> some View {
        let severidad = RevisionVehiculosRules.severidad(hallazgo.severidad)
        let contexto = RevisionVehiculosRules.contextoHallazgo(hallazgo)
        let zona = hallazgo.etiquetaZona ?? "Zona"
        return VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
            VStack(alignment: .leading, spacing: NxSpacing.xs) {
                HStack(alignment: .top, spacing: NxSpacing.s) {
                    Text(RevisionVehiculosRules.unidadTexto(hallazgo))
                        .font(NxType.titleLarge)
                        .foregroundStyle(NxColors.fg)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .fixedSize(horizontal: false, vertical: true)
                    NxStatusChip(text: severidad.etiquetaCorta, tone: severidad.tono)
                }
                if !contexto.isEmpty {
                    Text(contexto)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }

            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                NxSectionHeader(title: "Antes y después", subtitle: "Compara la foto de salida con la de regreso.")
                FotoDeDano(titulo: "Salida", url: hallazgo.fotoSalidaUrl, descripcion: "\(zona) al salir", alto: 220, modo: .fit)
                FotoDeDano(titulo: "Regreso", url: hallazgo.fotoDevolucionUrl, descripcion: "\(zona) al regresar", alto: 220, modo: .fit)
            }

            NxProtagonista(spacing: NxSpacing.xs) {
                Text("Lo que vio la IA")
                    .font(NxType.labelMedium)
                    .foregroundStyle(NxColors.muted)
                Text(RevisionVehiculosRules.descripcionHallazgo(hallazgo))
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                Text("Gravedad: \(severidad.etiqueta)")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.fg2)
                if let confianza = RevisionVehiculosRules.confianzaTexto(hallazgo.confianza) {
                    Text("\(confianza) · la IA puede equivocarse: tú decides.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                if let actividad = RevisionVehiculosRules.actividadTexto(hallazgo) {
                    NxRenglonFicha(etiqueta: "Actividad", valor: actividad, ficha: hallazgo.control?.actividad?.id.map { .actividad($0) }, enHoja: true)
                }
            }

            // Como Android (07-12): en una lista de hallazgos un botón lleno por tarjeta pesa demasiado. «Descartar»
            // es texto y «Confirmar daño» de contorno; cada uno abre su hoja, donde está la acción de verdad.
            HStack(spacing: NxSpacing.s) {
                Button {
                    decision = DecisionDano(tipo: .descartar, hallazgo: hallazgo)
                } label: {
                    Text("Descartar")
                        .font(NxType.bodySmall.weight(.semibold))
                        .foregroundStyle(NxColors.fg2)
                        .padding(.horizontal, NxSpacing.m)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("revision-danos-descartar")
                NxSecondaryButton("Confirmar daño", fullWidth: true) {
                    decision = DecisionDano(tipo: .confirmar, hallazgo: hallazgo)
                }
            }
        }
    }
}

// MARK: - La hoja de decisión

/// Confirmar (costo, quién paga, nota) o descartar (por qué, nota). Es la `NxSheet` de la app: «Cancelar» a la
/// izquierda, la acción a la derecha y, si está apagada, dice por qué.
private struct HojaDecisionDano: View {
    let decision: DecisionDano
    @ObservedObject var modelo: RevisionVehiculosModelo
    let onListo: () -> Void
    let onCancelar: () -> Void

    @State private var costo = ""
    @State private var quienPaga = RevisionVehiculosRules.quienPagaPorOmision
    @State private var motivo: String?
    @State private var nota = ""

    private var confirmar: Bool { decision.tipo == .confirmar }

    private var falta: String? {
        confirmar
            ? RevisionVehiculosRules.faltaParaConfirmar(costo: costo)
            : RevisionVehiculosRules.faltaParaDescartar(motivo: motivo)
    }

    var body: some View {
        NxSheet(
            title: confirmar ? "Confirmar daño" : "Descartar daño",
            actionLabel: confirmar ? "Confirmar" : "Descartar",
            actionEnabled: falta == nil && !modelo.enviando,
            actionLoading: modelo.enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: modelo.enviando,
            onCancel: onCancelar,
            onAction: { enviar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                Text(RevisionVehiculosRules.descripcionHallazgo(decision.hallazgo))
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)

                if confirmar {
                    Text("Se abre una incidencia a nombre de \(RevisionVehiculosRules.responsableTexto(decision.hallazgo)).")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                    CampoDelineado(
                        etiqueta: "Costo estimado en pesos (opcional)",
                        texto: $costo,
                        error: RevisionVehiculosRules.costoValido(costo) ? nil : RevisionVehiculosRules.errorCosto,
                        teclado: .decimalPad,
                        habilitado: !modelo.enviando,
                        maxLargo: 12
                    )
                    NxFormGroup(header: "¿Quién paga?") {
                        NxChoiceList(
                            opciones: RevisionVehiculosRules.quienPaga.map { NxOpcion(id: $0.valor, titulo: $0.etiqueta) },
                            seleccion: quienPaga,
                            habilitado: !modelo.enviando
                        ) { quienPaga = $0 }
                    }
                } else {
                    NxFormGroup(header: "¿Por qué no es un daño nuevo?") {
                        NxChoiceList(
                            opciones: RevisionVehiculosRules.motivosDescarte.map { NxOpcion(id: $0.valor, titulo: $0.etiqueta) },
                            seleccion: motivo,
                            habilitado: !modelo.enviando
                        ) { motivo = $0 }
                    }
                }

                CampoDelineado(
                    etiqueta: "Nota (opcional)",
                    texto: $nota,
                    multilinea: true,
                    minLineas: 2,
                    habilitado: !modelo.enviando,
                    maxLargo: 500
                )

                if let error = modelo.errorAccion {
                    Text(error).nxSeVe(error)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .onAppear { modelo.errorAccion = nil }
    }

    private func enviar() {
        guard falta == nil, !modelo.enviando else { return }
        let hallazgo = decision.hallazgo
        let costoEscrito = costo
        let pagador = quienPaga
        let motivoElegido = motivo ?? ""
        let notaEscrita = nota
        let esConfirmar = confirmar
        Task { @MainActor in
            let aceptada: Bool
            if esConfirmar {
                aceptada = await modelo.confirmar(hallazgo, costo: costoEscrito, quienPaga: pagador, nota: notaEscrita)
            } else {
                aceptada = await modelo.descartar(hallazgo, motivo: motivoElegido, nota: notaEscrita)
            }
            if aceptada { onListo() }
        }
    }
}
