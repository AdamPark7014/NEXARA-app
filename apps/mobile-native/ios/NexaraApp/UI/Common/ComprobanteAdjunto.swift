import SwiftUI
import PhotosUI
import UIKit
import UniformTypeIdentifiers

// Comprobante de un pago (20-12-2026): casi siempre llega como PDF del banco, no como foto. Antes las pantallas de pago
// solo ofrecían la cámara; ahora además se puede adjuntar un archivo (PDF o imagen) o elegir de la galería.
//
// Misma regla que el API (`extensionComprobante` de `nomina-pago.service.ts` y `PATCH expenses/:id/pagado`): PDF, JPG,
// PNG o WebP, de 10 MB como máximo, reconocidos por sus primeros bytes y no por el nombre. Lo demás (HEIC de la galería,
// por ejemplo) se pasa a JPEG en el teléfono antes de mandarlo.

/// Un comprobante listo para mandar como parte `comprobante` de un multipart.
struct ComprobanteAdjunto {
    let data: Data
    let nombre: String
    let mimeType: String

    var esPdf: Bool { mimeType == "application/pdf" }

    /// Vista previa de una imagen; un PDF no tiene (se enseña su nombre y su peso).
    var miniatura: UIImage? { esPdf ? nil : UIImage(data: data) }

    /// Para `ApiClient.uploadMultipartFiles(files:)`.
    func parte(campo: String) -> (field: String, data: Data, fileName: String, mimeType: String) {
        (field: campo, data: data, fileName: nombre, mimeType: mimeType)
    }
}

enum ComprobanteReglas {
    /// Mismo tope del API (10 MB).
    static let maxBytes = 10 * 1024 * 1024

    enum Formato {
        case pdf, jpeg, png, webp

        var mimeType: String {
            switch self {
            case .pdf: return "application/pdf"
            case .jpeg: return "image/jpeg"
            case .png: return "image/png"
            case .webp: return "image/webp"
            }
        }

        var extensionDeArchivo: String {
            switch self {
            case .pdf: return "pdf"
            case .jpeg: return "jpg"
            case .png: return "png"
            case .webp: return "webp"
            }
        }
    }

    /// El formato por los primeros bytes (el nombre y el tipo que diga el selector pueden mentir).
    static func formato(de data: Data) -> Formato? {
        let b = [UInt8](data.prefix(12))
        guard b.count >= 12 else { return nil }
        if b[0] == 0x25, b[1] == 0x50, b[2] == 0x44, b[3] == 0x46 { return .pdf }          // %PDF
        if b[0] == 0xFF, b[1] == 0xD8, b[2] == 0xFF { return .jpeg }
        if b[0] == 0x89, b[1] == 0x50, b[2] == 0x4E, b[3] == 0x47 { return .png }
        if b[0] == 0x52, b[1] == 0x49, b[2] == 0x46, b[3] == 0x46,                            // RIFF....WEBP
           b[8] == 0x57, b[9] == 0x45, b[10] == 0x42, b[11] == 0x50 { return .webp }
        return nil
    }

    /// `nil` si sirve; si no, el motivo en palabras de la persona.
    static func validar(_ data: Data) -> String? {
        if data.isEmpty { return "El archivo está vacío" }
        if data.count > maxBytes { return "El comprobante pesa más de 10 MB" }
        if formato(de: data) == nil { return "El comprobante debe ser PDF o imagen (JPG, PNG o WebP)" }
        return nil
    }

    /// Nombre sin ruta ni caracteres raros y con la extensión del formato real.
    static func nombreSeguro(_ nombre: String?, formato: Formato) -> String {
        let base = ((nombre ?? "") as NSString).deletingPathExtension
        var limpio = ""
        for escalar in base.unicodeScalars {
            if CharacterSet.alphanumerics.contains(escalar) {
                limpio.unicodeScalars.append(escalar)
            } else {
                limpio.append("-")
            }
        }
        limpio = limpio.trimmingCharacters(in: CharacterSet(charactersIn: "-"))
        let corto = String(limpio.prefix(60))
        return (corto.isEmpty ? "comprobante" : corto) + "." + formato.extensionDeArchivo
    }

