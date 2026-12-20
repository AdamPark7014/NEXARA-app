import SwiftUI
import UIKit

// Las hojas de la minuta (Adam, 20-12-2026): corregirla a mano, asignar sus acuerdos como actividades, pegar una
// transcripción o notas y leer la transcripción. Todas son solo en línea y guardan con un cerrojo contra el doble toque.

// MARK: - Corregir la minuta

/// `PUT grabaciones-reuniones/:id/minuta`: el resumen y las listas (un renglón por línea) y cada tema.
/// Los temas no se agregan ni se quitan: se corrigen por posición.
struct EditarMinutaHoja: View {
    let reunionId: Int
    let onCancelar: () -> Void
    let onGuardada: (GrabacionEstado) -> Void

    @State private var borrador: MinutaReglas.Borrador
    @State private var guardando = false
    @State private var fallo: String?
    @ObservedObject private var red = NetworkMonitor.shared

    init(reunionId: Int, minuta: MinutaIA, onCancelar: @escaping () -> Void, onGuardada: @escaping (GrabacionEstado) -> Void) {
        self.reunionId = reunionId
        self.onCancelar = onCancelar
        self.onGuardada = onGuardada
        _borrador = State(initialValue: MinutaReglas.borrador(de: minuta))
    }

    private var motivo: String? {
        if guardando { return nil }
        if !red.isOnline && !DemoMode.isActive { return "Sin señal: para guardar necesitas conexión." }
        return MinutaReglas.motivoSinGuardar(borrador)
    }

    var body: some View {
        NxSheet(
            title: "Corregir la minuta",
            actionLabel: "Guardar",
            actionEnabled: motivo == nil && !guardando,
            actionLoading: guardando,
            disabledReason: motivo,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: onCancelar,
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Cambia lo que la IA entendió mal. Cada lista lleva un renglón por línea.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                campo("Resumen", $borrador.resumen, lineas: 5)
                campo("Lo más importante (uno por renglón)", $borrador.loMasImportante, lineas: 3)
                campo("Decisiones (una por renglón)", $borrador.decisiones, lineas: 3)
                campo("Pendientes (uno por renglón)", $borrador.pendientes, lineas: 3)
                campo("Preguntas abiertas (una por renglón)", $borrador.preguntas, lineas: 3)
                campo("Próximos pasos (uno por renglón)", $borrador.proximosPasos, lineas: 3)
                ForEach(borrador.temas.indices, id: \.self) { i in
                    VStack(alignment: .leading, spacing: NxSpacing.s) {
                        Text("Tema \(i + 1)").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                        NxOutlinedCampo(label: "Título", text: $borrador.temas[i].titulo, fondoEtiqueta: NxColors.elevada)
                        campo("Resumen del tema", $borrador.temas[i].resumen, lineas: 3)
                        campo("Puntos (uno por renglón)", $borrador.temas[i].puntos, lineas: 3)
                        campo("Conclusión", $borrador.temas[i].conclusion, lineas: 2)
                    }
                }
                if let fallo { ReunionAvisoDeError(texto: fallo) }
            }
        }
    }

    private func campo(_ etiqueta: String, _ texto: Binding<String>, lineas: Int) -> some View {
        NxOutlinedCampo(label: etiqueta, text: texto, multiline: true, minLines: lineas, fondoEtiqueta: NxColors.elevada)
    }

    private func guardar() async {
        guard !guardando, motivo == nil else { return }
        guardando = true
        fallo = nil
        defer { guardando = false }
        do {
            let nuevo = try await ReunionesRepository.shared.editarMinuta(reunionId: reunionId, MinutaReglas.cuerpo(borrador))
            NxHaptics.exito()
            onGuardada(nuevo)
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudieron guardar las correcciones.")
            NxHaptics.rechazo()
        }
    }
}

// MARK: - Asignar los acuerdos de la minuta

