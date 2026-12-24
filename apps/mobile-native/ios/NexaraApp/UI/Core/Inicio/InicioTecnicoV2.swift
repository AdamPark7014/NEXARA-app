import SwiftUI

// MARK: - Inicio del técnico v2 (dirección v2, punto 2)
//
// UN protagonista: la tarjeta «Ahora» (la actividad en curso), con la acción principal ADENTRO. Sin anillo
// decorativo ni segundo reloj, sin botón flotante sobre la barra. La jornada baja a una línea bajo el saludo. Lo
// que sigue hoy es una lista agrupada sin borde y los accesos rápidos son verbos, editables.
//
// Las reglas viven en `InicioTecnicoV2Rules` (se prueban sin pantalla) y la letra es la del sistema con Dynamic
// Type (`NxV2Type`). Espejo de `InicioTecnicoV2.kt` de Android. Cómo se conecta: `InicioView` pinta
// `InicioJornadaLinea` (dentro de `InicioJornadaCard`), `InicioAhoraTarjeta`, `InicioAccesosRapidos` e
// `InicioSiguientesLista`; el shell pinta `MiniReproductorHost` (ver `MiniReproductor.swift`).

// MARK: - Jornada en una línea

/// «En jornada · entrada 08:52 · GPS activo» y a la derecha lo trabajado («49 min»). Sin tarjeta y sin segundo
/// reloj. Los botones de la jornada (Comida, Cerrar mi jornada) los pone quien la usa, debajo.
struct InicioJornadaLinea: View {
    let texto: String
    var trabajado: String? = nil
    var tono: NxTone = .success

    private var etiquetaVoz: String {
        [texto, trabajado].compactMap { $0 }.joined(separator: ", ")
    }

    var body: some View {
        HStack(alignment: .center, spacing: 10) {
            Circle()
                .fill(tono.solid)
                .frame(width: 10, height: 10)
                .accessibilityHidden(true)
            Text(texto)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.fg2)
                .lineLimit(3)
                .multilineTextAlignment(.leading)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            if let trabajado {
                Text(trabajado)
                    .font(NxV2Type.secundarioFuerte)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
            }
        }
        .frame(minHeight: NxMetrics.minTap)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(etiquetaVoz)
        .accessibilityIdentifier("inicio-jornada-linea")
    }
}

// MARK: - La tarjeta «Ahora»

/// El protagonista: la actividad de ahora. Cliente y lugar, el tiempo en 34 negrita tabular SIN segundos, una barra
/// lineal de 6 contra el plan, el contador «Evidencia 2/4» y la acción principal de 56 a dos tercios del ancho con
/// «Pausar» al otro tercio. «Terminar» o «Enviar a revisión» según el paso. «Cómo llegar» abre Mapas con el lugar.
/// Mantener pulsado el botón principal o la cabecera: «Agregar nota».
///
/// El cronómetro se refresca cada 20 s (la cifra no lleva segundos) y corre contra el reloj de la app (`NxClock`):
/// en el demo queda quieto a las 09:41.
struct InicioAhoraTarjeta: View {
    let item: MyActivityItem
    /// Cuándo llegó `item` (`InicioStore.cargadoEnReloj`): base del cronómetro.
    let cargado: Date
    /// Corre «Iniciar» o «Reanudar» sobre esta actividad.
    let ocupado: Bool
    let error: String?
    /// Una sola acción primaria llena por pantalla: si arriba hay un «Registrar entrada» pendiente, la de la tarjeta
    /// baja a contorno y la entrada manda.
    var principalDeLaPantalla: Bool = true
    /// A1 «Obra» (20-12): dónde es la actividad (coordenadas del detalle). Con él, la tarjeta abre con una franja de mapa
    /// real; sin él (sin coordenadas, sin red) queda como siempre, con el lugar en texto.
    var destino: InicioMapaReglas.Destino? = nil
    let onPrimary: (InicioRules.Accion) -> Void
    let onPausar: () -> Void
    let onDetalle: () -> Void
    let onNota: () -> Void

    var body: some View {
        if item.enCurso == true {
            TimelineView(.periodic(from: .now, by: 20)) { contexto in
                contenido(ahora: NxClock.resolve(contexto.date))
            }
        } else {
            contenido(ahora: cargado)
        }
    }

