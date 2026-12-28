import SwiftUI

// Piezas que comparten la lista de Reuniones, la reunión de cerca y sus hojas. Gemelas de `PiezasReunion.kt`.

/// Cuadro de color de la reunión: morado si es junta, verde si fue una llamada (el `Sello` de la web).
struct SelloReunion: View {
    let medio: String?
    var lado: CGFloat = 36

    private var color: Color {
        medio == "LLAMADA"
            ? Color(red: 0x2F / 255, green: 0x9A / 255, blue: 0x5C / 255)
            : Color(red: 0x7C / 255, green: 0x62 / 255, blue: 0xC9 / 255)
    }

    private var icono: String {
        switch medio {
        case "LLAMADA": return "phone"
        case "VIDEO": return "video"
        default: return "person.3"
        }
    }

    var body: some View {
        Image(systemName: icono)
            .font(.system(size: lado * (icono == "person.3" ? 0.36 : 0.44), weight: .medium))
            .foregroundStyle(color)
            .frame(width: lado, height: lado)
            .background(color.opacity(0.14), in: RoundedRectangle(cornerRadius: lado * 0.31, style: .continuous))
            .accessibilityHidden(true)
    }
}

struct ChipDeReunion: View {
    let insignia: ReunionesTablero.Insignia

    var body: some View {
        if !insignia.texto.isEmpty { NxStatusChip(text: insignia.texto, tone: insignia.tono) }
    }
}

/// Quiénes, encimados; los que no caben, en número. Se leen por nombre en VoiceOver.
struct CarasReunion: View {
    let personas: [PersonaBreve]
    var maximo = 6
    var lado: CGFloat = 28

    var body: some View {
        if !personas.isEmpty {
            let visibles = Array(personas.prefix(personas.count > maximo ? maximo - 1 : maximo))
            let resto = personas.count - visibles.count
            HStack(spacing: -8) {
                ForEach(Array(visibles.enumerated()), id: \.offset) { _, p in
                    NxAvatar(nombre: p.nombre ?? "", url: p.avatarUrl, size: lado, estilo: .persona)
                        .padding(2)
                        .background(NxColors.card, in: Circle())
                }
                if resto > 0 {
                    Text("+\(resto)")
                        .font(NxType.labelSmall)
                        .foregroundStyle(NxColors.fg2)
                        .frame(width: lado, height: lado)
                        .background(NxColors.sunken, in: Circle())
                        .padding(2)
                        .background(NxColors.card, in: Circle())
                }
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(personas.compactMap(\.nombre).joined(separator: ", "))
        }
    }
}

/// Un renglón de reunión o de llamada: su sello, qué es, su línea de apoyo, en qué va y la hora.
struct FilaConSello: View {
    let medio: String?
    let titulo: String
    let linea: String
    let insignia: ReunionesTablero.Insignia
    let hora: String
    let onAbrir: () -> Void

    var body: some View {
        Button(action: onAbrir) {
            HStack(alignment: .center, spacing: 12) {
                SelloReunion(medio: medio)
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo)
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if !linea.isEmpty {
                        Text(linea)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.muted)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    // En una fila el estado es una palabra con color, no otra pastilla.
                    if !insignia.texto.isEmpty {
                        Text(insignia.texto).font(NxV2Type.notaFuerte).foregroundStyle(insignia.tono.fg)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if !hora.isEmpty {
                    Text(hora)
                        .font(NxType.titleSmall)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.fg2)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .combine)
    }
}

/// Las reuniones de un día: «Hoy», «Mañana», «Jueves 17 dic».
struct DiaDeReuniones: View {
    let dia: ReunionesTablero.GrupoDeDia<ReunionFila>
    let hoy: String
    var ahora: [Int: AhoraReunion] = [:]
    let onAbrir: (Int) -> Void

