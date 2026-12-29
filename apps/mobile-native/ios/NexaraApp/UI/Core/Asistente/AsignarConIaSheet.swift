import SwiftUI
import UIKit

// «Asignar con IA y por voz» (dirección v2, punto 4): una hoja con el micrófono grande (mantener para hablar,
// deslizar arriba para manos libres, a la izquierda para cancelar, ondas en vivo) y un campo de texto; transcribe,
// interpreta y enseña cada propuesta como tarjeta editable. «Asignar» crea con `POST activities` (permisos de
// siempre). Sin IA, la hoja lo dice con el mensaje de la API y manda al formulario normal.
//
// Dos piezas para quien la conecta:
//  - `AsignarConIaBoton`: el botón «Asignar». Solo se pinta si la API dice que esta cuenta puede usarlo.
//  - `AsignarConIaSheet`: la hoja, por si se quiere abrir directo.

// MARK: - El botón

/// El botón «Asignar» (lápiz con chispa). Pregunta a la API si esta cuenta puede usar el asistente
/// (`GET ai/asistente/estado`, `asistente.puedeUsar`): con 403, con `disponible: false` o mientras no se sabe, no se
/// pinta (queda de tamaño cero). Al tocarlo abre `AsignarConIaSheet`. `onCreada` se llama cada vez que una actividad
/// quedó creada, para que la lista de atrás se recargue.
struct AsignarConIaBoton: View {
    let onCreada: () -> Void
    /// En la barra superior (Actividades) va solo la chispa, junto a la campana y la foto, igual que en Android.
    /// En el cuerpo de la pantalla (Inicio de dirección, escritorio) sigue siendo la cápsula suave de siempre.
    var enBarra: Bool = false

    @ObservedObject private var acceso = AsistenteIaAcceso.shared
    @State private var abierta = false

    init(enBarra: Bool = false, onCreada: @escaping () -> Void = {}) {
        self.enBarra = enBarra
        self.onCreada = onCreada
    }

    private var visible: Bool { acceso.estado.muestraBoton }

    /// 3.17: quien solo se autoasigna ve «Asignarme».
    private var paraMi: Bool { acceso.estado == .paraMi }

    var body: some View {
        // Sin permiso no existe: escondido con tamaño cero, VoiceOver lo seguía leyendo y el toque caía en Nexi.
        ZStack {
            Color.clear.frame(width: 0, height: 0).accessibilityHidden(true)
            if visible { boton }
        }
            .task { await acceso.refrescar() }
            .sheet(isPresented: $abierta) {
                AsignarConIaSheet(onCreada: onCreada)
            }
    }