    private func contenido(ahora: Date) -> some View {
        InicioAhoraContenido(
            item: item,
            segundos: InicioRules.segundosTrabajados(item, cargado: cargado, ahora: ahora),
            ocupado: ocupado,
            error: error,
            principalDeLaPantalla: principalDeLaPantalla,
            destino: destino,
            onPrimary: onPrimary,
            onPausar: onPausar,
            onDetalle: onDetalle,
            onNota: onNota
        )
    }
}

private struct InicioAhoraContenido: View {
    let item: MyActivityItem
    let segundos: Int?
    let ocupado: Bool
    let error: String?
    let principalDeLaPantalla: Bool
    let destino: InicioMapaReglas.Destino?
    let onPrimary: (InicioRules.Accion) -> Void
    let onPausar: () -> Void
    let onDetalle: () -> Void
    let onNota: () -> Void

    @Environment(\.dynamicTypeSize) private var tamanoLetra
    @Environment(\.nxDosColumnas) private var dosColumnas
    @Environment(\.openURL) private var openURL

    private var acciones: InicioTecnicoV2Rules.AccionesAhora { InicioTecnicoV2Rules.acciones(item) }
    private var lugar: String? { InicioRules.lugar(item) }
    private var urlMapa: URL? { InicioTecnicoV2Rules.urlComoLlegar(lugar) }
    private var avance: Double? { InicioRules.avancePlan(item, segundos: segundos) }

    private var pie: String? {
        InicioRules.pieBanda(item) ?? (segundos == nil ? "Programada para hoy" : nil)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            // A1 «Obra»: la franja de mapa va pegada a los bordes de la tarjeta; el resto lleva su relleno de 16.
            if let destino {
                InicioMapaAhora(
                    destino: destino,
                    lugar: lugar,
                    estadoTexto: InicioTecnicoV2Rules.estadoAhora(item).texto,
                    estadoTono: InicioTecnicoV2Rules.estadoAhora(item).tono,
                    semaforoTexto: ActividadesSemaforo.luz(item.semaforo)?.etiqueta,
                    semaforoColor: ActividadesSemaforo.luz(item.semaforo)?.color,
                    onDetalle: onDetalle
                )
            }
            cuerpo
                .padding(.horizontal, 16)
                .padding(.top, destino == nil ? 16 : 12)
                .padding(.bottom, 16)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        // Vidrio de la Fase 0 del Inicio premium (20-12).
        .nxVidrio()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-ahora")
    }

    @ViewBuilder
    private var cuerpo: some View {
        if dosColumnas {
            // iPad o acostada (como Android): la información a la izquierda y las acciones en una columna fija de
            // 280 a la derecha (con 240 se cortaba «Terminar»), alineadas abajo.
            NxDosColumnas(derechaFija: 280, espacio: 16, abajo: true) {
                VStack(alignment: .leading, spacing: 12) {
                    informacion
                    notaFila
                }
                botones
            }
        } else {
            VStack(alignment: .leading, spacing: 12) {
                informacion
                botones
                notaFila
            }
        }
    }

