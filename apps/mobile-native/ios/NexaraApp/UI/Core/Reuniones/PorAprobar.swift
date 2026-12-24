import SwiftUI

// «Aprobar y repartir»: los acuerdos del borrador, a quién le llega y el botón fijo de abajo. Gemelo de `PorAprobar.kt`.

/// Lo que se hace con el borrador; cada acuerdo se nombra por su lugar en la lista.
struct AccionesPorAprobar {
    var cambiar: (Int, (inout MinutaReglas.Propuesta) -> Void) -> Void
    var asignar: (Int) -> Void
    var corregir: (Int) -> Void
    var agregar: (String?) -> Void
}

struct AcuerdosPorAprobar: View {
    let propuestas: [MinutaReglas.Propuesta]
    let asunto: String?
    /// El que impide aprobar.
    let falta: Int?
    let persona: (Int?) -> PersonaBreve?
    let acciones: AccionesPorAprobar

    private typealias Renglon = (offset: Int, element: MinutaReglas.Propuesta)

    var body: some View {
        let todas = Array(propuestas.enumerated())
        let enLista = todas.filter { $0.element.tipo == "ACUERDO" && $0.element.incluir }
        let visibles = asunto == nil ? enLista : enLista.filter { PanelReunionRules.mismoAsunto($0.element.asunto, asunto) }
        let quitados = todas.filter { $0.element.tipo == "ACUERDO" && !$0.element.incluir && $0.element.descripcion.nilSiVacio != nil }
        let otros = todas.filter { $0.element.tipo != "ACUERDO" }
        VStack(alignment: .leading, spacing: 8) {
            NxAgrupada(titulo: "Acuerdos", pie: "Cada acuerdo se vuelve actividad de un día.") {
                if visibles.isEmpty {
                    Text(asunto.map { "Nada quedó acordado de \($0)." } ?? "NEXARA no encontró compromisos en la reunión.")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                        .padding(NxSpacing.screenH)
                }
                ForEach(Array(visibles.enumerated()), id: \.element.offset) { n, r in
                    if n > 0 { NxAgrupadaDivisor() }
                    FilaPropuesta(
                        p: r.element, quien: persona(r.element.responsableId), marcada: falta == r.offset,
                        onAsignar: { acciones.asignar(r.offset) },
                        onCorregir: { acciones.corregir(r.offset) },
                        onActividad: { v in acciones.cambiar(r.offset) { $0.comoActividad = v } }
                    )
                }
            }
            BotonDeTextoReunion(titulo: "Agregar acuerdo", icono: "plus") { acciones.agregar(asunto) }
                .padding(.leading, 4)
                .accessibilityIdentifier("reunion-agregar-acuerdo")
            if !quitados.isEmpty { losQuitados(quitados) }
            if !otros.isEmpty {
                PlegableDeReunion("Guardar también lecciones y riesgos · \(otros.filter(\.element.incluir).count) de \(otros.count)") {
                    ForEach(otros, id: \.offset) { r in
                        CasillaDeReunion(
                            texto: r.element.descripcion,
                            apoyo: ReunionesAccionesRules.tiposDeAcuerdo.first { $0.clave == r.element.tipo }?.nombre,
                            marcada: r.element.incluir
                        ) { v in acciones.cambiar(r.offset) { $0.incluir = v } }
                    }
                }
            }
        }
    }

    private func losQuitados(_ lista: [Renglon]) -> some View {
        PlegableDeReunion(lista.count == 1 ? "1 acuerdo quitado" : "\(lista.count) acuerdos quitados") {
            ForEach(lista, id: \.offset) { r in
                HStack(spacing: 8) {
                    Text(r.element.descripcion)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    NxTextButton("Regresar") { acciones.cambiar(r.offset) { $0.incluir = true } }
                }
                .padding(.leading, NxSpacing.screenH)
                .padding(.trailing, 4)
                .padding(.vertical, 4)
            }
        }
    }
}

