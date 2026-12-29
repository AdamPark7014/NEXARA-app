import CoreImage
import PhotosUI
import SwiftUI
import UIKit
import Vision

// MARK: - Mis stickers

/// La hoja «Stickers»: los propios, crear uno desde una foto y quitar los que ya no se quieren. Tocar uno lo manda.
struct ChatStickersSheet: View {
    @ObservedObject var store: ChatStore
    let onEnviar: (ChatStickerPropio) -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var editando = false
    @State private var eligiendo = false
    @State private var elegida: PhotosPickerItem?
    @State private var foto: UIImage?
    @State private var recorte = ChatRecorte()
    @State private var falla: String?

    var body: some View {
        NxSheet(
            title: foto == nil ? "Stickers" : "Crear sticker",
            cancelLabel: foto == nil ? "Cerrar" : "Atrás",
            actionLabel: foto == nil ? nil : "Crear",
            actionEnabled: !recorte.quitandoFondo,
            actionLoading: store.creandoSticker,
            size: .alta,
            swipeDisabled: foto != nil,
            onCancel: { if foto == nil { dismiss() } else { foto = nil } },
            onAction: foto == nil ? nil : { crear() }
        ) {
            if let foto {
                ChatRecortarSticker(foto: foto, recorte: $recorte, falla: $falla)
                if let error = falla ?? store.stickersError { NxErrorBlock(message: error) }
            } else {
                coleccion
            }
        }
        .task { await store.cargarStickers() }
        .photosPicker(isPresented: $eligiendo, selection: $elegida, matching: .images)
        .onChange(of: elegida) { _, item in
            guard let item else { return }
            elegida = nil
            falla = nil
            Task {
                guard let datos = try? await item.loadTransferable(type: Data.self), let leida = ChatRecorte.leer(datos) else {
                    falla = "No se pudo leer esa foto. Prueba con otra."
                    return
                }
                recorte = ChatRecorte()
                foto = leida
            }
        }
    }

    @ViewBuilder
    private var coleccion: some View {
        if let stickers = store.stickers {
            VStack(alignment: .leading, spacing: 12) {
                if let error = falla ?? store.stickersError { NxErrorBlock(message: error) }
                HStack {
                    Text(stickers.isEmpty ? "Hazlos con tus fotos y mándalos de un toque." : "Mis stickers")
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                    Spacer(minLength: 8)
                    if !stickers.isEmpty {
                        Button(editando ? "Listo" : "Editar") { editando.toggle() }.buttonStyle(ChatTextButtonStyle())
                    }
                }
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 76), spacing: 8)], spacing: 8) {
                    Button { eligiendo = true } label: {
                        // El cuadro manda y el texto va encima: al revés, el botón se quedaba del alto del texto.
                        RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
                            .fill(NxColors.brandSoft)
                            .aspectRatio(1, contentMode: .fit)
                            .overlay {
                                VStack(spacing: 4) {
                                    Image(systemName: "plus").font(.system(size: 20, weight: .semibold))
                                    Text("Crear").font(NxV2Type.notaFuerte)
                                }
                                .foregroundStyle(NxColors.brandText)
                            }
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel("Crear un sticker desde una foto")
                    .accessibilityIdentifier("chat-sticker-crear")
                    ForEach(Array(stickers.enumerated()), id: \.element.id) { indice, sticker in
                        celda(sticker, numero: indice + 1)
                    }
                }
            }
        } else if let error = store.stickersError {
            NxErrorBlock(message: error, onRetry: { Task { await store.cargarStickers() } })
        } else {
            NxLoadingState(text: "Buscando tus stickers…")
        }
    }

    private func celda(_ sticker: ChatStickerPropio, numero: Int) -> some View {
        Button {
            if editando {
                Task { await store.quitarSticker(sticker) }
            } else {
                NxHaptics.tick()
                onEnviar(sticker)
            }
        } label: {
            AuthenticatedImage(url: sticker.url, contentMode: .fit, background: Color.clear)
                .aspectRatio(1, contentMode: .fit)
                .padding(4)
                .overlay(alignment: .topTrailing) {
                    if editando {
                        Image(systemName: "xmark")
                            .font(.system(size: 11, weight: .bold))
                            .foregroundStyle(Color.white)
                            .frame(width: 24, height: 24)
                            .background(Color.black.opacity(0.7), in: Circle())
                    }
                }
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(editando ? "Quitar mi sticker \(numero)" : "Mandar mi sticker \(numero)")
    }

    private func crear() {
        guard let foto else { return }
        falla = nil
        guard let png = recorte.png(de: foto) else {
            falla = "No se pudo recortar la foto. Prueba con otra."
            return
        }
        Task {
            if await store.crearSticker(png: png, forma: recorte.forma.rawValue) { self.foto = nil }
        }
    }
}

