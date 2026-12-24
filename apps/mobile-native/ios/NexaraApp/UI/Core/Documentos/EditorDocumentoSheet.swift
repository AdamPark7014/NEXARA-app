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
            actionLabel: "Guardar",
            actionEnabled: falta == nil && !ocupado && (id == nil || hayCambios),
            actionLoading: guardando,
            disabledReason: falta,
            size: .alta,
            dismissDisabled: ocupado || hayCambios,
            onCancel: { if hayCambios { confirmarSalida = true } else { dismiss() } },
            onAction: { Task { await guardar() } }
        ) {
            VStack(alignment: .leading, spacing: 14) {
                Picker("Tipo", selection: $datos.tipo) {
                    ForEach(DocumentosRules.tipos, id: \.clave) { Text($0.nombre).tag($0.clave) }
                }
                .pickerStyle(.menu)
                campo("Asunto", $datos.titulo, "Por ejemplo: Entrega de equipo instalado")
                campo("Para", $datos.destinatario, "Nombre o empresa")
                campo("Atención", $datos.atencion, "Opcional")
                VStack(alignment: .leading, spacing: 6) {
                    Text("De qué es").font(NxV2Type.secundarioFuerte).foregroundStyle(NxColors.fg)
                    Picker("De qué es", selection: $datos.destino) {
                        ForEach(DocumentosRules.destinos, id: \.clave) { Text($0.nombre).tag($0.clave) }
                    }
                    .pickerStyle(.segmented)
                    liga
                }
                VStack(alignment: .leading, spacing: 6) {
                    Text("Contenido").font(NxV2Type.secundarioFuerte).foregroundStyle(NxColors.fg)
                    TextEditor(text: $datos.cuerpo)
                        .frame(minHeight: 160)
                        .padding(8)
                        .scrollContentBackground(.hidden)
                        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
                        .accessibilityLabel("Contenido")
                }
                Text("Empieza un renglón con «## » para un apartado y con «- » para una viñeta. La portada, el folio y la firma los pone NEXARA.")
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                NxSecondaryButton("Vista previa", systemImage: "doc.richtext", loading: armando, enabled: falta == nil && !ocupado, fullWidth: true) {
                    Task { await verComoQueda() }
                }
                if let error { NxErrorBlock(message: error) }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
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
        .task { opciones = await CotizacionesRepository.shared.opcionesDestino() }
    }

    @ViewBuilder
    private var liga: some View {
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
        Picker(titulo, selection: sel) {
            Text("Elige…").tag(Int?.none)
            ForEach(conLaActual(lista)) { Text($0.nombre).tag(Int?.some($0.id)) }
        }
        .pickerStyle(.menu)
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

    private func campo(_ titulo: String, _ texto: Binding<String>, _ ayuda: String) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(titulo).font(NxV2Type.secundarioFuerte).foregroundStyle(NxColors.fg)
            TextField(ayuda, text: texto)
                .textFieldStyle(.plain)
                .padding(12)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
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
