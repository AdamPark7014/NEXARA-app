import SwiftUI

// Piezas compartidas de las hojas de Reuniones (convocar, grabar, pasar lista, acuerdos): las fuentes de datos con su
// caché, el selector de varias personas y el de una sola opción con búsqueda. Solo usan los componentes `Nx*` de la app.

// MARK: - Fuentes

/// Todo el personal al que se puede convocar. Se guarda 10 minutos en memoria: abrir y cerrar hojas no vuelve a pedirla.
@MainActor
final class ReunionPersonasFuente: ObservableObject {
    private static var cache: [ReunionPersona]?
    private static var cacheDesde = Date.distantPast

    @Published private(set) var personas: [ReunionPersona] = []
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
            fallo = error.toUserMessage(fallback: "No se pudo leer la lista de personas")
            if let guardada = Self.cache { personas = guardada }
        }
    }

    /// Las personas como opciones de una lista de una sola elección (el puesto va de detalle).
    var comoOpciones: [ReunionOpcion] {
        personas.map { ReunionOpcion(id: $0.id, nombre: $0.nombre, detalle: $0.puesto) }
    }
}

/// Los proyectos y clientes de «¿De qué es?». También en caché.
@MainActor
final class ReunionOpcionesFuente: ObservableObject {
    private static var cache: ReunionOpciones?

    @Published private(set) var opciones = ReunionOpciones()
    @Published private(set) var cargando = false
    @Published private(set) var fallo: String?

    func cargar() async {
        if let guardada = Self.cache {
            opciones = guardada
            return
        }
        guard !cargando else { return }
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

    func reintentar() async {
        Self.cache = nil
        await cargar()
    }
}

// MARK: - Elegir varias personas

/// Lista de personas con búsqueda y paloma. `elegidos` se llena con los ids.
struct ReunionSelectorPersonas: View {
    @ObservedObject var fuente: ReunionPersonasFuente
    @Binding var elegidos: Set<Int>
    var miId: Int?
    var onReintentar: () -> Void

