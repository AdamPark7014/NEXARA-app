import SwiftUI

// Los campos que comparten convocar, grabar, pasar lista y los acuerdos: elegir personas y los invitados de fuera. Gemelos de
// `CamposReunion.kt` e `InvitadosEditor.kt`.

/// Todo el personal al que se puede convocar. Se guarda 10 minutos en memoria: abrir y cerrar hojas no vuelve a pedirla.
@MainActor
final class ReunionPersonasFuente: ObservableObject {
    private static var cache: [ReunionPersona]?
    private static var cacheDesde = Date.distantPast

    @Published private(set) var personas: [ReunionPersona] = ReunionPersonasFuente.cache ?? []
    @Published private(set) var cargando = false
    @Published private(set) var fallo: String?

    func cargar() async {
        if let guardada = Self.cache, Date().timeIntervalSince(Self.cacheDesde) < 600 {
            personas = guardada
            return
        }
        guard !cargando else { return }
        cargando = true
        fallo = nil
        defer { cargando = false }
        do {
            let lista = try await ReunionesRepository.shared.personas()
            Self.cache = lista
            Self.cacheDesde = Date()
            personas = lista
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo cargar al equipo")
        }
    }
}

/// Los proyectos y clientes de «¿De qué es?». También en caché.
@MainActor
final class ReunionOpcionesFuente: ObservableObject {
    private static var cache: ReunionOpciones?

    @Published private(set) var opciones: ReunionOpciones?
    @Published private(set) var cargando = false
    @Published private(set) var fallo: String?

    func cargar() async {
        if let guardada = Self.cache { opciones = guardada }
        guard opciones == nil, !cargando else { return }
        cargando = true
        fallo = nil
        defer { cargando = false }
        do {
            let o = try await ReunionesRepository.shared.opciones()
            Self.cache = o
            opciones = o
        } catch {
            fallo = error.toUserMessage(fallback: "No se pudo cargar la lista")
        }
    }
}

/// Elegir personas del equipo: buscador y una fila por persona con palomita. Sin `varias`, tocar a alguien lo elige y cierra.
struct HojaPersonas: View {
    let titulo: String
    var subtitulo: String?
    @ObservedObject var fuente: ReunionPersonasFuente
    var varias = true
    let onCerrar: () -> Void
    let onConfirmar: (Set<Int>) -> Void
    /// Lo que dice el botón con tantas elegidas.
    var etiqueta: (Int) -> String = { $0 > 0 ? "Listo (\($0))" : "Listo" }
    var guardando = false
    /// Por qué no se puede seguir sin nadie elegido; sin texto, sí se puede.
    var motivoSinNadie: String?
    var nota: String?
    /// Van primero, bajo «Quizá»: entre quienes se dudó.
    var quiza: [Int] = []
    /// Solo entre estas personas; sin lista, todo el equipo.
    var soloEntre: Set<Int>?

    @State private var consulta = ""
    @State private var marcadas: Set<Int>

    init(
        titulo: String, subtitulo: String? = nil, fuente: ReunionPersonasFuente, elegidas: Set<Int>, varias: Bool = true,
        etiqueta: @escaping (Int) -> String = { $0 > 0 ? "Listo (\($0))" : "Listo" }, guardando: Bool = false, motivoSinNadie: String? = nil,
        nota: String? = nil, quiza: [Int] = [], soloEntre: Set<Int>? = nil,
        onCerrar: @escaping () -> Void, onConfirmar: @escaping (Set<Int>) -> Void
    ) {
        self.titulo = titulo
        self.subtitulo = subtitulo
        _fuente = ObservedObject(wrappedValue: fuente)
        self.varias = varias
        self.etiqueta = etiqueta
        self.guardando = guardando
        // Si no había nadie y nadie se marcó, no hay nada que confirmar. Quitar a todos los que ya estaban sí se puede.
        self.motivoSinNadie = motivoSinNadie ?? (elegidas.isEmpty ? "Elige al menos a una persona." : nil)
        self.nota = nota
        self.quiza = quiza
        self.soloEntre = soloEntre
        self.onCerrar = onCerrar
        self.onConfirmar = onConfirmar
        _marcadas = State(initialValue: elegidas)
    }

    private var miId: Int? { SessionStore.shared.currentUser.flatMap { Int($0.id) } }
    private var personas: [ReunionPersona] { fuente.personas.filter { soloEntre?.contains($0.id) ?? true } }

    var body: some View {
        NxSheet(
            title: titulo,
            cancelLabel: varias ? "Cancelar" : "Cerrar",
            actionLabel: varias ? etiqueta(marcadas.count) : nil,
            actionEnabled: !marcadas.isEmpty || motivoSinNadie == nil,
            actionLoading: guardando,
            disabledReason: marcadas.isEmpty ? motivoSinNadie : nil,
            size: .completa,
            onCancel: onCerrar,
            onAction: varias ? { onConfirmar(marcadas) } : nil
        ) {
            VStack(alignment: .leading, spacing: 12) {
                if let subtitulo { apoyo(subtitulo) }
                if let nota { apoyo(nota) }
                NxSearchField(text: $consulta, placeholder: "Buscar por nombre")
                lista
            }
        }
        .task { await fuente.cargar() }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("hoja-personas")
    }

    private func apoyo(_ texto: String) -> some View {
        Text(texto).font(NxType.bodyMedium).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
    }

