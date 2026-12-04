import SwiftUI

/// «Pedir viático» (Android `NuevoViaticoScreen`): cuánto, en qué, el concepto,
/// la actividad y la foto del ticket.
///
/// La foto se toma con la **misma cámara en vivo de las evidencias**
/// (`GeoPhotoCaptureView`); no hay galería. El servidor exige evidencia, así que
/// sin ella no se manda nada.
///
/// El reparto entre actividades no está aquí a propósito: viaja en el detalle,
/// porque un multipart no lleva listas anidadas y porque a menudo se sabe qué
/// visitas cubrió el viaje solo al volver.
///
/// Es una `NxSheet` (SISTEMA-APPS, ronda 2): «Cancelar» arriba a la izquierda y «Pedir» arriba a la derecha,
/// que dice por qué está apagado. «¿En qué?» es una `NxChoiceList` (selección visible) y la actividad, una
/// fila que abre su propia hoja.
struct NuevoViaticoView: View {
    /// Recibe el mensaje que hay que enseñar (enviado, o en cola sin conexión).
    let onCreado: (String) -> Void

    @Environment(\.dismiss) private var dismiss

    @State private var importe = ""
    @State private var categoria = Viatico.categorias.first?.clave ?? "COMBUSTIBLE"
    @State private var motivo = ""
    @State private var actividad: MyActivityItem?
    @State private var actividades: [MyActivityItem] = []
    @State private var ticket: CapturedGeoPhoto?
    @State private var camara = false
    @State private var eligiendoActividad = false
    @State private var enviando = false
    @State private var error: String?

    private var centavos: Int { Dinero.parsearCentavos(importe) ?? 0 }

    private var completo: Bool {
        centavos > 0 && !motivo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && ticket != nil
    }

    /// Lo primero que falta, en una frase: es lo que dice «Pedir» mientras esté apagado.
    private var falta: String? {
        if importe.trimmingCharacters(in: .whitespaces).isEmpty || centavos <= 0 { return "Captura cuánto gastaste" }
        if motivo.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Di en qué se gastó" }
        if ticket == nil { return "Falta la foto del ticket" }
        return nil
    }

    var body: some View {
        NxSheet(
            title: "Pedir viático",
            actionLabel: "Pedir",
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
                        ayuda: "Lo que pusiste de tu bolsa, con centavos.",
                        error: nil,
                        habilitado: !enviando
                    )
                    CampoDelineado(
                        etiqueta: "Concepto",
                        texto: $motivo,
                        multilinea: true,
                        minLineas: 2,
                        habilitado: !enviando
                    )
                }

                NxFormGroup(header: "¿En qué?") {
                    NxChoiceList(
                        opciones: Viatico.categorias.map { NxOpcion(id: $0.clave, titulo: $0.etiqueta) },
                        seleccion: categoria,
                        habilitado: !enviando
                    ) { categoria = $0 }
                }

                selectorActividad

                GrupoDeFotoViatico(
                    titulo: "Foto del ticket",
                    pie: "Obligatoria: es el comprobante del gasto.",
                    foto: ticket,
                    textoTomar: "Tomar foto del ticket",
                    habilitado: !enviando,
                    onTomar: { camara = true }
                )

                if let error {
                    NxErrorBlock(message: error)
                }

                Text("Sin señal se guarda en la cola con su foto y sale solo al volver la red.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .task { await cargarActividades() }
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
        .sheet(isPresented: $eligiendoActividad) {
            HojaElegirActividadViatico(
                titulo: "¿A qué actividad se carga?",
                pista: "Si el viaje cubrió varias, elige una ahora y repártelo después desde el detalle.",
                actividades: actividades,
                textoVacio: "No traes actividades abiertas."
            ) { item in
                actividad = item
                eligiendoActividad = false
            }
        }
    }

    // MARK: Piezas

    /// Qué actividad carga el gasto (Android `SelectorActividad`). Opcional: hay viáticos que no son de
    /// ninguna. Una fila con la actividad (o «Sin actividad») y, si hay una elegida, «Quitar».
    private var selectorActividad: some View {
        NxFormGroup(header: "Actividad (opcional)") {
            NxFormRow(
                actividad.map { ViaticoTextos.etiqueta($0) } ?? "Sin actividad",
                onClick: { eligiendoActividad = true }
            ) {
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .disabled(enviando)
            if actividad != nil {
                NxInsetDivider()
                NxFormRow("Quitar la actividad", onClick: { actividad = nil }) {
                    Image(systemName: "xmark")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.dangerText)
                        .accessibilityHidden(true)
                }
                .disabled(enviando)
            }
        }
    }

    // MARK: Datos

    /// Aparte: sin actividades se puede pedir igual un viático suelto.
    private func cargarActividades() async {
        if let abiertas = try? await CoreRepository.shared.myActivities().open {
            actividades = abiertas
        }
    }

    /// Mientras falle, la pantalla se queda con lo que la persona tecleó.
    private func pedir() {
        guard completo, let ticket, !enviando else { return }
        enviando = true
        error = nil
        Task {
            do {
                let alta = try await ViaticosRepository.shared.crear(
                    centavos: centavos,
                    motivo: motivo,
                    categoria: categoria,
                    actividadId: actividad?.id,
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
                            ? "Sin conexión: tu viático quedó en la cola con su foto y sale solo al volver la señal."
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
