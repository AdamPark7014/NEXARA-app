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

/// «En jornada desde 08:52 · GPS activo» y a la derecha lo trabajado: una fila de «Tu día» (maqueta v4). Los botones de la
/// jornada (Comida, Terminar jornada) los pone quien la usa, debajo.
struct InicioJornadaLinea: View {
    let titulo: String
    let detalle: String
    var trabajado: String? = nil
    var tono: NxTone = .success

    var body: some View {
        NxFilaMaqueta(
            .dibujo("asistencia"),
            titulo: titulo,
            subtitulo: detalle,
            colorSubtitulo: tono == .warning ? NxColors.warningText : NxColors.muted
        ) {
            if let trabajado { NxValorFila(valor: trabajado, nota: "hoy") }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([titulo, detalle, trabajado].compactMap { $0 }.joined(separator: ", "))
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
    /// Dónde es la actividad (coordenadas del detalle): «Cómo llegar» va al punto exacto; sin él, al nombre del lugar.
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

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            cuerpo
                .padding(14)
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
        evidenciaBarra
        if let error {
            Text(error).nxSeVe(error)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    // MARK: Cabecera: estado, semáforo y título (toda la fila abre la actividad)

    private var encabezado: some View {
        // Maqueta v4 (21-12, igual que Actividades): icono de color, «Ahora · 37 min · en tiempo», título y cliente · folio.
        let verde = ActividadesPremiumReglas.tintaAhora(semaforo: item.semaforo, avisa: item.enPausa == true)
        return HStack(alignment: .top, spacing: 4) {
        Button(action: onDetalle) {
            HStack(alignment: .center, spacing: 12) {
                NxIconoTintado(clave: ActividadesPremiumReglas.dibujo(item), lado: 44)
                VStack(alignment: .leading, spacing: 2) {
                    HStack(spacing: 6) {
                        Circle().fill(verde).frame(width: 6, height: 6)
                        Text(ActividadesPremiumReglas.lineaAhora(item, segundos: segundos))
                            .font(NxV2Type.notaFuerte)
                            .monospacedDigit()
                            .foregroundStyle(verde)
                            .lineLimit(1)
                            .minimumScaleFactor(0.85)
                    }
                    Text(InicioRules.titulo(item))
                        .font(NxFont.texto(16, weight: .semibold, relativeTo: .callout))
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    let secundaria = InicioRules.dondeYCuando(item)
                    if !secundaria.isEmpty {
                        Text(secundaria)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(NxColors.fg2)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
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
        .accessibilityIdentifier("inicio-ahora-detalle")
        menuMas
            .padding(.trailing, -8)
        }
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

    // MARK: Evidencia (maqueta v4)

    @ViewBuilder
    private var evidenciaBarra: some View {
        if let linea = ActividadesPremiumReglas.evidenciaLinea(item) {
            // Sin empezar, «Sigue: Empezar» repetía el botón de abajo.
            let sigue = (ActividadesPremiumReglas.avanceEvidencia(item) ?? 0) > 0 ? ActividadesPremiumReglas.sigueTexto(item) : nil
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
                        Capsule().fill(NxColors.brand).frame(width: avance > 0 ? max(8, geo.size.width * avance) : 0)
                    }
                }
                .frame(height: 6)
            }
            .accessibilityHidden(true)
        }
    }

    // MARK: Acciones

    /// Maqueta v4: la acción principal y «Pausar» en la misma fila, a la altura del pulgar. «Terminar», «Cómo llegar» y la nota
    /// van en el menú de la cabecera. Con letra de accesibilidad se apilan para que ninguno se corte.
    @ViewBuilder
    private var botones: some View {
        if tamanoLetra.isAccessibilitySize || dosColumnas {
            VStack(spacing: 8) {
                botonPrincipal(acciones.principal)
                if acciones.pausar { botonPausar }
            }
        } else {
            HStack(spacing: 8) {
                botonPrincipal(acciones.principal)
                if acciones.pausar {
                    botonPausar.frame(width: 116)
                } else if InicioRules.comoLlegarALaVista(item, accion: acciones.principal.accion, conPunto: destino != nil) {
                    botonLlegar
                }
            }
        }
    }

    private func botonPrincipal(_ boton: InicioTecnicoV2Rules.Boton) -> some View {
        InicioTecnicoBoton(
            titulo: boton.titulo,
            systemImage: boton.systemImage,
            // Ya enviada, ver las evidencias no es lo que toca: deja de ser el botón fuerte.
            estilo: principalDeLaPantalla && boton.accion.kind != .ver ? .lleno : .tintado,
            cargando: ocupado,
            identificador: boton.identificador
        ) {
            NxHaptics.tick()
            onPrimary(boton.accion)
        }
        .contextMenu { menuNota }
        .accessibilityAction(named: Text("Agregar nota")) { onNota() }
    }

    private var botonPausar: some View {
        Button {
            NxHaptics.tick()
            onPausar()
        } label: {
            HStack(alignment: .center, spacing: 6) {
                Image(systemName: "pause.fill")
                    .font(.system(size: 13, weight: .semibold))
                    .accessibilityHidden(true)
                Text("Pausar")
                    .font(NxV2Type.cuerpoFuerte)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .foregroundStyle(NxColors.fg)
            .frame(maxWidth: .infinity, minHeight: NxProfundidad.botonAlto)
            .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("inicio-ahora-pausar")
    }

    private func abrirMapa() {
        if let destino {
            InicioMapaIndicaciones.abrir(punto: destino.punto, nombre: lugar ?? destino.direccion)
        } else if let url = urlMapa {
            openURL(url)
        }
    }

    /// «Cómo llegar» junto a «Iniciar»: a un toque, para quien todavía no sale al sitio.
    private var botonLlegar: some View {
        Button {
            NxHaptics.tick()
            abrirMapa()
        } label: {
            Image(systemName: "location.fill")
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(NxColors.brandText)
                .frame(width: 56)
                .frame(minHeight: NxProfundidad.botonAlto)
                .background(NxColors.sunken, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous).strokeBorder(NxColors.border, lineWidth: 1))
                .contentShape(RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel("Cómo llegar a \(lugar ?? "la actividad")")
        .accessibilityIdentifier("inicio-ahora-llegar")
    }

    /// «…» de la cabecera: lo que se usa de vez en cuando.
    private var menuMas: some View {
        Menu {
            if let cierre = acciones.cierre {
                Button {
                    onPrimary(cierre.accion)
                } label: {
                    Label(cierre.titulo, systemImage: cierre.systemImage)
                }
            }
            if destino != nil || urlMapa != nil {
                Button(action: abrirMapa) {
                    Label("Cómo llegar", systemImage: "location.fill")
                }
            }
            menuNota
        } label: {
            Image(systemName: "ellipsis")
                .font(.system(size: 16, weight: .semibold))
                .foregroundStyle(NxColors.muted)
                .frame(width: NxMetrics.minTap, height: 36)
                .contentShape(Rectangle())
        }
        .accessibilityLabel("Más acciones de la actividad")
        .accessibilityIdentifier("inicio-ahora-mas")
    }

    @ViewBuilder
    private var notaFila: some View {
        if let nota = InicioRules.notaAccion(acciones.principal.accion, actividad: item) {
            Text(nota)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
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
                // Se toca en 44 sin que el renglón crezca: el título queda a la misma distancia con botón o sin él.
                .padding(.vertical, -10)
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
            InicioTecnicoSeccion(titulo: "Siguen hoy", accion: "Ver todas", onAccion: onVerTodas)
            NxAgrupadaLista(items, vidrio: true) { item in
                fila(item)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-sigue-hoy")
    }

    private func fila(_ item: MyActivityItem) -> some View {
        let detalle = InicioTecnicoV2Rules.detalleSinRepetir(item)
        return Button { onAbrir(item) } label: {
            NxFilaMaqueta(
                .dibujo(ActividadesPremiumReglas.dibujo(item)),
                titulo: InicioRules.titulo(item),
                subtitulo: [InicioRules.yaEnviada(item) ? "En revisión" : InicioRules.horaFila(item), detalle].filter { !$0.isEmpty }.joined(separator: " · ")
            )
        }
        .buttonStyle(NxPressableStyle())
    }
}

// MARK: - Accesos rápidos

/// El mosaico de un acceso: la tinta de SU módulo (la misma de «Módulos»), glifo blanco de línea y radio continuo.
private struct InicioAccesoMosaico: View {
    let acceso: InicioTecnicoV2Rules.Acceso
    var lado: CGFloat = 36

    var body: some View {
        if acceso == .cargarGasolina {
            // Su bomba, para no confundirse con «Pedir vehículo» (mismo módulo).
            Image(systemName: acceso.systemImage)
                .font(.system(size: lado * 0.5, weight: .medium))
                .foregroundStyle(Color(red: 0xF0 / 255, green: 0x8A / 255, blue: 0x3C / 255))
                .frame(width: lado, height: lado)
                .background(NxColors.card, in: RoundedRectangle(cornerRadius: lado * 0.3, style: .continuous))
                .shadow(color: Color.black.opacity(0.10), radius: 8, x: 0, y: 4)
                .accessibilityHidden(true)
        } else if NxIconoColor.tiene(clave) {
            // El mismo dibujo que en Módulos y en Android.
            NxIconoColorCuadro(clave: clave, lado: lado)
        } else {
            glifo
        }
    }

    /// Atender a los demás no lleva el mismo dibujo que pedir para uno: había dos maletas y dos coches en la misma fila.
    private var clave: String {
        switch acceso {
        case .depositarViaticos: return "aprobaciones"
        case .verVehiculos: return "operativo"
        case .verIncidencias: return "incidencias"
        case .verAsistencia: return "asistencia"
        default: return acceso.modulo.rawValue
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

/// Los accesos del día como verbos: «Pedir material», «Pedir herramienta», «Pedir viático»… en una fila de 4
/// mosaicos (desde la letra de accesibilidad, una lista). Solo los que el rol puede abrir; hasta 4; se editan con «Editar» y
/// se guardan en el teléfono (`AccesosRapidosStore`).
struct InicioAccesosRapidos: View {
    let extras: [CoreExtraModule]
    let onAbrir: (InicioTecnicoV2Rules.Acceso) -> Void

    @StateObject private var store = AccesosRapidosStore()
    @State private var editando = false
    @Environment(\.dynamicTypeSize) private var tamanoLetra

    private var disponibles: [InicioTecnicoV2Rules.Acceso] {
        InicioTecnicoV2Rules.accesosDisponibles(
            extras: extras, puedePedirMaterial: puedePedirMaterial, puedeFacturar: puedeFacturar, puesto: puesto
        )
    }

    private var puesto: InicioTecnicoV2Rules.Puesto { InicioTecnicoV2Rules.puesto(SessionStore.shared.currentUser) }

    /// Dirección administra el material, no lo pide: el servidor se lo rechaza.
    private var puedePedirMaterial: Bool {
        extras.contains(.herramientas) && HerramientasReglas.puedePedir(HerramientasReglas.perfil(de: SessionStore.shared.currentUser))
    }

    private var puedeFacturar: Bool { FacturasReglas.puedeFacturar(SessionStore.shared.currentUser) }

    private var accesos: [InicioTecnicoV2Rules.Acceso] {
        InicioTecnicoV2Rules.accesosEfectivos(
            guardados: store.claves,
            extras: extras,
            puedePedirMaterial: puedePedirMaterial,
            puedeFacturar: puedeFacturar,
            puesto: puesto
        )
    }

    var body: some View {
        Group {
            if !disponibles.isEmpty {
                contenido
            }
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
            // Tres llenan la fila; con uno o dos, los vacíos mantienen el ancho de un mosaico (no se estiran).
            ForEach(0..<(accesos.count < 3 ? 4 - accesos.count : 0), id: \.self) { _ in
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

/// «Tu meta de hoy · 1 de 5 actividades hechas · 20 %»: una fila de «Tu día» (maqueta v4). Igual que Android (`MetaDeHoyFila`).
struct InicioMetaDeHoyFila: View {
    let hechas: Int
    let total: Int

    var body: some View {
        let porcentaje = total > 0 ? Int((min(1, max(0, Double(hechas) / Double(total))) * 100).rounded()) : 0
        let texto = hechas >= total ? (total == 1 ? "Terminaste la de hoy" : "Terminaste las \(total) de hoy") : "\(hechas) de \(total) \(total == 1 ? "actividad hecha" : "actividades hechas")"
        NxFilaMaqueta(.dibujo("actividades"), titulo: "Tu meta de hoy", subtitulo: texto) {
            NxValorFila(valor: "\(porcentaje) %", color: hechas >= total ? NxColors.successText : NxColors.fg)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Tu meta de hoy: \(texto)")
        .accessibilityIdentifier("inicio-meta-hoy")
    }
}

// MARK: - Estados

/// Sin actividades: un renglón (como `TodoAlDiaCard` de Android), no una tarjeta grande y vacía. Si ya terminó algo
/// hoy, lo dice.
struct InicioTecnicoVacio: View {
    let hechasHoy: Int
    var onVerTodas: (() -> Void)? = nil

    var body: some View {
        let texto = InicioTecnicoV2Rules.textoVacio(hechasHoy: hechasHoy)
        HStack(alignment: .center, spacing: 14) {
            Image(systemName: texto.systemImage)
                .font(.system(size: 22, weight: .regular))
                .foregroundStyle(NxColors.successText)
                .frame(width: 44, height: 44)
                .background(NxColors.successSoft, in: Circle())
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                Text(texto.titulo)
                    .font(NxV2Type.seccion)
                    .foregroundStyle(NxColors.fg)
                Text(texto.detalle)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let onVerTodas {
                Button(action: onVerTodas) {
                    Text("Ver todas")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Ver todas mis actividades")
            }
        }
        .padding(16)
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
