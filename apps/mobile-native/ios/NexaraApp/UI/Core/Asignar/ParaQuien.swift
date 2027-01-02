import SwiftUI

/// «A quién» y «Actividad»: el arranque de los formularios de asignar (vehículo, viático, herramienta y material). Es lo único que asignar
/// tiene de más que pedir; el resto del formulario es el mismo. Web: `ParaQuien.tsx`; espejo Android: `ParaQuien.kt`.
final class ParaQuien: ObservableObject {
    let fija: ActividadFija?
    /// `nil` mientras carga.
    @Published private(set) var personas: [PersonaParaAsignar]?
    @Published private(set) var personaId: Int?
    /// Las abiertas de la persona elegida; `nil` mientras cargan.
    @Published private(set) var actividades: [ActividadAsignable]?
    /// Sus actividades no se pudieron leer: no es que no tenga.
    @Published private(set) var actividadesNoCargaron = false
    @Published private(set) var actividad: ActividadAsignable?
    @Published private(set) var error: String?

    init(fija: ActividadFija? = nil) {
        self.fija = fija
        personaId = fija?.responsableId
        actividad = fija.map(AsignarReglas.asignable)
    }

    var persona: PersonaParaAsignar? { personas?.first { $0.id == personaId } }

    func elegir(persona: PersonaParaAsignar) {
        guard persona.id != personaId else { return }
        personaId = persona.id
        // Las actividades son de cada quien: la elegida ya no vale.
        if fija == nil {
            actividad = nil
            actividades = nil
            actividadesNoCargaron = false
        }
    }

    func elegir(actividad nueva: ActividadAsignable?) {
        if fija == nil { actividad = nueva }
    }

    @MainActor
    func cargar() async {
        error = nil
        do {
            personas = try await AsignacionesRepository.shared.opciones().personas ?? []
        } catch {
            if !Task.isCancelled { self.error = error.toUserMessage(fallback: "No se pudo cargar el personal") }
        }
    }

    @MainActor
    func cargarActividades() async {
        guard fija == nil, let id = personaId else { return }
        // Sin sus actividades se puede seguir: la actividad es opcional.
        let suyas = await leerDeApoyo { try await AsignacionesRepository.shared.actividades(de: id) }
        guard id == personaId, !Task.isCancelled else { return }
        actividadesNoCargaron = suyas == nil
        actividades = suyas ?? []
    }
}

struct CampoAQuien: View {
    @ObservedObject var q: ParaQuien
    let habilitado: Bool

    @State private var eligiendo = false

    var body: some View {
        let persona = q.persona
        NxFormGroup(header: "A quién") {
            NxFila(
                titulo: persona.map(AsignarReglas.nombre) ?? (q.personas == nil && q.error == nil ? "Cargando…" : "Elige a la persona"),
                subtitulo: persona?.puesto?.nilSiVacio,
                chevron: habilitado,
                onClick: habilitado ? { eligiendo = true } : nil,
                leading: { if let persona { RetratoDePersona(persona: persona) } },
                trailing: { EmptyView() }
            )
            .comoInvitacion(persona == nil)
        }
        .sheet(isPresented: $eligiendo) { HojaElegirPersona(q: q) }
    }
}

private struct RetratoDePersona: View {
    let persona: PersonaParaAsignar

    var body: some View {
        NxAvatar(nombre: AsignarReglas.nombre(persona), url: persona.avatarUrl, size: 40, estilo: .persona)
    }
}

private struct HojaElegirPersona: View {
    @ObservedObject var q: ParaQuien

    @Environment(\.dismiss) private var dismiss
    @State private var consulta = ""