/// «Asignar acuerdos»: lo que la IA sacó como acuerdo (marcado), lección o riesgo (sin marcar). Cada acuerdo marcado
/// necesita responsable; con «Crear actividad» le llega a esa persona en su lista (`POST …/acuerdos`).
struct AcuerdosDeMinutaHoja: View {
    let reunionId: Int
    let onCancelar: () -> Void
    let onGuardados: (MinutaAcuerdosResultado) -> Void

    private struct Eleccion: Identifiable { let id: Int }

    @State private var propuestas: [MinutaReglas.Propuesta]
    @State private var guardando = false
    @State private var fallo: String?
    @State private var eligiendo: Eleccion?
    @StateObject private var fuente = ReunionPersonasFuente()
    @ObservedObject private var red = NetworkMonitor.shared

    init(reunionId: Int, minuta: MinutaIA, onCancelar: @escaping () -> Void, onGuardados: @escaping (MinutaAcuerdosResultado) -> Void) {
        self.reunionId = reunionId
        self.onCancelar = onCancelar
        self.onGuardados = onGuardados
        var base = MinutaReglas.propuestas(de: minuta)
        for i in base.indices {
            if let sugerido = MinutaReglas.responsableSugerido(base[i]) { base[i].responsableId = sugerido.id }
        }
        _propuestas = State(initialValue: base)
    }

    private var motivo: String? {
        if guardando { return nil }
        if !red.isOnline && !DemoMode.isActive { return "Sin señal: para guardar necesitas conexión." }
        return MinutaReglas.motivoSinGuardarAcuerdos(propuestas)
    }

    /// Nombre de una persona por su id: de la lista de personal o de los candidatos que la IA propuso.
    private func nombre(de id: Int?) -> String? {
        guard let id else { return nil }
        if let p = fuente.personas.first(where: { $0.id == id }) { return p.nombre }
        for propuesta in propuestas {
            if let c = propuesta.candidatos.first(where: { $0.id == id }) { return c.nombre }
        }
        return nil
    }

