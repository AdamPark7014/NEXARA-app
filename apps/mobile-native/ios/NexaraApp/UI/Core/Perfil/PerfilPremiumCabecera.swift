import AVFoundation
import PhotosUI
import SwiftUI
import UIKit

// MARK: - Perfil premium: la tarjeta de la persona (20-12-2026)
//
// Foto de 90 pt con un anillo de «Perfil completo» alrededor, el botón de cámara (34 pt visibles, 44 pt de toque), nombre,
// puesto, equipo y dos chips («En jornada · 08:52», «N.º 0142»). Es vidrio discreto (`nxVidrio`) como el Inicio premium.
// Cambiar la foto: cámara (pide permiso con una frase útil si está negado) o galería (sin permiso: el selector del sistema
// corre fuera de la app). La foto se redibuja a 1600 px y se comprime hasta caber en 8 MB ANTES de subirla (el API contesta
// 413 si pasa). `POST me/foto` no se encola: sin señal falla y se dice.

// MARK: Foto lista para subir

enum PerfilFotoPreparada {
    /// La imagen redibujada (con la orientación ya aplicada) a lo más a 1600 px de lado largo y comprimida en JPEG con la
    /// mejor calidad que quepa en 8 MB. `nil` si ni a la calidad más baja cabe.
    static func jpeg(de imagen: UIImage) -> Data? {
        let ancho = Double(imagen.size.width * imagen.scale)
        let alto = Double(imagen.size.height * imagen.scale)
        guard ancho > 0, alto > 0 else { return nil }
        let destino = PerfilPremiumRules.tamanoFinal(ancho: ancho, alto: alto)
        let tamano = CGSize(width: destino.ancho, height: destino.alto)
        let formato = UIGraphicsImageRendererFormat()
        formato.scale = 1
        formato.opaque = true
        let redibujada = UIGraphicsImageRenderer(size: tamano, format: formato).image { _ in
            // Fondo blanco antes de dibujar: un PNG con transparencia saldría con el fondo negro en JPEG.
            UIColor.white.setFill()
            UIRectFill(CGRect(origin: .zero, size: tamano))
            imagen.draw(in: CGRect(origin: .zero, size: tamano))
        }
        for calidad in PerfilPremiumRules.calidadesJpeg {
            if let datos = redibujada.jpegData(compressionQuality: CGFloat(calidad)),
               PerfilPremiumRules.cabeEnLimite(datos.count) {
                return datos
            }
        }
        return nil
    }
}

// MARK: Modelo del cambio de foto

@MainActor
final class PerfilFotoModelo: ObservableObject {
    @Published private(set) var subiendo = false
    @Published private(set) var mensaje: String?
    @Published private(set) var esError = false

    private var borrarMensaje: Task<Void, Never>?

    func avisar(_ texto: String, error: Bool) {
        borrarMensaje?.cancel()
        mensaje = texto
        esError = error
        UIAccessibility.post(notification: .announcement, argument: texto)
        if !error {
            borrarMensaje = Task { [weak self] in
                try? await Task.sleep(nanoseconds: 3_500_000_000)
                if Task.isCancelled { return }
                self?.mensaje = nil
            }
        }
    }

    func subir(datos: Data) async {
        guard let imagen = UIImage(data: datos) else {
            avisar(PerfilPremiumRules.mensajeFotoIlegible, error: true)
            NxHaptics.rechazo()
            return
        }
        await subir(imagen: imagen)
    }

    /// Un solo envío a la vez: el doble toque o una segunda foto mientras sube no mandan otra petición.
    func subir(imagen: UIImage) async {
        guard !subiendo else { return }
        subiendo = true
        borrarMensaje?.cancel()
        mensaje = nil
        defer { subiendo = false }
        guard let jpeg = PerfilFotoPreparada.jpeg(de: imagen) else {
            avisar(PerfilPremiumRules.errorDeFoto(http: 413, cuerpo: nil), error: true)
            NxHaptics.rechazo()
            return
        }
        do {
            let nuevaUrl = try await MiPerfilRepository.shared.cambiarFoto(jpeg)
            if let nuevaUrl { guardarEnSesion(nuevaUrl) }
            avisar("Foto actualizada", error: false)
            NxHaptics.exito()
        } catch {
            avisar(PerfilPremiumRules.errorDeFoto(error), error: true)
            NxHaptics.rechazo()
        }
    }

    /// La foto nueva en la sesión (la misma forma que `refreshProfile`): se relee el usuario ANTES de guardar para no pisar
    /// un token renovado mientras subía la foto.
    private func guardarEnSesion(_ url: String) {
        guard var actual = SessionStore.shared.currentUser else { return }
        actual.avatarUrl = url
        SessionStore.shared.save(actual)
    }
}

// MARK: Anillo de «Perfil completo»

struct PerfilAnilloFoto: View {
    let fraccion: Double
    var lado: CGFloat = 112

    @State private var mostrado = false
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento

    var body: some View {
        let grosor: CGFloat = 5
        let llegada = CGFloat(min(max(fraccion, 0), 1))
        ZStack {
            Circle().stroke(NxColors.borderStrong.opacity(0.35), lineWidth: grosor)
            Circle()
                .trim(from: 0, to: (mostrado || reducirMovimiento) ? llegada : 0)
                .stroke(
                    AngularGradient(colors: [NxSpectrum.teal, NxColors.brand], center: .center),
                    style: StrokeStyle(lineWidth: grosor, lineCap: .round)
                )
                .rotationEffect(.degrees(-90))
        }
        .padding(grosor / 2)
        .frame(width: lado, height: lado)
        .onAppear {
            guard !reducirMovimiento else { return }
            withAnimation(.easeOut(duration: 0.8)) { mostrado = true }
        }
        .accessibilityHidden(true)
    }
}

// MARK: Chip de texto

/// Una píldora de dato (no de estado): `NxStatusChip` lee «Estado: …» en VoiceOver y un número de empleado no es un estado.
struct PerfilChipTexto: View {
    let texto: String
    var tono: NxTone = .neutral

    var body: some View {
        Text(texto)
            .font(NxType.chip)
            .lineLimit(1)
            .minimumScaleFactor(0.8)
            .foregroundStyle(tono.fg)
            .padding(.horizontal, 10)
            .padding(.vertical, 4)
            .background(tono.bg, in: Capsule())
    }
}

// MARK: La tarjeta

struct PerfilPremiumCabecera: View {
    let nombre: String
    var fotoUrl: String? = nil
    let puesto: String
    var equipo: String? = nil
    /// «Perfil completo» de 0 a 100; `nil` = no se mide (dirección y portales): sin anillo.
    var completo: Int? = nil
    var chipJornada: String? = nil
    var chipNumero: String? = nil
    /// Las cuentas de portal (cliente, sucursal) no tienen `me/foto`.
    var puedeCambiarFoto: Bool = true

    @StateObject private var foto = PerfilFotoModelo()
    @State private var verOpciones = false
    @State private var verCamara = false
    @State private var verGaleria = false
    @State private var elegido: PhotosPickerItem?
    @State private var sinPermisoCamara = false
    @Environment(\.openURL) private var openURL

    @Environment(\.dynamicTypeSize) private var tamanoDeLetra

