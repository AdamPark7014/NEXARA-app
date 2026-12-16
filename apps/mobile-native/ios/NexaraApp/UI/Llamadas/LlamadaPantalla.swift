import SwiftUI
import LiveKit

// Pantalla de llamada (16-12-2026): la que entra y la que está en curso, con el mismo lenguaje que la web y
// Android: fondo casi negro, cuadros de cristal, botones redondos estilo iOS.

private enum Tono {
    static let noche = Color(red: 0.027, green: 0.035, blue: 0.047)
    static let cristal = Color.white.opacity(0.08)
    static let filo = Color.white.opacity(0.13)
    static let tenue = Color.white.opacity(0.6)
    static let verde = Color(red: 0.19, green: 0.82, blue: 0.35)
    static let rojo = Color(red: 1.0, green: 0.27, blue: 0.23)
    static let acento = Color(red: 0.12, green: 0.62, blue: 0.52)
}

/// Se pone una vez en la raíz: muestra la llamada encima de todo.
struct LlamadasCapa: ViewModifier {
    @ObservedObject private var centro = LlamadasCentro.shared

    func body(content: Content) -> some View {
        content
            .fullScreenCover(item: $centro.pantalla) { p in
                LlamadaPantalla(pantalla: p)
            }
            .task {
                // Solo capturas del modo demo: deja que la raíz se pinte antes de abrir la llamada de muestra.
                guard LlamadasCentro.modoDemo != nil else { return }
                try? await Task.sleep(nanoseconds: 1_500_000_000)
                centro.arrancarDemoSiToca()
            }
    }
}

extension View {
    func llamadasCapa() -> some View { modifier(LlamadasCapa()) }
}

struct LlamadaPantalla: View {
    let pantalla: PantallaLlamada
    @ObservedObject private var centro = LlamadasCentro.shared

    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(red: 0.04, green: 0.08, blue: 0.09), Tono.noche, Tono.noche], startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
            switch pantalla {
            case .entrante(let id, let de, let nota, let video):
                Entrante(id: id, de: de, nota: nota, video: video)
            case .enCurso:
                EnCurso()
            }
        }
        .preferredColorScheme(.dark)
        .interactiveDismissDisabled()
    }
}

private struct Avatar: View {
    let nombre: String
    let tam: CGFloat
    var hablando = false

    var body: some View {
        Text(LlamadaTextos.iniciales(nombre))
            .font(.system(size: tam / 2.6, weight: .semibold))
            .foregroundStyle(.white)
            .frame(width: tam, height: tam)
            .background(LinearGradient(colors: [Tono.acento, Color(red: 0.05, green: 0.36, blue: 0.45)], startPoint: .topLeading, endPoint: .bottomTrailing))
            .clipShape(Circle())
            .overlay(Circle().stroke(hablando ? Tono.verde : Tono.filo, lineWidth: hablando ? 3 : 1))
            .accessibilityHidden(true)
    }
}

private struct BotonRedondo: View {
    let icono: String
    let etiqueta: String
    let fondo: Color
    var tam: CGFloat = 64
    var habilitado = true
    let accion: () -> Void

    var body: some View {
        VStack(spacing: 6) {
            Button(action: accion) {
                Image(systemName: icono)
                    .font(.system(size: tam * 0.36, weight: .semibold))
                    .foregroundStyle(.white)
                    .frame(width: tam, height: tam)
                    .background(fondo.opacity(habilitado ? 1 : 0.4))
                    .clipShape(Circle())
            }
            .disabled(!habilitado)
            .accessibilityLabel(etiqueta)
            Text(etiqueta).font(.caption).foregroundStyle(Tono.tenue)
        }
    }
}

private struct Entrante: View {
    let id: Int64
    let de: String
    let nota: String?
    let video: Bool
    @ObservedObject private var centro = LlamadasCentro.shared