    var body: some View {
        NxAgrupada(titulo: dia.titulo) {
            ForEach(Array(dia.filas.enumerated()), id: \.element.id) { i, r in
                if i > 0 { NxAgrupadaDivisor() }
                FilaConSello(
                    medio: r.medio,
                    titulo: ReunionesRules.titulo(tipo: r.tipo, titulo: r.titulo),
                    linea: ReunionesTablero.lineaDeFila(r, hoy: hoy, ahora: ahora[r.id], yo: SessionStore.shared.currentUser.flatMap { Int($0.id) }),
                    insignia: ReunionesTablero.insigniaDeAgenda(r, hoy: hoy),
                    hora: ReunionesTablero.horaCorta(r.horaInicio),
                    onAbrir: { onAbrir(r.id) }
                )
                .nxRenglonAbierto(r.id)
                .accessibilityIdentifier("reunion-fila-\(r.id)")
            }
        }
    }
}

/// De qué reunión salió, para abrirla: a la izquierda y en un renglón, con su alto de toque.
struct EnlaceAReunion: View {
    let texto: String
    let onAbrir: () -> Void

    var body: some View {
        Button(action: onAbrir) {
            Text(texto)
                .font(NxType.labelLarge)
                .foregroundStyle(NxColors.brandText)
                .lineLimit(1)
                .frame(minHeight: NxMetrics.minTap, alignment: .leading)
                .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityHint("Abre la reunión")
    }
}

/// Un acuerdo ya guardado: qué, a quién y para cuándo, cómo va, y lo que le toca hacer a quien mira. Marcarlo cumplido está
/// a un toque; lo demás, en ⋯. Lo usan la reunión y la lista de los que siguen abiertos.
struct FilaAcuerdo: View {
    let a: AcuerdoReunion
    /// Es suyo o conduce la reunión.
    let mueve: Bool
    let conduce: Bool
    let ocupado: Bool
    /// Otra cosa se está guardando.
    let bloqueado: Bool
    var puedeCrear = false
    let onMover: (AcuerdosReunionRules.Opcion) -> Void
    let onActividad: () -> Void
    var onCorregir: (() -> Void)?
    var onAbrirActividad: ((Int) -> Void)?
    /// Fuera de su reunión: de cuál salió y cómo abrirla.
    var deReunion: String?
    var onAbrirReunion: (() -> Void)?

    @State private var cancelando = false

    private var apagado: Bool { a.tipo != "LECCION" && a.tipo != "RIESGO" && !AcuerdosReunionRules.abierto(a) }