    /// Foto de la cámara de la app: ya es JPEG.
    static func desde(foto: CapturedGeoPhoto) -> ComprobanteAdjunto {
        ComprobanteAdjunto(data: foto.jpeg, nombre: "comprobante.jpg", mimeType: "image/jpeg")
    }

    /// Bytes de un archivo o de la galería. Un PDF, JPG, PNG o WebP pasa tal cual; cualquier otra imagen (HEIC…) se
    /// pasa a JPEG. Devuelve el motivo si no sirve.
    static func armar(data: Data, nombre: String?) -> Result<ComprobanteAdjunto, ComprobanteError> {
        if data.isEmpty { return .failure(ComprobanteError("El archivo está vacío")) }
        if let f = formato(de: data) {
            if data.count > maxBytes { return .failure(ComprobanteError("El comprobante pesa más de 10 MB")) }
            return .success(ComprobanteAdjunto(data: data, nombre: nombreSeguro(nombre, formato: f), mimeType: f.mimeType))
        }
        guard let imagen = UIImage(data: data), let jpeg = comprimir(imagen) else {
            return .failure(ComprobanteError("El comprobante debe ser PDF o imagen (JPG, PNG o WebP)"))
        }
        return .success(ComprobanteAdjunto(data: jpeg, nombre: nombreSeguro(nombre, formato: .jpeg), mimeType: "image/jpeg"))
    }

    /// JPEG que cabe en el tope: baja la calidad y, si aun así pesa de más, el tamaño.
    static func comprimir(_ imagen: UIImage) -> Data? {
        var actual = imagen
        for _ in 0..<3 {
            for calidad in [0.85, 0.7, 0.5] as [CGFloat] {
                if let datos = actual.jpegData(compressionQuality: calidad), datos.count <= maxBytes { return datos }
            }
            let nuevo = CGSize(width: actual.size.width / 2, height: actual.size.height / 2)
            guard nuevo.width >= 400 else { break }
            let renderer = UIGraphicsImageRenderer(size: nuevo)
            let origen = actual
            actual = renderer.image { _ in origen.draw(in: CGRect(origin: .zero, size: nuevo)) }
        }
        return nil
    }

    static func pesoLegible(_ bytes: Int) -> String {
        if bytes >= 1024 * 1024 { return String(format: "%.1f MB", Double(bytes) / 1_048_576) }
        return "\(max(1, bytes / 1024)) KB"
    }
}

struct ComprobanteError: Error, LocalizedError {
    let mensaje: String
    init(_ mensaje: String) { self.mensaje = mensaje }
    var errorDescription: String? { mensaje }
}

/// El campo «Comprobante» de un formulario de pago: tomar foto, elegir de la galería o adjuntar un archivo (PDF o
/// imagen). La cámara en vivo la abre quien lo usa (`onTomarFoto`), porque cada pantalla ya tiene la suya; la galería y
/// el selector de archivos viven aquí.
struct ComprobanteCampo: View {
    let titulo: String
    var pista: String? = nil
    @Binding var adjunto: ComprobanteAdjunto?
    var habilitado: Bool = true
    var quitar = "Quitar comprobante"
    let onTomarFoto: () -> Void

    @State private var verArchivos = false
    @State private var verGaleria = false
    @State private var elegido: PhotosPickerItem?
    @State private var cargando = false
    @State private var problema: String?

