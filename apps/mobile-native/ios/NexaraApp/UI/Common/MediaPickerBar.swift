import AVFoundation
import SwiftUI
import PhotosUI
import UIKit
import UniformTypeIdentifiers

struct CapturedMedia: Identifiable {
    let id = UUID()
    let data: Data
    let suggestedName: String
    let mimeType: String
}

/// Barra con 3 acciones: cámara / galería / archivo (PDF/Excel/Word).
struct MediaPickerBar: View {
    var onPicked: ([CapturedMedia]) -> Void
    @State private var showCamera = false
    @State private var showPhotoPicker = false
    @State private var showDocPicker = false
    @State private var photoItems: [PhotosPickerItem] = []
    @State private var importError: String?

    var body: some View {
        HStack(spacing: NxSpacing.s + 2) {
            Button {
                showCamera = true
            } label: {
                Label("Cámara", systemImage: "camera.fill")
            }
            .buttonStyle(.bordered)

            PhotosPicker(
                selection: $photoItems,
                maxSelectionCount: 10,
                matching: .images
            ) {
                Label("Galería", systemImage: "photo.on.rectangle")
            }
            .buttonStyle(.bordered)
            .onChange(of: photoItems) { _, newItems in
                guard !newItems.isEmpty else { return }
                Task {
                    var results: [CapturedMedia] = []
                    for item in newItems {
                        if let data = try? await item.loadTransferable(type: Data.self) {
                            results.append(CapturedMedia(
                                data: data,
                                suggestedName: "photo_\(UUID().uuidString.prefix(8)).jpg",
                                mimeType: "image/jpeg"
                            ))
                        }
                    }
                    if !results.isEmpty { onPicked(results) }
                    photoItems = []
                }
            }

            Button {
                showDocPicker = true
            } label: {
                Label("Archivo", systemImage: "paperclip")
            }
            .buttonStyle(.bordered)
        }
        .controlSize(.large)
        .alert(
            "No se pudo adjuntar",
            isPresented: Binding(get: { importError != nil }, set: { if !$0 { importError = nil } })
        ) {
            Button("Reintentar") {
                importError = nil
                // El aviso tiene que cerrarse antes de volver a presentar el selector.
                Task { @MainActor in
                    showDocPicker = true
                }
            }
            Button("Entendido", role: .cancel) { importError = nil }
        } message: {
            Text(importError ?? "")
        }
        .sheet(isPresented: $showCamera) {
            CameraCaptureView { image in
                showCamera = false
                guard let img = image, let data = img.jpegData(compressionQuality: 0.85) else { return }
                onPicked([CapturedMedia(
                    data: data,
                    suggestedName: "camera_\(UUID().uuidString.prefix(8)).jpg",
                    mimeType: "image/jpeg"
                )])
            }
        }
        .fileImporter(
            isPresented: $showDocPicker,
            allowedContentTypes: [.pdf, .spreadsheet, UTType(filenameExtension: "xlsx") ?? .data, .plainText, .image, .data],
            allowsMultipleSelection: true
        ) { result in
            switch result {
            case .success(let urls):
                var results: [CapturedMedia] = []
                for url in urls {
                    guard url.startAccessingSecurityScopedResource() else { continue }
                    defer { url.stopAccessingSecurityScopedResource() }
                    if let data = try? Data(contentsOf: url) {
                        results.append(CapturedMedia(
                            data: data,
                            suggestedName: url.lastPathComponent,
                            mimeType: mime(forExtension: url.pathExtension)
                        ))
                    }
                }
                if !results.isEmpty { onPicked(results) }
            case .failure(let error):
                if isUserCancellation(error) { break }
                importError = "No se pudo leer el archivo; intenta con otro o vuelve a elegirlo."
            }
        }
    }

    /// Cancelar el selector no es un fallo de lectura: si no, Reintentar no dejaría salir.
    private func isUserCancellation(_ error: Error) -> Bool {
        if error is CancellationError { return true }
        let ns = error as NSError
        return ns.domain == NSCocoaErrorDomain && ns.code == NSUserCancelledError
    }

    private func mime(forExtension ext: String) -> String {
        switch ext.lowercased() {
        case "pdf": return "application/pdf"
        case "xlsx": return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        case "xls": return "application/vnd.ms-excel"
        case "docx": return "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        case "doc": return "application/msword"
        case "png": return "image/png"
        case "jpg", "jpeg": return "image/jpeg"
        default: return "application/octet-stream"
        }
    }
}

/// La cámara del sistema. Con el permiso negado iOS la abre en negro y sin decir nada: ahí se explica y se manda a Ajustes.
struct CameraCaptureView: View {
    var onCaptured: (UIImage?) -> Void
    @State private var negado = [.denied, .restricted].contains(AVCaptureDevice.authorizationStatus(for: .video))

    var body: some View {
        if negado && UIImagePickerController.isSourceTypeAvailable(.camera) {
            SinPermisoDeCamara { onCaptured(nil) }
        } else {
            CamaraDelSistema(onCaptured: onCaptured)
                .ignoresSafeArea()
                .task {
                    // La primera vez pregunta el sistema; si dicen que no, se cambia la vista negra por la explicación.
                    if await !AVCaptureDevice.requestAccess(for: .video) { negado = true }
                }
        }
    }
}

struct SinPermisoDeCamara: View {
    let onCerrar: () -> Void
    @Environment(\.openURL) private var openURL

    var body: some View {
        VStack(spacing: 14) {
            Text("Falta el permiso de cámara")
                .font(NxType.titleMedium)
                .foregroundStyle(NxColors.fg)
            Text("Sin él no se puede tomar la foto. Actívalo en Ajustes › NEXARA › Cámara.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            NxPrimaryButton("Abrir Ajustes") {
                if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
            }
            Button("Ahora no", action: onCerrar)
                .foregroundStyle(NxColors.fg2)
                .frame(minHeight: NxMetrics.minTap)
        }
        .padding(NxSpacing.xl)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(NxColors.surface.ignoresSafeArea())
    }
}

/// Wrapper UIImagePickerController para la cámara. PhotosUI no captura cámara nativa.
private struct CamaraDelSistema: UIViewControllerRepresentable {
    var onCaptured: (UIImage?) -> Void

    func makeUIViewController(context: Context) -> UIImagePickerController {
        let picker = UIImagePickerController()
        picker.sourceType = UIImagePickerController.isSourceTypeAvailable(.camera) ? .camera : .photoLibrary
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ uiViewController: UIImagePickerController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(onCaptured: onCaptured) }

    final class Coordinator: NSObject, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
        let onCaptured: (UIImage?) -> Void
        init(onCaptured: @escaping (UIImage?) -> Void) { self.onCaptured = onCaptured }

        func imagePickerController(_ picker: UIImagePickerController,
                                   didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
            onCaptured(info[.originalImage] as? UIImage)
        }

        func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
            onCaptured(nil)
        }
    }
}