private struct FilaPropuesta: View {
    let p: MinutaReglas.Propuesta
    let quien: PersonaBreve?
    /// Es lo que impide aprobar.
    let marcada: Bool
    let onAsignar: () -> Void
    let onCorregir: () -> Void
    let onActividad: (Bool) -> Void

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            VStack(alignment: .leading, spacing: 8) {
                Text(p.descripcion.nilSiVacio ?? "Acuerdo sin texto")
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                HStack(spacing: 8) {
                    if let linea = MinutaReglas.lineaDe(p, nombre: quien?.nombre) {
                        NxAvatar(nombre: quien?.nombre ?? "", url: quien?.avatarUrl, size: 24, estilo: .persona)
                        Text(linea).font(NxType.bodyMedium).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
                    } else {
                        Image(systemName: "person").font(.system(size: 15, weight: .medium)).accessibilityHidden(true)
                        Text("Sin responsable").font(NxType.bodyMedium)
                    }
                }
                .foregroundStyle(NxColors.dangerText)
                if p.responsableId == nil {
                    BotonCompactoDeReunion(titulo: "Asignar", principal: true, action: onAsignar)
                } else {
                    ChipDeActividad(encendido: p.comoActividad) { onActividad(!p.comoActividad) }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            Button(action: onCorregir) {
                Image(systemName: "pencil")
                    .font(.system(size: 17, weight: .medium))
                    .foregroundStyle(NxColors.fg2)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityLabel("Corregir: \(p.descripcion.nilSiVacio ?? "acuerdo sin texto")")
        }
        .padding(.leading, NxSpacing.screenH)
        .padding(.trailing, 4)
        .padding(.vertical, 12)
        .background(marcada ? NxColors.dangerSoft : Color.clear)
    }
}

/// «Será actividad» con su paloma, o «Crear actividad».
private struct ChipDeActividad: View {
    let encendido: Bool
    let onTocar: () -> Void

    var body: some View {
        Button {
            NxHaptics.tick()
            onTocar()
        } label: {
            HStack(spacing: 6) {
                if encendido { Image(systemName: "checkmark").font(.system(size: 12, weight: .bold)).accessibilityHidden(true) }
                Text(encendido ? "Será actividad" : "Crear actividad").font(Font.system(.footnote, weight: .semibold))
            }
            .foregroundStyle(encendido ? NxColors.brandText : NxColors.fg)
            .padding(.horizontal, 14)
            .frame(minHeight: 36)
            .background(encendido ? NxColors.brandSoft : Color(uiColor: .tertiarySystemFill), in: Capsule())
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityAddTraits(encendido ? .isSelected : [])
    }
}

/// A quién le llega y si va el PDF por correo.
struct ComoSeReparte: View {
    @Binding var correo: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: "eye").font(.system(size: 16)).foregroundStyle(NxColors.muted).accessibilityHidden(true)
                Text("La ven quienes estuvieron, sus jefes y Dirección. Si fue con un cliente, a él solo le llega el resumen corto y sus acuerdos.")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(.horizontal, 4)
            NxAgrupada { InterruptorDeReunion("Mandarles el PDF por correo", encendido: correo) { correo = $0 } }
        }
    }
}

/// El botón fijo de abajo: aprobar, o los segundos para arrepentirse.
struct DockAprobar: View {
    let quedan: Int?
    let tardada: Bool
    let falta: String?
    let aprobando: Bool
    let deshaciendo: Bool
    let ocupado: Bool
    /// Un servidor anterior solo guarda los acuerdos: el botón dice eso.
    let guardarEnVezDeAprobar: String?
    let onAprobar: () -> Void
    let onDeshacer: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if let quedan {
                HStack(spacing: 12) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text("Minuta aprobada").font(NxType.titleSmall).foregroundStyle(NxColors.successText)
                        Text(PanelReunionRules.textoReparto(quedan: quedan, tardada: tardada))
                            .font(NxType.bodyMedium)
                            .monospacedDigit()
                            .foregroundStyle(NxColors.fg2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityElement(children: .combine)
                    if quedan > 0 {
                        NxSecondaryButton("Deshacer", loading: deshaciendo, enabled: !ocupado, fullWidth: false, action: onDeshacer)
                            .accessibilityIdentifier("reunion-deshacer")
                    }
                }
            } else {
                Text(nota)
                    .font(NxType.bodySmall)
                    .foregroundStyle(falta == nil ? NxColors.muted : NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
                NxPrimaryButton(guardarEnVezDeAprobar ?? "Aprobar y repartir", systemImage: "checkmark", loading: aprobando, enabled: !ocupado, action: onAprobar)
                    .accessibilityIdentifier("reunion-aprobar")
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card)
        .overlay(alignment: .top) { Rectangle().fill(NxColors.border).frame(height: 0.5) }
    }

    private var nota: String {
        if let falta { return falta }
        return guardarEnVezDeAprobar == nil
            ? "Nada se reparte hasta que la apruebas. Se puede deshacer \(PanelReunionRules.segundosParaDeshacer) segundos."
            : "Los acuerdos se guardan en la reunión."
    }
}

