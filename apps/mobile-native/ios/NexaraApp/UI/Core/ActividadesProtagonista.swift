import SwiftUI

// MARK: - La actividad protagonista de «Mis actividades» (Actividades «Obra», 21-12-2026)
//
// La lista abre con UNA actividad grande —la «de ahora» de Inicio: la que tiene el reloj corriendo; si no, la pausada; si
// no, la primera empezada; si no, la #1—: el mapa del lugar (si ya se sabe dónde es), su estado, el cliente, «Cómo llegar»,
// el anillo con el tiempo y la evidencia y UNA acción llena (la misma que la lista tenía en la #1: `ActividadesUx.primaryAction`).
// Las demás van debajo como filas («En cola · N»). Aquí vive la tarjeta y las piezas que comparten la tarjeta, las filas y la ruta.

extension ActividadesPremiumReglas.Gravedad {
    /// El color de TEXTO (AA) de la palabra de alerta.
    var color: Color {
        switch self {
        case .peligro: return NxColors.dangerText
        case .aviso: return NxColors.warningText
        case .bien: return NxColors.successText
        }
    }
}

/// «Inicia hoy 09:04 · Plan 2 h · real 37 min · Urgente»: la última palabra, de color, solo si algo pide atención. El tiempo
/// va en rojo si la actividad ya pasó de su plan.
struct ActividadesLineaCuando: View {
    let a: MyActivityItem

    var body: some View {
        let excedida = a.excedida == true && (ActividadesPremiumReglas.tiempo(a) ?? "").hasPrefix("Plan")
        let base: Text = Text(ActividadesPremiumReglas.cuandoYTiempo(a))
            .foregroundStyle(excedida ? NxColors.dangerText : NxColors.muted)
        if let alerta = ActividadesPremiumReglas.alerta(a) {
            let separador: Text = Text(" · ").foregroundStyle(NxColors.muted)
            let palabra: Text = Text(alerta.texto).fontWeight(.semibold).foregroundStyle(alerta.gravedad.color)
            base + separador + palabra
        } else {
            base
        }
    }
}

/// El menú «···» de una actividad de la cola (encargados): Hacerla primera · Subir · Bajar, con el lugar REAL en la cola.
struct ActividadesOrdenMenu: View {
    let index: Int
    let total: Int
    let onMove: (Int, Int) -> Void

    var body: some View {
        Menu {
            if index > 1 {
                Button { onMove(index, 0) } label: { Label("Hacerla primera", systemImage: "arrow.up.to.line") }
            }
            if index > 0 {
                Button { onMove(index, index - 1) } label: { Label("Subir", systemImage: "arrow.up") }
            }
            if index < total - 1 {
                Button { onMove(index, index + 1) } label: { Label("Bajar", systemImage: "arrow.down") }
            }
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .accessibilityLabel("Cambiar el orden de esta actividad")
        .accessibilityIdentifier("actividad-ordenar")
    }
}

/// Un dato junto al anillo: la etiqueta pequeña en mayúsculas, el valor en negrita y, si hay, una línea de apoyo. Lleva una
/// barra vertical del color del trazo que le corresponde.
struct ActividadesDatoDelAnillo: View {
    let etiqueta: String
    let valor: String
    let color: Color
    let apoyo: String?

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Capsule()
                .fill(color)
                .frame(width: 3)
            VStack(alignment: .leading, spacing: 1) {
                Text(etiqueta)
                    .font(NxV2Type.nota)
                    .fontWeight(.semibold)
                    .tracking(0.8)
                    .foregroundStyle(NxColors.fg2)
                Text(valor)
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .fixedSize(horizontal: false, vertical: true)
                if let apoyo {
                    Text(apoyo)
                        .font(NxV2Type.nota)
                        .foregroundStyle(NxColors.fg2)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .fixedSize(horizontal: false, vertical: true)
    }
}

// MARK: - La tarjeta

struct ActividadesProtagonista: View {
    let item: MyActivityItem
    /// Su lugar en la cola (1 = la primera): el número que lleva el pin y el chip.
    let posicion: Int
    let total: Int
    /// Cuándo llegó `item` (la lista cargó): base del cronómetro.
    let cargado: Date
    /// Dónde es (coordenadas del detalle). Sin él (sin coordenadas, sin red) la tarjeta va sin mapa, con el lugar en texto.
    var destino: InicioMapaReglas.Destino? = nil
    var puedeReordenar: Bool = false
    let iniciando: Bool
    let iniciarError: String?
    let onAbrir: (String?) -> Void
    let onIniciar: (String?) -> Void
    let onRepartir: () -> Void
    let onMove: (Int, Int) -> Void
    /// Tras pausar desde la tarjeta: la lista vuelve a cargar.
    var onPausado: () -> Void = {}

    var body: some View {
        if item.enCurso == true {
            // La cifra no lleva segundos: se refresca cada 20 s contra el reloj de la app (`NxClock`).
            TimelineView(.periodic(from: .now, by: 20)) { contexto in
                contenido(ahora: NxClock.resolve(contexto.date))
            }
        } else {
            contenido(ahora: cargado)
        }
    }

