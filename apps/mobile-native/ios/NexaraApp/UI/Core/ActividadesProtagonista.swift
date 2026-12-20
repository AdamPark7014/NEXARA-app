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
            onMove: onMove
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

    @Environment(\.dynamicTypeSize) private var tamanoLetra
    @Environment(\.openURL) private var openURL

    private var accion: ActividadesUx.PrimaryAction { ActividadesUx.primaryAction(item) }
    private var lugar: String? { ActividadesPremiumReglas.lugar(item) }
    private var urlMapa: URL? { InicioTecnicoV2Rules.urlComoLlegar(lugar) }
    private var luz: ActividadesSemaforo.Luz? { ActividadesSemaforo.luz(item.semaforo) }
    private var estado: InicioRules.Estado { InicioRules.estado(item) }
    private var tono: NxTone { InicioTecnicoV2Rules.estadoAhora(item).tono }
    private var textoEstado: String { "\(posicion) · \(estado.label)" }
    private var avance: Double? { InicioRules.avancePlan(item, segundos: segundos) }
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

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // La franja de mapa va pegada a los bordes de la tarjeta; el resto lleva su relleno de 16.
            if let destino {
                ActividadesMapaFranja(
                    destino: destino,
                    lugar: lugar,
                    estadoTexto: textoEstado,
                    estadoTono: tono,
                    semaforoTexto: luz?.etiqueta,
                    semaforoColor: luz?.color,
                    numero: posicion,
                    alto: 112,
                    onDetalle: { onAbrir(nil) }
                )
            }
            cuerpo
                .padding(.horizontal, 16)
                .padding(.top, destino == nil ? 16 : 12)
                .padding(.bottom, 16)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("actividades-protagonista")
    }

    private var cuerpo: some View {
        VStack(alignment: .leading, spacing: 12) {
            encabezado
            // Con mapa, el lugar y «Cómo llegar» ya van dentro de la franja.
            if destino == nil, let lugar { lugarFila(lugar) }
            anilloYDatos
            boton
            if let motivo = motivoNoTerminar {
                Text(motivo)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if let iniciarError {
                Text(iniciarError)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    /// Solo la ya empezada con pasos por hacer: «Faltan 3 de 4 pasos: fotos en sitio, formulario y foto de salida.»
    private var motivoNoTerminar: String? {
        guard ActividadesUx.terminarAparte(item) else { return nil }
        return ActividadesUx.motivoNoTerminar(item)
    }

    // MARK: Cabecera: estado, semáforo y título (toda la fila abre la actividad)

    private var encabezado: some View {
        HStack(alignment: .top, spacing: 0) {
            Button { onAbrir(nil) } label: {
                VStack(alignment: .leading, spacing: 6) {
                    // Con mapa, el estado y el semáforo ya van en chips sobre la franja: aquí solo el título.
                    if destino == nil {
                        HStack(alignment: .center, spacing: 8) {
                            NxStatusChip(text: textoEstado, tone: tono)
                            Spacer(minLength: 0)
                            if let luz {
                                Text(luz.etiqueta)
                                    .font(NxV2Type.notaFuerte)
                                    .foregroundStyle(luz.color)
                                    .lineLimit(1)
                            }
                        }
                    }
                    Text(InicioRules.titulo(item))
                        .font(NxV2Type.titulo)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(3)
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
            if mostrarOrden {
                ActividadesOrdenMenu(index: posicion - 1, total: total, onMove: onMove)
            } else if destino != nil {
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .frame(width: 20, height: 28)
                    .accessibilityHidden(true)
            }
        }
    }

    // MARK: Lugar y «Cómo llegar» (solo sin mapa)

    private func lugarFila(_ lugar: String) -> some View {
        let texto = HStack(alignment: .top, spacing: 8) {
            Image(systemName: "mappin.and.ellipse")
                .font(.system(size: 15, weight: .regular))
                .foregroundStyle(NxColors.muted)
                .padding(.top, 2)
                .accessibilityHidden(true)
            Text(lugar)
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg2)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
        }
        .accessibilityHidden(true)
        return ViewThatFits(in: .horizontal) {
            HStack(alignment: .center, spacing: 8) {
                texto
                Spacer(minLength: 0)
                comoLlegar(lugar)
            }
            VStack(alignment: .leading, spacing: 0) {
                texto
                comoLlegar(lugar)
            }
        }
    }

    @ViewBuilder
    private func comoLlegar(_ lugar: String) -> some View {
        if let url = urlMapa {
            Button {
                NxHaptics.tick()
                openURL(url)
            } label: {
                HStack(spacing: 6) {
                    Image(systemName: "location.fill")
                        .font(.system(size: 14, weight: .semibold))
                        .accessibilityHidden(true)
                    Text(InicioMapaReglas.tituloComoLlegar)
                        .font(NxV2Type.secundarioFuerte)
                        .lineLimit(1)
                }
                .foregroundStyle(NxColors.brandText)
                .padding(.horizontal, 8)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityLabel("Cómo llegar a \(lugar)")
            .accessibilityHint("Abre Mapas")
            .accessibilityIdentifier("actividades-protagonista-como-llegar")
        }
    }

    // MARK: Anillo, tiempo y evidencia

    /// Exterior = el tiempo contra el plan; interior = la evidencia. La cifra va adentro y, al lado, TIEMPO (plan y entrega) y
    /// EVIDENCIA (pasos y el que sigue). Con letra de accesibilidad el anillo y los datos se apilan.
    private var anilloYDatos: some View {
        let partido = NxAnilloMedidas.partirTiempo(InicioTecnicoV2Rules.tiempoPrincipal(item, segundos: segundos))
        let unidad = segundos == nil ? "programada" : partido.unidad
        let apilar = tamanoLetra.isAccessibilitySize
        let lado = destino == nil ? InicioMapaReglas.Medidas.anilloSinMapa : InicioMapaReglas.Medidas.anilloConMapa
        return Group {
            if apilar {
                VStack(alignment: .center, spacing: 12) {
                    anillo(cifra: partido.cifra, unidad: unidad, tamano: 156)
                    datos
                }
            } else {
                HStack(alignment: .center, spacing: 12) {
                    anillo(cifra: partido.cifra, unidad: unidad, tamano: lado)
                    datos
                }
            }
        }
        .accessibilityHidden(true)
    }

    private func anillo(cifra: String, unidad: String, tamano: CGFloat) -> some View {
        NxAnilloBrillo(
            avanceTiempo: avance,
            avanceEvidencia: ActividadesPremiumReglas.avanceEvidencia(item),
            excedida: item.excedida == true,
            tamano: tamano
        ) {
            VStack(spacing: 0) {
                Text(cifra)
                    .font(NxV2Type.cifraGrande)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.5)
                if !unidad.isEmpty {
                    HStack(spacing: 4) {
                        Text(unidad)
                            .font(NxV2Type.secundarioFuerte)
                            .foregroundStyle(NxColors.fg2)
                            .lineLimit(1)
                        // Pasado del plan: una marca ámbar (no solo el color).
                        if item.excedida == true {
                            Image(systemName: "exclamationmark")
                                .font(.system(size: 13, weight: .bold))
                                .foregroundStyle(NxColors.warningText)
                        }
                    }
                }
            }
            .frame(maxWidth: tamano * 0.62)
        }
    }

    private var datos: some View {
        VStack(alignment: .leading, spacing: 14) {
            ActividadesDatoDelAnillo(
                etiqueta: "TIEMPO",
                valor: lineaTiempo.valor,
                color: NxSpectrum.teal,
                apoyo: lineaTiempo.apoyo
            )
            if let evidencia = ActividadesPremiumReglas.evidenciaTexto(item) {
                ActividadesDatoDelAnillo(
                    etiqueta: "EVIDENCIA",
                    valor: evidencia,
                    color: NxColors.rgb(NxAnilloMedidas.cielo),
                    apoyo: ActividadesPremiumReglas.sigueTexto(item)
                )
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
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