    @ViewBuilder
    private var lista: some View {
        let visibles = ReunionesAccionesRules.filtrar(personas, consulta: consulta)
        if fuente.cargando, personas.isEmpty {
            NxSkeletonList(itemCount: 6, itemHeight: 44)
        } else if let fallo = fuente.fallo, personas.isEmpty {
            NxErrorBlock(message: fallo, onRetry: { Task { await fuente.cargar() } })
        } else if visibles.isEmpty {
            apoyo(consulta.nilSiVacio == nil ? "No hay a quién elegir." : "Nadie se llama así.").padding(.vertical, 16)
        } else {
            let primero = consulta.nilSiVacio == nil ? personas.filter { quiza.contains($0.id) } : []
            LazyVStack(alignment: .leading, spacing: 0) {
                if !primero.isEmpty {
                    rotulo("Quizá")
                    ForEach(primero) { fila($0) }
                    rotulo("Todo el equipo")
                }
                ForEach(visibles.filter { p in !primero.contains { $0.id == p.id } }) { fila($0) }
            }
        }
    }

    private func rotulo(_ texto: String) -> some View {
        Text(texto).font(NxType.labelLarge).foregroundStyle(NxColors.muted).padding(.top, 12).padding(.bottom, 4).accessibilityAddTraits(.isHeader)
    }

    private func fila(_ p: ReunionPersona) -> some View {
        let marcada = marcadas.contains(p.id)
        return Button {
            NxHaptics.tick()
            if varias { marcadas = ReunionesAccionesRules.alternar(marcadas, p.id) } else { onConfirmar([p.id]) }
        } label: {
            HStack(spacing: 12) {
                NxAvatar(nombre: p.nombre, url: p.avatarUrl, size: 36, estilo: .persona)
                VStack(alignment: .leading, spacing: 1) {
                    Text(ReunionesAccionesRules.nombreEnLista(p, miId: miId)).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg).lineLimit(1)
                    if let puesto = p.puesto?.nilSiVacio {
                        Text(puesto).font(NxType.bodySmall).foregroundStyle(NxColors.muted).lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                // Con varias se ve desde el principio que cada renglón se marca.
                if varias {
                    Image(systemName: marcada ? "checkmark.circle.fill" : "circle")
                        .font(.system(size: 22))
                        .foregroundStyle(marcada ? NxColors.brand : NxColors.muted)
                        .accessibilityHidden(true)
                } else if marcada {
                    Image(systemName: "checkmark").font(.system(size: 17, weight: .semibold)).foregroundStyle(NxColors.brand).accessibilityHidden(true)
                }
            }
            .padding(.vertical, 8)
            .frame(minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityAddTraits(marcada ? .isSelected : [])
    }
}

/// Una persona ya elegida, o por elegir, en un campo que abre la lista del equipo.
struct CampoPersona: View {
    let etiqueta: String
    let quien: PersonaBreve?
    var nota: String?
    let onElegir: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(etiqueta).font(NxType.labelLarge).foregroundStyle(NxColors.muted)
            Button(action: onElegir) {
                HStack(spacing: 12) {
                    if let quien { NxAvatar(nombre: quien.nombre ?? "", url: quien.avatarUrl, size: 32, estilo: .persona) }
                    Text(quien?.nombre ?? "Elige a la persona")
                        .font(NxV2Type.cuerpo)
                        .foregroundStyle(quien == nil ? NxColors.muted : NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    Image(systemName: "chevron.down").font(.system(size: 13, weight: .semibold)).foregroundStyle(NxColors.muted).accessibilityHidden(true)
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity, minHeight: 56)
                .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
                .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityLabel("\(etiqueta): \(quien?.nombre ?? "sin elegir")")
            if let nota {
                Text(nota).font(NxType.bodySmall).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
            }
        }
    }
}

/// Invitados de fuera: nombre, empresa, puesto y correo. No tienen cuenta; salen en los asistentes y en la minuta. Se usa al
/// convocar y desde la reunión. El nombre es obligatorio y el correo, si se pone, tiene que ser válido.
struct InvitadosEditor: View {
    @Binding var lista: [ReunionesAccionesRules.InvitadoEditable]
    let mostrarErrores: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach($lista) { $inv in tarjeta($inv) }
            if lista.count < ReunionesAccionesRules.maxInvitados {
                BotonDeTextoReunion(titulo: lista.isEmpty ? "Agregar invitado de fuera" : "Agregar otro invitado", icono: "plus", centrado: true) {
                    lista.append(ReunionesAccionesRules.InvitadoEditable())
                }
                .accessibilityIdentifier("reunion-agregar-invitado")
            }
        }
    }

    private func tarjeta(_ inv: Binding<ReunionesAccionesRules.InvitadoEditable>) -> some View {
        let i = inv.wrappedValue
        let numero = (lista.firstIndex { $0.id == i.id } ?? 0) + 1
        return VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("Invitado \(numero)").font(NxType.labelLarge).foregroundStyle(NxColors.muted)
                Spacer(minLength: 0)
                Button {
                    let id = i.id
                    lista.removeAll { $0.id == id }
                } label: {
                    Image(systemName: "trash").font(.system(size: 17)).foregroundStyle(NxColors.muted).frame(width: NxMetrics.minTap, height: NxMetrics.minTap).contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityLabel("Quitar al invitado \(numero)")
            }
            NxOutlinedCampo(label: "Nombre", text: inv.nombre, capitalization: .words)
            NxOutlinedCampo(label: "Empresa (opcional)", text: inv.empresa)
            NxOutlinedCampo(label: "Puesto (opcional)", text: inv.puesto)
            NxOutlinedCampo(label: "Correo (opcional)", text: inv.correo, keyboard: .emailAddress, capitalization: .never, autocorrect: false)
            if mostrarErrores, !i.vacio, let error = ReunionesAccionesRules.errorDeInvitado(i) {
                Text(error).font(NxType.bodySmall).foregroundStyle(NxColors.dangerText).fixedSize(horizontal: false, vertical: true)
            }
        }
        .nxCard(padding: 12)
    }
}