    var body: some View {
        NxSheet(title: "¿A quién?", size: .completa, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if let personas = q.personas {
                    if personas.count > 8 { NxSearchField(text: $consulta, placeholder: "Buscar por nombre o puesto") }
                    let visibles = AsignarReglas.buscar(personas, consulta)
                    if visibles.isEmpty {
                        SinNada(texto: personas.isEmpty ? "No hay personas a quienes asignar." : "Nadie coincide con «\(consulta)».")
                    } else {
                        NxFormGroup {
                            ForEach(Array(visibles.enumerated()), id: \.element.id) { i, p in
                                if i > 0 { NxInsetDivider() }
                                NxFila(
                                    titulo: AsignarReglas.nombre(p),
                                    subtitulo: p.puesto?.nilSiVacio,
                                    onClick: {
                                        q.elegir(persona: p)
                                        dismiss()
                                    },
                                    leading: { RetratoDePersona(persona: p) },
                                    trailing: { if p.id == q.personaId { PalomaDeElegida() } }
                                )
                            }
                        }
                    }
                } else if let error = q.error {
                    NxErrorBlock(message: error, onRetry: { Task { await q.cargar() } })
                } else {
                    NxSkeletonList(itemCount: 5, itemHeight: 56)
                }
            }
        }
    }
}

/// La actividad, opcional: con ella lo asignado se carga solo a ese trabajo y ya no se pregunta «para qué». La misma fila sirve para pedir
/// (con mis actividades) y para asignar (con las de la persona).
struct CampoActividad: View {
    /// `nil` mientras cargan.
    let actividades: [ActividadAsignable]?
    let elegida: ActividadAsignable?
    let habilitado: Bool
    /// La actividad ya viene puesta y no se cambia.
    var fija = false
    var esperaPersona = false
    /// Presente cuando no se pudieron leer.
    var onReintentar: (() -> Void)?
    let onElegir: (ActividadAsignable?) -> Void

    @State private var eligiendo = false

    private var texto: String {
        if let elegida { return AsignarReglas.titulo(elegida) }
        if esperaPersona { return "Primero elige a la persona" }
        guard let actividades else { return "Cargando…" }
        if onReintentar != nil { return "Sin actividad" }
        return actividades.isEmpty ? "No tiene actividades abiertas" : "Sin actividad"
    }

    var body: some View {
        if let onReintentar { NxAvisoDeApoyo([ListaDeApoyoRules.actividades], onReintentar: onReintentar) }
        let sePuede = habilitado && !fija && !esperaPersona && !(actividades ?? []).isEmpty
        NxFormGroup(header: fija ? "Actividad" : "Actividad (opcional)") {
            NxFila(
                titulo: texto,
                subtitulo: elegida.flatMap(AsignarReglas.detalle),
                chevron: sePuede,
                onClick: sePuede ? { eligiendo = true } : nil
            )
            .comoInvitacion(elegida == nil)
        }
        .sheet(isPresented: $eligiendo) {
            HojaElegirActividad(actividades: actividades ?? [], elegida: elegida, onElegir: onElegir)
        }
    }
}

private struct HojaElegirActividad: View {
    let actividades: [ActividadAsignable]
    let elegida: ActividadAsignable?
    let onElegir: (ActividadAsignable?) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var consulta = ""

    var body: some View {
        NxSheet(title: "¿A qué actividad?", size: .completa, onCancel: { dismiss() }) {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if actividades.count > 8 { NxSearchField(text: $consulta, placeholder: "Buscar actividad") }
                let visibles = AsignarReglas.buscar(actividades, consulta)
                if visibles.isEmpty { SinNada(texto: "Nada coincide con «\(consulta)».") }
                NxFormGroup {
                    NxFila(titulo: "Sin actividad", onClick: { elegir(nil) }, trailing: { if elegida == nil { PalomaDeElegida() } })
                    ForEach(visibles) { a in
                        NxInsetDivider()
                        NxFila(
                            titulo: AsignarReglas.titulo(a),
                            subtitulo: AsignarReglas.detalle(a),
                            onClick: { elegir(a) },
                            trailing: { if a.id == elegida?.id { PalomaDeElegida() } }
                        )
                    }
                }
            }
        }
    }

    private func elegir(_ a: ActividadAsignable?) {
        onElegir(a)
        dismiss()
    }
}

struct PalomaDeElegida: View {
    var body: some View {
        Image(systemName: "checkmark")
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(NxColors.brandText)
            .accessibilityLabel("Elegida")
    }
}

struct SinNada: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.muted)
            .padding(.vertical, NxSpacing.screenH)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}