    var body: some View {
        VStack(spacing: 0) {
            Spacer().frame(height: 64)
            Text(video ? "VIDEOLLAMADA · NEXARA" : "LLAMADA · NEXARA")
                .font(.caption).tracking(1.6).foregroundStyle(Tono.tenue)
            Spacer().frame(height: 28)
            Avatar(nombre: de, tam: 112)
            Spacer().frame(height: 20)
            Text(de).font(.system(size: 30, weight: .semibold)).foregroundStyle(.white).multilineTextAlignment(.center).lineLimit(2)
            if let nota, !nota.isEmpty {
                Text(nota).font(.subheadline).foregroundStyle(Tono.tenue).multilineTextAlignment(.center).lineLimit(3).padding(.top, 10)
            }
            Spacer()
            HStack {
                BotonRedondo(icono: "phone.down.fill", etiqueta: "Rechazar", fondo: Tono.rojo, tam: 76) { centro.rechazar(id) }
                Spacer()
                BotonRedondo(icono: video ? "video.fill" : "phone.fill", etiqueta: "Contestar", fondo: Tono.verde, tam: 76) { centro.contestar(id, video: video) }
            }
            .padding(.horizontal, 40)
            .padding(.bottom, 48)
        }
        .padding(.horizontal, 24)
    }
}

private struct EnCurso: View {
    @ObservedObject private var centro = LlamadasCentro.shared
    @State private var ahora = Date()
    @State private var agregar = false
    private let reloj = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    private var yoId: Int64 { Int64(SessionStore.shared.currentUser?.id ?? "") ?? 0 }

    private var subtitulo: String {
        if let a = centro.aviso { return a }
        if centro.conectando { return "Conectando…" }
        if centro.llamada?.estado == "SONANDO" { return "Sonando…" }
        if let c = centro.contestada { return LlamadaTextos.cronometro(Int(ahora.timeIntervalSince(c))) }
        return "En llamada"
    }

    var body: some View {
        let l = centro.llamada
        VStack(spacing: 12) {
            VStack(spacing: 4) {
                Text(LlamadaTextos.tipo(origen: l?.origen, carril: l?.carril, video: l?.video == true).uppercased())
                    .font(.caption2).tracking(1.4).foregroundStyle(Tono.tenue)
                Text(l.map { LlamadaTextos.titulo($0, yoId: yoId) } ?? "Llamada")
                    .font(.system(size: 24, weight: .semibold)).foregroundStyle(.white).lineLimit(1)
                Text(subtitulo).font(.subheadline).foregroundStyle(centro.aviso != nil ? Tono.rojo : Tono.tenue).multilineTextAlignment(.center)
                if let nota = l?.yo?.nota, !nota.isEmpty {
                    Text("Te la presentan: \(nota)")
                        .font(.footnote).foregroundStyle(.white)
                        .padding(.horizontal, 12).padding(.vertical, 8)
                        .background(Tono.cristal).clipShape(RoundedRectangle(cornerRadius: 12))
                        .padding(.top, 6)
                }
            }
            .padding(.top, 12)

            Mosaico(cuadros: centro.cuadros)
                .frame(maxHeight: .infinity)

            HStack(alignment: .top, spacing: 18) {
                BotonRedondo(icono: centro.microfono ? "mic.fill" : "mic.slash.fill", etiqueta: centro.microfono ? "Silenciar" : "Activar", fondo: centro.microfono ? Tono.cristal : Color(white: 0.23), tam: 56, habilitado: centro.conectado) { centro.alternarMicrofono() }
                BotonRedondo(icono: centro.camara ? "video.fill" : "video.slash.fill", etiqueta: "Cámara", fondo: centro.camara ? Tono.acento : Tono.cristal, tam: 56, habilitado: centro.conectado) { centro.alternarCamara() }
                if centro.camara {
                    BotonRedondo(icono: "arrow.triangle.2.circlepath.camera.fill", etiqueta: "Voltear", fondo: Tono.cristal, tam: 56, habilitado: centro.conectado) { centro.voltearCamara() }
                }
                if l?.origen != "REUNION" {
                    BotonRedondo(icono: "person.badge.plus", etiqueta: "Agregar", fondo: Tono.cristal, tam: 56, habilitado: centro.conectado) { agregar = true }
                }
                BotonRedondo(icono: "phone.down.fill", etiqueta: "Colgar", fondo: Tono.rojo, tam: 56) { centro.colgar() }
            }
            .padding(.bottom, 24)
        }
        .padding(.horizontal, 16)
        .onReceive(reloj) { ahora = $0 }
        .task {
            if LlamadasCentro.modoDemo == "agregar" {
                try? await Task.sleep(nanoseconds: 700_000_000)
                agregar = true
            }
        }
        .sheet(isPresented: $agregar) {
            if let id = l?.id {
                AgregarPersona(llamadaId: id, yaEstan: Set((l?.participantes ?? []).compactMap { $0.userId })) { agregar = false }
                    .presentationDetents([.medium, .large])
            }
        }
    }
}