    var body: some View {
        NxSheet(
            title: "Asignar acuerdos",
            actionLabel: "Guardar",
            actionEnabled: motivo == nil && !guardando,
            actionLoading: guardando,
            disabledReason: motivo,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: onCancelar,
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Marca lo que quieres guardar. Los acuerdos se vuelven actividad de quien se encarga; las lecciones y los riesgos solo quedan anotados.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if propuestas.isEmpty {
                    Text("La minuta no trae acuerdos, lecciones ni riesgos.")
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                }
                ForEach(propuestas.indices, id: \.self) { i in tarjeta(i) }
                if let fallo { ReunionAvisoDeError(texto: fallo) }
            }
        }
        .task { await fuente.cargar() }
        .sheet(item: $eligiendo) { e in
            ReunionElegirUnoHoja(
                titulo: "¿Quién se encarga?",
                opciones: fuente.comoOpciones,
                cargando: fuente.cargando,
                fallo: fuente.fallo,
                elegido: propuestas.first(where: { $0.id == e.id })?.responsableId,
                onReintentar: { Task { await fuente.cargar() } },
                onElegir: { opcion in
                    if let i = propuestas.firstIndex(where: { $0.id == e.id }) { propuestas[i].responsableId = opcion?.id }
                    eligiendo = nil
                },
                onCancelar: { eligiendo = nil }
            )
        }
    }

    private func titulo(de tipo: String) -> String {
        ReunionesAccionesRules.tiposDeAcuerdo.first(where: { $0.clave == tipo })?.nombre ?? "Acuerdo"
    }

    private func tarjeta(_ i: Int) -> some View {
        let p = propuestas[i]
        return VStack(alignment: .leading, spacing: NxSpacing.s) {
            Toggle(isOn: $propuestas[i].incluir) {
                HStack(spacing: 8) {
                    NxStatusChip(text: titulo(de: p.tipo), tone: p.tipo == "ACUERDO" ? .brand : (p.tipo == "RIESGO" ? .warning : .info))
                        .fixedSize()
                    Text(p.descripcion)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(p.incluir ? 1 : 3)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .tint(NxColors.brand)
            .disabled(guardando)

            if p.incluir {
                NxOutlinedCampo(label: "Qué se acordó", text: $propuestas[i].descripcion, multiline: true, minLines: 2, fondoEtiqueta: NxColors.card)
                if p.tipo == "ACUERDO" { camposDeAcuerdo(i, p) }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxCard(padding: NxSpacing.screenH)
    }

    @ViewBuilder
    private func camposDeAcuerdo(_ i: Int, _ p: MinutaReglas.Propuesta) -> some View {
        let dueno = nombre(de: p.responsableId)
        Button {
            eligiendo = Eleccion(id: p.id)
        } label: {
            HStack(spacing: 8) {
                VStack(alignment: .leading, spacing: 1) {
                    Text("Se encarga")
                        .font(NxType.labelSmall)
                        .foregroundStyle(NxColors.muted)
                    Text(dueno ?? "Elegir quién se encarga")
                        .font(NxV2Type.cuerpo)
                        .foregroundStyle(dueno == nil ? NxColors.dangerText : NxColors.fg)
                        .multilineTextAlignment(.leading)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, 12)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .overlay(
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .stroke(dueno == nil ? NxColors.danger : NxColors.borderStrong, lineWidth: 1)
            )
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(guardando)
        if let dicho = p.textoResponsable?.nilSiVacio {
            Text("En la junta dijeron: «\(dicho)»")
                .font(NxType.labelSmall)
                .foregroundStyle(NxColors.muted)
        }
        if p.candidatos.count > 1, p.responsableId == nil {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(p.candidatos) { c in
                        Button { propuestas[i].responsableId = c.id } label: {
                            Text(c.nombre)
                                .font(NxType.chip)
                                .foregroundStyle(NxColors.brandText)
                                .padding(.horizontal, 12)
                                .frame(minHeight: 36)
                                .background(NxColors.brandSoft, in: Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        NxFechaCampo(label: "Fecha compromiso (opcional)", value: $propuestas[i].fecha, fondoEtiqueta: NxColors.card)
        HStack {
            Text("Prioridad").font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg)
            Spacer(minLength: 8)
            Menu {
                ForEach(MinutaReglas.prioridades) { pr in
                    Button(pr.nombre) { propuestas[i].prioridad = pr.clave }
                }
            } label: {
                HStack(spacing: 4) {
                    Text(MinutaReglas.etiquetaDePrioridad(p.prioridad))
                        .font(NxV2Type.cuerpo)
                        .foregroundStyle(NxColors.brandText)
                    Image(systemName: "chevron.up.chevron.down")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
            }
            .disabled(guardando)
        }
        Toggle("Crear actividad para esa persona", isOn: $propuestas[i].comoActividad)
            .font(NxV2Type.cuerpo)
            .tint(NxColors.brand)
            .disabled(guardando || p.responsableId == nil)
    }

    private func guardar() async {
        guard !guardando, motivo == nil else { return }
        guardando = true
        fallo = nil
        defer { guardando = false }
        do {
            let resultado = try await ReunionesRepository.shared.confirmarAcuerdos(
                reunionId: reunionId,
                MinutaReglas.cuerposParaGuardar(propuestas)
            )
            NxHaptics.exito()
            onGuardados(resultado)
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudieron guardar los acuerdos.")
            NxHaptics.rechazo()
        }
    }
}

// MARK: - Pegar una transcripción o notas

/// `POST grabaciones-reuniones/:id/texto`: la minuta sale de un texto pegado (al menos 15 palabras, como en la web),
/// sin grabar. Sirve cuando la junta se grabó con otra herramienta o solo hay notas.
struct PegarTextoHoja: View {
    let reunionId: Int
    /// Ya hay una minuta con correcciones a mano: se avisa que se pierden.
    let reemplaza: Bool
    let onCancelar: () -> Void
    let onListo: (GrabacionEstado) -> Void

    @State private var texto = ""
    @State private var guardando = false
    @State private var fallo: String?
    @ObservedObject private var red = NetworkMonitor.shared

    private var motivo: String? {
        if guardando { return nil }
        if !red.isOnline && !DemoMode.isActive { return "Sin señal: para generar la minuta necesitas conexión." }
        if !GrabacionReglas.textoSuficiente(texto) {
            return "Pega al menos \(GrabacionReglas.minPalabrasParaTexto) palabras (llevas \(GrabacionReglas.palabras(texto)))"
        }
        return nil
    }

    var body: some View {
        NxSheet(
            title: "Pegar texto",
            actionLabel: "Generar",
            actionEnabled: motivo == nil && !guardando,
            actionLoading: guardando,
            disabledReason: motivo,
            size: .completa,
            dismissDisabled: guardando,
            onCancel: onCancelar,
            onAction: { Task { await generar() } }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Pega la transcripción de la reunión o tus notas. La IA arma la minuta con eso.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                if reemplaza {
                    Text("Ya hay una minuta con correcciones tuyas: se reemplaza y esas correcciones se pierden.")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.warningText)
                        .fixedSize(horizontal: false, vertical: true)
                }
                NxOutlinedCampo(label: "Transcripción o notas", text: $texto, multiline: true, minLines: 10, fondoEtiqueta: NxColors.elevada)
                HStack {
                    Text("\(GrabacionReglas.palabras(texto)) palabras")
                        .font(NxType.labelSmall)
                        .foregroundStyle(NxColors.muted)
                    Spacer()
                    NxTextButton("Pegar del portapapeles") {
                        if let pegado = UIPasteboard.general.string { texto = pegado }
                    }
                }
                if let fallo { ReunionAvisoDeError(texto: fallo) }
            }
        }
    }

    private func generar() async {
        guard !guardando, motivo == nil else { return }
        guardando = true
        fallo = nil
        defer { guardando = false }
        do {
            let nuevo = try await ReunionesRepository.shared.minutaDesdeTexto(reunionId: reunionId, texto: texto)
            NxHaptics.exito()
            onListo(nuevo)
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo generar la minuta.")
            NxHaptics.rechazo()
        }
    }
}

// MARK: - Transcripción

/// `GET grabaciones-reuniones/:id/transcripcion`: lo que se dijo, para leerlo o copiarlo.
struct TranscripcionHoja: View {
    let reunionId: Int
    let onCerrar: () -> Void

    @State private var texto: String?
    @State private var cargando = true
    @State private var fallo: String?
    @State private var copiado = false

    var body: some View {
        NxSheet(
            title: "Transcripción",
            cancelLabel: "Cerrar",
            actionLabel: copiado ? "Copiado" : "Copiar",
            actionEnabled: !(texto ?? "").isEmpty,
            size: .completa,
            onCancel: onCerrar,
            onAction: {
                guard let texto, !texto.isEmpty else { return }
                UIPasteboard.general.string = texto
                NxHaptics.exito()
                copiado = true
            }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                if cargando {
                    NxSkeletonList(itemCount: 3, itemHeight: 90)
                } else if let fallo {
                    NxErrorState(message: fallo, retry: { Task { await cargar() } })
                } else if let texto, !texto.isEmpty {
                    Text(texto)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                        .fixedSize(horizontal: false, vertical: true)
                        .textSelection(.enabled)
                } else {
                    NxEmptyState(
                        title: "No hay transcripción",
                        subtitle: "Esta minuta salió de un texto pegado o la grabación no trae audio transcrito.",
                        systemImage: "text.alignleft"
                    )
                }
            }
        }
        .task { await cargar() }
    }

    private func cargar() async {
        cargando = true
        fallo = nil
        defer { cargando = false }
        do {
            texto = try await ReunionesRepository.shared.transcripcion(reunionId: reunionId)
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo leer la transcripción.")
        }
    }
}
