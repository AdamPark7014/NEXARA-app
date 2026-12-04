import SwiftUI

/// Lo que decide «Asignar viático». Espejo de `AsignarViaticoRules.kt`.
enum AsignarViaticoRules {
    static func completo(personaId: Int?, actividadId: Int?, centavos: Int, motivo: String) -> Bool {
        personaId != nil && actividadId != nil && centavos > 0
            && !motivo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    /// El servidor exige actividad o proyecto: sin actividades abiertas no hay a qué ligarlo.
    static func avisoSinActividades(_ nombre: String?) -> String {
        let n = (nombre ?? "").trimmingCharacters(in: .whitespaces)
        return "\(n.isEmpty ? "Esta persona" : n) no tiene actividades abiertas. Asígnale una primero."
    }

    static func filtrar(_ personas: [PersonaAsignable], consulta: String) -> [PersonaAsignable] {
        let q = consulta.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty ? personas : personas.filter { $0.nombre.lowercased().contains(q) }
    }
}

/// Dirección le asigna un viático a alguien, ligado a una de sus actividades abiertas.
///
/// Es una `NxSheet` (SISTEMA-APPS, ronda 2): «Cancelar» arriba a la izquierda y «Asignar» arriba a la
/// derecha, que dice qué falta mientras esté apagado. Persona, actividad y tipo de gasto se eligen en una
/// `NxChoiceList` (filas con separador, la elegida con paloma y fondo suave): nada de renglones de texto
/// sueltos ni chips a todo lo ancho.
struct AsignarViaticoView: View {
    let onCreado: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var personas: [PersonaAsignable] = []
    @State private var cargandoPersonas = true
    @State private var consulta = ""
    @State private var persona: PersonaAsignable?
    @State private var actividades: [TeamBoardOpenActivity] = []
    @State private var cargandoActividades = false
    @State private var actividadId: Int?
    @State private var importe = ""
    @State private var categoria = Viatico.categorias.first?.clave ?? "COMBUSTIBLE"
    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?

    private var centavos: Int { Dinero.parsearCentavos(importe) ?? 0 }

    private var completo: Bool {
        AsignarViaticoRules.completo(personaId: persona?.id, actividadId: actividadId, centavos: centavos, motivo: motivo)
    }

    /// Lo primero que falta, en una frase: es lo que dice «Asignar» mientras esté apagado.
    private var falta: String? {
        if persona == nil { return "Elige a quién se le asigna" }
        if actividadId == nil { return "Elige la actividad a la que se carga" }
        if centavos <= 0 { return "Captura cuánto se asigna" }
        if motivo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Di para qué es" }
        return nil
    }

    var body: some View {
        NxSheet(
            title: "Asignar viático",
            actionLabel: "Asignar",
            actionEnabled: completo && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { asignar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                quien

                if let persona {
                    cuando(persona)

                    VStack(alignment: .leading, spacing: NxSpacing.m) {
                        CampoImporte(titulo: "¿Cuánto?", crudo: $importe, ayuda: nil, error: nil, habilitado: !enviando)
                        CampoDelineado(etiqueta: "Concepto", texto: $motivo, error: nil, multilinea: true, minLineas: 2, habilitado: !enviando)
                    }

                    NxFormGroup(header: "¿En qué?") {
                        NxChoiceList(
                            opciones: Viatico.categorias.map { NxOpcion(id: $0.clave, titulo: $0.etiqueta) },
                            seleccion: categoria,
                            habilitado: !enviando
                        ) { categoria = $0 }
                    }
                }

                if let error {
                    NxErrorBlock(message: error)
                }
            }
        }
        .task {
            if personas.isEmpty {
                personas = await CoreRepository.shared.personasAsignables()
                    .sorted { $0.nombre.localizedCaseInsensitiveCompare($1.nombre) == .orderedAscending }
            }
            cargandoPersonas = false
        }
    }

    // MARK: Piezas

    /// La persona: sin elegir, su búsqueda y la lista; elegida, una fila con «Cambiar».
    @ViewBuilder
    private var quien: some View {
        if let persona {
            NxFormGroup(header: "¿A quién?") {
                NxFormRow(persona.nombre, onClick: {
                    self.persona = nil
                    actividadId = nil
                    actividades = []
                }) {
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
                    let coinciden = AsignarViaticoRules.filtrar(personas, consulta: consulta)
                    if cargandoPersonas {
                        NxSkeletonList(itemCount: 3, itemHeight: 40)
                            .padding(NxSpacing.s)
                    } else if personas.isEmpty {
                        Text("No se pudo leer la lista de personas. Cierra esta hoja e intenta de nuevo.")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                            .padding(NxSpacing.screenH)
                    } else if coinciden.isEmpty {
                        Text("Nadie coincide con «\(consulta)».")
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .padding(NxSpacing.screenH)
                    } else {
                        NxChoiceList(
                            opciones: coinciden.map { NxOpcion(id: $0.id, titulo: $0.nombre) },
                            seleccion: nil as Int?
                        ) { id in
                            guard let elegida = personas.first(where: { $0.id == id }) else { return }
                            persona = elegida
                            Task { await cargarActividades(elegida) }
                        }
                    }
                }
            }
        }
    }

    /// Las actividades abiertas de esa persona: una sola se elige.
    @ViewBuilder
    private func cuando(_ persona: PersonaAsignable) -> some View {
        if cargandoActividades {
            NxFormGroup(header: "¿Para qué actividad?") {
                Text("Buscando sus actividades…")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .padding(NxSpacing.screenH)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else if actividades.isEmpty {
            NxFormGroup(header: "¿Para qué actividad?") {
                Text(AsignarViaticoRules.avisoSinActividades(persona.nombre))
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(NxSpacing.screenH)
                    .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            NxFormGroup(header: "¿Para qué actividad?") {
                NxChoiceList(
                    opciones: actividades.map { (actividad: TeamBoardOpenActivity) -> NxOpcion<Int> in
                        let titulo = (actividad.titulo ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                        return NxOpcion(
                            id: actividad.id,
                            titulo: titulo.isEmpty ? "Actividad \(actividad.id)" : titulo,
                            detalle: actividad.anNumber
                        )
                    },
                    seleccion: actividadId,
                    habilitado: !enviando
                ) { actividadId = $0 }
            }
        }
    }

    private func cargarActividades(_ p: PersonaAsignable) async {
        cargandoActividades = true
        actividadId = nil
        actividades = []
        do {
            actividades = try await CoreRepository.shared.teamBoardUser(userId: p.id).openActivities ?? []
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudieron leer sus actividades")
        }
        cargandoActividades = false
    }

    private func asignar() {
        guard let persona, let actividadId else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                let id = try await ViaticosRepository.shared.asignar(
                    usuarioId: persona.id,
                    actividadId: actividadId,
                    centavos: centavos,
                    categoria: categoria,
                    motivo: motivo
                )
                enviando = false
                if let id {
                    DeshacerCentro.shared.ofrecer(
                        "Viático asignado", tipo: DeshacerCentro.tipoViatico, ids: [id],
                        detalle: "Le avisamos en unos segundos"
                    )
                }
                onCreado()
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo asignar el viático")
            }
        }
    }
}
