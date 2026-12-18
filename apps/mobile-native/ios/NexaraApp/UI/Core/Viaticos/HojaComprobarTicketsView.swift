import PhotosUI
import SwiftUI

/// «Comprobar con tickets» (Adam, 18-12-2026). Se toma foto de cada ticket y la API lo lee con IA: total, fecha,
/// comercio. Arriba, cuánto falta por comprobar; al llegar a lo entregado, «Ya comprobaste todos tus gastos,
/// gracias». Si la IA no lee el total, la hoja lo pide y reintenta con la misma foto (la lectura ya quedó en memoria,
/// no se paga dos veces). Espejo de `HojaComprobarTickets.kt` (Android) y `ComprobarConTickets.tsx` (web).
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
    /// Foto cuyo total no leyó la IA: se pide escribirlo.
    @State private var pendiente: CapturedGeoPhoto?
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
                            Text("Leyendo el ticket…").font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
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
        .fullScreenCover(isPresented: $escaner) {
            EscanerDocumentoView(
                onEscaneado: { imagen in
                    escaner = false
                    guard let jpeg = CorePhotoProcessing.jpeg(from: imagen) else {
                        error = "No se pudo leer el escaneo, intenta otra vez."
                        return
                    }
                    subir(CapturedGeoPhoto(image: imagen, jpeg: jpeg, coords: nil, capturedAt: Date()), centavos: nil)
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
                    subir(capturada, centavos: nil)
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
        }
    }

    private func pedirTotal(_ foto: CapturedGeoPhoto) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.m) {
            Text("No se alcanzó a leer el total. Escríbelo tal como viene en el ticket.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.warningText)
                .fixedSize(horizontal: false, vertical: true)
            CampoImporte(titulo: "Total del ticket", crudo: $total, ayuda: nil, error: nil, habilitado: !subiendo)
            HStack(spacing: NxSpacing.s) {
                NxPrimaryButton(
                    "Guardar",
                    loading: subiendo,
                    enabled: !subiendo && (Dinero.parsearCentavos(total) ?? 0) > 0,
                    fullWidth: false
                ) {
                    if let c = Dinero.parsearCentavos(total) { subir(foto, centavos: c) }
                }
                Button("Cancelar") { pendiente = nil; total = "" }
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
            Text("Aún no hay tickets. Toma foto de cada uno y aquí verás cuánto te falta.")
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
        subir(CapturedGeoPhoto(image: UIImage(data: jpeg) ?? imagen, jpeg: jpeg, coords: nil, capturedAt: Date()), centavos: nil)
    }

    private func subir(_ foto: CapturedGeoPhoto, centavos: Int?) {
        guard !subiendo else { return }
        subiendo = true
        error = nil
        aviso = nil
        Task {
            do {
                let r = try await repo.subir(viaticoId: viaticoId, foto: foto, centavos: centavos)
                pendiente = nil
                total = ""
                cambio = true
                aviso = ComprobacionTicketsReglas.alGuardar(r)
                subiendo = false
                await cargar()
            } catch {
                subiendo = false
                if ComprobacionTicketsReglas.pideTotal(error) {
                    pendiente = foto
                } else {
                    self.error = error.toUserMessage(fallback: "No se pudo subir el ticket")
                }
            }
        }
    }

    private func cerrar() {
        onListo(cambio ? aviso : nil)
        dismiss()
    }
}
