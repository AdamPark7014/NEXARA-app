import PDFKit
import SwiftUI

/// Escribir un documento: uno nuevo, un borrador que ya existe u otro igual a partir de uno (`EditorDocumento.tsx`).
struct EditorDocumentoSheet: View {
    /// `nil` = se crea uno.
    private let id: Int?
    private let inicial: DocumentoDatos
    /// A lo que ya estaba ligado: se conserva en la lista aunque ya no salga (terminado, archivado o sin permiso de verlo).
    private let ligaActual: OpcionDestino?
    private let titulo: String
    private let onListo: (Int) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var datos: DocumentoDatos
    @State private var opciones = OpcionesDestino()
    @State private var guardando = false
    @State private var armando = false
    @State private var pdf: PdfAbierto?
    @State private var confirmarSalida = false
    @State private var error: String?

    init(de documento: DocumentoFila? = nil, otroIgual: Bool = false, onListo: @escaping (Int) -> Void) {
        let datos = documento.map { DocumentosRules.desde($0) } ?? DocumentoDatos()
        id = otroIgual ? nil : documento?.id
        inicial = datos
        ligaActual = (datos.proyectoId ?? datos.servicioClienteId ?? datos.clienteFinalId).flatMap { liga in
            documento.map { OpcionDestino(id: liga, nombre: DocumentosRules.liga($0)) }
        }
        titulo = documento == nil ? "Nuevo documento" : otroIgual ? "Otro igual" : "Editar borrador"
        self.onListo = onListo
        _datos = State(initialValue: datos)
    }

    private var hayCambios: Bool { datos != inicial }
    private var ocupado: Bool { guardando || armando }

    private var falta: String? { DocumentosRules.falta(datos) }

    var body: some View {
        NxSheet(
            title: titulo,
            actionLabel: id == nil ? "Guardar borrador" : "Guardar cambios",
            actionEnabled: falta == nil && !ocupado && (id == nil || hayCambios),
            actionLoading: guardando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: ocupado || hayCambios,
            onCancel: { if hayCambios { confirmarSalida = true } else { dismiss() } },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                NxFormChips(
                    header: "Tipo",
                    opciones: DocumentosRules.tipos.map { NxOpcion(id: $0.clave, titulo: $0.nombre) },
                    seleccion: datos.tipo
                ) { datos.tipo = $0 }
                NxOutlinedCampo(label: "Asunto", text: $datos.titulo, fondoEtiqueta: NxColors.elevada)
                VStack(alignment: .leading, spacing: 14) {
                    NxFormChips(
                        header: "Va ligado a",
                        opciones: DocumentosRules.destinos.map { NxOpcion(id: $0.clave, titulo: $0.clave == "OPERATIVO" ? "Cliente" : $0.nombre) },
                        seleccion: datos.destino
                    ) { datos.destino = $0 }
                    liga
                }
                NxOutlinedCampo(label: "Para (empresa o persona, opcional)", text: $datos.destinatario, capitalization: .words, fondoEtiqueta: NxColors.elevada)
                NxOutlinedCampo(label: "Atención (opcional)", text: $datos.atencion, capitalization: .words, fondoEtiqueta: NxColors.elevada)
                NxOutlinedCampo(label: "Contenido", text: $datos.cuerpo, multiline: true, minLines: 8, fondoEtiqueta: NxColors.elevada)
                Text("Empieza un renglón con «## » para un apartado y con «- » para una viñeta. La portada, el folio y la firma los pone NEXARA.")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                NxSecondaryButton("Vista previa", systemImage: "doc.richtext", loading: armando, enabled: falta == nil && !ocupado, fullWidth: true) {
                    Task { await verComoQueda() }
                }
                if let error { NxErrorBlock(message: error) }
            }
        }
        .sheet(item: $pdf) { p in
            NavigationStack {
                PDFViewerScreen(title: p.titulo, data: p.data)
                    .navigationTitle(p.titulo)
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { pdf = nil } }
                    }
            }
        }
        .confirmationDialog("¿Salir sin guardar?", isPresented: $confirmarSalida, titleVisibility: .visible) {
            Button("Salir", role: .destructive) { dismiss() }
            Button("Seguir escribiendo", role: .cancel) {}
        } message: {
            Text("Los cambios que no guardaste se pierden.")
        }
        .task { await leerOpciones() }
    }

    @MainActor
    private func leerOpciones() async { opciones = await CotizacionesRepository.shared.opcionesDestino() }

    @ViewBuilder
    private var liga: some View {
        if let destino = DestinoGasto(rawValue: datos.destino), opciones.fallo(destino) {
            NxAvisoDeApoyo([destino.lista]) { Task { await leerOpciones() } }
        }
        switch datos.destino {
        case "PROYECTO": selector("Proyecto", opciones.proyectos, $datos.proyectoId)
        case "SERVICIO": selector("Cliente de servicio", opciones.clientes, $datos.servicioClienteId)
        case "OPERATIVO": selector("Cliente final", opciones.clientesFinales, $datos.clienteFinalId)
        default:
            Text("No es de ningún cliente: queda como documento interno.")
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.fg2)
        }
    }

    private func selector(_ titulo: String, _ lista: [OpcionDestino], _ sel: Binding<Int?>) -> some View {
        let opciones = conLaActual(lista)
        return ElegirEnMenu(etiqueta: titulo, valor: opciones.first { $0.id == sel.wrappedValue }?.nombre, vacio: "Elegir") {
            ForEach(opciones) { o in Button(o.nombre) { sel.wrappedValue = o.id } }
        }
    }

    private func conLaActual(_ lista: [OpcionDestino]) -> [OpcionDestino] {
        guard let ligaActual, datos.destino == inicial.destino, !lista.contains(where: { $0.id == ligaActual.id }) else { return lista }
        return [ligaActual] + lista
    }

    private func verComoQueda() async {
        armando = true
        error = nil
        defer { armando = false }
        do {
            let bytes = try await DocumentosRepository.vistaPrevia(datos)
            guard PDFDocument(data: bytes) != nil else {
                error = "El archivo que mandó el servidor no es un PDF."
                return
            }
            pdf = PdfAbierto(titulo: "Vista previa", data: bytes)
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo armar la vista previa")
        }
    }

    private func guardar() async {
        guard falta == nil, !guardando else { return }
        guardando = true
        error = nil
        defer { guardando = false }
        do {
            let guardado: Int
            if let id {
                try await DocumentosRepository.guardar(id, datos)
                guardado = id
            } else {
                guardado = try await DocumentosRepository.crear(datos)
            }
            NxHaptics.exito()
            onListo(guardado)
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo guardar el documento")
        }
    }
}