    private var boton: some View {
        Button {
            NxHaptics.tick()
            abierta = true
        } label: {
            if enBarra {
                Image(systemName: "sparkles")
                    .font(.system(size: 20, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            } else {
                HStack(spacing: 6) {
                    chispas
                    Text(paraMi ? "Asignarme" : "Asignar")
                        .font(NxType.labelLarge)
                }
                .foregroundStyle(NxColors.brandText)
                .padding(.horizontal, 12)
                .frame(height: 36)
                .background(NxColors.brandSoft, in: Capsule())
                .frame(minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
            }
        }
        .buttonStyle(.plain)
        .accessibilityLabel(paraMi ? "Asignarme con IA" : "Asignar con IA")
        .accessibilityHint("Dilo o escríbelo y se arma la actividad para que la revises")
        .accessibilityIdentifier("asistente-boton")
    }

    /// Las chispas de la IA, el mismo dibujo que en Android.
    private var chispas: some View {
        Image(systemName: "sparkles")
            .font(.system(size: 15, weight: .semibold))
            .frame(width: 20, height: 20)
            .accessibilityHidden(true)
    }
}

// MARK: - La fila

/// «Asignar con IA» como fila de lista (Inicio de dirección): se toca toda la fila, igual que en Android.
struct AsignarConIaFila: View {
    var onCreada: () -> Void = {}
    @State private var abierta = false

    var body: some View {
        Button {
            NxHaptics.tick()
            abierta = true
        } label: {
            HStack(spacing: 12) {
                NxIconoTintado(clave: "actividades")
                VStack(alignment: .leading, spacing: 2) {
                    Text("Asignar con IA")
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                    Text("Dilo o escríbelo y se arma la actividad")
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                        .minimumScaleFactor(0.85)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 6) {
                    Image(systemName: "sparkles")
                        .font(.system(size: 15, weight: .semibold))
                    Text("Asignar")
                        .font(NxType.labelLarge)
                }
                .foregroundStyle(NxColors.brandText)
                .padding(.horizontal, 12)
                .frame(height: 36)
                .background(NxColors.brandSoft, in: Capsule())
            }
            .padding(.horizontal, 14)
            .padding(.vertical, 10)
            .nxVidrio()
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityAddTraits(.isButton)
        .accessibilityLabel("Asignar con IA")
        .accessibilityHint("Dilo o escríbelo y se arma la actividad para que la revises")
        .accessibilityIdentifier("asistente-boton")
        .sheet(isPresented: $abierta) {
            AsignarConIaSheet(onCreada: onCreada)
        }
    }
}

// MARK: - La hoja

struct AsignarConIaSheet: View {
    private enum Paso: Equatable {
        case principal
        case elegirPersona
        case formulario(id: Int, nombre: String)
    }

    let textoInicial: String
    let onCreada: () -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var modelo = AsistenteIaModelo()
    @State private var paso: Paso = .principal
    @State private var abierto = false
    @FocusState private var enfocado: Bool

    /// - Parameters:
    ///   - textoInicial: un mensaje de chat o una nota que se interpreta al abrir («Crear actividad desde este mensaje»).
    ///   - onCreada: se llama cada vez que una actividad quedó creada.
    init(textoInicial: String = "", onCreada: @escaping () -> Void = {}) {
        self.textoInicial = textoInicial
        self.onCreada = onCreada
    }

    var body: some View {
        switch paso {
        case .principal:
            principal
        case .elegirPersona:
            elegirPersona
        case .formulario(let id, let nombre):
            formulario(id: id, nombre: nombre)
        }
    }

    // MARK: Pasos

    private var principal: some View {
        NxSheet(
            title: modelo.paraMi ? "Asignarme con IA" : "Asignar con IA",
            cancelLabel: modelo.hayCreadas ? "Cerrar" : "Cancelar",
            // Completa: a media altura el campo quedaba tapado por el micrófono.
            size: .completa,
            scrolls: false,
            swipeDisabled: modelo.grabandoOTrabajando || modelo.contestando,
            onCancel: { cerrar() }
        ) {
            contenido
        }
        .task { await abrirSiHaceFalta() }
        .onChange(of: modelo.todasCreadas) { _, lista in
            if lista && modelo.propuestas.count == 1 { cerrarTrasUnMomento() }
        }
        .onDisappear { modelo.cerrar() }
    }

    /// «IA no disponible» y «Mejor con el formulario normal»: se elige a quién y se abre el formulario de siempre.
    private var elegirPersona: some View {
        AsistenteSelectorSheet(
            titulo: "¿A quién se la asignas?",
            opciones: modelo.personas
                .sorted { $0.nombre.localizedCaseInsensitiveCompare($1.nombre) == .orderedAscending }
                .map { AsistenteOpcion(id: $0.id, titulo: $0.nombre) },
            textoVacio: "No se pudo cargar a las personas. Revisa tu conexión e inténtalo de nuevo.",
            onElegir: { id in
                if let id, let elegida = modelo.persona(id: id) {
                    paso = .formulario(id: elegida.id, nombre: elegida.nombre)
                } else {
                    paso = .principal
                }
            },
            onCancelar: { paso = .principal }
        )
    }

    private func formulario(id: Int, nombre: String) -> some View {
        // El jalón hacia abajo no cierra el formulario a medias; «Cancelar» vuelve a la hoja.
        NxSheet(
            title: "Asignar a \(CoreFormat.shortName(nombre))",
            size: .alta,
            scrolls: false,
            swipeDisabled: true,
            onCancel: { paso = .principal }
        ) {
            NavigationStack {
                CoreAssignActivityView(userId: id, textoInicial: modelo.pedidoCompleto) { _ in
                    NxHaptics.exito()
                    onCreada()
                    dismiss()
                }
                .toolbar(.hidden, for: .navigationBar)
            }
        }
    }

    @MainActor
    private func abrirSiHaceFalta() async {
        guard !abierto else { return }
        abierto = true
        modelo.alCrear = onCreada
        modelo.abrir(textoInicial: textoInicial)
    }

    private func cerrar() {
        modelo.ofrecerDeshacer()
        modelo.cerrar()
        dismiss()
    }

    /// Con una sola propuesta, al quedar creada la hoja se cierra sola: así el «Deshacer» de 5 s se ve en la pantalla de atrás.
    private func cerrarTrasUnMomento() {
        Task { @MainActor in
            try? await Task.sleep(nanoseconds: 800_000_000)
            // En ese momento pudo tocar «Empezar otro pedido»: ya no hay nada que cerrar.
            guard modelo.todasCreadas else { return }
            cerrar()
        }
    }

    // MARK: Contenido por fase

    @ViewBuilder
    private var contenido: some View {
        // Una sola rama para las propuestas: si al grabar cambiara de rama, la vista se reharía y soltaría el micrófono.
        if modelo.viendoPropuestas {
            propuestasVista
        } else {
            switch modelo.fase {
            case .verificando:
                verificando
            case .noDisponible:
                noDisponible
            case .propuestas:
                EmptyView()
            case .reposo, .grabando, .transcribiendo, .pensando:
                entrada
            }
        }
    }

    private var verificando: some View {
        VStack(alignment: .leading, spacing: 12) {
            NxSkeletonBlock(height: 112, cornerRadius: NxRadius.m)
            NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                .frame(maxWidth: 220, alignment: .leading)
            Spacer(minLength: 0)
        }
        .padding(NxSpacing.screenH)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando")
    }

    // MARK: IA no disponible

    private var mensajeSinIa: String {
        AsistenteIaRules.mensajeSinIa(delServidor: modelo.mensajeNoDisponible)
    }

    private var noDisponible: some View {
        ScrollView {
            VStack(spacing: 12) {
                ZStack {
                    Circle().fill(NxColors.warningSoft)
                    Image(systemName: "sparkles")
                        .font(.system(size: 24, weight: .regular))
                        .foregroundStyle(NxTone.warning.fg)
                }
                .frame(width: 56, height: 56)
                .accessibilityHidden(true)
                Text(AsistenteIaRules.tituloSinIa(mensaje: mensajeSinIa))
                    .font(NxType.titleMedium)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.center)
                Text(mensajeSinIa)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg2)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
                NxPrimaryButton("Asignar con el formulario normal") {
                    paso = .elegirPersona
                }
                .accessibilityIdentifier("asistente-formulario-normal")
                NxSecondaryButton("Reintentar", systemImage: "arrow.clockwise", fullWidth: true) {
                    modelo.reintentar()
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 32)
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .contain)
        }
    }

    // MARK: Entrada: micrófono y texto

    private var entrada: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    // Maqueta aprobada 21-12: Nexi, «¿Qué hay que hacer?» y, vacío, ejemplos reales que se tocan.
                    heroe
                    if modelo.explicandoMicrofono { explicacionMicrofono }
                    campoTexto(enChat: false)
                    if modelo.texto.isEmpty && !modelo.grabandoOTrabajando { ejemplos }
                    estadoDeTrabajo
                    if let mensaje = modelo.mensajeFalla { tarjetaFalla(mensaje) }
                    if let aviso = modelo.aviso {
                        Text(aviso)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.successText)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .padding(NxSpacing.screenH)
            }
            .scrollDismissesKeyboard(.interactively)
            pieDeEntrada
        }
    }

    private var heroe: some View {
        VStack(spacing: 6) {
            PresenciaAsistente(estado: modelo.grabandoOTrabajando ? .atento : .reposo, talla: 56)
                .padding(.bottom, 4)
            Text(modelo.paraMi ? "¿Qué vas a hacer?" : "¿Qué hay que hacer?")
                .font(NxFont.titulo(25, relativeTo: .title2))
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text(modelo.paraMi
                ? "Dilo como lo dirías en voz alta. Nexi arma cada actividad y tú la revisas antes de crearla."
                : "Dilo como se lo dirías a tu equipo. Nexi arma cada actividad y tú la revisas antes de asignarla.")
                .font(NxFont.fijo(size: 14))
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        .padding(.top, 4)
    }

    private var ejemplos: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("Así se le habla", systemImage: "sparkles")
                .font(NxFont.fijo(size: 12.5, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .padding(.horizontal, 2)
            ForEach(AsistenteIaRules.ejemplosDeMaqueta(paraMi: modelo.paraMi)) { ejemplo in
                Button {
                    NxHaptics.tick()
                    modelo.escribir(ejemplo.texto)
                } label: {
                    HStack(alignment: .top, spacing: 12) {
                        NxIconoTintado(clave: ejemplo.icono)
                        VStack(alignment: .leading, spacing: 6) {
                            Text(ejemplo.texto)
                                .font(NxFont.fijo(size: 14))
                                .foregroundStyle(NxColors.fg)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                            HStack(spacing: 5) {
                                ForEach(ejemplo.etiquetas, id: \.self) { etiqueta in
                                    Text(etiqueta)
                                        .font(NxFont.fijo(size: 11, weight: .semibold))
                                        .foregroundStyle(NxColors.fg2)
                                        .padding(.horizontal, 8)
                                        .padding(.vertical, 3)
                                        .background(NxColors.surface, in: Capsule())
                                        .overlay(Capsule().stroke(NxColors.borderSubtle, lineWidth: 1))
                                }
                            }
                        }
                        Spacer(minLength: 0)
                    }
                    .padding(12)
                    .background(NxColors.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(NxColors.borderSubtle, lineWidth: 1))
                    .shadow(color: Color.black.opacity(0.05), radius: 10, x: 0, y: 6)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityLabel("Ejemplo: \(ejemplo.texto)")
                .accessibilityHint("Lo pone en el campo para que lo ajustes")
            }
        }
    }

    private func nombreDelCampo(enChat: Bool) -> String {
        enChat ? "Contesta o corrige" : "Qué hay que asignar"
    }

    private func ejemploDelCampo(enChat: Bool) -> String {
        if enChat { return "Contesta o corrige aquí" }
        return modelo.paraMi ? "Qué vas a hacer, dónde y cuándo…" : "Quién, qué, dónde y cuándo…"
    }

    /// La misma caja para el pedido y, ya con propuestas, para contestar o corregir.
    private func campoTexto(enChat: Bool) -> some View {
        // El ejemplo va en `prompt` para pintarlo con la tinta secundaria (el gris del sistema medía 1.7:1).
        TextField(
            nombreDelCampo(enChat: enChat),
            text: Binding(get: { modelo.texto }, set: { modelo.escribir($0) }),
            prompt: Text(ejemploDelCampo(enChat: enChat)).foregroundStyle(NxColors.muted),
            axis: .vertical
        )
        .lineLimit(enChat ? 1...6 : 4...8)
        .font(NxType.bodyLarge)
        .foregroundStyle(NxColors.fg)
        .tint(NxColors.brand)
        .focused($enfocado)
        .disabled(modelo.grabandoOTrabajando || modelo.contestando)
        .padding(14)
        .frame(maxWidth: .infinity, minHeight: enChat ? 52 : 92, alignment: .topLeading)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(
            // Borde de color de la maqueta (teal → azul → morado); más grueso con el foco.
            RoundedRectangle(cornerRadius: 20, style: .continuous)
                .strokeBorder(
                    LinearGradient(
                        colors: [Color(red: 0.17, green: 0.70, blue: 0.63), Color(red: 0.23, green: 0.49, blue: 0.85).opacity(0.7), Color(red: 0.49, green: 0.38, blue: 0.79).opacity(0.7)],
                        startPoint: .topLeading, endPoint: .bottomTrailing
                    ),
                    lineWidth: enfocado ? 2 : 1.2
                )
        )
        .shadow(color: Color.black.opacity(0.06), radius: 14, x: 0, y: 8)
        .accessibilityLabel(nombreDelCampo(enChat: enChat))
        .accessibilityIdentifier("asistente-texto")
    }

    private var explicacionMicrofono: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("Para dictar necesito el micrófono")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
            Text("Solo se usa mientras mantienes el botón. Tu voz se pasa a texto y no se guarda.")
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
            HStack(spacing: 8) {
                NxSecondaryButton("Permitir micrófono", fullWidth: true) {
                    Task { @MainActor in await modelo.pedirPermiso() }
                }
                Button {
                    modelo.explicandoMicrofono = false
                } label: {
                    Text("Ahora no")
                        .font(NxType.labelLarge)
                        .foregroundStyle(NxColors.fg2)
                        .padding(.horizontal, 12)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.infoSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .accessibilityElement(children: .contain)
    }

    @ViewBuilder
    private var estadoDeTrabajo: some View {
        switch modelo.fase {
        case .grabando:
            grabando
        case .transcribiendo:
            trabajando("Transcribiendo…", detalle: "Pasando tu voz a texto")
        case .pensando:
            pensando
        default:
            EmptyView()
        }
    }

    private var grabando: some View {
        VStack(spacing: 10) {
            HStack(spacing: 8) {
                Circle()
                    .fill(NxColors.danger)
                    .frame(width: 10, height: 10)
                Text(AsistenteIaRules.temporizador(ms: modelo.msGrabados))
                    .font(NxType.titleMedium)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
            }
            AsistenteOnda(niveles: modelo.ondas)
                .frame(height: 56)
            if modelo.bloqueado {
                Text("Manos libres: toca «Detener» cuando acabes.")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            } else {
                VStack(spacing: 4) {
                    HStack(spacing: 6) {
                        Image(systemName: "lock")
                            .font(.system(size: 12))
                        Text("Sube para manos libres · izquierda para cancelar")
                            .font(NxType.bodySmall)
                    }
                    .foregroundStyle(NxColors.muted)
                    Text("Suelta para transcribir")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg2)
                }
            }
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Grabando")
        .accessibilityIdentifier("asistente-grabando")
    }

    private func trabajando(_ titulo: String, detalle: String) -> some View {
        HStack(spacing: 12) {
            ProgressView().tint(NxColors.brand)
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(NxType.titleSmall)
                    .foregroundStyle(NxColors.fg)
                Text(detalle)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
            }
            Spacer(minLength: 0)
        }
        .padding(.vertical, 4)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("asistente-trabajando")
    }

    private var pensando: some View {
        VStack(alignment: .leading, spacing: 12) {
            trabajando("Pensando…", detalle: "Armando la propuesta")
            VStack(alignment: .leading, spacing: 10) {
                NxSkeletonBlock(height: 18, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 220, alignment: .leading)
                NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 280, alignment: .leading)
            }
            .nxCard()
            .accessibilityHidden(true)
        }
    }

    private var tonoDeFalla: NxTone {
        switch modelo.falla {
        case .sinConexion?, .sinMicrofono?:
            return .warning
        default:
            return .danger
        }
    }

    private var iconoDeFalla: String {
        switch modelo.falla {
        case .sinMicrofono?: return "mic.slash"
        case .sinConexion?: return "wifi.slash"
        default: return "exclamationmark.triangle"
        }
    }

    private func tarjetaFalla(_ mensaje: String) -> some View {
        let tono = tonoDeFalla
        return HStack(alignment: .top, spacing: 10) {
            Image(systemName: iconoDeFalla)
                .font(.system(size: 18, weight: .regular))
                .foregroundStyle(tono.fg)
                .frame(width: 24)
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 6) {
                Text(mensaje)
                    .font(NxType.bodyMedium)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if modelo.microfonoNegado && modelo.falla == .sinMicrofono {
                    Button {
                        GrabadorVoz.abrirAjustes()
                    } label: {
                        Text("Abrir Ajustes")
                            .font(NxType.labelLarge)
                            .foregroundStyle(tono.fg)
                            .frame(minHeight: NxMetrics.minTap, alignment: .leading)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("asistente-abrir-ajustes")
                }
                if modelo.audioPendiente != nil {
                    NxTextButton("Mandar el audio otra vez") { modelo.reintentarAudio() }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(tono.bg, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("asistente-falla")
    }

    // MARK: Abajo: micrófono y «Pedir propuesta»

    private var puedePedir: Bool {
        AsistenteIaRules.textoParaInterpretar(modelo.texto) != nil
    }

    private var titulaPedir: String {
        modelo.falla == .sinConexion ? "Reintentar" : "Pedir propuesta"
    }

    private var pieDeEntrada: some View {
        VStack(spacing: 10) {
            controlesDeVoz
            if !modelo.grabandoOTrabajando {
                NxPrimaryButton(titulaPedir, systemImage: "sparkles", enabled: puedePedir) {
                    enfocado = false
                    modelo.interpretar()
                }
                .accessibilityIdentifier("asistente-pedir")
                Text("La IA solo propone: no se crea nada hasta que toques «Asignar».")
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.muted)
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, 12)
        .padding(.bottom, 16)
        .frame(maxWidth: .infinity)
        .background(NxColors.surface)
        .overlay(alignment: .top) {
            Rectangle()
                .fill(NxColors.border)
                .frame(height: 1)
                .accessibilityHidden(true)
        }
    }

    @ViewBuilder
    private var controlesDeVoz: some View {
        if !modelo.vozDisponible {
            Text("El dictado no está disponible ahora: escribe el encargo.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
        } else if modelo.fase == .grabando && modelo.bloqueado {
            HStack(spacing: 12) {
                NxSecondaryButton("Descartar", systemImage: "trash", fullWidth: true) {
                    modelo.cancelarGrabacion()
                }
                .accessibilityIdentifier("asistente-cancelar-grabacion")
                NxPrimaryButton("Detener", systemImage: "stop.fill") {
                    modelo.terminarDeGrabar()
                }
                .accessibilityIdentifier("asistente-terminar")
            }
        } else if !modelo.ocupado {
            VStack(spacing: 4) {
                microfono(chico: false)
                if modelo.fase != .grabando {
                    Text("Mantén para hablar · desliza arriba para manos libres")
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.center)
                }
            }
        }
    }

    private func microfono(chico: Bool) -> some View {
        AsistenteMicrofonoBoton(
            grabando: modelo.fase == .grabando,
            chico: chico,
            onPresionar: {
                enfocado = false
                modelo.alPresionar()
            },
            onGesto: { gesto in
                switch gesto {
                case .bloquear: modelo.bloquear()
                case .cancelar: modelo.cancelarGrabacion()
                case .mantener: break
                }
            },
            onSoltar: { modelo.alSoltar() },
            onManosLibres: {
                enfocado = false
                modelo.alPresionar(manosLibres: true)
            }
        )
    }

    // MARK: Propuestas

    private var pendientes: [AsistentePropuesta] {
        modelo.propuestas.filter { !$0.yaCreada }
    }

    private var hayPorAutorizar: Bool {
        modelo.propuestas.contains { propuesta in
            if case .solicitada = propuesta.creacion { return true }
            return false
        }
    }

    private var haFallado: Bool {
        pendientes.contains { propuesta in
            if case .fallo = propuesta.creacion { return true }
            return false
        }
    }

    private var tituloDeAsignar: String {
        // Las que se están creando cuentan como listas: el número no baja mientras se asignan.
        if pendientes.count == 1, !haFallado, let unica = pendientes.first, let pedido = modelo.solicitud(de: unica) {
            return AsistenteIaRules.textoSolicitar(pedido)
        }
        let creandose = pendientes.filter { $0.creandose }
        let listas = modelo.listasParaCrear + creandose
        return AsistenteIaRules.textoAsignar(
            listas: listas.count,
            total: pendientes.count,
            fallo: haFallado,
            pedidos: listas.compactMap { modelo.solicitud(de: $0) }
        )
    }

    private var puedeAsignar: Bool {
        !modelo.hayCreandose && !modelo.contestando && !modelo.grabandoOTrabajando && !modelo.listasParaCrear.isEmpty
    }

    /// Cuántos renglones de lo que falta caben en la barra sin tapar las tarjetas.
    private static let maxAvisos = 3

    /// Qué le falta a cada una, con palabras: nada se queda sin asignar sin decir por qué.
    private var avisosDeAsignar: [String] {
        if modelo.hayCreandose { return [] }
        if modelo.contestando { return ["Leyendo tu respuesta…"] }
        let motivos = pendientes.flatMap { modelo.bloqueos(de: $0) }
        if let corto = AsistenteIaRules.soloFaltaArriba(motivos: motivos, arriba: modelo.conChat ? modelo.preguntasAbiertas.map { $0.texto } : []) { return [corto] }
        if pendientes.count == 1, let propuesta = pendientes.first {
            return modelo.bloqueos(de: propuesta).first.map { [$0] } ?? []
        }
        let faltan = AsistenteIaRules.faltaPorPersona(pendientes.map { (propuesta: $0, motivos: modelo.bloqueos(de: $0)) })
        guard faltan.count > Self.maxAvisos else { return faltan }
        return Array(faltan.prefix(Self.maxAvisos)) + ["Y \(faltan.count - Self.maxAvisos) más: míralo en cada tarjeta."]
    }

    // MARK: El chat

    /// Lo que ya se dijo, lo que falta (con opciones que se tocan) y la caja para contestar o corregir.
    private var chat: some View {
        VStack(alignment: .leading, spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text("Lo que dijiste")
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.fg2)
                Text(modelo.pedidoCompleto)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .lineLimit(4)
            }
            if !modelo.preguntasAbiertas.isEmpty {
                ModulosDePreguntas(
                    preguntas: modelo.preguntasAbiertas,
                    deQuien: { ModulosIaRules.deQuien($0, en: modelo.propuestas) },
                    habilitado: !modelo.contestando && !modelo.hayCreandose && !modelo.grabandoOTrabajando
                ) { respuestas, omitidas in
                    enfocado = false
                    modelo.contestarPreguntas(respuestas, omitidas: omitidas)
                }
                // Cada respuesta de la API empieza una ronda nueva; arreglar algo en una tarjeta no borra lo ya contestado.
                .id(modelo.conversacion.count)
            }
            if modelo.explicandoMicrofono { explicacionMicrofono }
            campoTexto(enChat: true)
            estadoDeTrabajo
            if let mensaje = modelo.mensajeFalla { tarjetaFalla(mensaje) }
            controlesDeRespuesta
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("asistente-chat")
    }

    /// El micrófono chico junto a «Enviar». Mientras se graba con el dedo puesto se queda en su sitio: si se quitara, el
    /// gesto se cancelaría y soltaría solo.
    @ViewBuilder
    private var controlesDeRespuesta: some View {
        if modelo.fase == .grabando && modelo.bloqueado {
            controlesDeVoz
        } else if !modelo.ocupado {
            HStack(spacing: 12) {
                if modelo.vozDisponible && !modelo.contestando && !modelo.hayCreandose {
                    microfono(chico: true)
                }
                if modelo.fase == .grabando {
                    Spacer(minLength: 0)
                } else {
                    NxSecondaryButton(
                        modelo.contestando ? "Leyendo tu respuesta…" : "Enviar",
                        systemImage: "arrow.up",
                        loading: modelo.contestando,
                        enabled: puedeContestar,
                        fullWidth: true
                    ) {
                        enfocado = false
                        modelo.contestar()
                    }
                    .accessibilityIdentifier("asistente-contestar")
                }
            }
        }
    }

    private var puedeContestar: Bool {
        !modelo.contestando && !modelo.hayCreandose && AsistenteIaRules.respuestaParaMandar(modelo.texto) != nil
    }

    private var propuestasVista: some View {
        VStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let aclaracion = modelo.aclaracion {
                        Text(aclaracion)
                            .font(NxType.bodyMedium)
                            .foregroundStyle(NxColors.fg2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    if modelo.conChat && !modelo.todasCreadas { chat }
                    ForEach(Array(modelo.propuestas.enumerated()), id: \.element.id) { posicion, propuesta in
                        AsistenteTarjeta(
                            propuesta: propuesta,
                            numero: posicion + 1,
                            total: modelo.propuestas.count,
                            modelo: modelo
                        )
                    }
                    if modelo.todasCreadas {
                        exito
                    }
                    if modelo.conChat || !modelo.todasCreadas { enlacesSecundarios }
                }
                .padding(NxSpacing.screenH)
            }
            .scrollDismissesKeyboard(.interactively)
            // Deslizar arriba (manos libres) con el dedo en el micrófono no debe mover la lista.
            .scrollDisabled(modelo.fase == .grabando && !modelo.bloqueado)
            barraDeAsignar
        }
    }

    private var exito: some View {
        HStack(spacing: 10) {
            Image(systemName: "checkmark.circle.fill")
                .foregroundStyle(NxColors.successText)
                .accessibilityHidden(true)
            Text(hayPorAutorizar ? "Listo. Te avisamos cuando autoricen lo que pediste." : modelo.propuestas.count == 1 ? "Listo: la actividad quedó asignada." : "Listo: \(modelo.propuestas.count) actividades asignadas.")
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg)
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.successSoft, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("asistente-exito")
    }

    private var enlacesSecundarios: some View {
        VStack(spacing: 0) {
            // Mientras algo se está creando, cambiar de camino cancelaría un POST ya enviado y «Reintentar» lo duplicaría.
            if !modelo.hayCreandose && !modelo.grabandoOTrabajando {
                if modelo.conChat {
                    NxSecondaryButton("Empezar otro pedido", systemImage: "plus", fullWidth: true) {
                        enfocado = false
                        modelo.empezarOtro()
                    }
                    .accessibilityIdentifier("asistente-otro-pedido")
                } else if !modelo.hayCreadas {
                    enlace("Cambiar lo que dije") {
                        modelo.volverAEscribir()
                    }
                }
                if !modelo.todasCreadas {
                    enlace("Mejor con el formulario normal") {
                        paso = .elegirPersona
                    }
                }
            }
        }
    }

    private func enlace(_ titulo: String, accion: @escaping () -> Void) -> some View {
        Button(action: accion) {
            Text(titulo)
                .font(NxType.labelLarge)
                .foregroundStyle(NxColors.brandText)
                .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
    }

    private var barraDeAsignar: some View {
        VStack(spacing: 8) {
            if modelo.todasCreadas {
                NxPrimaryButton("Cerrar") {
                    cerrar()
                }
                .accessibilityIdentifier("asistente-cerrar")
            } else {
                NxPrimaryButton(
                    tituloDeAsignar,
                    systemImage: "checkmark",
                    loading: modelo.hayCreandose,
                    enabled: puedeAsignar
                ) {
                    enfocado = false
                    modelo.crearTodas()
                }
                .accessibilityIdentifier("asistente-asignar")
                // Debajo del botón, qué le falta a cada una.
                ForEach(avisosDeAsignar, id: \.self) { motivo in
                    Text(motivo)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(3)
                        .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity)
        .background(NxColors.surface)
        .overlay(alignment: .top) {
            Rectangle()
                .fill(NxColors.border)
                .frame(height: 1)
                .accessibilityHidden(true)
        }
    }
}