private struct Mosaico: View {
    let cuadros: [CuadroLlamada]

    var body: some View {
        let columnas = cuadros.count <= 2 ? [GridItem(.flexible())] : [GridItem(.flexible()), GridItem(.flexible())]
        ScrollView {
            LazyVGrid(columns: columnas, spacing: 10) {
                ForEach(cuadros) { c in
                    ZStack(alignment: .bottomLeading) {
                        RoundedRectangle(cornerRadius: 22).fill(Tono.cristal)
                        if let track = c.video {
                            SwiftUIVideoView(track, layoutMode: .fill, mirrorMode: c.local ? .mirror : .off)
                                .clipShape(RoundedRectangle(cornerRadius: 22))
                        } else {
                            Avatar(nombre: c.nombre, tam: 84, hablando: c.hablando)
                                .frame(maxWidth: .infinity, maxHeight: .infinity)
                        }
                        Text(c.nombre)
                            .font(.footnote).foregroundStyle(.white).lineLimit(1)
                            .padding(.horizontal, 8).padding(.vertical, 4)
                            .background(Color.black.opacity(0.4)).clipShape(RoundedRectangle(cornerRadius: 10))
                            .padding(10)
                    }
                    .aspectRatio(cuadros.count <= 2 ? 1.2 : 0.8, contentMode: .fit)
                    .overlay(RoundedRectangle(cornerRadius: 22).stroke(c.hablando ? Tono.verde : Tono.filo, lineWidth: c.hablando ? 2 : 1))
                }
            }
        }
    }
}

private struct AgregarPersona: View {
    let llamadaId: Int64
    let yaEstan: Set<Int64>
    let cerrar: () -> Void
    @State private var colegas: [LlamadaColegaDto] = []
    @State private var buscar = ""
    @State private var aviso: String?
    @State private var pasarA: LlamadaColegaDto?
    @State private var nota = ""

    var body: some View {
        NavigationStack {
            List {
                if let aviso { Text(aviso).foregroundStyle(.red).font(.footnote) }
                ForEach(lista) { c in
                    HStack {
                        Text(c.nombre ?? "").lineLimit(1)
                        Spacer()
                        Button("Agregar") { sumar(c) }.buttonStyle(.borderless)
                        Button("Pasar") { pasarA = c }.buttonStyle(.borderless)
                    }
                }
            }
            .searchable(text: $buscar, prompt: "Buscar persona")
            .navigationTitle("Agregar o pasar")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar", action: cerrar) } }
            .task {
                do { colegas = try await LlamadasRepository.shared.colegas() } catch { aviso = "No se pudo cargar al equipo." }
            }
            .alert("Pasar a \((pasarA?.nombre ?? "").split(separator: " ").first.map(String.init) ?? "")", isPresented: Binding(get: { pasarA != nil }, set: { if !$0 { pasarA = nil } })) {
                TextField("Nota para quien recibe (opcional)", text: $nota)
                Button("Presentar primero") { pasar(directo: false) }
                Button("Pasar directo") { pasar(directo: true) }
                Button("Cancelar", role: .cancel) { pasarA = nil }
            } message: {
                Text("«Presentar primero»: sigues en la llamada hasta que te despidas. «Pasar directo»: sales en cuanto conteste.")
            }
        }
    }

    private var lista: [LlamadaColegaDto] {
        colegas.filter { c in
            guard let id = c.id, !yaEstan.contains(id) else { return false }
            return buscar.isEmpty || (c.nombre ?? "").localizedCaseInsensitiveContains(buscar)
        }
        .prefix(40)
        .map { $0 }
    }

    private func sumar(_ c: LlamadaColegaDto) {
        guard let id = c.id else { return }
        Task {
            do {
                _ = try await LlamadasRepository.shared.sumar(llamadaId, userId: id)
                cerrar()
            } catch { aviso = LlamadaTextos.error(error) }
        }
    }

    private func pasar(directo: Bool) {
        guard let id = pasarA?.id else { return }
        let texto = nota
        pasarA = nil
        Task {
            do {
                _ = try await LlamadasRepository.shared.pasar(llamadaId, userId: id, directo: directo, nota: texto)
                cerrar()
            } catch { aviso = LlamadaTextos.error(error) }
        }
    }
}