    @State private var consulta = ""

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            NxSearchField(text: $consulta, placeholder: "Buscar persona")
            if fuente.cargando && fuente.personas.isEmpty {
                NxSkeletonList(itemCount: 4, itemHeight: 56)
            } else if let fallo = fuente.fallo, fuente.personas.isEmpty {
                NxErrorState(message: fallo, retry: onReintentar)
            } else {
                let visibles = ReunionesAccionesRules.filtrar(fuente.personas, consulta: consulta)
                NxFormGroup(header: elegidos.isEmpty ? "Sin elegir" : "\(ReunionesAccionesRules.personas(elegidos.count)) elegidas") {
                    if visibles.isEmpty {
                        Text(consulta.isEmpty ? "No hay personas para elegir." : "Nadie coincide con «\(consulta)».")
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(NxSpacing.screenH)
                    } else {
                        ForEach(Array(visibles.enumerated()), id: \.element.id) { indice, persona in
                            if indice > 0 { NxInsetDivider() }
                            fila(persona)
                        }
                    }
                }
            }
        }
    }

    private func fila(_ p: ReunionPersona) -> some View {
        let elegida = elegidos.contains(p.id)
        return Button {
            NxHaptics.tick()
            elegidos = ReunionesAccionesRules.alternar(elegidos, p.id)
        } label: {
            HStack(spacing: 12) {
                NxAvatar(nombre: p.nombre, size: 36, estilo: .persona)
                VStack(alignment: .leading, spacing: 1) {
                    Text(ReunionesAccionesRules.nombreEnLista(p, miId: miId))
                        .font(NxV2Type.cuerpo)
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if let puesto = p.puesto?.nilSiVacio {
                        Text(puesto)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .multilineTextAlignment(.leading)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: elegida ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 22))
                    .foregroundStyle(elegida ? NxColors.brand : NxColors.borderStrong)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .background(elegida ? NxColors.brandSoft : Color.clear)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(p.nombre)
        .accessibilityAddTraits(elegida ? AccessibilityTraits.isSelected : [])
    }
}

/// «Convocados» o «¿Quién está en la reunión?»: la hoja con el selector de varias personas.
struct ReunionElegirVariosHoja: View {
    let titulo: String
    var pie: String? = nil
    @Binding var elegidos: Set<Int>
    let onListo: () -> Void

    @StateObject private var fuente = ReunionPersonasFuente()

    var body: some View {
        NxSheet(
            title: titulo,
            cancelLabel: "Cerrar",
            actionLabel: "Listo",
            size: .completa,
            onCancel: onListo,
            onAction: onListo
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                if let pie {
                    Text(pie)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
                ReunionSelectorPersonas(
                    fuente: fuente,
                    elegidos: $elegidos,
                    miId: SessionStore.shared.currentUser.flatMap { Int($0.id) },
                    onReintentar: { Task { await fuente.cargar() } }
                )
            }
        }
        .task { await fuente.cargar() }
    }
}

// MARK: - Elegir una opción

/// Una sola opción con búsqueda (un proyecto, un cliente, quién se encarga). `elegido` queda marcado; `onElegir(nil)`
/// quita la elección si `permiteQuitar`.
struct ReunionElegirUnoHoja: View {
    let titulo: String
    let opciones: [ReunionOpcion]
    var cargando = false
    var fallo: String? = nil
    var elegido: Int?
    var vacio = "No hay nada para elegir."
    var permiteQuitar = false
    var onReintentar: (() -> Void)? = nil
    let onElegir: (ReunionOpcion?) -> Void
    let onCancelar: () -> Void

    @State private var consulta = ""

    private var visibles: [ReunionOpcion] {
        let buscado = ReunionesAccionesRules.normalizar(consulta)
        guard !buscado.isEmpty else { return opciones }
        return opciones.filter {
            ReunionesAccionesRules.normalizar($0.nombre).contains(buscado)
                || ReunionesAccionesRules.normalizar($0.detalle ?? "").contains(buscado)
        }
    }

    var body: some View {
        NxSheet(title: titulo, cancelLabel: "Cancelar", size: .completa, onCancel: onCancelar) {
            VStack(alignment: .leading, spacing: NxSpacing.s) {
                NxSearchField(text: $consulta, placeholder: "Buscar")
                if cargando && opciones.isEmpty {
                    NxSkeletonList(itemCount: 4, itemHeight: 56)
                } else if let fallo, opciones.isEmpty {
                    NxErrorState(message: fallo, retry: onReintentar)
                } else if opciones.isEmpty {
                    Text(vacio)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .padding(.vertical, NxSpacing.s)
                } else {
                    NxFormGroup {
                        if permiteQuitar, elegido != nil, consulta.isEmpty {
                            Button { onElegir(nil) } label: {
                                Text("Quitar")
                                    .font(NxV2Type.cuerpo)
                                    .foregroundStyle(NxColors.dangerText)
                                    .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
                                    .padding(.horizontal, NxSpacing.screenH)
                                    .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                            NxInsetDivider()
                        }
                        if visibles.isEmpty {
                            Text("Nada coincide con «\(consulta)».")
                                .font(NxV2Type.secundario)
                                .foregroundStyle(NxColors.muted)
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(NxSpacing.screenH)
                        } else {
                            ForEach(Array(visibles.enumerated()), id: \.element.id) { indice, o in
                                if indice > 0 { NxInsetDivider() }
                                fila(o)
                            }
                        }
                    }
                }
            }
        }
    }

    private func fila(_ o: ReunionOpcion) -> some View {
        let marcada = elegido == o.id
        return Button {
            NxHaptics.tick()
            onElegir(o)
        } label: {
            HStack(spacing: 12) {
                VStack(alignment: .leading, spacing: 1) {
                    Text(o.nombre)
                        .font(Font.system(.subheadline, weight: marcada ? .semibold : .regular))
                        .foregroundStyle(marcada ? NxColors.brandText : NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if let detalle = o.detalle?.nilSiVacio {
                        Text(detalle)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .multilineTextAlignment(.leading)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if marcada {
                    Image(systemName: "checkmark")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                        .accessibilityHidden(true)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 52, alignment: .leading)
            .background(marcada ? NxColors.brandSoft : Color.clear)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(marcada ? AccessibilityTraits.isSelected : [])
    }
}

// MARK: - Piezas chicas

/// Un texto de error de una hoja, con su ícono.
struct ReunionAvisoDeError: View {
    let texto: String

    var body: some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(NxColors.dangerText)
                .accessibilityHidden(true)
            Text(texto)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

/// Una lista de renglones con viñeta, para la minuta y los resúmenes.
struct ReunionVinetas: View {
    let renglones: [String]
    var tono: Color = NxColors.fg

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            ForEach(Array(renglones.enumerated()), id: \.offset) { _, texto in
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text("•")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                    Text(texto)
                        .font(NxType.bodyMedium)
                        .foregroundStyle(tono)
                        .fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
    }
}

/// Una sección de la minuta o de la reunión: título arriba y su contenido en una tarjeta.
struct ReunionSeccion<Contenido: View>: View {
    let titulo: String
    var cuenta: Int?
    let contenido: Contenido

    init(titulo: String, cuenta: Int? = nil, @ViewBuilder contenido: () -> Contenido) {
        self.titulo = titulo
        self.cuenta = cuenta
        self.contenido = contenido()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            MoreCabecera(titulo: titulo, trailing: cuenta.map { String($0) })
            VStack(alignment: .leading, spacing: NxSpacing.s) { contenido }
                .frame(maxWidth: .infinity, alignment: .leading)
                .nxCard(padding: NxSpacing.screenH)
        }
    }
}