    var body: some View {
        NxPanelShell {
            VStack(alignment: .leading, spacing: 10) {
                NxSectionHeader(title: titulo, subtitle: pista)
                if let adjunto {
                    vistaPrevia(adjunto)
                }
                if let problema {
                    Text(problema)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.dangerText)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityIdentifier("comprobante-problema")
                }
                NxSecondaryButton(
                    adjunto == nil ? "Tomar foto" : "Tomar otra",
                    systemImage: "camera.fill",
                    enabled: habilitado && !cargando,
                    fullWidth: true,
                    action: onTomarFoto
                )
                .accessibilityLabel("\(adjunto == nil ? "Tomar foto" : "Tomar otra"): \(titulo)")
                NxSecondaryButton(
                    "Elegir de fotos",
                    systemImage: "photo.on.rectangle",
                    loading: cargando,
                    enabled: habilitado,
                    fullWidth: true
                ) { verGaleria = true }
                .accessibilityIdentifier("comprobante-galeria")
                NxSecondaryButton(
                    "Adjuntar archivo (PDF o imagen)",
                    systemImage: "paperclip",
                    enabled: habilitado && !cargando,
                    fullWidth: true
                ) { verArchivos = true }
                .accessibilityIdentifier("comprobante-archivo")
                if adjunto != nil {
                    NxSecondaryButton(
                        quitar,
                        systemImage: "trash",
                        enabled: habilitado && !cargando,
                        fullWidth: true,
                        tint: NxColors.dangerText
                    ) {
                        adjunto = nil
                        problema = nil
                    }
                }
            }
        }
        .photosPicker(isPresented: $verGaleria, selection: $elegido, matching: .images)
        .onChange(of: elegido) { _, item in
            guard let item else { return }
            elegido = nil
            Task { await cargarDeGaleria(item) }
        }
        .fileImporter(isPresented: $verArchivos, allowedContentTypes: [.pdf, .image]) { resultado in
            switch resultado {
            case .success(let url):
                Task { await cargarDeArchivo(url) }
            case .failure(let error):
                let ns = error as NSError
                if ns.domain == NSCocoaErrorDomain && ns.code == NSUserCancelledError { return }
                problema = "No se pudo leer el archivo; intenta con otro."
            }
        }
    }

    @ViewBuilder
    private func vistaPrevia(_ a: ComprobanteAdjunto) -> some View {
        if let imagen = a.miniatura {
            Color.clear
                .frame(maxWidth: .infinity)
                .frame(height: 160)
                .overlay {
                    Image(uiImage: imagen)
                        .resizable()
                        .scaledToFill()
                }
                .clipShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
                .accessibilityElement()
                .accessibilityLabel("Comprobante adjunto: imagen")
        } else {
            HStack(spacing: 10) {
                Image(systemName: "doc.richtext.fill")
                    .font(.system(size: 22, weight: .regular))
                    .foregroundStyle(NxColors.brandText)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(a.nombre)
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .truncationMode(.middle)
                    Text("PDF · \(ComprobanteReglas.pesoLegible(a.data.count))")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                }
                Spacer(minLength: 0)
            }
            .padding(12)
            .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
            .accessibilityElement(children: .combine)
            .accessibilityLabel("Comprobante adjunto: PDF \(a.nombre)")
        }
    }

    private func cargarDeGaleria(_ item: PhotosPickerItem) async {
        cargando = true
        problema = nil
        defer { cargando = false }
        do {
            guard let crudo = try await item.loadTransferable(type: Data.self) else {
                problema = "No se pudo leer la imagen."
                return
            }
            // Fuera del hilo principal: una foto de 48 MP tarda en recomprimirse.
            let resultado = await Task.detached(priority: .userInitiated) {
                ComprobanteReglas.armar(data: crudo, nombre: "foto")
            }.value
            switch resultado {
            case .success(let listo): adjunto = listo
            case .failure(let e): problema = e.mensaje
            }
        } catch {
            problema = "No se pudo leer la imagen."
        }
    }

    private func cargarDeArchivo(_ url: URL) async {
        cargando = true
        problema = nil
        defer { cargando = false }
        let resultado = await Task.detached(priority: .userInitiated) { () -> Result<ComprobanteAdjunto, ComprobanteError> in
            let conAcceso = url.startAccessingSecurityScopedResource()
            defer { if conAcceso { url.stopAccessingSecurityScopedResource() } }
            if let peso = try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize, peso > ComprobanteReglas.maxBytes {
                return .failure(ComprobanteError("El comprobante pesa más de 10 MB"))
            }
            guard let datos = try? Data(contentsOf: url) else {
                return .failure(ComprobanteError("No se pudo leer el archivo; intenta con otro."))
            }
            return ComprobanteReglas.armar(data: datos, nombre: url.lastPathComponent)
        }.value
        switch resultado {
        case .success(let listo): adjunto = listo
        case .failure(let e): problema = e.mensaje
        }
    }
}