    var body: some View {
        let opciones = AcuerdosReunionRules.opciones(a, mueve: mueve, conduce: conduce, corrige: onCorregir != nil)
        HStack(alignment: .top, spacing: 8) {
            VStack(alignment: .leading, spacing: 6) {
                Text(a.descripcion?.nilSiVacio ?? "Acuerdo sin descripción")
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(apagado ? NxColors.muted : NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                LineaFlexible {
                    if let quien = a.responsable {
                        NxAvatar(nombre: quien.nombre ?? "", url: quien.avatarUrl, size: 22, estilo: .persona)
                    }
                    let linea = AcuerdosReunionRules.linea(a)
                    if !linea.isEmpty {
                        Text(linea).font(NxType.bodyMedium).foregroundStyle(NxColors.muted)
                    }
                    ChipDeReunion(insignia: AcuerdosReunionRules.estado(a))
                }
                if let deReunion {
                    if let onAbrirReunion {
                        EnlaceAReunion(texto: deReunion, onAbrir: onAbrirReunion)
                    } else {
                        Text(deReunion).font(NxType.bodySmall).foregroundStyle(NxColors.muted)
                    }
                }
                botones(opciones)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            menu(opciones)
        }
        .padding(.leading, NxSpacing.screenH)
        .padding(.trailing, 4)
        .padding(.vertical, 12)
        .alert("¿Cancelar este acuerdo?", isPresented: $cancelando) {
            Button("Cancelar el acuerdo", role: .destructive) { onMover(.cancelar) }
            Button("No, dejarlo", role: .cancel) {}
        } message: {
            Text(textoDeCancelar)
        }
    }

    private var textoDeCancelar: String {
        let base = "Deja de contar como pendiente."
        guard let nombre = a.responsable?.nombre?.nilSiVacio else { return base }
        return "\(base) \(ReunionesTablero.primerNombre(nombre)) ya no lo ve entre lo suyo."
    }

    @ViewBuilder
    private func botones(_ opciones: [AcuerdosReunionRules.Opcion]) -> some View {
        let crear = AcuerdosReunionRules.puedeSerActividad(a, permitido: puedeCrear)
        if opciones.contains(.cumplido) || crear {
            LineaFlexible {
                if opciones.contains(.cumplido) {
                    BotonCompactoDeReunion(titulo: AcuerdosReunionRules.Opcion.cumplido.etiqueta, cargando: ocupado) { onMover(.cumplido) }
                        .disabled(bloqueado)
                }
                if crear {
                    BotonCompactoDeReunion(titulo: SoloSusTareasRules.solicita(SessionStore.shared.currentUser, para: a.responsableId ?? a.responsable?.id) ? "Solicitar actividad" : "Crear actividad",
                        action: onActividad)
                        .disabled(bloqueado)
                }
            }
        }
    }

    @ViewBuilder
    private func menu(_ opciones: [AcuerdosReunionRules.Opcion]) -> some View {
        let enMenu = opciones.filter { $0 != .cumplido }
        let suActividad = onAbrirActividad == nil ? nil : a.activity?.id
        if !enMenu.isEmpty || suActividad != nil {
            Menu {
                if let suActividad {
                    Button(["Abrir su actividad", a.activity?.anNumber].compactMap { $0 }.joined(separator: " ")) { onAbrirActividad?(suActividad) }
                }
                ForEach(enMenu, id: \.self) { o in
                    Button(o.etiqueta, role: o == .cancelar ? .destructive : nil) {
                        switch o {
                        case .corregir: onCorregir?()
                        case .cancelar: cancelando = true
                        default: onMover(o)
                        }
                    }
                }
            } label: {
                IconoDeMenuReunion()
            }
            .disabled(bloqueado)
            .accessibilityLabel("Opciones de: \(a.descripcion ?? "")")
        }
    }
}

/// En un renglón y centrado si cabe; con letra grande, en los que haga falta.
struct LineaFlexible<Contenido: View>: View {
    @ViewBuilder let contenido: () -> Contenido

    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(alignment: .center, spacing: 8) { contenido() }
            CoreFlowLayout(spacing: 8) { contenido() }
        }
    }
}

/// Los tres puntos, con su espacio de toque.
struct IconoDeMenuReunion: View {
    var body: some View {
        Image(systemName: "ellipsis")
            .font(.system(size: 17, weight: .semibold))
            .foregroundStyle(NxColors.fg2)
            .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
            .contentShape(Rectangle())
    }
}

/// Botón secundario de 44 para acciones dentro de un renglón o de una tarjeta.
struct BotonCompactoDeReunion: View {
    let titulo: String
    var icono: String?
    var cargando = false
    var principal = false
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            HStack(spacing: 6) {
                if cargando {
                    ProgressView().controlSize(.small)
                } else if let icono {
                    Image(systemName: icono).font(.system(size: 15, weight: .semibold)).accessibilityHidden(true)
                }
                Text(titulo)
            }
        }
        .buttonStyle(
            principal
                ? NxPillButtonStyle(fill: NxColors.brand, foreground: .white)
                : NxPillButtonStyle(fill: .clear, foreground: NxColors.brandText, border: NxColors.borderStrong)
        )
        .allowsHitTesting(!cargando)
    }
}

/// Botón de texto con ícono («Copiar», «Compartir», «Agregar acuerdo»). A plomo con el texto de arriba: sin margen propio.
struct BotonDeTextoReunion: View {
    let titulo: String
    let icono: String
    var centrado = false
    let action: () -> Void

    var body: some View {
        Button(action: action) { EtiquetaDeTextoReunion(titulo: titulo, icono: icono, centrado: centrado) }
            .buttonStyle(NxPressableStyle())
    }
}

struct EtiquetaDeTextoReunion: View {
    let titulo: String
    let icono: String
    var centrado = false

    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: icono).font(.system(size: 16, weight: .semibold)).accessibilityHidden(true)
            Text(titulo).font(NxType.labelLarge)
        }
        .foregroundStyle(NxColors.brandText)
        .frame(maxWidth: centrado ? .infinity : nil, minHeight: NxMetrics.minTap, alignment: centrado ? .center : .leading)
        .contentShape(Rectangle())
    }
}

