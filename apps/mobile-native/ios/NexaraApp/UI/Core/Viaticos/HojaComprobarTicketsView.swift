import PhotosUI
import SwiftUI
import UniformTypeIdentifiers

/// «Comprobar con tickets» (Adam, 18-12-2026). Se toma foto de cada ticket y la API lo lee con IA: total, fecha,
/// comercio. Arriba, cuánto falta por comprobar; al llegar a lo entregado, «Ya comprobaste todos tus gastos,
/// gracias». Si la IA no lee el total, la hoja lo pide y reintenta con la misma foto (la lectura ya quedó en memoria,
/// no se paga dos veces). Se pueden escanear varios tickets seguidos (cada página, uno) y subir el PDF de una factura
/// o del comprobante del banco. Espejo de `HojaComprobarTickets.kt` (Android) y `ComprobarConTickets.tsx` (web).
struct HojaComprobarTicketsView: View {
    let viaticoId: Int
    let onListo: (String?) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var datos: ComprobacionViatico?
    @State private var cargando = true
    @State private var subiendo = false
    @State private var error: String?
    @State private var aviso: String?
    @State private var camara = false
    @State private var escaner = false
    @State private var galeria: PhotosPickerItem?
    @State private var eligiendoPdf = false
    /// «Leyendo 2 de 3…» con varios tickets de un escaneo.
    @State private var progreso: String?
    /// Ticket cuyo total no leyó la IA: se pide escribirlo. Los demás del escaneo esperan en `cola`.
    @State private var pendiente: ArchivoTicket?
    @State private var cola: [ArchivoTicket] = []
    @State private var total = ""
    @State private var cambio = false

    private let repo = ComprobacionTicketsRepository.shared

    var body: some View {
        NxSheet(
            title: "Comprobar con tickets",
            cancelLabel: "Cerrar",
            size: .completa,
            dismissDisabled: subiendo,
            onCancel: { cerrar() }
        ) {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if cargando && datos == nil {
                    ProgressView().frame(maxWidth: .infinity, minHeight: 120)
                } else if let datos {
                    avance(datos.avance)
                    if let pendiente {
                        pedirTotal(pendiente)
                    } else if datos.puedeSubir && !datos.avance.completo {
                        botones
                    }
                    if subiendo {
                        HStack(spacing: NxSpacing.s) {
                            ProgressView()
                            Text(progreso ?? "Leyendo el ticket…").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                        }
                    }
                    if let aviso {
                        Text(aviso)
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.successText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    lista(datos.tickets)
                }
                if let error {
                    NxErrorBlock(message: error, onRetry: datos == nil ? { Task { await cargar() } } : nil)
                }
            }
        }
        .task { await cargar() }
        .onChange(of: galeria) { _, item in
            guard let item else { return }
            Task { await cargarDeGaleria(item) }
        }
        .fileImporter(isPresented: $eligiendoPdf, allowedContentTypes: [.pdf]) { resultado in
            guard case .success(let url) = resultado else { return }
            let acceso = url.startAccessingSecurityScopedResource()
            defer { if acceso { url.stopAccessingSecurityScopedResource() } }
            guard let data = try? Data(contentsOf: url), let archivo = ArchivoTicket.pdf(data, nombre: url.lastPathComponent) else {
                error = "Ese archivo no es un PDF o pesa más de 12 MB."
                return
            }
            subir([archivo], centavos: nil)
        }
        .fullScreenCover(isPresented: $escaner) {
            EscanerDocumentoView(
                onEscaneado: { paginas in
                    escaner = false
                    let archivos = paginas.compactMap { ArchivoTicket.imagen($0) }
                    guard !archivos.isEmpty else {
                        error = "No se pudo leer el escaneo, intenta otra vez."
                        return
                    }
                    subir(archivos, centavos: nil)
                },
                onCancelar: { escaner = false },
                onError: { _ in
                    // Si el escáner falla, la cámara de siempre.
                    escaner = false
                    camara = true
                }
            )
            .ignoresSafeArea()
        }
        .fullScreenCover(isPresented: $camara) {
            GeoPhotoCaptureView(
                title: "Foto del ticket",
                confirmLabel: "Usar esta foto",
                requireLocation: false,
                subtitulo: "Que se vea el total. Aunque esté arrugado, se lee.",
                onConfirm: { capturada in
                    camara = false
                    if let archivo = ArchivoTicket.imagen(capturada.image) { subir([archivo], centavos: nil) }
                    return nil
                },
                onCancel: { camara = false }
            )
        }
    }

    // MARK: Partes