    @ViewBuilder
    private var informacion: some View {
        encabezado
        // Con mapa, el lugar y «Cómo llegar» ya van dentro de la franja.
        if destino == nil, let lugar { lugarFila(lugar) }
        evidenciaBarra
        if let error {
            Text(error)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    // MARK: Cabecera: estado, semáforo y título (toda la fila abre la actividad)

    private var encabezado: some View {
        let conMapa = destino != nil
        // Maqueta v4 (21-12, igual que Actividades): icono de color, «Ahora · 37 min · en tiempo», título y cliente · folio.
        let verde = item.enPausa == true ? NxColors.warningText : NxColors.brandText
        return Button(action: onDetalle) {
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
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .padding(.top, 4)
                    .accessibilityHidden(true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .contextMenu { menuNota }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(InicioTecnicoV2Rules.etiquetaAhora(item, segundos: segundos))
        .accessibilityHint("Abre la actividad")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction(named: Text("Agregar nota")) { onNota() }
        .inicioAccionDeVoz("Pausar", activa: acciones.pausar) { onPausar() }
        // Con mapa, «Cómo llegar» es el botón de la franja (con las coordenadas, no por texto).
        .inicioAccionDeVoz("Cómo llegar", activa: !conMapa && urlMapa != nil) {
            if let url = urlMapa { openURL(url) }
        }
        .accessibilityIdentifier("inicio-ahora-detalle")
    }

    @ViewBuilder
    private var menuNota: some View {
        Button {
            onNota()
        } label: {
            Label("Agregar nota", systemImage: "square.and.pencil")
        }
        Button {
            onDetalle()
        } label: {
            Label("Abrir la actividad", systemImage: "arrow.up.right.square")
        }
    }

    // MARK: Lugar y «Cómo llegar»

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
                    Text("Cómo llegar")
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
            .accessibilityIdentifier("inicio-ahora-como-llegar")
        }
    }

    // MARK: Evidencia (maqueta v4)

    @ViewBuilder
    private var evidenciaBarra: some View {
        if let linea = ActividadesPremiumReglas.evidenciaLinea(item) {
            let sigue = ActividadesPremiumReglas.sigueTexto(item)
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    Text(linea)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    if let sigue {
                        Text(sigue)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.fg2)
                            .lineLimit(1)
                    }
                }
                GeometryReader { geo in
                    let avance = ActividadesPremiumReglas.avanceEvidencia(item) ?? 0
                    ZStack(alignment: .leading) {
                        Capsule().fill(NxColors.sunken)
                        Capsule().fill(NxColors.brand).frame(width: max(8, geo.size.width * avance))
                    }
                }
                .frame(height: 6)
            }
            .accessibilityHidden(true)
        }
    }

    // MARK: Anillo, tiempo y evidencia

    /// A1 «Obra» (Adam, 20-12): el anillo grande con brillo. Exterior = el tiempo contra el plan; interior = la evidencia. La
    /// cifra va adentro y, al lado, TIEMPO (plan y entrega) y EVIDENCIA (pasos y el que sigue). Sin porcentaje (Ola 2, 19-12:
    /// la cifra y el plan ya lo dicen). Con letra de accesibilidad el anillo y los datos se apilan. Ya va dentro de la etiqueta de
    /// la cabecera (`InicioTecnicoV2Rules.etiquetaAhora`): sin anunciar el cronómetro cada vez que cambia.
    private var anilloYDatos: some View {
        let partido = NxAnilloMedidas.partirTiempo(InicioTecnicoV2Rules.tiempoPrincipal(item, segundos: segundos))
        let unidad = segundos == nil ? "programada" : partido.unidad
        let evidencia = InicioRules.avance(item)
        let apilar = tamanoLetra.isAccessibilitySize
        // Compacto (20-12): el anillo bajó de 136 a 112 pt (104 si la tarjeta lleva mapa) para que los accesos rápidos
        // queden a la vista sin bajar en 390×844.
        let lado = destino == nil ? InicioMapaReglas.Medidas.anilloSinMapa : InicioMapaReglas.Medidas.anilloConMapa
        return Group {
            if apilar {
                VStack(alignment: .center, spacing: 12) {
                    anillo(cifra: partido.cifra, unidad: unidad, evidencia: evidencia, tamano: 156)
                    datos(evidencia: evidencia)
                }
            } else {
                HStack(alignment: .center, spacing: 12) {
                    anillo(cifra: partido.cifra, unidad: unidad, evidencia: evidencia, tamano: lado)
                    datos(evidencia: evidencia)
                }
            }
        }
        .accessibilityHidden(true)
    }

    private func anillo(cifra: String, unidad: String, evidencia: (hechos: Int, total: Int)?, tamano: CGFloat) -> some View {
        NxAnilloBrillo(
            avanceTiempo: avance,
            avanceEvidencia: evidencia.flatMap { $0.total > 0 ? Double($0.hechos) / Double($0.total) : nil },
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

    private func datos(evidencia: (hechos: Int, total: Int)?) -> some View {
        VStack(alignment: .leading, spacing: 14) {
            InicioDatoDelAnillo(
                etiqueta: "TIEMPO",
                valor: pie ?? "Sin plan",
                color: NxSpectrum.teal,
                apoyo: nil
            )
            if let evidencia {
                InicioDatoDelAnillo(
                    etiqueta: "EVIDENCIA",
                    valor: "\(min(max(evidencia.hechos, 0), evidencia.total)) de \(evidencia.total) pasos",
                    color: NxColors.rgb(NxAnilloMedidas.cielo),
                    apoyo: InicioTecnicoV2Rules.siguientePaso(item).map { "Sigue: \($0)" }
                )
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: Acciones

    /// Una sola acción principal (la de la tarjeta: «Foto», «Iniciar», «Terminar»…) a todo el ancho y debajo, en una fila
    /// ligera, lo secundario: «Pausar» y «Terminar» (Ola 2, 19-12: antes eran dos contornos de 56 y 48 pt que pesaban
    /// igual que la foto). Los identificadores de las pruebas no cambian.
    private var botones: some View {
        VStack(spacing: 8) {
            botonPrincipal(acciones.principal)
            secundarias
        }
    }

    private func botonPrincipal(_ boton: InicioTecnicoV2Rules.Boton) -> some View {
        InicioTecnicoBoton(
            titulo: boton.titulo,
            systemImage: boton.systemImage,
            estilo: principalDeLaPantalla ? .lleno : .tintado,
            cargando: ocupado,
            identificador: boton.identificador
        ) {
            NxHaptics.tick()
            onPrimary(boton.accion)
        }
        .contextMenu { menuNota }
        .accessibilityAction(named: Text("Agregar nota")) { onNota() }
    }

    /// «Pausar» y «Terminar»: tintados de 44 pt (el compacto del sistema de botones), lado a lado; con letra de
    /// accesibilidad, uno bajo el otro para que ninguno se corte.
    @ViewBuilder
    private var secundarias: some View {
        let hayPausar = acciones.pausar
        let cierre = acciones.cierre
        if hayPausar || cierre != nil {
            if tamanoLetra.isAccessibilitySize {
                VStack(spacing: 8) {
                    botonPausarSiHay(hayPausar)
                    botonCierreSiHay(cierre)
                }
            } else {
                HStack(spacing: 8) {
                    botonPausarSiHay(hayPausar)
                    botonCierreSiHay(cierre)
                }
            }
        }
    }

    @ViewBuilder
    private func botonPausarSiHay(_ hay: Bool) -> some View {
        if hay {
            botonSecundario("Pausar", systemImage: "pause.fill", identificador: "inicio-ahora-pausar") {
                onPausar()
            }
        }
    }

    @ViewBuilder
    private func botonCierreSiHay(_ cierre: InicioTecnicoV2Rules.Boton?) -> some View {
        if let cierre {
            botonSecundario(cierre.titulo, systemImage: cierre.systemImage, identificador: cierre.identificador) {
                onPrimary(cierre.accion)
            }
        }
    }

    private func botonSecundario(
        _ titulo: String,
        systemImage: String,
        identificador: String,
        accion: @escaping () -> Void
    ) -> some View {
        Button {
            NxHaptics.tick()
            accion()
        } label: {
            HStack(alignment: .center, spacing: 6) {
                Image(systemName: systemImage)
                    .font(.system(size: 14, weight: .semibold))
                    .accessibilityHidden(true)
                Text(titulo)
                    .lineLimit(1)
            }
        }
        .buttonStyle(NxPillButtonStyle(fill: .clear, foreground: NxColors.fg, border: NxColors.border, fullWidth: true))
        .accessibilityIdentifier(identificador)
    }

    @ViewBuilder
    private var notaFila: some View {
        if let nota = InicioRules.notaAccion(acciones.principal.accion) {
            Text(nota)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }
}

/// Un dato junto al anillo: la etiqueta pequeña en mayúsculas, el valor en negrita y, si hay, una línea de apoyo. Lleva una barra
/// vertical del color del trazo que le corresponde.
private struct InicioDatoDelAnillo: View {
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

/// El botón principal de la tarjeta: el radio único `NxRadius.boton`; lleno con el degradado de marca de 58 pt
/// (`NxBotonMarca`, Fase 0 del Inicio premium, 20-12) para la acción primaria de la pantalla y tintado de 54 pt
/// (`NxMetrics.primaryButtonHeight`, relleno suave, sin marco) cuando otra manda. La letra sigue el
/// Dynamic Type y el botón crece con ella. Lo secundario («Pausar», «Terminar») usa `NxPillButtonStyle`, no este.
private struct InicioTecnicoBoton: View {
    enum Estilo { case lleno, tintado }

    let titulo: String
    let systemImage: String?
    let estilo: Estilo
    let cargando: Bool
    let identificador: String
    let accion: () -> Void

    init(
        titulo: String,
        systemImage: String? = nil,
        estilo: Estilo = .tintado,
        cargando: Bool = false,
        identificador: String,
        accion: @escaping () -> Void
    ) {
        self.titulo = titulo
        self.systemImage = systemImage
        self.estilo = estilo
        self.cargando = cargando
        self.identificador = identificador
        self.accion = accion
    }

    private var colorLetra: Color {
        estilo == .lleno ? NxColors.primarioTexto : NxColors.fg
    }

    var body: some View {
        if estilo == .lleno {
            // Fase 0 del Inicio premium (20-12): el principal lleno lleva el degradado de marca (58 pt, letra blanca ≥ 4.5:1).
            NxBotonMarca(titulo, systemImage: systemImage, loading: cargando) {
                accion()
            }
            .accessibilityIdentifier(identificador)
        } else {
            botonTintado
        }
    }

    private var botonTintado: some View {
        Button(action: accion) {
            HStack(alignment: .center, spacing: 8) {
                if cargando {
                    ProgressView()
                        .controlSize(.small)
                        .tint(estilo == .lleno ? NxColors.primarioTexto : NxColors.fg)
                } else if let systemImage {
                    Image(systemName: systemImage)
                        .font(.body.weight(.semibold))
                        .accessibilityHidden(true)
                }
                Text(titulo)
                    .font(NxType.labelLarge)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)
                    .multilineTextAlignment(.center)
            }
            .foregroundStyle(colorLetra)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: NxMetrics.primaryButtonHeight)
            .background(fondo, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .disabled(cargando)
        .accessibilityIdentifier(identificador)
    }

    /// Maquetas 16-12: el principal va en tinta (oscuro en claro, claro en oscuro); el tintado, un gris suave.
    private var fondo: Color {
        estilo == .lleno ? NxColors.primario : NxColors.fg.opacity(0.08)
    }
}

private extension View {
    /// Una acción personalizada de VoiceOver solo si aplica (una acción que no hace nada confunde).
    @ViewBuilder
    func inicioAccionDeVoz(_ nombre: String, activa: Bool, _ manejador: @escaping () -> Void) -> some View {
        if activa {
            accessibilityAction(named: Text(nombre), manejador)
        } else {
            self
        }
    }
}

// MARK: - Encabezado de sección

/// Encabezado de sección de Inicio: 17 seminegrita (Dynamic Type) y, a la derecha, una acción de texto de 44 pt de
/// toque. Sin contador huérfano.
struct InicioTecnicoSeccion: View {
    let titulo: String
    var accion: String? = nil
    var onAccion: (() -> Void)? = nil

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            Text(titulo)
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
            if let accion, let onAccion {
                Button(action: onAccion) {
                    Text(accion)
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .frame(minHeight: NxMetrics.minTap)
                        .padding(.leading, 8)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .padding(.horizontal, 4)
    }
}

// MARK: - Lo que sigue hoy

/// «Lo que sigue hoy»: lista agrupada sin borde (superficie blanca, separador fino, radio 20). Cada fila: la hora,
/// el título y el detalle sin repetir el cliente. Toda la fila abre la actividad.
struct InicioSiguientesLista: View {
    let items: [MyActivityItem]
    let onVerTodas: () -> Void
    let onAbrir: (MyActivityItem) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            InicioTecnicoSeccion(titulo: "Lo que sigue hoy", accion: "Ver todas", onAccion: onVerTodas)
            NxAgrupadaLista(items, vidrio: true) { item in
                fila(item)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-sigue-hoy")
    }

    private func fila(_ item: MyActivityItem) -> some View {
        let detalle = InicioTecnicoV2Rules.detalleSinRepetir(item)
        return NxFila(
            titulo: InicioRules.titulo(item),
            subtitulo: detalle.isEmpty ? nil : detalle,
            chevron: true,
            onClick: { onAbrir(item) },
            leading: {
                Text(InicioRules.horaFila(item))
                    .font(NxV2Type.notaFuerte)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .frame(width: 48, alignment: .leading)
            },
            trailing: { EmptyView() }
        )
    }
}

// MARK: - Accesos rápidos

/// El mosaico de un acceso: la tinta de SU módulo (la misma de «Módulos»), glifo blanco de línea y radio continuo.
private struct InicioAccesoMosaico: View {
    let acceso: InicioTecnicoV2Rules.Acceso
    var lado: CGFloat = 36

    var body: some View {
        if NxIconoColor.tiene(acceso.modulo.rawValue) {
            // El mismo dibujo que en Módulos y en Android.
            NxIconoColorCuadro(clave: acceso.modulo.rawValue, lado: lado)
        } else {
            glifo
        }
    }

    private var glifo: some View {
        let tinta = ModulosRules.tintaDe(acceso.modulo.rawValue)
        return Image(systemName: acceso.systemImage)
            .font(.system(size: lado * 0.46, weight: .regular))
            .foregroundStyle(Color.white)
            .frame(width: lado, height: lado)
            .background(tinta.relleno, in: RoundedRectangle(cornerRadius: lado * 0.22, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// Los accesos del día como verbos: «Pedir material», «Pedir herramienta», «Registrar viático»… en una fila de 4
/// mosaicos (desde la letra de accesibilidad, una lista). Solo los que el rol puede abrir; hasta 4; se editan con «Editar» y
/// se guardan en el teléfono (`AccesosRapidosStore`).
struct InicioAccesosRapidos: View {
    let extras: [CoreExtraModule]
    let onAbrir: (InicioTecnicoV2Rules.Acceso) -> Void

    @StateObject private var store = AccesosRapidosStore()
    @State private var editando = false
    @Environment(\.dynamicTypeSize) private var tamanoLetra

    private var disponibles: [InicioTecnicoV2Rules.Acceso] {
        InicioTecnicoV2Rules.accesosDisponibles(extras: extras)
    }

    private var accesos: [InicioTecnicoV2Rules.Acceso] {
        InicioTecnicoV2Rules.accesosEfectivos(guardados: store.claves, extras: extras)
    }

    var body: some View {
        if disponibles.isEmpty {
            EmptyView()
        } else {
            contenido
        }
    }

    private var contenido: some View {
        VStack(alignment: .leading, spacing: 8) {
            InicioTecnicoSeccion(titulo: "Accesos rápidos", accion: "Editar", onAccion: { editando = true })
            if accesos.isEmpty {
                Text("Toca Editar para elegir tus accesos.")
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .padding(.horizontal, 4)
            } else if tamanoLetra.isAccessibilitySize {
                lista
            } else {
                cuadricula
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-accesos")
        .sheet(isPresented: $editando) {
            InicioAccesosEditor(
                disponibles: disponibles,
                iniciales: accesos.map { $0.clave },
                onGuardar: { claves in
                    store.guardar(claves)
                    NxHaptics.exito()
                    editando = false
                },
                onCancelar: { editando = false }
            )
        }
    }

    /// A1 «Obra» (20-12): UNA fila de hasta 4 mosaicos, justo bajo «Ahora» y a la vista sin bajar en 390×844 (antes 2×2 de
    /// ícono y verbo al lado, que ocupaba el doble). Cada uno: el ícono con la tinta de su módulo y la etiqueta corta
    /// debajo, hasta dos líneas, todos del mismo alto. Con letra de accesibilidad es la lista de siempre.
    private var cuadricula: some View {
        HStack(alignment: .top, spacing: 8) {
            ForEach(accesos) { acceso in
                celda(acceso)
            }
            // Con menos de 4 accesos, los vacíos mantienen el ancho de un mosaico (no se estiran).
            ForEach(0..<max(0, 4 - accesos.count), id: \.self) { _ in
                Color.clear.frame(maxWidth: .infinity)
            }
        }
        .fixedSize(horizontal: false, vertical: true)
    }

    private func celda(_ acceso: InicioTecnicoV2Rules.Acceso) -> some View {
        Button {
            NxHaptics.tick()
            onAbrir(acceso)
        } label: {
            VStack(alignment: .center, spacing: 6) {
                InicioAccesoMosaico(acceso: acceso, lado: 30)
                Text(acceso.etiqueta)
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)
                    .multilineTextAlignment(.center)
                    // Una etiqueta de una línea reserva las dos para que todos los mosaicos midan igual.
                    .frame(maxWidth: .infinity, minHeight: 32, alignment: .top)
            }
            .padding(.horizontal, 4)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap, maxHeight: .infinity, alignment: .top)
            .nxVidrio()
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("inicio-acceso-\(acceso.clave)")
    }

    /// Letra de accesibilidad: una columna de filas (a 2×2 «herramienta» no cabe y se corta a media palabra).
    private var lista: some View {
        NxAgrupadaLista(accesos, vidrio: true) { acceso in
            NxFila(
                titulo: acceso.etiqueta,
                chevron: true,
                onClick: {
                    NxHaptics.tick()
                    onAbrir(acceso)
                },
                leading: { InicioAccesoMosaico(acceso: acceso, lado: 40) },
                trailing: { EmptyView() }
            )
            .accessibilityIdentifier("inicio-acceso-\(acceso.clave)")
        }
    }
}

/// La hoja de «Editar»: marca hasta 4 accesos; el orden en que se marcan es el orden en que salen.
private struct InicioAccesosEditor: View {
    let disponibles: [InicioTecnicoV2Rules.Acceso]
    let onGuardar: ([String]) -> Void
    let onCancelar: () -> Void

    @State private var elegidos: [String]

    init(
        disponibles: [InicioTecnicoV2Rules.Acceso],
        iniciales: [String],
        onGuardar: @escaping ([String]) -> Void,
        onCancelar: @escaping () -> Void
    ) {
        self.disponibles = disponibles
        self.onGuardar = onGuardar
        self.onCancelar = onCancelar
        _elegidos = State(initialValue: iniciales)
    }

    var body: some View {
        NxSheet(
            title: "Accesos rápidos",
            actionLabel: "Listo",
            actionEnabled: !elegidos.isEmpty,
            disabledReason: "Elige al menos uno.",
            onCancel: onCancelar,
            onAction: { onGuardar(elegidos) }
        ) {
            VStack(alignment: .leading, spacing: 8) {
                Text(InicioTecnicoV2Rules.textoEdicion(cantidad: elegidos.count))
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.muted)
                    .padding(.horizontal, 4)
                NxAgrupadaLista(disponibles) { acceso in
                    fila(acceso)
                }
            }
        }
    }

    private func alternar(_ acceso: InicioTecnicoV2Rules.Acceso) {
        let resultado = InicioTecnicoV2Rules.alternarAcceso(actuales: elegidos, clave: acceso.clave)
        if resultado.cupo {
            NxHaptics.tick()
        } else {
            NxHaptics.rechazo()
        }
        elegidos = resultado.lista
    }

    private func fila(_ acceso: InicioTecnicoV2Rules.Acceso) -> some View {
        let marcado = elegidos.contains(acceso.clave)
        let rasgos: AccessibilityTraits = marcado ? .isSelected : AccessibilityTraits()
        return Button {
            alternar(acceso)
        } label: {
            HStack(alignment: .center, spacing: 12) {
                InicioAccesoMosaico(acceso: acceso, lado: 40)
                Text(acceso.etiqueta)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(NxColors.fg)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: marcado ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 22, weight: .regular))
                    .foregroundStyle(marcado ? NxColors.brandText : NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityAddTraits(rasgos)
        .accessibilityIdentifier("inicio-acceso-editar-\(acceso.clave)")
    }
}

// MARK: - Tu meta de hoy

/// «Tu meta de hoy · 2 de 5 actividades» con una barra verde (maqueta de teléfono de la otra cuenta, 12-12; Adam 21-12:
/// «que apps lleguen a algo así muy premium»). Igual que Android (`MetaDeHoyTarjeta`).
struct InicioMetaDeHoy: View {
    let hechas: Int
    let total: Int

    var body: some View {
        let avance = total > 0 ? min(1, max(0, Double(hechas) / Double(total))) : 0
        let texto = hechas >= total ? "¡Terminaste las \(total) de hoy!" : "\(hechas) de \(total) actividades"
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Tu meta de hoy")
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.fg2)
                Spacer(minLength: 8)
                Text(texto)
                    .font(NxV2Type.secundarioFuerte.monospacedDigit())
                    .foregroundStyle(NxColors.fg)
            }
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(NxColors.success.opacity(0.18))
                    Capsule().fill(NxColors.success).frame(width: geo.size.width * avance)
                }
            }
            .frame(height: 10)
        }
        .padding(16)
        .nxVidrio()
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Tu meta de hoy: \(texto)")
        .accessibilityIdentifier("inicio-meta-hoy")
    }
}

// MARK: - Estados

/// Sin actividades: ícono propio (un calendario, no la bandeja de todas), título, una frase y, si se puede, un
/// enlace a la pizarra. Si ya terminó algo hoy, lo dice.
struct InicioTecnicoVacio: View {
    let hechasHoy: Int
    var onVerTodas: (() -> Void)? = nil

    var body: some View {
        let texto = InicioTecnicoV2Rules.textoVacio(hechasHoy: hechasHoy)
        VStack(alignment: .center, spacing: 8) {
            Image(systemName: texto.systemImage)
                .font(.system(size: 26, weight: .regular))
                .foregroundStyle(NxColors.brandText)
                .frame(width: 64, height: 64)
                .background(NxColors.brandSoft, in: Circle())
                .accessibilityHidden(true)
            Text(texto.titulo)
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text(texto.detalle)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            if let onVerTodas {
                Button(action: onVerTodas) {
                    Text("Ver todas mis actividades")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
        .padding(.horizontal, 20)
        .nxVidrio()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-vacio")
    }
}

/// No se pudo cargar y no hay nada que enseñar: la causa en palabras de campo y «Reintentar».
struct InicioTecnicoError: View {
    let mensaje: String?
    let onReintentar: () -> Void

    var body: some View {
        VStack(alignment: .center, spacing: 8) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 26, weight: .regular))
                .foregroundStyle(NxColors.warningText)
                .frame(width: 64, height: 64)
                .background(NxColors.warningSoft, in: Circle())
                .accessibilityHidden(true)
            Text("No se pudo cargar tu día")
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text(NxFriendlyError.text(mensaje))
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            NxSecondaryButton("Reintentar", systemImage: "arrow.clockwise", action: onReintentar)
                .padding(.top, 4)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
        .padding(.horizontal, 20)
        .nxVidrio()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-error")
    }
}

/// Esqueleto con la forma REAL de la pantalla: la línea de la jornada, la tarjeta «Ahora» (cabecera, título, lugar,
/// tiempo, barra y botones) y la lista de lo que sigue. Brilla cada 1,2 s (quieto con «Reducir movimiento»).
struct InicioTecnicoEsqueleto: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            NxSkeletonBlock(height: 18, cornerRadius: 9)
                .frame(maxWidth: 230, alignment: .leading)
            tarjeta
            VStack(spacing: 0) {
                fila
                NxAgrupadaDivisor()
                fila
            }
            .nxVidrio()
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando tu día")
        .accessibilityIdentifier("inicio-cargando")
    }

    private var tarjeta: some View {
        VStack(alignment: .leading, spacing: 12) {
            NxSkeletonBlock(height: 22, cornerRadius: 11)
                .frame(width: 120)
            NxSkeletonBlock(height: 24, cornerRadius: NxRadius.s)
            NxSkeletonBlock(height: 24, cornerRadius: NxRadius.s)
                .frame(maxWidth: 220, alignment: .leading)
            NxSkeletonBlock(height: 16, cornerRadius: NxRadius.s)
                .frame(maxWidth: 170, alignment: .leading)
            NxSkeletonBlock(height: 36, cornerRadius: NxRadius.s)
                .frame(width: 140)
            NxSkeletonBlock(height: 6, cornerRadius: 3)
            HStack(spacing: 10) {
                NxSkeletonBlock(height: 56, cornerRadius: NxRadius.m)
                NxSkeletonBlock(height: 56, cornerRadius: NxRadius.m)
                    .frame(width: 100)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
    }

    private var fila: some View {
        HStack(alignment: .center, spacing: 12) {
            NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s)
                .frame(width: 44)
            VStack(alignment: .leading, spacing: 6) {
                NxSkeletonBlock(height: 16, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 210, alignment: .leading)
                NxSkeletonBlock(height: 12, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 150, alignment: .leading)
            }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
    }
}

/// La franja ámbar de 32 pt: sin señal («Sin conexión · 09:12», «Sin conexión · 3 cambios por enviar») o, con señal
/// y cola pendiente, «3 cambios por enviar». El texto lo decide `InicioTecnicoV2Rules.franjaConexion`.
struct InicioTecnicoFranja: View {
    let texto: String
    var sinConexion: Bool = true

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: sinConexion ? "wifi.slash" : "arrow.triangle.2.circlepath")
                .font(.system(size: 13, weight: .semibold))
                .accessibilityHidden(true)
            Text(texto)
                .font(NxV2Type.notaFuerte)
                .lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .foregroundStyle(sinConexion ? NxColors.warningText : NxColors.infoText)
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity, minHeight: 32, alignment: .leading)
        .background(
            sinConexion ? NxColors.warningSoft : NxColors.infoSoft,
            in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
        )
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("inicio-franja-conexion")
    }
}
