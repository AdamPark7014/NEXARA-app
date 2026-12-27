import SwiftUI

/// «Pedir viático» (Android `NuevoViaticoScreen`): cuánto, de qué es (proyecto,
/// servicio u operativo), en qué y para qué. El ticket es opcional (24-12-2026): se pide antes de gastar y los tickets se suben al
/// comprobar; quien ya gastó puede mandarlo de una vez.
///
/// La foto se toma con la **misma cámara en vivo de las evidencias**
/// (`GeoPhotoCaptureView`); no hay galería.
///
/// El reparto entre actividades no está aquí a propósito: viaja en el detalle,
/// porque un multipart no lleva listas anidadas y porque a menudo se sabe qué
/// visitas cubrió el viaje solo al volver.
///
/// Es una `NxSheet` (SISTEMA-APPS, ronda 2): «Cancelar» arriba a la izquierda y «Pedir» arriba a la derecha,
/// que dice por qué está apagado. «¿En qué?» son `NxFormChips` (selección visible) y el proyecto o el
/// cliente de servicio, una fila que abre su propia hoja.
struct NuevoViaticoView: View {
    /// Recibe el mensaje que hay que enseñar (enviado, o en cola sin conexión).
    let onCreado: (String) -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var importe = ""
    /// Sin elegir al abrir: con «Comidas» puesta de antemano, el taxi se iba a comidas.
    @State private var categoriaElegida = ""
    @State private var motivo = ""
    @State private var destino: DestinoGasto?
    @State private var eleccion: OpcionDestino?
    @State private var foraneo = false
    @State private var opciones: OpcionesDestino?
    @State private var rubros = DestinoGastoRules.rubros(foraneo: false)
    @State private var ticket: CapturedGeoPhoto?
    @State private var camara = false
    @State private var enviando = false
    @State private var error: String?

    private var centavos: Int { Dinero.parsearCentavos(importe) ?? 0 }
    private var categoria: String { rubros.contains { $0.clave == categoriaElegida } ? categoriaElegida : "" }
    private var proyectoId: Int? { destino == .proyecto ? eleccion?.id : nil }
    private var clienteId: Int? { destino == .servicio ? eleccion?.id : nil }
    private var elegido: DestinoElegido? {
        DestinoGastoRules.elegido(destino, proyectoId: proyectoId, clienteId: clienteId, foraneo: foraneo)
    }

    private var completo: Bool {
        centavos > 0 && !motivo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && elegido != nil && !categoria.isEmpty
    }

    /// Lo primero que falta, en una frase: es lo que dice «Pedir» mientras esté apagado.
    private var falta: String? {
        if importe.trimmingCharacters(in: .whitespaces).isEmpty || centavos <= 0 { return "Captura cuánto necesitas" }
        if let f = DestinoGastoRules.falta(destino, proyectoId: proyectoId, clienteId: clienteId) { return f }
        if motivo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Escribe el motivo" }
        if categoria.isEmpty { return "Elige el tipo de gasto" }
        return nil
    }

    @MainActor
    private func leerOpciones() async { opciones = await ViaticosRepository.shared.opcionesDestino() }

    var body: some View {
        NxSheet(
            title: "Pedir viático",
            actionLabel: "Pedir viático",
            actionEnabled: completo && !enviando,
            actionLoading: enviando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: enviando,
            onCancel: { dismiss() },
            onAction: { pedir() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                VStack(alignment: .leading, spacing: NxSpacing.m) {
                    CampoImporte(
                        titulo: "¿Cuánto?",
                        crudo: $importe,
                        ayuda: "Lo que necesitas, con centavos.",
                        error: nil,
                        habilitado: !enviando
                    )
                    CampoDelineado(
                        etiqueta: "Motivo",
                        texto: $motivo,
                        multilinea: true,
                        minLineas: 2,
                        habilitado: !enviando
                    )
                }

                SeccionDestinoGasto(
                    destino: $destino,
                    eleccion: $eleccion,
                    foraneo: $foraneo,
                    opciones: opciones,
                    habilitado: !enviando,
                    titulo: "Cargo a"
                ) { Task { await leerOpciones() } }

                NxFormChips(
                    header: "Tipo de gasto",
                    opciones: rubros.map { NxOpcion(id: $0.clave, titulo: $0.etiqueta) },
                    seleccion: categoria,
                    habilitado: !enviando
                ) { categoriaElegida = $0 }

                GrupoDeFotoViatico(
                    titulo: "Foto del ticket (opcional)",
                    pie: "Solo si ya gastaste. Si no, súbelo cuando compruebes.",
                    foto: ticket,
                    textoTomar: "Tomar foto del ticket",
                    habilitado: !enviando,
                    onTomar: { camara = true }
                )

                if let error {
                    NxErrorBlock(message: error)
                }

                Text("Lo autorizan project manager y dirección; después administración te deposita. Sin señal, se guarda en el teléfono y se manda solo.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .task { await leerOpciones() }
        .task(id: foraneo) { rubros = await ViaticosRepository.shared.rubros(foraneo: foraneo) }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Foto del ticket",
                confirmLabel: "Usar esta foto",
                // Un ticket se fotografía donde caiga —gasolinera, caseta,
                // sótano—: la ubicación viaja si la hay, pero no bloquea el gasto.
                requireLocation: false,
                onConfirm: { foto in
                    ticket = foto
                    camara = false
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    // MARK: Datos

    /// Mientras falle, la pantalla se queda con lo que la persona tecleó.
    private func pedir() {
        guard completo, let elegido, !enviando else { return }
        enviando = true
        error = nil
        Task {
            do {
                let alta = try await ViaticosRepository.shared.crear(
                    centavos: centavos,
                    motivo: motivo,
                    categoria: categoria,
                    destino: elegido,
                    ticket: ticket
                )
                enviando = false
                if let id = alta.id {
                    // El aviso de abajo dice «Solicitud enviada» con su «Deshacer» de 5 s.
                    DeshacerCentro.shared.ofrecer("Solicitud de viático enviada", tipo: DeshacerCentro.tipoViatico, ids: [id])
                    onCreado("")
                } else {
                    onCreado(
                        alta.encolado
                            ? "Sin conexión: tu viático quedó en la cola y sale solo al volver la señal."
                            : "Viático solicitado"
                    )
                }
                dismiss()
            } catch {
                enviando = false
                self.error = error.toUserMessage(fallback: "No se pudo pedir el viático")
            }
        }
    }
}