    private func contenido(ahora: Date) -> some View {
        ActividadesProtagonistaContenido(
            item: item,
            posicion: posicion,
            total: total,
            segundos: InicioRules.segundosTrabajados(item, cargado: cargado, ahora: ahora),
            destino: destino,
            puedeReordenar: puedeReordenar,
            iniciando: iniciando,
            iniciarError: iniciarError,
            onAbrir: onAbrir,
            onIniciar: onIniciar,
            onRepartir: onRepartir,
            onMove: onMove,
            onPausado: onPausado
        )
    }
}

private struct ActividadesProtagonistaContenido: View {
    let item: MyActivityItem
    let posicion: Int
    let total: Int
    let segundos: Int?
    let destino: InicioMapaReglas.Destino?
    let puedeReordenar: Bool
    let iniciando: Bool
    let iniciarError: String?
    let onAbrir: (String?) -> Void
    let onIniciar: (String?) -> Void
    let onRepartir: () -> Void
    let onMove: (Int, Int) -> Void
    let onPausado: () -> Void

    @Environment(\.openURL) private var openURL

    private var accion: ActividadesUx.PrimaryAction { ActividadesUx.primaryAction(item) }
    private var lugar: String? { ActividadesPremiumReglas.lugar(item) }
    private var urlMapa: URL? { InicioTecnicoV2Rules.urlComoLlegar(lugar) }
    private var luz: ActividadesSemaforo.Luz? { ActividadesSemaforo.luz(item.semaforo) }
    private var estado: InicioRules.Estado { InicioRules.estado(item) }
    private var tono: NxTone { InicioTecnicoV2Rules.estadoAhora(item).tono }
    private var textoEstado: String { "\(posicion) · \(estado.label)" }
    private var mostrarOrden: Bool {
        puedeReordenar && ActividadesPremiumReglas.hayMovimientos(index: posicion - 1, total: total)
    }

    /// TIEMPO: corriendo, el plan y el compromiso; sin empezar, cuándo toca (el día en palabras, no «hoy» a ciegas) y el plan.
    private var lineaTiempo: (valor: String, apoyo: String?) {
        ActividadesPremiumReglas.lineaTiempo(item, corre: segundos != nil)
    }

    /// Lo que lee VoiceOver de la cabecera, de una vez: «1, En curso, Cableado de nodos, Clínica Santa Elena, llevas 36 minutos…».
    private var voz: String {
        var partes: [String] = ["\(posicion)", estado.label, InicioRules.titulo(item)]
        if let lugar { partes.append(lugar) }
        if let segundos { partes.append("llevas \(InicioTecnicoV2Rules.vozTiempo(segundos: segundos))") }
        partes.append(lineaTiempo.valor)
        if let apoyo = lineaTiempo.apoyo { partes.append(apoyo) }
        if let evidencia = InicioTecnicoV2Rules.vozEvidencia(item) { partes.append(evidencia) }
        if let sigue = ActividadesPremiumReglas.sigueTexto(item) { partes.append(sigue) }
        if let luz { partes.append(luz.etiqueta) }
        return partes.joined(separator: ", ")
    }

    @State private var pidiendoMotivo = false
    @State private var motivo = ""
    @State private var pausando = false
    @State private var pausaError: String?

    private var verde: Color { estado.tono == .warning ? NxColors.warningText : NxColors.brandText }

