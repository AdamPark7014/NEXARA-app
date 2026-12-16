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
        Group {
            if dosColumnas {
                // iPad o acostada (como Android): la información a la izquierda y las acciones en una columna fija de
                // 240 a la derecha, alineadas abajo.
                NxDosColumnas(derechaFija: 240, espacio: 16, abajo: true) {
                    VStack(alignment: .leading, spacing: 12) {
                        informacion
                        cierreFila
                        notaFila
                    }
                    botonesEnColumna
                }
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    informacion
                    botones
                    cierreFila
                    notaFila
                }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-ahora")
    }

    @ViewBuilder
    private var informacion: some View {
        encabezado
        if let lugar { lugarFila(lugar) }
        tiempo
        evidenciaFila
        if let error {
            Text(error)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    /// En dos columnas los botones se apilan a lo ancho de su columna.
    private var botonesEnColumna: some View {
        VStack(spacing: 10) {
            botonPrincipal(acciones.principal)
            if acciones.pausar { botonPausar }
        }
    }

    // MARK: Cabecera: estado, semáforo y título (toda la fila abre la actividad)

    private var encabezado: some View {
        let estado = InicioTecnicoV2Rules.estadoAhora(item)
        let luz = ActividadesSemaforo.luz(item.semaforo)
        return Button(action: onDetalle) {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .center, spacing: 8) {
                    NxStatusChip(text: estado.texto, tone: estado.tono)
                    Spacer(minLength: 0)
                    if let luz {
                        Text(luz.etiqueta)
                            .font(NxV2Type.notaFuerte)
                            .foregroundStyle(luz.color)
                            .lineLimit(1)
                    }
                    Image(systemName: "chevron.right")
                        .font(.system(size: 13, weight: .semibold))
                        .foregroundStyle(NxColors.muted)
                        .accessibilityHidden(true)
                }
                Text(InicioRules.titulo(item))
                    .font(NxV2Type.titulo)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(3)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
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
        .inicioAccionDeVoz("Cómo llegar", activa: urlMapa != nil) {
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

    // MARK: Tiempo, plan y evidencia

    /// Revisión estricta 07-12: la cifra con el anillo «en vivo» de la app a la derecha (el mismo lenguaje que el
    /// detalle), en vez de una barra de 6 pt que casi no se veía.
    private var tiempo: some View {
        HStack(alignment: .center, spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                Text(InicioTecnicoV2Rules.tiempoPrincipal(item, segundos: segundos))
                    .font(NxV2Type.cifraGrande)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.6)
                if let pie {
                    Text(pie)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let avance {
                ZStack {
                    NxAnilloEnVivo(avance: avance, excedida: item.excedida == true, tamano: 64, grosor: 7)
                    Text("\(Int((min(max(avance, 0), 9.99) * 100).rounded()))%")
                        .font(NxV2Type.notaFuerte)
                        .monospacedDigit()
                        .foregroundStyle(item.excedida == true ? NxColors.warningText : NxColors.brandText)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }
            }
        }
        // Ya va dentro de la etiqueta de la cabecera: sin anunciar el cronómetro cada vez que cambia.
        .accessibilityHidden(true)
    }

    @ViewBuilder
    private var evidenciaFila: some View {
        if let texto = InicioTecnicoV2Rules.evidencia(item) {
            HStack(alignment: .center, spacing: 6) {
                Image(systemName: "photo.on.rectangle.angled")
                    .font(.system(size: 14, weight: .regular))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
                Text(textoEvidenciaCompleto(texto))
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .accessibilityHidden(true)
        }
    }

    private func textoEvidenciaCompleto(_ contador: String) -> String {
        guard let paso = InicioTecnicoV2Rules.siguientePaso(item) else { return contador }
        return "\(contador) · Sigue: \(paso)"
    }

    // MARK: Acciones

    @ViewBuilder
    private var botones: some View {
        let principal = botonPrincipal(acciones.principal)
        if acciones.pausar {
            if tamanoLetra.isAccessibilitySize {
                // Con letra grande los botones se apilan: «Pausar» nunca se corta.
                VStack(spacing: 10) {
                    principal
                    botonPausar
                }
            } else {
                GeometryReader { geo in
                    let util = max(0, geo.size.width - 10)
                    HStack(spacing: 10) {
                        principal.frame(width: util * 2 / 3)
                        botonPausar.frame(width: util / 3)
                    }
                }
                .frame(height: 56)
            }
        } else {
            principal
        }
    }

    private func botonPrincipal(_ boton: InicioTecnicoV2Rules.Boton) -> some View {
        InicioTecnicoBoton(
            titulo: boton.titulo,
            systemImage: boton.systemImage,
            estilo: principalDeLaPantalla ? .lleno : .contorno,
            altura: 56,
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
        InicioTecnicoBoton(
            titulo: "Pausar",
            systemImage: nil,
            estilo: .contorno,
            altura: 56,
            cargando: false,
            identificador: "inicio-ahora-pausar"
        ) {
            NxHaptics.tick()
            onPausar()
        }
    }

    @ViewBuilder
    private var cierreFila: some View {
        if let cierre = acciones.cierre {
            InicioTecnicoBoton(
                titulo: cierre.titulo,
                systemImage: cierre.systemImage,
                estilo: .contorno,
                altura: 48,
                cargando: false,
                identificador: cierre.identificador
            ) {
                NxHaptics.tick()
                onPrimary(cierre.accion)
            }
        }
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

/// Botón de la tarjeta: 56 pt (48 el de cierre), radio 12; lleno de `brand` para la acción primaria de la
/// pantalla, de contorno para lo demás. La letra sigue el Dynamic Type y el botón crece con ella.
private struct InicioTecnicoBoton: View {
    enum Estilo { case lleno, contorno }

    let titulo: String
    let systemImage: String?
    let estilo: Estilo
    let altura: CGFloat
    let cargando: Bool
    let identificador: String
    let accion: () -> Void

    init(
        titulo: String,
        systemImage: String? = nil,
        estilo: Estilo = .contorno,
        altura: CGFloat = 56,
        cargando: Bool = false,
        identificador: String,
        accion: @escaping () -> Void
    ) {
        self.titulo = titulo
        self.systemImage = systemImage
        self.estilo = estilo
        self.altura = altura
        self.cargando = cargando
        self.identificador = identificador
        self.accion = accion
    }

    private var colorLetra: Color {
        estilo == .lleno ? NxColors.primarioTexto : NxColors.fg
    }

    var body: some View {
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
                    .font(NxV2Type.cuerpoFuerte)
                    .lineLimit(2)
                    .minimumScaleFactor(0.85)
                    .multilineTextAlignment(.center)
            }
            .foregroundStyle(colorLetra)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: altura)
            .background { fondo }
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .disabled(cargando)
        .accessibilityIdentifier(identificador)
    }

    @ViewBuilder
    private var fondo: some View {
        let forma = RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous)
        if estilo == .lleno {
            // Maquetas 16-12: el principal va en tinta (oscuro en claro, claro en oscuro).
            forma.fill(NxColors.primario)
        } else {
            forma.strokeBorder(NxColors.borderStrong, lineWidth: 1)
        }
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
            NxAgrupadaLista(items) { item in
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
        let tinta = ModulosRules.tintaDe(acceso.modulo.rawValue)
        Image(systemName: acceso.systemImage)
            .font(.system(size: lado * 0.46, weight: .regular))
            .foregroundStyle(Color.white)
            .frame(width: lado, height: lado)
            .background(tinta.relleno, in: RoundedRectangle(cornerRadius: lado * 0.22, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// Los accesos del día como verbos: «Pedir material», «Pedir herramienta», «Registrar viático»… en 2×2 de 56 pt
/// (desde la letra de accesibilidad, una lista). Solo los que el rol puede abrir; hasta 4; se editan con «Editar» y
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

    /// De dos en dos para la cuadrícula.
    private var filas: [[InicioTecnicoV2Rules.Acceso]] {
        let todos = accesos
        return stride(from: 0, to: todos.count, by: 2).map { inicio in
            Array(todos[inicio..<min(inicio + 2, todos.count)])
        }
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

    private var cuadricula: some View {
        VStack(spacing: 10) {
            ForEach(Array(filas.enumerated()), id: \.offset) { _, fila in
                HStack(spacing: 10) {
                    ForEach(fila) { acceso in
                        celda(acceso)
                    }
                    if fila.count == 1 {
                        Color.clear.frame(maxWidth: .infinity)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private func celda(_ acceso: InicioTecnicoV2Rules.Acceso) -> some View {
        Button {
            NxHaptics.tick()
            onAbrir(acceso)
        } label: {
            HStack(alignment: .center, spacing: 10) {
                InicioAccesoMosaico(acceso: acceso, lado: 36)
                Text(acceso.etiqueta)
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(2)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 0)
            }
            .padding(.horizontal, 12)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 56, maxHeight: .infinity, alignment: .leading)
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
            .contentShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("inicio-acceso-\(acceso.clave)")
    }

    /// Letra de accesibilidad: una columna de filas (a 2×2 «herramienta» no cabe y se corta a media palabra).
    private var lista: some View {
        NxAgrupadaLista(accesos) { acceso in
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
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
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
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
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
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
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
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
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
