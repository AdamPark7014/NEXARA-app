import SwiftUI
import LiveKit

// Pantalla de llamada (16-12-2026; pulida el mismo día). El mismo lenguaje que la web (`components/llamadas`, maqueta
// «Videollamada en curso» que Adam aprobó para toda la plataforma) y que Android: tinta casi negra con retícula tenue,
// cuadros sobrios, iniciales sobre gris neutro, verde de acción para contestar, coral para colgar y un solo elemento
// vivo, el orbe del asistente cuando la llamada lleva minuta. De pie: encabezado, escenario y botones abajo. Acostado
// (teléfono horizontal): el escenario a todo lo ancho y los botones en una columna a la derecha.

private enum Tono {
    static let tinta = Color(rgb: 0x07090C)
    static let escena = Color(rgb: 0x06090D)
    static let tarjeta = Color(rgb: 0x10141A)
    static let cuadro = Color(rgb: 0x121923)
    static let avatar = Color(rgb: 0x1D2734)
    static let linea = Color.white.opacity(0.08)
    static let linea2 = Color.white.opacity(0.15)
    static let vidrio = Color.white.opacity(0.10)
    static let texto = Color(rgb: 0xEEF2F7)
    static let tenue = Color(rgb: 0xA3ACBA)
    static let tenue2 = Color(rgb: 0x8D97A8)
    static let habla = Color(rgb: 0x2FAE92)
    static let hablaTexto = Color(rgb: 0x5FD3B6)
    static let ocupado = Color(rgb: 0xF2C14E)
    static let coral = Color(rgb: 0xE0694A)
    static let accion = Color(rgb: 0x17806A)
    static let claro = Color(rgb: 0xEEF2F7)
    static let claroTexto = Color(rgb: 0x07090C)
}

private extension Color {
    init(rgb: UInt32) {
        self.init(red: Double((rgb >> 16) & 0xFF) / 255, green: Double((rgb >> 8) & 0xFF) / 255, blue: Double(rgb & 0xFF) / 255)
    }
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

    var body: some View {
        ZStack {
            Fondo()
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

// MARK: - Piezas

/// Tinta con la retícula tenue de la plataforma.
private struct Fondo: View {
    var body: some View {
        Tono.tinta
            .overlay(
                Canvas { ctx, size in
                    var p = Path()
                    for x in stride(from: 0, through: size.width, by: 64) {
                        p.move(to: CGPoint(x: x, y: 0))
                        p.addLine(to: CGPoint(x: x, y: size.height))
                    }
                    for y in stride(from: 0, through: size.height, by: 64) {
                        p.move(to: CGPoint(x: 0, y: y))
                        p.addLine(to: CGPoint(x: size.width, y: y))
                    }
                    ctx.stroke(p, with: .color(.white.opacity(0.022)), lineWidth: 1)
                }
            )
            .ignoresSafeArea()
            .accessibilityHidden(true)
    }
}

/// Etiqueta en mayúsculas monoespaciadas, como en la web.
private struct Etiqueta: View {
    let texto: String
    var color: Color = Tono.tenue2

    var body: some View {
        Text(texto.uppercased())
            .font(.system(size: 10.5, weight: .medium, design: .monospaced))
            .tracking(1.5)
            .foregroundStyle(color)
            .lineLimit(1)
    }
}

private struct Avatar: View {
    let nombre: String
    let tam: CGFloat

    var body: some View {
        Text(LlamadaTextos.iniciales(nombre))
            .font(.system(size: tam * 0.33, weight: .semibold))
            .foregroundStyle(Color(rgb: 0xE8EDF3))
            .frame(width: tam, height: tam)
            .background(Tono.avatar, in: Circle())
            .overlay(Circle().stroke(Color.white.opacity(0.10), lineWidth: 1))
            .accessibilityHidden(true)
    }
}

/// Tres barritas junto al nombre: verdes y altas cuando esa persona habla.
private struct Barras: View {
    let habla: Bool
    private let alturas: [CGFloat] = [6, 11, 8]

    var body: some View {
        HStack(alignment: .bottom, spacing: 2) {
            ForEach(0..<3, id: \.self) { i in
                Capsule()
                    .fill(habla ? Tono.habla : Tono.tenue2)
                    .frame(width: 3, height: habla ? alturas[i] : 4)
            }
        }
        .frame(height: 12, alignment: .bottom)
        .animation(.easeOut(duration: 0.15), value: habla)
        .accessibilityHidden(true)
    }
}

private struct Presion: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.94 : 1)
            .animation(.easeOut(duration: 0.12), value: configuration.isPressed)
    }
}

