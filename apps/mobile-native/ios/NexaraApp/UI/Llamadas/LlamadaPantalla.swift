import SwiftUI
import LiveKit

// Pantalla de llamada (16-12-2026; pulida el mismo día). El mismo lenguaje que la web (`components/llamadas`, maqueta
// «Videollamada en curso» que Adam aprobó para toda la plataforma) y que Android: tinta casi negra con retícula tenue,
// cuadros sobrios, iniciales sobre gris neutro, verde de acción para contestar, coral para colgar y un solo elemento
// vivo, el orbe del asistente cuando la llamada lleva minuta. De pie: encabezado, escenario y botones abajo. Acostado
// (teléfono horizontal): el escenario a todo lo ancho y los botones en una columna a la derecha.

/// Se pone una vez en la raíz: muestra la llamada encima de todo.
struct LlamadasCapa: ViewModifier {
    @ObservedObject private var centro = LlamadasCentro.shared
    /// La del cliente en su portal. Nunca están las dos: una sesión es del equipo o de un cliente.
    @ObservedObject private var cliente = LlamadaClienteCentro.shared

    func body(content: Content) -> some View {
        content
            .fullScreenCover(item: $centro.pantalla) { p in
                LlamadaPantalla(pantalla: p)
            }
            .fullScreenCover(isPresented: Binding(get: { cliente.sesion != nil }, set: { if !$0 { cliente.colgar() } })) {
                LlamadaClientePantalla()
            }
            .task {
                // Solo capturas del modo demo: deja que la raíz se pinte antes de abrir la llamada de muestra.
                guard LlamadasCentro.modoDemo != nil else { return }
                try? await Task.sleep(nanoseconds: 1_500_000_000)
                centro.arrancarDemoSiToca()
                cliente.arrancarDemoSiToca()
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
            LlamadaFondo()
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
            Circle().fill(LlamadaTono.habla).frame(width: 6, height: 6)
            LlamadaEtiqueta(texto: video ? "Videollamada · NEXARA" : "Llamada · NEXARA", color: LlamadaTono.tenue)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .background(LlamadaTono.tarjeta, in: Capsule())
        .overlay(Capsule().stroke(LlamadaTono.linea))
    }

    private func quien(tam: CGFloat) -> some View {
        VStack(spacing: 0) {
            LlamadaAvatar(nombre: de, tam: tam)
                .padding(tam * 0.12)
                .overlay(Circle().stroke(Color.white.opacity(0.10), lineWidth: 1))
                .padding(tam * 0.1)
                .overlay(Circle().stroke(Color.white.opacity(0.05), lineWidth: 1))
            Text(de)
                .font(NxFont.fijo(size: tam > 90 ? 30 : 24, weight: .semibold))
                .tracking(-0.6)
                .foregroundStyle(LlamadaTono.texto)
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.7)
                .padding(.top, tam > 90 ? 20 : 12)
            if let nota, !nota.isEmpty {
                Text(nota)
                    .font(NxFont.texto(15, weight: .regular, relativeTo: .subheadline))
                    .foregroundStyle(LlamadaTono.tenue)
                    .multilineTextAlignment(.center)
                    .lineLimit(3)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .background(LlamadaTono.tarjeta, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 14, style: .continuous).stroke(LlamadaTono.linea))
                    .padding(.top, 14)
            }
        }
    }

    private var rechazar: some View {
        LlamadaBoton(icono: "phone.down.fill", etiqueta: "Rechazar", tinte: LlamadaTono.coral, tam: 72) { centro.rechazar(id) }
    }

    private var contestar: some View {
        LlamadaBoton(icono: video ? "video.fill" : "phone.fill", etiqueta: "Contestar", tinte: LlamadaTono.accion, tam: 72) {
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
    @State private var detalles = false
    /// Participante cuya entrada se está contestando.
    @State private var admitiendo: Int64?
    @State private var avisoEspera: String?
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
                    .background(LlamadaTono.tarjeta, in: Capsule())
                    .overlay(Capsule().stroke(LlamadaTono.linea))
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
            guard let modo = LlamadasCentro.modoDemo, ["agregar", "detalles"].contains(modo) else { return }
            try? await Task.sleep(nanoseconds: 700_000_000)
            if modo == "agregar" { elegir = .pasar } else { detalles = true }
        }
        .sheet(isPresented: $detalles) {
            LlamadaDetalles(yoId: yoId, admitiendo: admitiendo, alAdmitir: admitir) { detalles = false }
                .presentationDetents([.medium, .large])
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
        if centro.reconectando { return "Reconectando…" }
        if centro.llamada?.estado == "SONANDO" { return "Sonando…" }
        if let c = centro.contestada { return LlamadaTextos.cronometro(Int(ahora.timeIntervalSince(c))) }
        return "00:00"
    }

    private func cabecera(_ l: LlamadaDto?) -> some View {
        VStack(spacing: 4) {
            LlamadaEtiqueta(texto: LlamadaTextos.tipo(origen: l?.origen, carril: l?.carril, video: l?.video == true))
            Text(l.map { LlamadaTextos.titulo($0, yoId: yoId) } ?? "Llamada")
                .font(NxFont.fijo(size: 22, weight: .semibold))
                .tracking(-0.5)
                .foregroundStyle(LlamadaTono.texto)
                .multilineTextAlignment(.center)
                .lineLimit(2)
            if let asunto = l.flatMap(LlamadaTextos.asunto) {
                Text(asunto).font(NxFont.texto(13, weight: .regular, relativeTo: .footnote)).foregroundStyle(LlamadaTono.tenue).multilineTextAlignment(.center).lineLimit(2)
            }
            if conMinuta { LlamadaChipMinuta(grabando: centro.grabando).padding(.top, 6) }
        }
        .frame(maxWidth: .infinity)
        .padding(.horizontal, 48)
        .overlay(alignment: .topTrailing) { if l != nil { botonDetalles } }
        .padding(.top, 6)
    }

    private var conMinuta: Bool { centro.minuta && centro.llamada?.estado == "EN_CURSO" }

    private var botonDetalles: some View {
        LlamadaBoton(icono: "info", etiqueta: "Detalles de la llamada", tam: 44, conEtiqueta: false) { detalles = true }
            .accessibilityIdentifier("llamada-detalles")
    }

    /// Quien llegó con el enlace de invitados espera aquí a que alguien de dentro lo deje pasar.
    private func admitir(_ p: LlamadaParticipanteDto, _ pasa: Bool) {
        guard let id = centro.llamadaId, let quien = p.id, admitiendo == nil else { return }
        admitiendo = quien
        avisoEspera = nil
        Task {
            do { centro.actualizar(try await LlamadasRepository.shared.admitir(id, participanteId: quien, pasa: pasa)) } catch {
                avisoEspera = LlamadaTextos.error(error)
            }
            admitiendo = nil
        }
    }

    /// La barra del escenario: reloj y cuántos están. Acostado, sin encabezado, también la minuta y los detalles.
    private func barra(_ l: LlamadaDto?, acostado: Bool) -> some View {
        HStack(spacing: 8) {
            if l?.estado == "EN_CURSO" {
                Circle().fill(LlamadaTono.coral).frame(width: 6, height: 6)
            }
            Text(relojTexto)
                .font(.system(size: 12.5, weight: .medium, design: .monospaced))
                .foregroundStyle(LlamadaTono.tenue)
                .monospacedDigit()
            if acostado, let l {
                Text(LlamadaTextos.titulo(l, yoId: yoId))
                    .font(NxFont.fijo(size: 14, weight: .semibold))
                    .foregroundStyle(LlamadaTono.texto)
                    .lineLimit(1)
            }
            Text(centro.aviso ?? LlamadaTextos.cuantosEnLlamada(dentro))
                .font(NxFont.fijo(size: 13))
                .foregroundStyle(centro.aviso != nil ? LlamadaTono.coral : LlamadaTono.tenue)
                .lineLimit(1)
            Spacer(minLength: 6)
            if acostado {
                if conMinuta { LlamadaChipMinuta(grabando: centro.grabando) }
                if l != nil { botonDetalles }
            }
        }
        .padding(.horizontal, 4)
    }

    private func escenario(_ l: LlamadaDto?, acostado: Bool) -> some View {
        VStack(spacing: 10) {
            barra(l, acostado: acostado)
            if let nota = l?.yo?.nota, !nota.isEmpty {
                Text("Te la presentan: \(nota)")
                    .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                    .foregroundStyle(LlamadaTono.texto)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 9)
                    .background(LlamadaTono.vidrio.opacity(0.6), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            if let p = LlamadaMinuta.esperando(l).first {
                LlamadaEspera(p: p, ocupado: admitiendo != nil) { admitir(p, $0) }.frame(maxWidth: 560)
            }
            if let avisoEspera {
                Text(avisoEspera).font(NxFont.texto(13, weight: .regular, relativeTo: .footnote)).foregroundStyle(LlamadaTono.coral)
            }
            LlamadaMosaico(cuadros: centro.cuadros, acostado: acostado)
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
        .background(LlamadaTono.escena, in: RoundedRectangle(cornerRadius: 26, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 26, style: .continuous).stroke(LlamadaTono.linea2))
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
        b.append(Boton(id: "colgar", icono: "phone.down.fill", etiqueta: "Colgar", tinte: LlamadaTono.coral) { centro.colgar() })
        return b
    }

    private func boton(_ b: Boton, conEtiqueta: Bool, tam: CGFloat, colgarAncho: CGFloat?) -> some View {
        LlamadaBoton(
            icono: b.icono, etiqueta: b.etiqueta, activo: b.activo, tinte: b.tinte, tam: tam,
            ancho: b.id == "colgar" ? colgarAncho : nil, conEtiqueta: conEtiqueta, habilitado: b.habilitado, accion: b.accion
        )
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
                    Text("Cargando…").foregroundStyle(LlamadaTono.tenue).listRowBackground(LlamadaTono.tarjeta)
                } else if grupos.isEmpty && clientesVisibles.isEmpty {
                    Text(buscar.isEmpty ? "Todo el equipo ya está en la llamada." : "Nadie con ese nombre.")
                        .foregroundStyle(LlamadaTono.tenue)
                        .listRowBackground(LlamadaTono.tarjeta)
                }
                ForEach(grupos) { g in
                    Section {
                        ForEach(g.gente) { c in fila(c) }
                    } header: {
                        LlamadaEtiqueta(texto: g.titulo)
                    }
                }
                if !clientesVisibles.isEmpty {
                    Section {
                        ForEach(clientesVisibles) { c in filaCliente(c) }
                    } header: {
                        LlamadaEtiqueta(texto: "Clientes · cuenta principal")
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(LlamadaTono.tinta)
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
        .tint(LlamadaTono.texto)
    }

    private func fila(_ c: LlamadaColegaDto) -> some View {
        let esEl = elegido?.id != nil && elegido?.id == c.id
        return Button {
            elegido = c
            cliente = nil
        } label: {
            HStack(spacing: 12) {
                LlamadaAvatar(nombre: c.nombre ?? "", tam: 40, foto: c.avatarUrl)
                    .overlay(alignment: .bottomTrailing) {
                        if let ocupado = c.enLlamada {
                            Circle()
                                .fill(ocupado ? LlamadaTono.ocupado : LlamadaTono.habla)
                                .frame(width: 11, height: 11)
                                .overlay(Circle().stroke(LlamadaTono.tarjeta, lineWidth: 2))
                        }
                    }
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.nombre ?? "").font(NxFont.fijo(size: 15, weight: .semibold)).foregroundStyle(LlamadaTono.texto).lineLimit(1)
                    let detalle = LlamadaTextos.detalleColega(c)
                    if !detalle.isEmpty {
                        Text(detalle).font(NxFont.fijo(size: 12.5)).foregroundStyle(LlamadaTono.tenue).lineLimit(1)
                    }
                }
                Spacer(minLength: 8)
                if esEl {
                    Text("Elegido")
                        .font(NxFont.fijo(size: 12, weight: .semibold))
                        .foregroundStyle(LlamadaTono.hablaTexto)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 4)
                        .background(LlamadaTono.habla.opacity(0.16), in: Capsule())
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(esEl ? LlamadaTono.habla.opacity(0.10) : LlamadaTono.tarjeta)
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
                LlamadaAvatar(nombre: c.nombre ?? "", tam: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(c.nombre ?? "").font(NxFont.fijo(size: 15, weight: .semibold)).foregroundStyle(LlamadaTono.texto).lineLimit(1)
                    Text([c.contacto, LlamadaTextos.comoLlegaInvitacion(c)].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · "))
                        .font(NxFont.fijo(size: 12.5)).foregroundStyle(LlamadaTono.tenue).lineLimit(2)
                }
                Spacer(minLength: 8)
                if esEl {
                    Text("Elegido")
                        .font(NxFont.fijo(size: 12, weight: .semibold))
                        .foregroundStyle(LlamadaTono.hablaTexto)
                        .padding(.horizontal, 9)
                        .padding(.vertical, 4)
                        .background(LlamadaTono.habla.opacity(0.16), in: Capsule())
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .listRowBackground(esEl ? LlamadaTono.habla.opacity(0.10) : LlamadaTono.tarjeta)
        .accessibilityIdentifier("cliente-fila")
        .accessibilityAddTraits(esEl ? .isSelected : [])
    }

    private var panel: some View {
        VStack(spacing: 10) {
            if let aviso {
                Text(aviso).font(NxFont.texto(13, weight: .regular, relativeTo: .footnote)).foregroundStyle(LlamadaTono.coral).frame(maxWidth: .infinity, alignment: .leading)
            }
            if let cliente {
                if let invitado {
                    Text("\(invitado) Entra en cuanto lo abra, sin sala de espera desde su portal.")
                        .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                        .foregroundStyle(LlamadaTono.tenue)
                        .frame(maxWidth: .infinity, alignment: .leading)
                    principal("Listo", habilitado: true) { cerrar() }
                } else {
                    principal(enviando ? "Invitando…" : "Invitar a \(cliente.nombre ?? "este cliente")", habilitado: !enviando) { invitar() }
                }
            } else if modo == .pasar {
                TextField("Nota para quien recibe (opcional)", text: $nota)
                    .foregroundStyle(LlamadaTono.texto)
                    .padding(.horizontal, 14)
                    .frame(height: 46)
                    .background(LlamadaTono.tarjeta, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(LlamadaTono.linea2))
                HStack(spacing: 8) {
                    principal("Presentar primero") { pasar(directo: false) }
                    Button { pasar(directo: true) } label: {
                        Text("Pasar directo")
                            .font(NxFont.fijo(size: 15, weight: .medium))
                            .foregroundStyle(LlamadaTono.texto)
                            .frame(maxWidth: .infinity, minHeight: 48)
                            .overlay(RoundedRectangle(cornerRadius: 12, style: .continuous).stroke(LlamadaTono.linea2))
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(LlamadaPresion())
                    .disabled(elegido == nil || enviando)
                    .opacity(elegido == nil ? 0.5 : 1)
                }
                Text(elegido == nil
                     ? "Elige a quién. «Presentar primero» te deja hablar con esa persona antes de soltar la llamada; «Pasar directo» la manda de una vez."
                     : "«Presentar primero»: a \(pila) le suena con el resumen y tú sigues en la llamada hasta que te despidas. «Pasar directo»: sales en cuanto conteste.")
                    .font(NxFont.texto(13, weight: .regular, relativeTo: .footnote))
                    .foregroundStyle(LlamadaTono.tenue)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                principal(elegido == nil ? "Elige a quién agregar" : "Llamar a \(pila) ahora") { sumar() }
            }
        }
        .padding(16)
        .background(LlamadaTono.tinta.opacity(0.97))
        .overlay(alignment: .top) { Rectangle().fill(LlamadaTono.linea).frame(height: 1) }
    }

    private func principal(_ texto: String, habilitado: Bool? = nil, accion: @escaping () -> Void) -> some View {
        let activo = habilitado ?? (elegido != nil && !enviando)
        return Button(action: accion) {
            Text(texto)
                .font(NxFont.fijo(size: 15, weight: .semibold))
                .foregroundStyle(LlamadaTono.claroTexto)
                .frame(maxWidth: .infinity, minHeight: 48)
                .background(LlamadaTono.claro.opacity(activo ? 1 : 0.5), in: RoundedRectangle(cornerRadius: 12, style: .continuous))
        }
        .buttonStyle(LlamadaPresion())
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