/// Un aviso con lo que se hace al respecto: «2 minutas de otros días están por aprobar · Verlas».
struct AvisoConAccion: View {
    var titulo: String?
    let texto: String
    let accion: String
    var tono: NxTone = .warning
    let onAccion: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                if let titulo { Text(titulo).font(NxType.titleSmall).foregroundStyle(NxColors.fg) }
                Text(texto).font(NxType.bodyMedium).foregroundStyle(NxColors.fg2).fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 4)
            .accessibilityElement(children: .combine)
            if !accion.isEmpty { NxTextButton(accion, action: onAccion) }
        }
        .padding(.leading, NxSpacing.screenH)
        .padding(.trailing, 4)
        .padding(.vertical, 8)
        .background(tono.bg, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous).strokeBorder(tono.fg.opacity(0.3), lineWidth: 1))
    }
}

/// Una nota de apoyo con su espacio, para lo que no lleva tarjeta.
struct NotaDeReunion: View {
    let texto: String

    var body: some View {
        Text(texto)
            .font(NxType.bodyMedium)
            .foregroundStyle(NxColors.muted)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 4)
    }
}

/// Lo que se abre solo si hace falta.
struct PlegableDeReunion<Contenido: View>: View {
    let titulo: String
    @State private var abierto: Bool
    let contenido: Contenido

    init(_ titulo: String, abierto: Bool = false, @ViewBuilder contenido: () -> Contenido) {
        self.titulo = titulo
        _abierto = State(initialValue: abierto)
        self.contenido = contenido()
    }

    var body: some View {
        NxAgrupada {
            CabezaPlegable(titulo: titulo, abierto: $abierto)
            if abierto { contenido.padding(.bottom, 4) }
        }
    }
}

struct CabezaPlegable: View {
    let titulo: String
    @Binding var abierto: Bool

    var body: some View {
        Button {
            withAnimation(.easeOut(duration: 0.2)) { abierto.toggle() }
        } label: {
            HStack(spacing: 8) {
                Text(titulo)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.leading)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.down")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .rotationEffect(.degrees(abierto ? 180 : 0))
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 52)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityValue(abierto ? "Abierto" : "Cerrado")
    }
}

/// Un interruptor con su texto de apoyo, dentro de una lista agrupada.
struct InterruptorDeReunion<Inicio: View>: View {
    let titulo: String
    var detalle: String?
    let encendido: Bool
    let onCambio: (Bool) -> Void
    let inicio: Inicio

    init(_ titulo: String, detalle: String? = nil, encendido: Bool, onCambio: @escaping (Bool) -> Void, @ViewBuilder inicio: () -> Inicio) {
        self.titulo = titulo
        self.detalle = detalle
        self.encendido = encendido
        self.onCambio = onCambio
        self.inicio = inicio()
    }

    var body: some View {
        Toggle(isOn: Binding(get: { encendido }, set: { v in NxHaptics.tick(); onCambio(v) })) {
            HStack(spacing: 12) {
                inicio
                VStack(alignment: .leading, spacing: 2) {
                    Text(titulo).font(NxV2Type.cuerpo).foregroundStyle(NxColors.fg).fixedSize(horizontal: false, vertical: true)
                    if let detalle {
                        Text(detalle).font(NxV2Type.secundario).foregroundStyle(NxColors.muted).fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
        .tint(NxColors.brand)
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
    }
}

extension InterruptorDeReunion where Inicio == EmptyView {
    init(_ titulo: String, detalle: String? = nil, encendido: Bool, onCambio: @escaping (Bool) -> Void) {
        self.init(titulo, detalle: detalle, encendido: encendido, onCambio: onCambio, inicio: { EmptyView() })
    }
}

enum LigaDeReunion {
    static let salaWeb = "nexara.com.mx/sala/"

    static func texto(_ enlace: String) -> String { "Entra a la videollamada de la reunión: \(enlace)" }
}

/// «Copiar» y «Compartir» la liga de la sala, para los de fuera.
struct CompartirLiga<Etiqueta: View>: View {
    let enlace: String
    @ViewBuilder let etiqueta: () -> Etiqueta

    var body: some View {
        ShareLink(item: LigaDeReunion.texto(enlace)) { etiqueta() }
    }
}