    private func avance(_ a: AvanceComprobacion) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            HStack(alignment: .firstTextBaseline) {
                Text("\(ComprobacionTicketsReglas.pesos(a.comprobado)) de \(ComprobacionTicketsReglas.pesos(a.entregado))")
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                Spacer()
                Text("\(Int(a.porcentaje)) %").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
            ProgressView(value: min(1, max(0, a.porcentaje / 100)))
                .tint(a.completo ? NxColors.success : NxColors.brandText)
            if let mensaje = a.mensaje {
                Text(mensaje)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(a.completo ? NxColors.successText : NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var botones: some View {
        VStack(alignment: .leading, spacing: NxSpacing.s) {
            // Escáner como CamScanner: detecta los bordes del ticket y lo endereza (Adam, 18-12-2026).
            NxPrimaryButton(
                (datos?.tickets.isEmpty ?? true) ? "Escanear ticket" : "Escanear otro ticket",
                systemImage: "doc.viewfinder",
                loading: subiendo,
                enabled: !subiendo
            ) {
                if EscanerDocumentoView.disponible { escaner = true } else { camara = true }
            }
            PhotosPicker(selection: $galeria, matching: .images) {
                Label("Elegir de la galería", systemImage: "photo.on.rectangle")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.brandText)
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            }
            .disabled(subiendo)
            Button { eligiendoPdf = true } label: {
                Label("Subir PDF (factura o banco)", systemImage: "doc.richtext")
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.brandText)
                    .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
            }
            .disabled(subiendo)
            Text("Puedes escanear varios tickets seguidos: cada página es un ticket.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
        }
    }

    private func pedirTotal(_ archivo: ArchivoTicket) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            Text("No se alcanzó a leer el total. Escríbelo tal como viene en el ticket.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.warningText)
                .fixedSize(horizontal: false, vertical: true)
            // Cuál ticket es: con varios escaneados, se enseña el que espera su total.
            if let vista = archivo.vista {
                Image(uiImage: vista)
                    .resizable()
                    .scaledToFit()
                    .frame(maxHeight: 220)
                    .accessibilityLabel("Ticket sin total leído")
            } else if archivo.esPdf {
                Label(archivo.nombre, systemImage: "doc.richtext").font(NxType.bodySmall).foregroundStyle(NxColors.muted)
            }
            if !cola.isEmpty {
                Text("Después de este, \(cola.count) más esperan su total.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            CampoImporte(titulo: "Total del ticket", crudo: $total, ayuda: nil, error: nil, habilitado: !subiendo)
            HStack(spacing: NxSpacing.s) {
                NxPrimaryButton(
                    "Guardar",
                    loading: subiendo,
                    enabled: !subiendo && (Dinero.parsearCentavos(total) ?? 0) > 0,
                    fullWidth: false
                ) {
                    if let c = Dinero.parsearCentavos(total) {
                        pendiente = nil
                        subir([archivo], centavos: c)
                    }
                }
                Button(cola.isEmpty ? "Cancelar" : "Saltar") { siguientePendiente(); total = "" }
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: 44)
                    .disabled(subiendo)
            }
        }
    }

    @ViewBuilder
    private func lista(_ tickets: [TicketComprobacion]) -> some View {
        if tickets.isEmpty {
            Text("Aún no hay tickets. Escanea cada uno (o sube su PDF) y aquí verás cuánto te falta.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        } else {
            VStack(alignment: .leading, spacing: NxSpacing.m) {
                Text("Tus tickets").font(NxType.titleSmall).foregroundStyle(NxColors.fg)
                ForEach(tickets) { t in
                    let estado = ComprobacionTicketsReglas.estado(t.estado)
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(ComprobacionTicketsReglas.pesos(t.monto))
                                .font(NxType.bodyLarge.weight(.semibold))
                                .foregroundStyle(NxColors.fg)
                            Text(t.comercio ?? ComprobacionTicketsReglas.tipo(t.tipo))
                                .font(NxType.bodyMedium)
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(1)
                            Spacer()
                            NxStatusChip(text: estado.texto, tone: estado.tono)
                        }
                        if let nota = ComprobacionTicketsReglas.nota(t) {
                            Text(nota)
                                .font(NxType.bodySmall)
                                .foregroundStyle((t.estado ?? "").uppercased() == "RECHAZADO" ? NxColors.dangerText : NxColors.warningText)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .padding(.vertical, 6)
                }
            }
        }
    }

    // MARK: Acciones

    private func cargar() async {
        cargando = true
        do {
            datos = try await repo.comprobacion(viaticoId: viaticoId)
            error = nil
        } catch {
            self.error = error.toUserMessage(fallback: "No se pudo cargar la comprobación")
        }
        cargando = false
    }

    private func cargarDeGaleria(_ item: PhotosPickerItem) async {
        defer { galeria = nil }
        guard let data = try? await item.loadTransferable(type: Data.self), let imagen = UIImage(data: data),
              let jpeg = CorePhotoProcessing.jpeg(from: imagen) else {
            error = "No se pudo leer la imagen: usa una foto JPG o PNG."
            return
        }
        guard let archivo = ArchivoTicket.imagen(UIImage(data: jpeg) ?? imagen) else { return }
        subir([archivo], centavos: nil)
    }

    private func siguientePendiente() {
        pendiente = cola.first
        cola = Array(cola.dropFirst())
    }

    /// Los tickets de un escaneo, uno tras otro. `centavos` solo cuando se escribió el total del pendiente (uno).
    private func subir(_ archivos: [ArchivoTicket], centavos: Int?) {
        guard !subiendo, !archivos.isEmpty else { return }
        subiendo = true
        error = nil
        aviso = nil
        Task {
            var sinTotal: [ArchivoTicket] = []
            var ultimo: TicketSubido?
            var guardados = 0
            for (i, archivo) in archivos.enumerated() {
                if archivos.count > 1 { progreso = "Leyendo \(i + 1) de \(archivos.count)…" }
                do {
                    ultimo = try await repo.subir(viaticoId: viaticoId, archivo: archivo, centavos: centavos)
                    guardados += 1
                } catch {
                    if ComprobacionTicketsReglas.pideTotal(error) {
                        sinTotal.append(archivo)
                    } else {
                        self.error = error.toUserMessage(fallback: "No se pudo subir el ticket")
                    }
                }
            }
            progreso = nil
            subiendo = false
            // Los que la IA no leyó esperan su total, antes de los que ya estaban en la fila.
            let fila = sinTotal + cola
            pendiente = fila.first
            cola = Array(fila.dropFirst())
            total = ""
            if let ultimo {
                cambio = true
                aviso = ComprobacionTicketsReglas.alGuardarVarios(guardados, ultimo)
                await cargar()
            }
        }
    }

    private func cerrar() {
        onListo(cambio ? aviso : nil)
        dismiss()
    }
}