// MARK: - Recortar

/// Lo que la persona eligió de la foto.
struct ChatRecorte {
    enum Forma: String, CaseIterable {
        case cuadro, circulo, libre

        var titulo: String {
            switch self {
            case .cuadro: return "Cuadro"
            case .circulo: return "Círculo"
            case .libre: return "Sin fondo"
            }
        }
    }

    var forma = Forma.cuadro
    var zoom: CGFloat = 1
    var x: CGFloat = 0
    var y: CGFloat = 0
    var cuadro: CGFloat = 0
    /// La foto ya sin fondo, del mismo tamaño. Se hace en el teléfono; la foto no sale de aquí.
    var sinFondo: UIImage?
    var quitandoFondo = false

    /// La foto ya derecha, sin pasar de 2,048 px por lado y a un pixel por punto.
    static func leer(_ datos: Data) -> UIImage? {
        guard let original = UIImage(data: datos), original.size.width > 0, original.size.height > 0 else { return nil }
        let ancho = original.size.width * original.scale
        let alto = original.size.height * original.scale
        let escala = min(1, 2048 / max(ancho, alto))
        let tamano = CGSize(width: max(1, (ancho * escala).rounded()), height: max(1, (alto * escala).rounded()))
        return UIGraphicsImageRenderer(size: tamano, format: formato).image { _ in original.draw(in: CGRect(origin: .zero, size: tamano)) }
    }

    private static var formato: UIGraphicsImageRendererFormat {
        let f = UIGraphicsImageRendererFormat()
        f.scale = 1
        f.opaque = false
        return f
    }

    mutating func acomodar(_ foto: UIImage) {
        let corto = min(foto.size.width, foto.size.height)
        x = ChatMedios.limitar(x, ladoFoto: foto.size.width / corto * cuadro, zoom: zoom, cuadro: cuadro)
        y = ChatMedios.limitar(y, ladoFoto: foto.size.height / corto * cuadro, zoom: zoom, cuadro: cuadro)
    }

    /// Solo el cuadro elegido, en PNG para no perder lo transparente. El círculo lo recorta el servidor.
    func png(de foto: UIImage) -> Data? {
        let origen = forma == .libre ? (sinFondo ?? foto) : foto
        let r = ChatMedios.recorte(ancho: foto.size.width, alto: foto.size.height, zoom: zoom, x: x, y: y, cuadro: cuadro)
        guard r.width > 0 else { return nil }
        let lado = ChatMedios.ladoSticker
        let escala = lado / r.width
        return UIGraphicsImageRenderer(size: CGSize(width: lado, height: lado), format: Self.formato).pngData { _ in
            origen.draw(in: CGRect(x: -r.minX * escala, y: -r.minY * escala, width: foto.size.width * escala, height: foto.size.height * escala))
        }
    }

    /// Deja solo a la persona o cosa principal. `nil` si no se distingue nada.
    static func quitarFondo(_ foto: UIImage) async -> UIImage? {
        guard let cg = foto.cgImage else { return nil }
        return await Task.detached(priority: .userInitiated) { () -> UIImage? in
            let pedido = VNGenerateForegroundInstanceMaskRequest()
            let manejador = VNImageRequestHandler(cgImage: cg)
            guard (try? manejador.perform([pedido])) != nil, let hallado = pedido.results?.first, !hallado.allInstances.isEmpty,
                  let pixeles = try? hallado.generateMaskedImage(ofInstances: hallado.allInstances, from: manejador, croppedToInstancesExtent: false)
            else { return nil }
            let imagen = CIImage(cvPixelBuffer: pixeles)
            guard let lista = CIContext().createCGImage(imagen, from: imagen.extent) else { return nil }
            return UIImage(cgImage: lista)
        }.value
    }
}