    // Maqueta v4 (Adam 21-12 05:44 «Exacto de eso hablo»): tarjeta compacta, sin anillo ni franja de mapa. Icono de color,
    // línea de estado, título, cliente · folio; la evidencia con su barra; la acción verde y, si corre, «Pausar».
    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            encabezado
            evidencia
            botones
            if let motivo = motivoNoTerminar {
                Text(motivo)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let error = iniciarError ?? pausaError {
                Text(error)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("actividades-protagonista")
        .alert("¿Por qué la pausas?", isPresented: $pidiendoMotivo) {
            TextField("Motivo (opcional)", text: $motivo)
            Button("Pausar") { Task { await pausar() } }
            Button("Cancelar", role: .cancel) { motivo = "" }
        } message: {
            Text("Tu reloj se detiene; la reanudas desde la actividad o al subir evidencia.")
        }
    }

    /// Solo la ya empezada con pasos por hacer: «Faltan 3 de 4 pasos: fotos en sitio, formulario y foto de salida.»
    private var motivoNoTerminar: String? {
        guard ActividadesUx.terminarAparte(item) else { return nil }
        return ActividadesUx.motivoNoTerminar(item)
    }

    // MARK: Cabecera: icono, estado, título (toda la fila abre la actividad)

    private var encabezado: some View {
        HStack(alignment: .top, spacing: 12) {
            Button { onAbrir(nil) } label: {
                HStack(alignment: .top, spacing: 12) {
                    NxIconoTintado(clave: ActividadesPremiumReglas.dibujo(item), lado: 48)
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Circle().fill(verde).frame(width: 7, height: 7)
                            Text(ActividadesPremiumReglas.lineaAhora(item, segundos: segundos))
                                .font(NxV2Type.notaFuerte)
                                .monospacedDigit()
                                .foregroundStyle(verde)
                                .lineLimit(1)
                                .minimumScaleFactor(0.85)
                        }
                        Text(InicioRules.titulo(item))
                            .font(NxV2Type.titulo)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        let secundaria = ActividadesPremiumReglas.clienteYFolio(item)
                        if !secundaria.isEmpty {
                            Text(secundaria)
                                .font(NxV2Type.secundario)
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(1)
                        }
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(voz)
            .accessibilityHint("Abre la actividad")
            .accessibilityAddTraits(.isButton)
            // El mismo identificador que las filas: las pruebas de interfaz abren «la primera actividad» con él.
            .accessibilityIdentifier("actividad-detalle")
            VStack(spacing: 0) {
                if mostrarOrden {
                    ActividadesOrdenMenu(index: posicion - 1, total: total, onMove: onMove)
                }
                if let lugar { comoLlegar(lugar) }
            }
        }
    }

    // MARK: «Cómo llegar»: un botón redondo a la derecha (el mapa del día sigue en el botón de mapa de arriba)

    @ViewBuilder
    private func comoLlegar(_ lugar: String) -> some View {
        if let url = urlMapa {
            Button {
                NxHaptics.tick()
                openURL(url)
            } label: {
                Image(systemName: "location.fill")
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.brandText)
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityLabel("Cómo llegar a \(lugar)")
            .accessibilityHint("Abre Mapas")
            .accessibilityIdentifier("actividades-protagonista-como-llegar")
        }
    }

    // MARK: Evidencia: «Evidencia: 1 de 5 pasos» · «Sigue: fotos en sitio» y su barra

    @ViewBuilder
    private var evidencia: some View {
        if let linea = ActividadesPremiumReglas.evidenciaLinea(item) {
            VStack(alignment: .leading, spacing: 8) {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 8) {
                        textoEvidencia(linea)
                        Spacer(minLength: 0)
                        textoSigue
                    }
                    VStack(alignment: .leading, spacing: 2) {
                        textoEvidencia(linea)
                        textoSigue
                    }
                }
                GeometryReader { geo in
                    let avance = ActividadesPremiumReglas.avanceEvidencia(item) ?? 0
                    ZStack(alignment: .leading) {
                        Capsule().fill(NxColors.sunken)
                        Capsule()
                            .fill(NxColors.brand)
                            .frame(width: max(8, geo.size.width * avance))
                    }
                }
                .frame(height: 6)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel([linea, ActividadesPremiumReglas.sigueTexto(item)].compactMap { $0 }.joined(separator: ", "))
        }
    }

    private func textoEvidencia(_ linea: String) -> some View {
        Text(linea)
            .font(NxV2Type.secundario)
            .foregroundStyle(NxColors.fg2)
            .lineLimit(1)
    }

    @ViewBuilder
    private var textoSigue: some View {
        if let sigue = ActividadesPremiumReglas.sigueTexto(item) {
            Text(sigue)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.fg2)
                .lineLimit(1)
        }
    }

    // MARK: Botones: la acción verde y «Pausar»

    private var botones: some View {
        HStack(spacing: 10) {
            boton
            if ActividadesPremiumReglas.pausaEnTarjeta(item) {
                Button {
                    NxHaptics.tick()
                    pausaError = nil
                    pidiendoMotivo = true
                } label: {
                    Label(pausando ? "Pausando…" : "Pausar", systemImage: "pause.fill")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .padding(.horizontal, 16)
                        .frame(minHeight: 54)
                        .background(NxColors.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .strokeBorder(NxColors.border, lineWidth: 1)
                        )
                }
                .buttonStyle(NxPressableStyle())
                .disabled(pausando)
                .fixedSize()
                .accessibilityIdentifier("actividades-protagonista-pausar")
            }
        }
    }

    private func pausar() async {
        if let invalido = SesionActividad.errorMotivoPropio(motivo) {
            pausaError = invalido
            return
        }
        pausando = true
        defer { pausando = false }
        do {
            try await CoreRepository.shared.pausarActividad(activityId: item.id, motivo: motivo)
            motivo = ""
            onPausado()
        } catch {
            pausaError = error.toUserMessage(fallback: "No se pudo pausar la actividad")
        }
    }

    // MARK: Acción

    /// La acción de la pantalla, llena y con el degradado de marca: la misma que tenía la #1 de la lista.
    private var boton: some View {
        NxBotonMarca(
            accion.label,
            systemImage: ActividadesPremiumReglas.iconoDeAccion(accion.kind),
            loading: iniciando,
            enabled: !iniciando,
            // Mientras guarda el inicio, un segundo toque (o VoiceOver) no repite la petición.
            action: { if !iniciando { alPulsar() } }
        )
        .accessibilityIdentifier("actividades-protagonista-accion")
    }

    private func alPulsar() {
        NxHaptics.tick()
        if accion.kind == .repartir {
            onRepartir()
        } else if accion.kind == .abrir {
            onAbrir(nil)
        } else if accion.marcaInicio {
            onIniciar(accion.tab)
        } else {
            onAbrir(accion.tab)
        }
    }
}