/// Un botón de la barra. Encendido = claro con el ícono oscuro (como la web); colgar y contestar llevan su color.
private struct BotonRedondo: View {
    let icono: String
    let etiqueta: String
    var activo = false
    var tinte: Color?
    var tam: CGFloat = 52
    var ancho: CGFloat?
    var conEtiqueta = true
    var habilitado = true
    let accion: () -> Void

    var body: some View {
        VStack(spacing: 6) {
            Button(action: accion) {
                Image(systemName: icono)
                    .font(.system(size: tam * 0.36, weight: .semibold))
                    .foregroundStyle(tinte != nil ? Color.white : (activo ? Tono.claroTexto : Tono.texto))
                    .frame(width: ancho ?? tam, height: tam)
                    .background(tinte ?? (activo ? Tono.claro : Tono.vidrio), in: Capsule())
                    .opacity(habilitado ? 1 : 0.4)
            }
            .buttonStyle(Presion())
            .disabled(!habilitado)
            .accessibilityLabel(etiqueta)
            if conEtiqueta {
                Text(etiqueta)
                    .font(.system(size: 11))
                    .foregroundStyle(Tono.tenue)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .accessibilityHidden(true)
            }
        }
    }
}

// MARK: - Llamada que entra

private struct Entrante: View {
    let id: Int64
    let de: String
    let nota: String?
    let video: Bool
    @ObservedObject private var centro = LlamadasCentro.shared
    @Environment(\.verticalSizeClass) private var altoClase

    var body: some View {
        if altoClase == .compact {
            // Acostado: quien llama a la izquierda, contestar y rechazar a la mano derecha.
            HStack(spacing: 28) {
                VStack(spacing: 14) {
                    etiqueta
                    quien(tam: 76)
                }
                .frame(maxWidth: .infinity)
                VStack(spacing: 20) {
                    contestar
                    rechazar
                }
                .padding(.trailing, 20)
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 12)
        } else {
            VStack(spacing: 0) {
                etiqueta.padding(.top, 48)
                Spacer(minLength: 20)
                quien(tam: 104)
                Spacer(minLength: 20)
                HStack {
                    rechazar
                    Spacer()
                    contestar
                }
                .padding(.horizontal, 36)
                .padding(.bottom, 40)
            }
            .padding(.horizontal, 24)
        }
    }

    private var etiqueta: some View {
        HStack(spacing: 8) {
            Circle().fill(Tono.habla).frame(width: 6, height: 6)
            Etiqueta(texto: video ? "Videollamada · NEXARA" : "Llamada · NEXARA", color: Tono.tenue)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .background(Tono.tarjeta, in: Capsule())
        .overlay(Capsule().stroke(Tono.linea))
    }

    private func quien(tam: CGFloat) -> some View {
        VStack(spacing: 0) {
            Avatar(nombre: de, tam: tam)
                .padding(tam * 0.12)
                .overlay(Circle().stroke(Color.white.opacity(0.10), lineWidth: 1))
                .padding(tam * 0.1)
                .overlay(Circle().stroke(Color.white.opacity(0.05), lineWidth: 1))
            Text(de)
                .font(.system(size: tam > 90 ? 30 : 24, weight: .semibold))
                .tracking(-0.6)
                .foregroundStyle(Tono.texto)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.7)
                .padding(.top, tam > 90 ? 20 : 12)
            if let nota, !nota.isEmpty {
                Text(nota)
                    .font(.subheadline)
                    .foregroundStyle(Tono.tenue)
                    .multilineTextAlignment(.center)
                    .lineLimit(3)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(Tono.tarjeta, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(Tono.linea))
                    .padding(.top, 14)
            }
        }
    }