/// La foto llena el cuadro; se mueve con un dedo y se acerca con dos (o con la barra).
struct ChatRecortarSticker: View {
    let foto: UIImage
    @Binding var recorte: ChatRecorte
    @Binding var falla: String?

    @State private var inicio: CGPoint?
    @State private var zoomInicial: CGFloat?

    private let lado: CGFloat = 280
    private var esquina: CGFloat { recorte.forma == .circulo ? lado / 2 : 40 }

    var body: some View {
        VStack(spacing: 14) {
            imagen
            NxSegmented(
                options: ChatRecorte.Forma.allCases.map(\.titulo),
                selectedIndex: ChatRecorte.Forma.allCases.firstIndex(of: recorte.forma) ?? 0
            ) { indice in elegir(ChatRecorte.Forma.allCases[indice]) }
            Slider(
                value: Binding(
                    get: { recorte.zoom },
                    set: { nuevo in
                        recorte.zoom = nuevo
                        recorte.acomodar(foto)
                    }
                ),
                in: 1...5
            )
            .tint(NxColors.brand)
            .accessibilityLabel("Acercar la foto")
        }
        .frame(maxWidth: .infinity)
        .onAppear {
            recorte.cuadro = lado
            recorte.acomodar(foto)
        }
    }

    private var imagen: some View {
        let corto = min(foto.size.width, foto.size.height)
        let ancho = foto.size.width / corto * lado * recorte.zoom
        let alto = foto.size.height / corto * lado * recorte.zoom
        let vista = recorte.forma == .libre ? (recorte.sinFondo ?? foto) : foto
        return Image(uiImage: vista)
            .resizable()
            .frame(width: ancho, height: alto)
            .offset(x: recorte.x, y: recorte.y)
            .frame(width: lado, height: lado)
            .background(NxColors.sunken)
            .clipShape(RoundedRectangle(cornerRadius: esquina, style: .continuous))
            .overlay { if recorte.quitandoFondo { ProgressView().controlSize(.large) } }
            .contentShape(Rectangle())
            .gesture(mover.simultaneously(with: acercar))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("La parte de la foto que se queda. Muévela con el dedo y acércala con la barra.")
    }

    private var mover: some Gesture {
        DragGesture()
            .onChanged { valor in
                let desde = inicio ?? CGPoint(x: recorte.x, y: recorte.y)
                inicio = desde
                recorte.x = desde.x + valor.translation.width
                recorte.y = desde.y + valor.translation.height
                recorte.acomodar(foto)
            }
            .onEnded { _ in inicio = nil }
    }

    private var acercar: some Gesture {
        MagnifyGesture()
            .onChanged { valor in
                let desde = zoomInicial ?? recorte.zoom
                zoomInicial = desde
                recorte.zoom = min(max(desde * valor.magnification, 1), 5)
                recorte.acomodar(foto)
            }
            .onEnded { _ in zoomInicial = nil }
    }

    private func elegir(_ forma: ChatRecorte.Forma) {
        guard !recorte.quitandoFondo else { return }
        falla = nil
        let anterior = recorte.forma
        recorte.forma = forma
        guard forma == .libre, recorte.sinFondo == nil else { return }
        recorte.quitandoFondo = true
        Task {
            let lista = await ChatRecorte.quitarFondo(foto)
            recorte.quitandoFondo = false
            recorte.sinFondo = lista
            if lista == nil {
                recorte.forma = anterior
                falla = "No se distingue a quién dejar en esa foto. Prueba con otra o usa cuadro o círculo."
            }
        }
    }
}

// MARK: - En la conversación

/// Grabar un mensaje de video y la hoja de stickers, para la conversación y para el hilo.
struct ChatMediosPresentador: ViewModifier {
    @ObservedObject var store: ChatStore
    @Binding var grabando: Bool
    @Binding var stickers: Bool

    func body(content: Content) -> some View {
        content
            .fullScreenCover(isPresented: $grabando) {
                ChatGrabarVideoView { video in store.enviarVideo(video) }
            }
            .sheet(isPresented: $stickers) {
                ChatStickersSheet(store: store) { sticker in
                    stickers = false
                    Task { await store.enviarSticker(sticker) }
                }
            }
    }
}
