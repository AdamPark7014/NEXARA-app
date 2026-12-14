import SwiftUI

/// Lo que decide «Asignar viático». Espejo de `AsignarViaticoRules.kt`.
enum AsignarViaticoRules {
    /// Persona, a qué se carga (proyecto, servicio u operativo), importe y concepto.
    static func completo(personaId: Int?, destino: DestinoElegido?, centavos: Int, motivo: String) -> Bool {
        personaId != nil && destino != nil && centavos > 0
            && !motivo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
    }

    static func filtrar(_ personas: [PersonaAsignable], consulta: String) -> [PersonaAsignable] {
        let q = consulta.trimmingCharacters(in: .whitespaces).lowercased()
        return q.isEmpty ? personas : personas.filter { $0.nombre.lowercased().contains(q) }
    }
}

/// Dirección le asigna un viático a alguien, cargado a un proyecto, a un servicio u operativo.
///
/// Es una `NxSheet` (SISTEMA-APPS, ronda 2): «Cancelar» arriba a la izquierda y «Asignar» arriba a la
/// derecha, que dice qué falta mientras esté apagado. Persona, destino y tipo de gasto se eligen en una
/// `NxChoiceList` (filas con separador, la elegida con paloma y fondo suave): nada de renglones de texto
/// sueltos ni chips a todo lo ancho.
struct AsignarViaticoView: View {
    let onCreado: () -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var personas: [PersonaAsignable] = []
    @State private var cargandoPersonas = true
    @State private var consulta = ""
    @State private var persona: PersonaAsignable?
    @State private var destino: DestinoGasto?
    @State private var eleccion: OpcionDestino?
    @State private var foraneo = false
    @State private var opciones: OpcionesDestino?
    @State private var rubros = DestinoGastoRules.rubros(foraneo: false)
    @State private var importe = ""
    @State private var categoriaElegida = "ALIMENTACION"
    @State private var motivo = ""
    @State private var enviando = false
    @State private var error: String?

    private var centavos: Int { Dinero.parsearCentavos(importe) ?? 0 }

    private var categoria: String { DestinoGastoRules.rubroVigente(categoriaElegida, en: rubros) }
    private var proyectoId: Int? { destino == .proyecto ? eleccion?.id : nil }
    private var clienteId: Int? { destino == .servicio ? eleccion?.id : nil }
    private var elegido: DestinoElegido? {
        DestinoGastoRules.elegido(destino, proyectoId: proyectoId, clienteId: clienteId, foraneo: foraneo)
    }

    private var completo: Bool {
        AsignarViaticoRules.completo(personaId: persona?.id, destino: elegido, centavos: centavos, motivo: motivo)
    }

    /// Lo primero que falta, en una frase: es lo que dice «Asignar» mientras esté apagado.
    private var falta: String? {
        if persona == nil { return "Elige a quién se le asigna" }
        if let f = DestinoGastoRules.falta(destino, proyectoId: proyectoId, clienteId: clienteId) { return f }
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

                if persona != nil {
                    SeccionDestinoGasto(
                        destino: $destino,
                        eleccion: $eleccion,
                        foraneo: $foraneo,
                        opciones: opciones,
                        habilitado: !enviando
                    )

                    VStack(alignment: .leading, spacing: NxSpacing.m) {
                        CampoImporte(titulo: "¿Cuánto?", crudo: $importe, ayuda: nil, error: nil, habilitado: !enviando)
                        CampoDelineado(etiqueta: "Concepto", texto: $motivo, error: nil, multilinea: true, minLineas: 2, habilitado: !enviando)
                    }

                    NxFormGroup(header: "¿En qué?") {
                        NxChoiceList(
                            opciones: rubros.map { NxOpcion(id: $0.clave, titulo: $0.etiqueta) },
                            seleccion: categoria,
                            habilitado: !enviando
                        ) { categoriaElegida = $0 }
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
        .task { opciones = await ViaticosRepository.shared.opcionesDestino() }
        .task(id: foraneo) { rubros = await ViaticosRepository.shared.rubros(foraneo: foraneo) }
    }

    // MARK: Piezas

    /// La persona: sin elegir, su búsqueda y la lista; elegida, una fila con «Cambiar».
    @ViewBuilder
    private var quien: some View {
        if let persona {
            NxFormGroup(header: "¿A quién?") {
                NxFormRow(persona.nombre, onClick: {
                    self.persona = nil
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
                        }
                    }
                }
            }
        }
    }

    private func asignar() {
        guard let persona, let elegido else { return }
        enviando = true
        error = nil
        Task { @MainActor in
            do {
                let id = try await ViaticosRepository.shared.asignar(
                    usuarioId: persona.id,
                    destino: elegido,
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