/// Corregir un acuerdo del borrador, o agregar uno que NEXARA no encontró. Nada cambia hasta «Listo».
struct HojaAcuerdoPropuesto: View {
    let nuevo: Bool
    @ObservedObject var personas: ReunionPersonasFuente
    let persona: (Int?) -> PersonaBreve?
    let onCerrar: () -> Void
    let onQuitar: () -> Void
    let onListo: (MinutaReglas.Propuesta) -> Void

    @State private var p: MinutaReglas.Propuesta
    @State private var eligiendo = false

    init(
        inicial: MinutaReglas.Propuesta, nuevo: Bool, personas: ReunionPersonasFuente, persona: @escaping (Int?) -> PersonaBreve?,
        onCerrar: @escaping () -> Void, onQuitar: @escaping () -> Void, onListo: @escaping (MinutaReglas.Propuesta) -> Void
    ) {
        self.nuevo = nuevo
        _personas = ObservedObject(wrappedValue: personas)
        self.persona = persona
        self.onCerrar = onCerrar
        self.onQuitar = onQuitar
        self.onListo = onListo
        _p = State(initialValue: inicial)
    }

    var body: some View {
        let sinTexto = p.descripcion.nilSiVacio == nil
        NxSheet(
            title: nuevo ? "Agregar acuerdo" : "Corregir el acuerdo",
            actionLabel: "Listo",
            actionEnabled: !sinTexto,
            disabledReason: sinTexto ? "Escribe qué se acordó." : nil,
            size: .completa,
            onCancel: onCerrar,
            onAction: {
                p.descripcion = p.descripcion.trimmingCharacters(in: .whitespacesAndNewlines)
                onListo(p)
            }
        ) {
            VStack(alignment: .leading, spacing: 16) {
                NxOutlinedCampo(label: "Qué se acordó", text: $p.descripcion, multiline: true, minLines: 2, fondoEtiqueta: NxColors.elevada)
                CampoPersona(etiqueta: "A quién le toca", quien: persona(p.responsableId), nota: MinutaReglas.loQueDijeron(p)) { eligiendo = true }
                NxFechaCampo(label: "Para cuándo", value: $p.fecha, fondoEtiqueta: NxColors.elevada)
                ElegirPrioridad(prioridad: $p.prioridad)
                if !nuevo {
                    NxTextButton("Quitar este acuerdo", tint: NxColors.dangerText, action: onQuitar).frame(maxWidth: .infinity)
                }
            }
        }
        .sheet(isPresented: $eligiendo) {
            HojaResponsable(p: p, personas: personas, onCerrar: { eligiendo = false }) { id in
                p.responsableId = id
                eligiendo = false
            }
        }
    }
}

struct ElegirPrioridad: View {
    @Binding var prioridad: String

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text("Prioridad").font(NxType.labelLarge).foregroundStyle(NxColors.muted)
            HStack(spacing: 8) {
                ForEach(MinutaReglas.prioridades, id: \.clave) { x in
                    NxFilterPill(label: x.nombre, selected: prioridad == x.clave) { prioridad = x.clave }
                }
            }
        }
    }
}

/// A quién le toca: entre quienes dudó la IA, primero.
struct HojaResponsable: View {
    let p: MinutaReglas.Propuesta
    @ObservedObject var personas: ReunionPersonasFuente
    let onCerrar: () -> Void
    let onElegir: (Int) -> Void

    var body: some View {
        HojaPersonas(
            titulo: "A quién le toca",
            subtitulo: p.descripcion.nilSiVacio,
            fuente: personas,
            elegidas: Set([p.responsableId].compactMap { $0 }),
            varias: false,
            nota: MinutaReglas.loQueDijeron(p),
            quiza: MinutaReglas.quiza(p),
            onCerrar: onCerrar,
            onConfirmar: { ids in if let id = ids.first { onElegir(id) } }
        )
    }
}

struct CasillaDeReunion: View {
    let texto: String
    var apoyo: String?
    let marcada: Bool
    let onCambio: (Bool) -> Void

    var body: some View {
        Button {
            NxHaptics.tick()
            onCambio(!marcada)
        } label: {
            HStack(spacing: 12) {
                Image(systemName: marcada ? "checkmark.square.fill" : "square")
                    .font(.system(size: 22))
                    .foregroundStyle(marcada ? NxColors.brand : NxColors.borderStrong)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 1) {
                    Text(texto).font(NxType.bodyMedium).foregroundStyle(NxColors.fg).multilineTextAlignment(.leading).fixedSize(horizontal: false, vertical: true)
                    if let apoyo { Text(apoyo).font(NxType.bodySmall).foregroundStyle(NxColors.muted) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 6)
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityAddTraits(marcada ? .isSelected : [])
    }
}