    private var rechazar: some View {
        BotonRedondo(icono: "phone.down.fill", etiqueta: "Rechazar", tinte: Tono.coral, tam: 72) { centro.rechazar(id) }
    }

    private var contestar: some View {
        BotonRedondo(icono: video ? "video.fill" : "phone.fill", etiqueta: "Contestar", tinte: Tono.accion, tam: 72) {
            centro.contestar(id, video: video)
        }
    }
}

// MARK: - Llamada en curso

private enum ModoElegir: String, Identifiable {
    case sumar, pasar
    var id: String { rawValue }
}

private struct EnCurso: View {
    @ObservedObject private var centro = LlamadasCentro.shared
    @Environment(\.verticalSizeClass) private var altoClase
    @State private var ahora = Date()
    @State private var elegir: ModoElegir?
    @State private var minuta = false
    private let reloj = Timer.publish(every: 1, on: .main, in: .common).autoconnect()

    private var yoId: Int64 { Int64(SessionStore.shared.currentUser?.id ?? "") ?? 0 }

    var body: some View {
        let l = centro.llamada
        Group {
            if altoClase == .compact {
                HStack(spacing: 10) {
                    escenario(l, acostado: true)
                    VStack(spacing: 10) {
                        ForEach(botones(l)) { b in boton(b, conEtiqueta: false, tam: 42, colgarAncho: nil) }
                    }
                    .padding(.vertical, 10)
                    .padding(.horizontal, 7)
                    .background(Tono.tarjeta, in: Capsule())
                    .overlay(Capsule().stroke(Tono.linea))
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
            } else {
                VStack(spacing: 12) {
                    cabecera(l)
                    escenario(l, acostado: false)
                }
                .padding(.horizontal, 12)
                .padding(.bottom, 6)
            }
        }
        .onReceive(reloj) { ahora = $0 }
        .task {
            minuta = await LlamadasRepository.shared.minuta()
            if LlamadasCentro.modoDemo == "agregar" {
                try? await Task.sleep(nanoseconds: 700_000_000)
                elegir = .pasar
            }
        }
        .sheet(item: $elegir) { modo in
            if let id = l?.id {
                ElegirPersona(
                    modo: modo,
                    llamadaId: id,
                    yaEstan: Set((l?.participantes ?? []).filter { $0.estado == "DENTRO" || $0.estado == "SONANDO" }.compactMap { $0.userId }),
                    // Al cliente se le invita con la llamada ya contestada (tiene su reunión y su enlace).
                    conClientes: modo == .sumar && l?.estado == "EN_CURSO"
                ) { elegir = nil }
                .presentationDetents([.large])
            }
        }
    }

    private var dentro: Int {
        max(centro.cuadros.count, (centro.llamada?.participantes ?? []).filter { $0.estado == "DENTRO" }.count)
    }

    private var relojTexto: String {
        if centro.conectando { return "Conectando…" }
        if centro.llamada?.estado == "SONANDO" { return "Sonando…" }
        if let c = centro.contestada { return LlamadaTextos.cronometro(Int(ahora.timeIntervalSince(c))) }
        return "00:00"
    }

    private func cabecera(_ l: LlamadaDto?) -> some View {
        let sub = [l?.ticketFolio, l?.origen == "CLIENTE" ? l?.motivo : nil].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
        return VStack(spacing: 4) {
            Etiqueta(texto: LlamadaTextos.tipo(origen: l?.origen, carril: l?.carril, video: l?.video == true))
            Text(l.map { LlamadaTextos.titulo($0, yoId: yoId) } ?? "Llamada")
                .font(.system(size: 22, weight: .semibold))
                .tracking(-0.5)
                .foregroundStyle(Tono.texto)
                .lineLimit(1)
            if !sub.isEmpty {
                Text(sub).font(.footnote).foregroundStyle(Tono.tenue).lineLimit(1)
            }
        }
        .padding(.top, 6)
        .padding(.horizontal, 8)
    }

    /// La barra del escenario: reloj, cuántos están y si NEXARA toma la minuta.
    private func barra(_ l: LlamadaDto?, acostado: Bool) -> some View {
        HStack(spacing: 8) {
            if l?.estado == "EN_CURSO" {
                Circle().fill(Tono.coral).frame(width: 6, height: 6)
            }
            Text(relojTexto)
                .font(.system(size: 12.5, weight: .medium, design: .monospaced))
                .foregroundStyle(Tono.tenue)
                .monospacedDigit()
            if acostado, let l {
                Text(LlamadaTextos.titulo(l, yoId: yoId))
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(Tono.texto)
                    .lineLimit(1)
            }
            Text(centro.aviso ?? LlamadaTextos.cuantosEnLlamada(dentro))
                .font(.system(size: 13))
                .foregroundStyle(centro.aviso != nil ? Tono.coral : Tono.tenue)
                .lineLimit(1)
            Spacer(minLength: 6)
            if minuta, l?.estado == "EN_CURSO" {
                HStack(spacing: 6) {
                    PresenciaAsistente(estado: .reposo, talla: 20)
                    Text("Con minuta").font(.system(size: 12.5)).foregroundStyle(Tono.texto)
                }
                .padding(.leading, 3)
                .padding(.trailing, 10)
                .padding(.vertical, 3)
                .background(Tono.vidrio, in: Capsule())
                .accessibilityElement(children: .combine)
                .accessibilityLabel("Esta llamada se graba para su minuta")
            }
        }
        .padding(.horizontal, 4)
    }

    private func escenario(_ l: LlamadaDto?, acostado: Bool) -> some View {
        VStack(spacing: 10) {
            barra(l, acostado: acostado)
            if let nota = l?.yo?.nota, !nota.isEmpty {
                Text("Te la presentan: \(nota)")
                    .font(.footnote)
                    .foregroundStyle(Tono.texto)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 9)
                    .background(Tono.vidrio.opacity(0.6), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            Mosaico(cuadros: centro.cuadros, acostado: acostado)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            if !acostado {
                // Con seis botones (cámara prendida) se achican para caber en un iPhone chico sin encimarse.
                let lista = botones(l)
                let pocos = lista.count <= 5
                HStack(alignment: .top, spacing: 0) {
                    ForEach(lista) { b in
                        boton(b, conEtiqueta: true, tam: pocos ? 50 : 46, colgarAncho: pocos ? 64 : nil).frame(maxWidth: .infinity)
                    }
                }
                .padding(.top, 2)
            }
        }
        .padding(10)
        .background(Tono.escena, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 26, style: .continuous).stroke(Tono.linea2))
    }

    private struct Boton: Identifiable {
        let id: String
        let icono: String
        let etiqueta: String
        var activo = false
        var tinte: Color?
        var habilitado = true
        let accion: () -> Void
    }

    private func botones(_ l: LlamadaDto?) -> [Boton] {
        var b: [Boton] = [
            Boton(id: "mic", icono: centro.microfono ? "mic.fill" : "mic.slash.fill", etiqueta: centro.microfono ? "Silenciar" : "Activar",
                  activo: !centro.microfono, habilitado: centro.conectado) { centro.alternarMicrofono() },
            Boton(id: "cam", icono: centro.camara ? "video.fill" : "video.slash.fill", etiqueta: "Cámara",
                  activo: centro.camara, habilitado: centro.conectado) { centro.alternarCamara() },
        ]
        if centro.camara {
            b.append(Boton(id: "voltear", icono: "arrow.triangle.2.circlepath.camera.fill", etiqueta: "Voltear", habilitado: centro.conectado) { centro.voltearCamara() })
        }
        b.append(Boton(id: "agregar", icono: "person.badge.plus", etiqueta: "Agregar", habilitado: centro.conectado) { elegir = .sumar })
        if l?.origen != "REUNION" {
            b.append(Boton(id: "pasar", icono: "arrow.right.to.line", etiqueta: "Pasar", habilitado: centro.conectado) { elegir = .pasar })
        }
        b.append(Boton(id: "colgar", icono: "phone.down.fill", etiqueta: "Colgar", tinte: Tono.coral) { centro.colgar() })
        return b
    }

    private func boton(_ b: Boton, conEtiqueta: Bool, tam: CGFloat, colgarAncho: CGFloat?) -> some View {
        BotonRedondo(
            icono: b.icono, etiqueta: b.etiqueta, activo: b.activo, tinte: b.tinte, tam: tam,
            ancho: b.id == "colgar" ? colgarAncho : nil, conEtiqueta: conEtiqueta, habilitado: b.habilitado, accion: b.accion
        )
    }
}

/// Los cuadros llenan el escenario: de pie, dos personas una sobre otra y luego de dos en dos; acostado, en una fila.
/// Una fila con menos cuadros queda centrada con el mismo ancho (`LlamadaTextos.filasMosaico`).
private struct Mosaico: View {
    let cuadros: [CuadroLlamada]
    let acostado: Bool