    /// Maqueta v4 (21-12): la foto a la izquierda y el nombre, puesto y chips a la derecha; con letra de accesibilidad, apilado.
    var body: some View {
        Group {
            if tamanoDeLetra.isAccessibilitySize {
                VStack(spacing: NxSpacing.s) {
                    fotoConAnillo.padding(.top, NxSpacing.xs)
                    textos(alineacion: .center)
                    mensajeFoto
                }
            } else {
                VStack(alignment: .leading, spacing: NxSpacing.s) {
                    HStack(alignment: .center, spacing: 16) {
                        fotoConAnillo
                        textos(alineacion: .leading)
                    }
                    mensajeFoto
                }
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, NxSpacing.m)
        .frame(maxWidth: .infinity)
        .nxVidrio()
        .confirmationDialog("Cambiar foto", isPresented: $verOpciones, titleVisibility: .visible) {
            Button("Tomar foto") { pedirCamara() }
            Button("Elegir de la galería") { verGaleria = true }
            Button("Cancelar", role: .cancel) {}
        }
        .photosPicker(isPresented: $verGaleria, selection: $elegido, matching: .images)
        .onChange(of: elegido) { _, item in
            guard let item else { return }
            elegido = nil
            Task { await cargarDeGaleria(item) }
        }
        .fullScreenCover(isPresented: $verCamara) {
            CameraCaptureView { imagen in
                verCamara = false
                if let imagen {
                    Task { await foto.subir(imagen: imagen) }
                }
            }
            .ignoresSafeArea()
        }
        .alert("Sin permiso de cámara", isPresented: $sinPermisoCamara) {
            Button("Abrir Ajustes") {
                if let url = URL(string: UIApplication.openSettingsURLString) { openURL(url) }
            }
            Button("Ahora no", role: .cancel) {}
        } message: {
            Text(PerfilPremiumRules.mensajeSinPermisoCamara)
        }
    }

    private func textos(alineacion: HorizontalAlignment) -> some View {
        let texto: TextAlignment = alineacion == .center ? .center : .leading
        return VStack(alignment: alineacion, spacing: 6) {
            VStack(alignment: alineacion, spacing: 2) {
                Text(nombre.isEmpty ? "Usuario" : nombre)
                    .font(NxV2Type.titulo)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(texto)
                    .fixedSize(horizontal: false, vertical: true)
                Text(puesto)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg2)
                    .multilineTextAlignment(texto)
                    .fixedSize(horizontal: false, vertical: true)
                if let equipo, !equipo.isEmpty {
                    Text(equipo)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(texto)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(PerfilV2Rules.descripcionHero(nombre: nombre, puesto: puesto, equipo: equipo))
            .accessibilityAddTraits(.isHeader)
            .accessibilityIdentifier("perfil-hero")
            chips
        }
        .frame(maxWidth: .infinity, alignment: alineacion == .center ? .center : .leading)
    }

    @ViewBuilder
    private var mensajeFoto: some View {
        if let mensaje = foto.mensaje {
            Text(mensaje)
                .font(NxV2Type.nota)
                .foregroundStyle(foto.esError ? NxColors.dangerText : NxColors.successText)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("perfil-foto-mensaje")
        }
    }

    // MARK: Foto

    private var fotoConAnillo: some View {
        ZStack {
            if let completo {
                PerfilAnilloFoto(fraccion: PerfilPremiumRules.fraccionPerfil(completo), lado: 100)
            }
            NxAvatar(nombre: nombre, url: fotoUrl, size: 82, estilo: .persona)
                .overlay {
                    if foto.subiendo {
                        ZStack {
                            Circle().fill(Color.black.opacity(0.35))
                            ProgressView().tint(Color.white)
                        }
                        .accessibilityLabel("Subiendo tu foto")
                    }
                }
        }
        .frame(width: 100, height: 100)
        .overlay(alignment: .bottom) {
            if let completo {
                // Con nombre: «0 %» suelto bajo la foto no decía de qué.
                Text("Perfil \(NxFormat.percent(completo))")
                    .lineLimit(1)
                    .fixedSize()
                    .font(NxV2Type.notaFuerte)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 1)
                    .background(Capsule().fill(NxColors.card))
                    .overlay(Capsule().strokeBorder(NxColors.border, lineWidth: 1))
                    .offset(y: 9)
                    .accessibilityLabel("Perfil completo al \(NxFormat.percent(completo))")
            }
        }
        .overlay(alignment: .bottomTrailing) {
            if puedeCambiarFoto { botonCamara.offset(x: 6, y: 8) }
        }
        .padding(.bottom, completo == nil ? 0 : 6)
    }

    private var botonCamara: some View {
        Button {
            NxHaptics.tick()
            verOpciones = true
        } label: {
            ZStack {
                Circle()
                    .fill(
                        LinearGradient(
                            colors: [NxColors.rgb(NxProfundidad.botonArriba), NxColors.rgb(NxProfundidad.botonAbajo)],
                            startPoint: .top,
                            endPoint: .bottom
                        )
                    )
                    .frame(width: 34, height: 34)
                Circle().strokeBorder(Color.white.opacity(0.7), lineWidth: 1.5).frame(width: 34, height: 34)
                Image(systemName: "camera.fill")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(Color.white)
            }
            .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
            .contentShape(Circle())
        }
        .buttonStyle(.plain)
        .disabled(foto.subiendo)
        .accessibilityLabel("Cambiar foto")
        .accessibilityHint("Toma una foto o elige una de tu galería")
        .accessibilityIdentifier("perfil-cambiar-foto")
    }

    private var chips: some View {
        let jornada = chipJornada
        let numero = chipNumero
        return Group {
            if jornada != nil || numero != nil {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: NxSpacing.s) { chipsContenido(jornada: jornada, numero: numero) }
                    VStack(alignment: .leading, spacing: NxSpacing.xs) { chipsContenido(jornada: jornada, numero: numero) }
                }
            }
        }
    }

    @ViewBuilder
    private func chipsContenido(jornada: String?, numero: String?) -> some View {
        if let jornada { PerfilChipTexto(texto: jornada, tono: .success) }
        if let numero { PerfilChipTexto(texto: numero, tono: .neutral) }
    }

    // MARK: Cámara y galería

    /// La cámara pide permiso una sola vez: si ya se negó se dice cómo darlo (con atajo a Ajustes) en vez de abrir una pantalla negra.
    private func pedirCamara() {
        guard UIImagePickerController.isSourceTypeAvailable(.camera) else {
            foto.avisar(PerfilPremiumRules.mensajeCamaraNoDisponible, error: true)
            return
        }
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            verCamara = true
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { concedido in
                DispatchQueue.main.async {
                    if concedido {
                        verCamara = true
                    } else {
                        sinPermisoCamara = true
                    }
                }
            }
        default:
            sinPermisoCamara = true
        }
    }

    @MainActor
    private func cargarDeGaleria(_ item: PhotosPickerItem) async {
        if let datos = try? await item.loadTransferable(type: Data.self) {
            await foto.subir(datos: datos)
        } else {
            foto.avisar(PerfilPremiumRules.mensajeFotoIlegible, error: true)
            NxHaptics.rechazo()
        }
    }
}

#Preview("Perfil · tarjeta") {
    ScrollView {
        PerfilPremiumCabecera(
            nombre: "Ana Torres",
            puesto: "Técnica de campo",
            equipo: "Instalaciones",
            completo: 94,
            chipJornada: "En jornada · 08:52",
            chipNumero: "N.º 0142"
        )
        .padding(NxSpacing.screenH)
    }
    .nxScreenBackground()
}