    var body: some View {
        GeometryReader { geo in
            let ancho = geo.size.width, alto = geo.size.height
            let filas = LlamadaTextos.filasMosaico(cuadros.count, acostado: acostado || ancho > alto * 1.25)
            let columnas = CGFloat(filas.max() ?? 1)
            let hueco: CGFloat = 8
            let w = max(0, (ancho - hueco * (columnas - 1)) / columnas)
            let h = max(0, (alto - hueco * CGFloat(max(filas.count - 1, 0))) / CGFloat(max(filas.count, 1)))
            VStack(spacing: hueco) {
                ForEach(Array(filas.enumerated()), id: \.offset) { i, enFila in
                    let inicio = filas.prefix(i).reduce(0, +)
                    HStack(spacing: hueco) {
                        ForEach(cuadros[inicio..<min(inicio + enFila, cuadros.count)]) { c in
                            Cuadro(c: c).frame(width: w, height: h)
                        }
                    }
                }
            }
            .frame(width: ancho, height: alto)
        }
    }
}

private struct Cuadro: View {
    let c: CuadroLlamada

    var body: some View {
        GeometryReader { g in
            ZStack(alignment: .bottomLeading) {
                RoundedRectangle(cornerRadius: 16, style: .continuous).fill(Tono.cuadro)
                if let track = c.video {
                    SwiftUIVideoView(track, layoutMode: .fill, mirrorMode: c.local ? .mirror : .off)
                        .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                } else {
                    Avatar(nombre: c.nombre, tam: min(112, max(44, min(g.size.width, g.size.height) * 0.34)))
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                HStack(spacing: 7) {
                    Barras(habla: c.hablando)
                    Text(c.local ? "Tú" : c.nombre)
                        .font(.system(size: 12.5, weight: .semibold))
                        .foregroundStyle(Tono.texto)
                        .lineLimit(1)
                }
                .padding(.horizontal, 9)
                .padding(.vertical, 5)
                .background(Color(rgb: 0x04070B).opacity(0.72), in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                .padding(8)
            }
        }
        .overlay(
            RoundedRectangle(cornerRadius: 16, style: .continuous)
                .stroke(c.hablando ? Tono.habla : Color.white.opacity(0.10), lineWidth: c.hablando ? 2 : 1)
        )
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(c.hablando ? "\(c.local ? "Tú" : c.nombre), hablando" : (c.local ? "Tú" : c.nombre))
    }
}

// MARK: - Agregar o pasar

/// La gente por área y quién está libre, como en la web. Se elige a alguien y abajo sale qué hacer: «Llamar a X ahora»
/// para agregar; para pasar, una nota opcional y «Presentar primero» o «Pasar directo».
private struct ElegirPersona: View {
    let modo: ModoElegir
    let llamadaId: Int64
    let yaEstan: Set<Int64>
    /// «Clientes · cuenta principal» al final: solo los que quien llama puede invitar (Adam, 18-12-2026).
    var conClientes = false
    let cerrar: () -> Void
    @State private var colegas: [LlamadaColegaDto]?
    @State private var clientes: [ClienteInvitableDto] = []
    @State private var buscar = ""
    @State private var elegido: LlamadaColegaDto?
    @State private var cliente: ClienteInvitableDto?
    @State private var invitado: String?
    @State private var nota = ""
    @State private var aviso: String?
    @State private var enviando = false

    private var pila: String { (elegido?.nombre ?? "").split(separator: " ").first.map(String.init) ?? "" }

    var body: some View {
        NavigationStack {
            let grupos = LlamadaTextos.gruposColegas(colegas ?? [], buscar: buscar, excluir: yaEstan)
            let clientesVisibles = conClientes ? LlamadaTextos.filtrarClientes(clientes, buscar: buscar) : []
            List {
                if colegas == nil {
                    Text("Cargando…").foregroundStyle(Tono.tenue).listRowBackground(Tono.tarjeta)
                } else if grupos.isEmpty && clientesVisibles.isEmpty {
                    Text(buscar.isEmpty ? "Todo el equipo ya está en la llamada." : "Nadie con ese nombre.")
                        .foregroundStyle(Tono.tenue)
                        .listRowBackground(Tono.tarjeta)
                }
                ForEach(grupos) { g in
                    Section {
                        ForEach(g.gente) { c in fila(c) }
                    } header: {
                        Etiqueta(texto: g.titulo)
                    }
                }
                if !clientesVisibles.isEmpty {
                    Section {
                        ForEach(clientesVisibles) { c in filaCliente(c) }
                    } header: {
                        Etiqueta(texto: "Clientes · cuenta principal")
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Tono.tinta)
            .searchable(text: $buscar, placement: .navigationBarDrawer(displayMode: .always), prompt: conClientes ? "Buscar persona, área o cliente" : "Buscar persona o área")
            .navigationTitle(modo == .sumar ? "Agregar a la llamada" : "Pasar llamada a…")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cerrar", action: cerrar) } }
            .safeAreaInset(edge: .bottom) { panel }
            .task {
                do { colegas = try await LlamadasRepository.shared.colegas() } catch {
                    colegas = []
                    aviso = "No se pudo cargar al equipo."
                }
                if conClientes { clientes = await LlamadasRepository.shared.clientesInvitables() }
            }
        }
        .preferredColorScheme(.dark)
        .tint(Tono.texto)
    }

    private func fila(_ c: LlamadaColegaDto) -> some View {
        let esEl = elegido?.id != nil && elegido?.id == c.id
        return Button {
            elegido = c
            cliente = nil
        } label: {
            HStack(spacing: 12) {
                Avatar(nombre: c.nombre ?? "", tam: 40)
                    .overlay(alignment: .bottomTrailing) {
                        if let ocupado = c.enLlamada {
                            Circle()
                                .fill(ocupado ? Tono.ocupado : Tono.habla)
                                .frame(width: 11, height: 11)
                                .overlay(Circle().stroke(Tono.tarjeta, lineWidth: 2))
                        }
                    }
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.nombre ?? "").font(.system(size: 15, weight: .semibold)).foregroundStyle(Tono.texto).lineLimit(1)
                    let detalle = LlamadaTextos.detalleColega(c)
                    if !detalle.isEmpty {
                        Text(detalle).font(.system(size: 12.5)).foregroundStyle(Tono.tenue).lineLimit(1)
                    }
                }
                Spacer(minLength: 8)
                if esEl {
                    Text("Elegido")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(Tono.hablaTexto)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 4)
                        .background(Tono.habla.opacity(0.16), in: Capsule())
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(esEl ? Tono.habla.opacity(0.10) : Tono.tarjeta)
        .accessibilityIdentifier("colega-fila")
        .accessibilityAddTraits(esEl ? .isSelected : [])
    }

    private func filaCliente(_ c: ClienteInvitableDto) -> some View {
        let esEl = cliente?.clienteId == c.clienteId
        return Button {
            cliente = c
            elegido = nil
            invitado = nil
        } label: {
            HStack(spacing: 12) {
                Avatar(nombre: c.nombre ?? "", tam: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.nombre ?? "").font(.system(size: 15, weight: .semibold)).foregroundStyle(Tono.texto).lineLimit(1)
                    Text([c.contacto, LlamadaTextos.comoLlegaInvitacion(c)].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(.system(size: 12.5)).foregroundStyle(Tono.tenue).lineLimit(2)
                }
                Spacer(minLength: 8)
                if esEl {
                    Text("Elegido")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(Tono.hablaTexto)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 4)
                        .background(Tono.habla.opacity(0.16), in: Capsule())
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(esEl ? Tono.habla.opacity(0.10) : Tono.tarjeta)
        .accessibilityIdentifier("cliente-fila")
        .accessibilityAddTraits(esEl ? .isSelected : [])
    }

    private var panel: some View {
        VStack(spacing: 10) {
            if let aviso {
                Text(aviso).font(.footnote).foregroundStyle(Tono.coral).frame(maxWidth: .infinity, alignment: .leading)
            }
            if let cliente {
                if let invitado {
                    Text("\(invitado) Entra en cuanto lo abra, sin sala de espera desde su portal.")
                        .font(.footnote)
                        .foregroundStyle(Tono.tenue)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    principal("Listo", habilitado: true) { cerrar() }
                } else {
                    principal(enviando ? "Invitando…" : "Invitar a \(cliente.nombre ?? "este cliente")", habilitado: !enviando) { invitar() }
                }
            } else if modo == .pasar {
                TextField("Nota para quien recibe (opcional)", text: $nota)
                    .foregroundStyle(Tono.texto)
                    .padding(.horizontal, 14)
                    .frame(height: 46)
                    .background(Tono.tarjeta, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Tono.linea2))
                HStack(spacing: 8) {
                    principal("Presentar primero") { pasar(directo: false) }
                    Button { pasar(directo: true) } label: {
                        Text("Pasar directo")
                            .font(.system(size: 15, weight: .medium))
                            .foregroundStyle(Tono.texto)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(Tono.linea2))
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(Presion())
                    .disabled(elegido == nil || enviando)
                    .opacity(elegido == nil ? 0.5 : 1)
                }
                Text(elegido == nil
                     ? "Elige a quién. «Presentar primero» te deja hablar con esa persona antes de soltar la llamada; «Pasar directo» la manda de una vez."
                     : "«Presentar primero»: a \(pila) le suena con el resumen y tú sigues en la llamada hasta que te despidas. «Pasar directo»: sales en cuanto conteste.")
                    .font(.footnote)
                    .foregroundStyle(Tono.tenue)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                principal(elegido == nil ? "Elige a quién agregar" : "Llamar a \(pila) ahora") { sumar() }
            }
        }
        .padding(16)
        .background(Tono.tinta.opacity(0.97))
        .overlay(alignment: .top) { Rectangle().fill(Tono.linea).frame(height: 1) }
    }

    private func principal(_ texto: String, habilitado: Bool? = nil, accion: @escaping () -> Void) -> some View {
        let activo = habilitado ?? (elegido != nil && !enviando)
        return Button(action: accion) {
            Text(texto)
                .font(.system(size: 15, weight: .semibold))
                .foregroundStyle(Tono.claroTexto)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(Tono.claro.opacity(activo ? 1 : 0.5), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(Presion())
        .disabled(!activo)
    }

    private func invitar() {
        guard let c = cliente else { return }
        enviando = true
        aviso = nil
        Task {
            do {
                invitado = LlamadaTextos.avisoDeInvitacion(try await LlamadasRepository.shared.invitarCliente(llamadaId, clienteId: c.clienteId))
            } catch { aviso = LlamadaTextos.error(error) }
            enviando = false
        }
    }

    private func sumar() {
        guard let id = elegido?.id else { return }
        enviando = true
        Task {
            do {
                _ = try await LlamadasRepository.shared.sumar(llamadaId, userId: id)
                cerrar()
            } catch { aviso = LlamadaTextos.error(error) }
            enviando = false
        }
    }

    private func pasar(directo: Bool) {
        guard let id = elegido?.id else { return }
        let texto = nota
        enviando = true
        Task {
            do {
                _ = try await LlamadasRepository.shared.pasar(llamadaId, userId: id, directo: directo, nota: texto)
                cerrar()
            } catch { aviso = LlamadaTextos.error(error) }
            enviando = false
        }
    }
}
