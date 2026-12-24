import SwiftUI
import UIKit

/// El Inicio de DIRECCIÓN v2 (04-12-2026, `direccion-v2/CONSTRUIR-V2.md` punto 3 y `CRITICA.md`, pantalla 2): una
/// frase que resume el día, dos cifras con su comparación, «Esperan tu aprobación» como lista agrupada (tocar abre
/// la hoja; lo rutinario se aprueba deslizando, con «Deshacer» de 5 s), el equipo por excepción y el dinero.
///
/// Va DENTRO del `ScrollView` de `InicioView` (que ya trae su cabecera con campana): aquí no hay cabecera ni scroll.
/// Lleva su propio `InicioDirectorModelo` y se recarga cuando cambia `refreshToken`. Espejo de `InicioCeoSection.kt`
/// de Android, con las decisiones de la crítica: lista agrupada sin borde, tipografía de sistema con Dynamic Type,
/// hápticos y acciones de VoiceOver en lugar de deslizar.
struct InicioDirectorV2Contenido: View {
    let store: InicioStore
    let refreshToken: Int
    let onOpenActividades: () -> Void
    let onOpenAprobaciones: (() -> Void)?
    let onOpenPagos: (() -> Void)?
    let onOpenDesempeno: (() -> Void)?
    let onOpenPersona: (Int) -> Void
    let onOpenActivity: (Int, String?) -> Void
    /// Abre el mensaje directo con la persona. Sin esto no se pinta «Chat» en las excepciones del equipo.
    let onOpenChat: ((Int) -> Void)?
    /// Viáticos, gastos y lo demás de `me/decisiones`, con sus botones. Las firmas del flujo y las evidencias ya salen abajo.
    @ObservedObject var decidir: TeTocaDecidirModelo
    let abreAlDecidir: Set<DecisionesRules.Destino>

    @StateObject private var modelo = InicioDirectorModelo()
    /// A1 «Obra» (20-12): el mini mapa del equipo en campo (`GET gps/team`). Sin ubicaciones o sin permiso no sale.
    @StateObject private var mapaEquipo = InicioMapaEquipoModelo()
    @State private var hoja: HojaAbierta?
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento
    /// iPad o acostada: cifras y equipo a la izquierda (42 %), «Esperan tu aprobación» a la derecha, como Android.
    @Environment(\.nxDosColumnas) private var dosColumnas

    init(
        store: InicioStore,
        refreshToken: Int,
        onOpenActividades: @escaping () -> Void,
        onOpenAprobaciones: (() -> Void)? = nil,
        onOpenPagos: (() -> Void)? = nil,
        onOpenDesempeno: (() -> Void)? = nil,
        onOpenPersona: @escaping (Int) -> Void,
        onOpenActivity: @escaping (Int, String?) -> Void,
        onOpenChat: ((Int) -> Void)? = nil,
        decidir: TeTocaDecidirModelo,
        abreAlDecidir: Set<DecisionesRules.Destino> = []
    ) {
        self.store = store
        self.refreshToken = refreshToken
        self.onOpenActividades = onOpenActividades
        self.onOpenAprobaciones = onOpenAprobaciones
        self.onOpenPagos = onOpenPagos
        self.onOpenDesempeno = onOpenDesempeno
        self.onOpenPersona = onOpenPersona
        self.onOpenActivity = onOpenActivity
        self.onOpenChat = onOpenChat
        self.decidir = decidir
        self.abreAlDecidir = abreAlDecidir
    }

    /// Lo que «Te toca decidir» ya enseña por su cuenta en este tablero.
    private static let enElTablero: Set<ClaveDecision> = [.firmas, .evidencias]

    private var hayDecisiones: Bool { DecisionesRules.cuantas(decidir.grupos, sin: Self.enElTablero) > 0 }

    /// La firma de un gasto que ya sale con sus botones no se repite como firma del flujo.
    private var filasDeEspera: [InicioDirectorModelo.FilaLista] {
        let repetidas = DecisionesRules.firmasRepetidas(modelo.aprobaciones ?? [], decidir.grupos)
        guard !repetidas.isEmpty else { return modelo.filas }
        return modelo.filas.filter { fila in
            guard case .espera(let espera) = fila, let id = espera.aprobacionId else { return true }
            return !repetidas.contains(id)
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
            contenido
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task(id: refreshToken) {
            await modelo.cargar(semillaDe: store)
        }
        // Aparte del tablero: si el mapa falla o el rol no ve el GPS (403), lo demás sigue igual.
        .task(id: refreshToken) {
            await mapaEquipo.cargar(excluyendo: modelo.miUsuarioId)
        }
        .sheet(item: $hoja) { abierta in
            AprobacionHoja(
                espera: abierta.espera,
                motivoNoAprobar: InicioV2Rules.motivoParaNoAprobar(abierta.espera, miUsuarioId: modelo.miUsuarioId),
                iniciarRechazando: abierta.rechazando,
                onCerrar: { hoja = nil },
                onDecidida: { mensaje in
                    let id = abierta.espera.aprobacionId
                    hoja = nil
                    Task { await modelo.hojaDecidida(id, mensaje: mensaje) }
                },
                // 400/403 del servidor (ya decidida, delegación vencida…): la hoja dice por qué y la lista se recarga.
                onFalloDelServidor: { Task { await modelo.recargar() } }
            )
        }
    }

    // MARK: Estados

    @ViewBuilder
    private var contenido: some View {
        switch modelo.estado {
        case .cargando:
            EsqueletoDirector()
        case .error(let mensaje, let sinConexion):
            ErrorDirector(mensaje: mensaje, sinConexion: sinConexion) {
                Task { await modelo.reintentar() }
            }
        case .listo:
            tablero
        }
    }

    @ViewBuilder
    private var tablero: some View {
        if let aviso = modelo.avisoActualizar {
            NxRefreshErrorBanner(message: aviso, onRetry: { Task { await modelo.reintentar() } })
        }
        if dosColumnas {
            NxDosColumnas(fraccion: 0.42, espacio: 16) {
                VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                    filaAsignar
                    mapaDelEquipo
                    seccionEquipo
                }
                VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                    seccionEsperas
                    rankingPuestos
                }
            }
        } else {
            // Maqueta aprobada 21-12 («Exacto de eso hablo»): mapa de todos, lo que le toca decidir, cómo va cada puesto
            // y el equipo de hoy. «Hoy en NEXARA» salió: a Adam no le gustó; sus cifras van como filas del equipo.
            filaAsignar
            mapaDelEquipo
            seccionEsperas
            rankingPuestos
            seccionEquipo
        }
        // Sin caja, por cobrar ni por pagar (Adam, 11-12-2026: el Inicio va sin dinero).
    }

    // MARK: Asignar con IA (vivía en «Hoy en NEXARA»; dirección no puede quedarse sin él)

    /// Una fila de la lista con Nexi: «Asignar con IA» y el botón de siempre (`asistente-boton`). Sin IA disponible, el
    /// botón se esconde solo y la fila no estorba: se ve el texto con la acción de abrir Actividades.
    private var filaAsignar: some View {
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
            .accessibilityElement(children: .combine)
            AsignarConIaBoton(onCreada: { Task { await modelo.recargar() } })
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 10)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).strokeBorder(NxColors.borderSubtle, lineWidth: 0.5))
    }

    // MARK: 0 · El equipo en campo, en un mapa

    /// Arriba de las cifras (aquí no hay «frase del día»: «Hoy en NEXARA» es lo primero). Tocarlo abre el mapa
    /// grande con todos y sus recorridos; «Ver a todos», la pizarra. Los pines en rojo o ámbar salen del equipo por excepción que ya se calculó.
    @ViewBuilder
    private var mapaDelEquipo: some View {
        if mapaEquipo.permitido {
            NxSeccionMaqueta("Tu equipo en el mapa", accion: "Ver a todos", identificador: "inicio-director-mapa",
                             onAccion: onOpenActividades) {
                InicioMapaEquipo(
                    personas: mapaEquipo.personas,
                    atencion: InicioMapaReglas.atencion(modelo.equipoPorExcepcion?.excepciones ?? []),
                    alcance: "todos",
                    miUsuarioId: modelo.miUsuarioId,
                    onPersona: onOpenPersona
                )
            }
        }
    }

    // MARK: 0.5 · Cómo va cada puesto

    private var rankingPuestos: some View {
        InicioRankingPuestos(refreshToken: refreshToken, onAbrir: onOpenDesempeno, onPersona: onOpenPersona)
    }

    // MARK: 1 · «Hoy en NEXARA» (ya no se pinta en el teléfono ni en la tableta; queda por si vuelve): el panel con las cifras del día y «Asignar»

    @ViewBuilder
    private var panelDelDia: some View {
        let lista = modelo.cifrasDelDia
        if !lista.isEmpty {
            PanelHoy(
                cifras: lista,
                hora: NxFormat.time(NxClock.now),
                onAsignada: { Task { await modelo.recargar() } },
                destino: { cifra in destinoDeCifra(cifra.clave) }
            )
        }
    }

    private func destinoDeCifra(_ clave: String) -> (() -> Void)? {
        switch clave {
        case "por-aprobar": return onOpenAprobaciones
        case "atrasadas": return onOpenActividades
        default: return onOpenDesempeno
        }
    }

    // MARK: 2 · Esperan tu aprobación

    @ViewBuilder
    private var seccionEsperas: some View {
        TeTocaDecidirSeccion(
            modelo: decidir,
            sin: Self.enElTablero,
            abre: abreAlDecidir,
            onOpenActivity: { onOpenActivity($0, InicioRules.tabEvidencias) },
            onOpenAprobaciones: onOpenAprobaciones,
            onDecidida: { Task { await modelo.recargar() } }
        )
        let filas = filasDeEspera
        // Con decisiones arriba y nada más que firmar no se pinta «Nada espera».
        if (modelo.hayDatosDeEspera || modelo.errorAprobaciones != nil) && !(hayDecisiones && filas.isEmpty && modelo.errorAprobaciones == nil) {
            let ids = filas.map { $0.id }
            VStack(alignment: .leading, spacing: 8) {
                NxSectionHeader(
                    // Un solo «Te toca decidir»: si ya lo puso la sección de arriba, aquí se dice lo que queda.
                    title: hayDecisiones ? "También te esperan" : "Te toca decidir",
                    subtitle: nil
                ) {
                    if let onOpenAprobaciones {
                        Button(action: onOpenAprobaciones) {
                            Text("Ver todas")
                                .font(NxV2Type.secundarioFuerte)
                                .foregroundStyle(NxColors.brandText)
                                .frame(minHeight: 44)
                                .padding(.horizontal, 4)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        .accessibilityIdentifier("inicio-director-esperas-ver-todas")
                    }
                }
                .padding(.horizontal, 4)
                if filas.isEmpty && modelo.errorAprobaciones == nil {
                    EsperaVacia()
                } else if !filas.isEmpty {
                    NxAgrupada {
                        ForEach(Array(filas.enumerated()), id: \.element.id) { indice, fila in
                            if indice > 0 { NxAgrupadaDivisor() }
                            filaDeLista(fila)
                        }
                    }
                    .animation(reducirMovimiento ? nil : .spring(response: 0.35, dampingFraction: 0.85), value: ids)
                }
                lineasDeError
            }
        }
    }

    @ViewBuilder
    private var lineasDeError: some View {
        if let mensaje = modelo.errorAprobaciones {
            LineaDeError(texto: mensaje, accion: "Reintentar") { Task { await modelo.reintentar() } }
        }
        if let mensaje = modelo.errorDecision {
            // El `message` del servidor tal cual («No puedes aprobar lo que tú mismo solicitaste.»).
            LineaDeError(texto: mensaje, accion: "Cerrar") { modelo.errorDecision = nil }
        }
        if let mensaje = modelo.avisoDecision {
            LineaDeConfirmacion(texto: mensaje) { modelo.avisoDecision = nil }
        }
    }

    @ViewBuilder
    private func filaDeLista(_ fila: InicioDirectorModelo.FilaLista) -> some View {
        switch fila {
        case .espera(let espera):
            FilaEspera(
                espera: espera,
                puedeDeslizar: InicioV2Rules.puedeDeslizar(espera, miUsuarioId: modelo.miUsuarioId),
                onAbrir: { abrir(espera) },
                onAprobar: { modelo.aprobarDeslizando(espera) },
                onRechazar: { hoja = HojaAbierta(espera: espera, rechazando: true) }
            )
        case .aviso(let aviso):
            FilaAviso(aviso: aviso, onDeshacer: { modelo.deshacer(aviso.id) })
        }
    }

    /// Lo del flujo abre su hoja; evidencias y pagos abren su módulo (o, si el rol no lo tiene, la pizarra).
    private func abrir(_ espera: InicioV2Rules.Espera) {
        switch espera.origen {
        case .workflow:
            hoja = HojaAbierta(espera: espera, rechazando: false)
        case .evidencias:
            (onOpenAprobaciones ?? onOpenActividades)()
        case .pagos:
            (onOpenPagos ?? onOpenActividades)()
        }
    }

    // MARK: 3 · Equipo por excepción

    @ViewBuilder
    private var seccionEquipo: some View {
        if let equipo = modelo.equipoPorExcepcion {
            SeccionEquipo(
                equipo: equipo,
                cifras: modelo.cifrasDelDia.filter { $0.clave == "a-tiempo" || $0.clave == "indice" },
                onPersona: onOpenPersona,
                onVerTodos: onOpenActividades,
                onChat: onOpenChat
            )
        }
    }

    // MARK: 4 · Dinero

    @ViewBuilder
    private var seccionDinero: some View {
        if let dinero = modelo.dinero {
            SeccionDinero(resumen: dinero)
        }
    }
}

/// La hoja que se abre sobre una espera del flujo (con o sin el motivo del rechazo ya abierto).
private struct HojaAbierta: Identifiable {
    let espera: InicioV2Rules.Espera
    let rechazando: Bool

    var id: String { espera.clave + (rechazando ? "-rechazo" : "") }
}

// MARK: - Hoy en NEXARA

/// El panel oscuro del día (la maqueta, pantalla 2): cuatro cifras con el color que significa algo (ámbar espera tu
/// decisión, rojo atrasado, azul en proceso, verde ganado) sobre grafito, igual en claro y en oscuro. Tocar una cifra abre
/// su pantalla. «Asignar» (con IA o por voz) vive en el mismo panel. Con letra grande las cifras pasan a una columna.
private struct PanelHoy: View {
    let cifras: [InicioV2Rules.Cifra]
    let hora: String
    let onAsignada: () -> Void
    /// A dónde lleva cada cifra (nil = no se toca).
    let destino: (InicioV2Rules.Cifra) -> (() -> Void)?

    @Environment(\.dynamicTypeSize) private var tamano

    private enum Tinta {
        static let fondo = NxColors.rgb(0x101C22)
        static let texto = Color.white
        static let suave = NxColors.rgb(0xB4C2C9)
        static let ambar = NxColors.rgb(0xF5B342)
        static let rojo = NxColors.rgb(0xFF8A8A)
        static let azul = NxColors.rgb(0x7DB8FF)
        static let verde = NxColors.rgb(0x4FD6A0)
    }

    private func tinta(_ clave: String) -> Color {
        switch clave {
        case "por-aprobar": return Tinta.ambar
        case "atrasadas": return Tinta.rojo
        case "indice": return Tinta.azul
        default: return Tinta.verde
        }
    }

    private func tintaDe(_ comparacion: InicioV2Rules.Comparacion) -> Color {
        switch comparacion.sube {
        case .some(true): return Tinta.verde
        case .some(false): return Tinta.rojo
        case .none: return Tinta.suave
        }
    }

    static func leido(_ cifra: InicioV2Rules.Cifra) -> String {
        var partes = ["\(cifra.etiqueta): \(cifra.valor)", cifra.pie]
        if let comparacion = cifra.comparacion { partes.append(comparacion.leido) }
        return partes.joined(separator: ", ")
    }

    private var columnas: [GridItem] {
        let cuantas = tamano.isAccessibilitySize ? 1 : 2
        return Array(repeating: GridItem(.flexible(), spacing: 16, alignment: .topLeading), count: cuantas)
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            HStack(alignment: .center, spacing: 12) {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Hoy en NEXARA")
                        .font(NxV2Type.seccion)
                        .foregroundStyle(Tinta.texto)
                        .accessibilityAddTraits(.isHeader)
                    HStack(spacing: 6) {
                        Circle().fill(Tinta.verde).frame(width: 8, height: 8).accessibilityHidden(true)
                        Text("En vivo · \(hora)")
                            .font(NxV2Type.nota)
                            .foregroundStyle(Tinta.suave)
                    }
                    .accessibilityElement(children: .combine)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                AsignarConIaBoton(onCreada: onAsignada)
            }
            LazyVGrid(columns: columnas, alignment: .leading, spacing: 18) {
                ForEach(cifras) { cifra in celda(cifra) }
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Tinta.fondo, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous)
                .strokeBorder(NxColors.filoDeElevacion, lineWidth: 1)
                .allowsHitTesting(false)
        )
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-director-resumen")
    }

    @ViewBuilder
    private func celda(_ cifra: InicioV2Rules.Cifra) -> some View {
        if let accion = destino(cifra) {
            Button(action: accion) {
                contenido(cifra, tocable: true)
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(Self.leido(cifra))
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("inicio-director-cifra-\(cifra.clave)")
        } else {
            contenido(cifra, tocable: false)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(Self.leido(cifra))
                .accessibilityIdentifier("inicio-director-cifra-\(cifra.clave)")
        }
    }

    private func contenido(_ cifra: InicioV2Rules.Cifra, tocable: Bool) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) {
                Circle().fill(tinta(cifra.clave)).frame(width: 8, height: 8).accessibilityHidden(true)
                Text(cifra.etiqueta)
                    .font(NxV2Type.nota)
                    .foregroundStyle(Tinta.suave)
                    .lineLimit(2)
                if tocable {
                    Image(systemName: "chevron.right")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(Tinta.suave)
                        .accessibilityHidden(true)
                }
            }
            Text(cifra.valor)
                .font(.system(.title, weight: .bold))
                .monospacedDigit()
                .foregroundStyle(tinta(cifra.clave))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(cifra.pie)
                .font(NxV2Type.nota)
                .foregroundStyle(Tinta.suave)
                .lineLimit(2)
            if let comparacion = cifra.comparacion {
                Text(comparacion.texto)
                    .font(NxV2Type.notaFuerte)
                    .foregroundStyle(tintaDe(comparacion))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .topLeading)
        .contentShape(Rectangle())
    }
}

// MARK: - Esperan tu aprobación

/// Una espera: glifo con la tinta de su módulo, título, quién lo pide, el importe a la derecha y cuánto lleva
/// esperando. Tocar abre la hoja (o el módulo); con importe conocido bajo $5,000 también se aprueba deslizando
/// a la derecha. VoiceOver trae «Aprobar» y «Rechazar» como acciones de la fila en lugar del gesto.
private struct FilaEspera: View {
    let espera: InicioV2Rules.Espera
    let puedeDeslizar: Bool
    let onAbrir: () -> Void
    let onAprobar: () -> Void
    let onRechazar: () -> Void

    @Environment(\.dynamicTypeSize) private var tamano
    @ScaledMetric(relativeTo: .body) private var lado: CGFloat = 40

    var body: some View {
        if puedeDeslizar {
            NxSwipeFila(
                leading: [
                    NxAccionDeslizar(
                        id: "aprobar",
                        titulo: "Aprobar",
                        systemImage: "checkmark",
                        fondo: NxColors.brandDeep,
                        accion: onAprobar
                    ),
                ]
            ) {
                fila
            }
        } else {
            fila
        }
    }

    /// Capataz 13-12: aprobar lo rutinario era un gesto escondido («Desliza para aprobar»). Ahora la palomita va a la
    /// vista en la fila (con el mismo «Deshacer» de 5 s) y el deslizar queda como atajo.
    private var fila: some View {
        HStack(spacing: 0) {
            botonFila
            if puedeDeslizar && !tamano.isAccessibilitySize {
                Button(action: onAprobar) {
                    Image(systemName: "checkmark")
                        .font(.system(size: 16, weight: .bold))
                        .foregroundStyle(Color.white)
                        .frame(width: 36, height: 36)
                        .background(NxColors.brandDeep, in: Circle())
                        .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                        .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
                .padding(.trailing, NxSpacing.screenH - 6)
                .accessibilityLabel("Aprobar \(espera.titulo)")
                .accessibilityIdentifier("inicio-director-aprobar-\(identificador)")
            }
        }
    }

    private var botonFila: some View {
        Button(action: onAbrir) {
            contenido
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(etiquetaDeVoz)
        .accessibilityHint(espera.origen == .workflow ? "Abre el detalle para decidir" : "Abre el módulo")
        .accessibilityAddTraits(.isButton)
        .accessibilityActions {
            if puedeDeslizar { Button("Aprobar", action: onAprobar) }
            if espera.origen == .workflow { Button("Rechazar", action: onRechazar) }
        }
        .accessibilityIdentifier("inicio-director-espera-\(identificador)")
    }

    /// El id de la aprobación (o la clave de evidencias y pagos): `inicio-director-espera-8802`.
    private var identificador: String {
        if let id = espera.aprobacionId { return String(id) }
        return espera.clave
    }

    private var contenido: some View {
        Group {
            if tamano.isAccessibilitySize {
                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .top, spacing: 12) {
                        glifo
                        textos
                    }
                    derecha(alineada: .leading)
                        .padding(.leading, lado + 12)
                }
            } else {
                HStack(alignment: .center, spacing: 12) {
                    glifo
                    textos
                    derecha(alineada: .trailing)
                    if !puedeDeslizar {
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                }
            }
        }
        .padding(.leading, NxSpacing.screenH)
        .padding(.trailing, puedeDeslizar && !tamano.isAccessibilitySize ? 8 : NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
        .contentShape(Rectangle())
    }

    private var glifo: some View {
        let estilo = Self.estilo(de: espera)
        return ZStack {
            RoundedRectangle(cornerRadius: lado * 0.28, style: .continuous).fill(estilo.tinta)
            Image(systemName: estilo.simbolo)
                .font(.system(size: lado * 0.45, weight: .semibold))
                .foregroundStyle(Color.white)
        }
        .frame(width: lado, height: lado)
        .accessibilityHidden(true)
    }

    private var textos: some View {
        VStack(alignment: .leading, spacing: 2) {
            // Hasta dos renglones (capataz 13-12): en uno se cortaba justo el proveedor de la orden de compra.
            Text(espera.titulo)
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.leading)
                .lineLimit(tamano.isAccessibilitySize ? nil : 2)
                .truncationMode(.tail)
            Text(espera.solicita ?? espera.detalle)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.leading)
                .lineLimit(tamano.isAccessibilitySize ? nil : 1)
                .truncationMode(.tail)
            // Delegación: a quién cubres, discreto (tono informativo, nunca de alarma).
            if let cubresA = espera.cubresA {
                Text(cubresA)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .multilineTextAlignment(.leading)
                    .lineLimit(tamano.isAccessibilitySize ? nil : 2)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("inicio-director-espera-cubres-\(identificador)")
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func derecha(alineada: HorizontalAlignment) -> some View {
        VStack(alignment: alineada, spacing: 2) {
            if let importe = espera.importeTexto {
                Text(importe)
                    .font(NxV2Type.cuerpoFuerte)
                    .monospacedDigit()
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
            } else if espera.origen == .workflow {
                // Sin importe en el flujo: no se desliza y se abre para decidir; la fila lo dice en vez de callar.
                Text("Ver detalle")
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.brandText)
                    .lineLimit(1)
            }
            if let tiempo = espera.espera {
                Text(tiempo)
                    .font(NxV2Type.nota)
                    .foregroundStyle(espera.atrasada ? NxColors.warningText : NxColors.muted)
                    .lineLimit(1)
            }
        }
    }

    /// «OC-1187 · Distribuidora…, Andrea Salgado Núñez, $48,720.50, hace 3 días, atrasada».
    private var etiquetaDeVoz: String {
        var partes: [String] = [espera.titulo]
        partes.append(espera.solicita ?? espera.detalle)
        if let cubresA = espera.cubresA { partes.append(cubresA) }
        partes.append(espera.importeTexto ?? (espera.origen == .workflow ? "sin importe" : ""))
        if let tiempo = espera.espera { partes.append(tiempo) }
        if espera.atrasada { partes.append("atrasada") }
        return partes.filter { !$0.isEmpty }.joined(separator: ", ")
    }

    /// La tinta de su módulo y un glifo propio por clase: un gasto no se ve como una orden de compra.
    private static func estilo(de espera: InicioV2Rules.Espera) -> (tinta: Color, simbolo: String) {
        switch espera.origen {
        case .evidencias:
            return (ModulosRules.tintaDe(CoreExtraModule.proyectos.rawValue).relleno, "photo.on.rectangle")
        case .pagos:
            return (ModulosRules.tintaDe(CoreExtraModule.pagosEmpleados.rawValue).relleno, "dollarsign.circle")
        case .workflow:
            switch InicioV2Rules.claseDe(espera.tipo) {
            case .gasto:
                return (ModulosRules.tintaDe(CoreExtraModule.gastos.rawValue).relleno, "creditcard")
            case .viatico:
                return (ModulosRules.tintaDe(CoreExtraModule.viaticos.rawValue).relleno, "banknote")
            case .compra:
                return (ModulosRules.tintaDe(CoreExtraModule.almacen.rawValue).relleno, "archivebox")
            case .cotizacion:
                return (ModulosRules.tintaDe(CoreExtraModule.cotizaciones.rawValue).relleno, "doc.text")
            case .general:
                return (ModulosRules.tintaDe(CoreExtraModule.aprobaciones.rawValue).relleno, "checkmark.seal")
            }
        }
    }
}

/// Lo recién aprobado deslizando: ocupa el lugar de la fila 5 s con «Deshacer». Nada ha salido todavía al servidor;
/// al terminar la cuenta, sale la decisión. Con la petición en camino ya no se puede deshacer.
private struct FilaAviso: View {
    let aviso: InicioDirectorModelo.Aviso
    let onDeshacer: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .center, spacing: 12) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.system(size: 24))
                    .foregroundStyle(NxColors.successText)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(AprobacionesRules.tituloDeAviso(enviando: aviso.enviando, enNombreDe: aviso.enNombreDe))
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                    Text(aviso.resumen)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .lineLimit(2)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .combine)
                if aviso.enviando {
                    ProgressView()
                        .padding(.horizontal, 12)
                } else {
                    botonDeshacer
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 64, alignment: .leading)
            if !aviso.enviando {
                barra
            }
        }
        .background(NxColors.successSoft)
        .accessibilityIdentifier("inicio-director-aviso-\(aviso.id)")
        .onAppear {
            let titulo = AprobacionesRules.tituloDeAviso(enviando: false, enNombreDe: aviso.enNombreDe)
            UIAccessibility.post(
                notification: .announcement,
                argument: "\(titulo). Puedes deshacerlo durante \(Int(InicioV2Rules.plazoDeshacer)) segundos."
            )
        }
    }

    private var botonDeshacer: some View {
        TimelineView(.periodic(from: aviso.inicio, by: 0.25)) { contexto in
            let restante = InicioV2Rules.segundosRestantes(inicio: aviso.inicio, ahora: contexto.date)
            Button(action: onDeshacer) {
                HStack(spacing: 8) {
                    Text("Deshacer")
                        .font(NxV2Type.secundarioFuerte)
                    Text("\(InicioV2Rules.segundosVisibles(restante))")
                        .font(NxV2Type.notaFuerte)
                        .monospacedDigit()
                        .frame(minWidth: 24, minHeight: 24)
                        .background(Circle().fill(NxColors.brandText.opacity(0.12)))
                }
                .foregroundStyle(NxColors.brandText)
                .padding(.horizontal, 10)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Deshacer la aprobación de \(aviso.titulo)")
            .accessibilityAddTraits(.isButton)
            .accessibilityIdentifier("inicio-director-deshacer")
        }
    }

    private var barra: some View {
        TimelineView(.periodic(from: aviso.inicio, by: 0.1)) { contexto in
            let restante = InicioV2Rules.segundosRestantes(inicio: aviso.inicio, ahora: contexto.date)
            GeometryReader { geo in
                NxColors.brand
                    .frame(width: geo.size.width * CGFloat(restante / InicioV2Rules.plazoDeshacer))
            }
            .frame(height: 3)
        }
        .accessibilityHidden(true)
    }
}

/// Nada espera tu aprobación: ícono propio (un sello, no la bandeja de siempre) y una frase.
private struct EsperaVacia: View {
    var body: some View {
        VStack(spacing: 8) {
            ZStack {
                Circle().fill(NxColors.brandSoft)
                Image(systemName: "checkmark.seal")
                    .font(.system(size: 24, weight: .regular))
                    .foregroundStyle(NxColors.brandText)
            }
            .frame(width: 56, height: 56)
            .accessibilityHidden(true)
            Text("Estás al día")
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
            Text("Cuando alguien pida tu aprobación, aparece aquí.")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 28)
        .padding(.horizontal, 24)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("inicio-director-espera-vacia")
    }
}

/// Un aviso con su acción («Reintentar», «Cerrar»): lo que falló se dice, no se calla.
private struct LineaDeError: View {
    let texto: String
    let accion: String
    let onAccion: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            Text(texto)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button(action: onAccion) {
                Text(accion)
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: 44)
                    .padding(.horizontal, 4)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 4)
        .accessibilityElement(children: .contain)
    }
}

/// Lo que pasó con lo último que se decidió desde la hoja, en verde y con «Cerrar»: «Aprobada en nombre de Luis:
/// el flujo queda cerrado.». Es el aviso que dice «en nombre de» cuando decidió un delegado.
private struct LineaDeConfirmacion: View {
    let texto: String
    let onCerrar: () -> Void

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            Image(systemName: "checkmark.circle.fill")
                .foregroundStyle(NxColors.successText)
                .accessibilityHidden(true)
            Text(texto)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.successText)
                .fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity, alignment: .leading)
            Button(action: onCerrar) {
                Text("Cerrar")
                    .font(NxV2Type.secundarioFuerte)
                    .foregroundStyle(NxColors.brandText)
                    .frame(minHeight: 44)
                    .padding(.horizontal, 4)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 4)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-director-confirmacion")
    }
}

// MARK: - Equipo por excepción

/// «2 necesitan atención» con su cara, su motivo y sus botones; los que van bien, juntos y chicos; «Ver a todos».
private struct SeccionEquipo: View {
    let equipo: InicioV2Rules.EquipoExcepcion
    /// «Actividades a tiempo» e «Índice del equipo» como filas arriba del grupo (antes, en «Hoy en NEXARA»).
    var cifras: [InicioV2Rules.Cifra] = []
    let onPersona: (Int) -> Void
    let onVerTodos: () -> Void
    let onChat: ((Int) -> Void)?

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 8) {
                NxSectionHeader(title: "Hoy en el equipo", subtitle: InicioV2Rules.encabezadoEquipo(equipo))
                Button(action: onVerTodos) {
                    Text("Ver a todos")
                        .font(NxV2Type.secundarioFuerte)
                        .foregroundStyle(NxColors.brandText)
                        .frame(minHeight: 44)
                        .padding(.horizontal, 4)
                        .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
                .accessibilityIdentifier("inicio-director-equipo-ver-todos")
            }
            .padding(.horizontal, 4)
            // Vidrio de la Fase 0 del Inicio premium (20-12). «Esperan tu aprobación» sigue lisa: sus filas se deslizan y
            // la acción de debajo no debe verse a través del vidrio.
            NxAgrupada(vidrio: true) {
                // Una fila por quien va atrasado o sin nada (máximo 4; el resto, en «Ver a todos»). Quien no ha checado
                // va junto en una fila de caras (Adam 21-12: 17 filas «Sin entrada» con su botón «Chat» era ruido).
                let filas = InicioV2Rules.filasIndividuales(equipo)
                let visibles = Array(filas.prefix(4))
                let sinEntrada = InicioV2Rules.sinEntrada(equipo)
                ForEach(Array(cifras.enumerated()), id: \.element.id) { indice, cifra in
                    if indice > 0 { NxAgrupadaDivisor() }
                    NxFilaMaqueta(
                        .dibujo(cifra.clave == "indice" ? "desempeno" : "actividades"),
                        titulo: cifra.etiqueta,
                        subtitulo: cifra.pie
                    ) {
                        NxValorFila(valor: cifra.valor, color: cifra.clave == "a-tiempo" ? NxColors.successText : NxColors.fg)
                    }
                    .accessibilityElement(children: .combine)
                }
                if !cifras.isEmpty && (!visibles.isEmpty || !equipo.vanBien.isEmpty || !sinEntrada.isEmpty) { NxAgrupadaDivisor() }
                ForEach(Array(visibles.enumerated()), id: \.element.id) { indice, excepcion in
                    if indice > 0 { NxAgrupadaDivisor() }
                    FilaExcepcion(
                        excepcion: excepcion,
                        onPersona: { onPersona(excepcion.persona.id) },
                        onChat: accionDeChat(excepcion.persona.id)
                    )
                }
                if filas.count > visibles.count {
                    NxAgrupadaDivisor()
                    FilaCaras(
                        personas: Array(filas.dropFirst(visibles.count).map(\.persona)),
                        texto: "\(filas.count - visibles.count) más necesitan atención",
                        identificador: "inicio-director-equipo-mas",
                        onTocar: onVerTodos
                    )
                }
                if !sinEntrada.isEmpty {
                    if !visibles.isEmpty { NxAgrupadaDivisor() }
                    FilaCaras(
                        personas: sinEntrada,
                        texto: InicioV2Rules.textoSinEntrada(sinEntrada.count),
                        identificador: "inicio-director-equipo-sin-entrada",
                        onTocar: onVerTodos
                    )
                }
                if !equipo.vanBien.isEmpty {
                    if !visibles.isEmpty || !sinEntrada.isEmpty { NxAgrupadaDivisor() }
                    FilaVanBien(personas: equipo.vanBien, onTocar: onVerTodos)
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-director-equipo")
    }

    /// «Chat» solo si quien conecta la pantalla sabe abrir un mensaje directo.
    private func accionDeChat(_ id: Int) -> (() -> Void)? {
        guard let onChat else { return nil }
        return { onChat(id) }
    }
}

private struct FilaExcepcion: View {
    let excepcion: InicioV2Rules.Excepcion
    let onPersona: () -> Void
    let onChat: (() -> Void)?

    @Environment(\.dynamicTypeSize) private var tamano
    @ScaledMetric(relativeTo: .body) private var lado: CGFloat = 40

    private var colorDelPunto: Color {
        switch excepcion.motivo {
        case .atrasada: return NxColors.danger
        case .sinActividad: return NxColors.warning
        case .sinEntrada: return NxColors.muted
        }
    }

    private var colorDelTexto: Color {
        switch excepcion.motivo {
        case .atrasada: return NxColors.dangerText
        case .sinActividad: return NxColors.warningText
        case .sinEntrada: return NxColors.muted
        }
    }

    private var nombre: String { InicioV2Rules.nombreCorto(excepcion.persona.nombre) }
    private var motivo: String { InicioV2Rules.detalleExcepcion(excepcion.motivo, excepcion.detalle) }

    var body: some View {
        HStack(alignment: .center, spacing: 8) {
            Button(action: onPersona) {
                HStack(alignment: .center, spacing: 12) {
                    NxAvatar(
                        nombre: excepcion.persona.nombre,
                        url: excepcion.persona.avatarUrl,
                        size: lado,
                        estilo: .persona,
                        punto: colorDelPunto
                    )
                    VStack(alignment: .leading, spacing: 2) {
                        Text(nombre)
                            .font(NxV2Type.cuerpo)
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                        Text(motivo)
                            .font(NxV2Type.secundario)
                            .foregroundStyle(colorDelTexto)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .frame(minHeight: 44)
                .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(nombre), \(motivo)")
            .accessibilityHint("Abre su ficha")
            .accessibilityAddTraits(.isButton)
            // El chat es un ícono redondo a la derecha (antes, una cápsula «Chat» de 44 pt bajo cada persona).
            if let onChat {
                Button {
                    NxHaptics.tick()
                    onChat()
                } label: {
                    Image(systemName: "bubble.left.fill")
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                        .frame(width: 38, height: 38)
                        .background(NxColors.brandText.opacity(0.12), in: Circle())
                        .frame(width: 44, height: 44)
                        .contentShape(Circle())
                }
                .buttonStyle(.plain)
                .accessibilityLabel("Escribirle a \(nombre)")
            } else {
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-director-excepcion-\(excepcion.persona.id)")
    }
}

/// Varias personas en una fila: caras de 28 encimadas y una línea («5 sin entrada»). Tocar abre la pizarra.
private struct FilaCaras: View {
    let personas: [TeamBoardUser]
    let texto: String
    let identificador: String
    let onTocar: () -> Void

    private var visibles: [TeamBoardUser] { Array(personas.prefix(6)) }

    var body: some View {
        Button(action: onTocar) {
            HStack(alignment: .center, spacing: 12) {
                HStack(spacing: -6) {
                    ForEach(visibles) { persona in
                        NxAvatar(nombre: persona.nombre, url: persona.avatarUrl, size: 28, estilo: .persona, borde: NxColors.card)
                    }
                    if personas.count > visibles.count {
                        Text("+\(personas.count - visibles.count)")
                            .font(NxV2Type.notaFuerte)
                            .foregroundStyle(NxColors.fg2)
                            .frame(width: 28, height: 28)
                            .background(NxColors.sunken, in: Circle())
                            .overlay(Circle().strokeBorder(NxColors.card, lineWidth: 2))
                    }
                }
                .accessibilityHidden(true)
                Text(texto)
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(texto)
        .accessibilityHint("Abre el equipo del día")
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier(identificador)
    }
}

/// «Los 6 que van bien»: caras de 28 encimadas y una línea; no piden nada. Tocar abre la pizarra.
private struct FilaVanBien: View {
    let personas: [TeamBoardUser]
    let onTocar: () -> Void

    private var visibles: [TeamBoardUser] { Array(personas.prefix(6)) }

    var body: some View {
        Button(action: onTocar) {
            HStack(alignment: .center, spacing: 12) {
                HStack(spacing: -6) {
                    ForEach(visibles) { persona in
                        NxAvatar(nombre: persona.nombre, url: persona.avatarUrl, size: 28, estilo: .persona, borde: NxColors.card)
                    }
                    if personas.count > visibles.count {
                        Text("+\(personas.count - visibles.count)")
                            .font(NxV2Type.notaFuerte)
                            .foregroundStyle(NxColors.fg2)
                            .frame(width: 28, height: 28)
                            .background(NxColors.sunken, in: Circle())
                            .overlay(Circle().strokeBorder(NxColors.card, lineWidth: 2))
                    }
                }
                .accessibilityHidden(true)
                Text(InicioV2Rules.textoVanBien(personas.count))
                    .font(NxV2Type.secundario)
                    .foregroundStyle(NxColors.fg2)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(InicioV2Rules.textoVanBien(personas.count))
        .accessibilityHint("Abre el equipo del día")
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("inicio-director-equipo-van-bien")
    }
}

// MARK: - Dinero

/// Caja, por cobrar y por pagar como las cuenta el servidor (`GET accounting/dinero`): la única fuente. Tres FILAS
/// en una agrupada (etiqueta y de qué se compone a la izquierda, la cifra completa y tabular a la derecha, separador
/// fino), como en Android: las cifras completas («$1,284,310.55», dos decimales siempre, sin «M» ni «k») no caben en
/// tres columnas a 22 pt. La moneda se dice UNA vez, en el encabezado («Dinero · MXN»), nunca en cada cifra. Sin
/// permiso, sin red o sin dato, esta sección no existe. Si el flujo a 13 semanas se pone en rojo, el servidor lo dice
/// y aquí se lee en ámbar bajo las filas.
private struct SeccionDinero: View {
    let resumen: DineroInicioRules.Resumen

    @Environment(\.dynamicTypeSize) private var tamano

    private struct Dato: Identifiable {
        let id: String
        let etiqueta: String
        let valor: String
        let pie: String
        let negativa: Bool
    }

    private var datos: [Dato] {
        [
            Dato(
                id: "caja",
                etiqueta: "Caja",
                valor: DineroInicioRules.monto(resumen.cajaCentavos),
                pie: DineroInicioRules.textoCuentas(resumen.cuentas),
                negativa: resumen.cajaCentavos < 0
            ),
            Dato(
                id: "por-cobrar",
                etiqueta: "Por cobrar",
                valor: DineroInicioRules.monto(resumen.porCobrarCentavos),
                pie: "facturas abiertas",
                negativa: false
            ),
            Dato(
                id: "por-pagar",
                etiqueta: "Por pagar",
                valor: DineroInicioRules.monto(resumen.porPagarCentavos),
                pie: DineroInicioRules.textoPorPagar(resumen.componentesPorPagar),
                negativa: false
            ),
        ]
    }

    private var alerta: String? { DineroInicioRules.alertaLegible(resumen.alerta) }

    private var descripcion: String {
        var texto = "Dinero en pesos mexicanos: " + datos.map { "\($0.etiqueta) \($0.valor), \($0.pie)" }.joined(separator: ", ")
        if let alerta { texto += ". \(alerta)" }
        return texto
    }

    var body: some View {
        NxAgrupada(titulo: "Dinero · MXN") {
            ForEach(Array(datos.enumerated()), id: \.element.id) { indice, dato in
                if indice > 0 { NxAgrupadaDivisor() }
                fila(dato)
            }
            if let alerta {
                NxAgrupadaDivisor()
                filaDeAlerta(alerta)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(descripcion)
        .accessibilityIdentifier("inicio-director-dinero")
    }

    /// Una fila: texto a la izquierda y cifra a la derecha; con letra de accesibilidad, una debajo de la otra.
    @ViewBuilder
    private func fila(_ dato: Dato) -> some View {
        if tamano.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 4) {
                textos(dato)
                cifra(dato)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
        } else {
            HStack(alignment: .center, spacing: 12) {
                textos(dato)
                cifra(dato)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private func textos(_ dato: Dato) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(dato.etiqueta)
                .font(NxV2Type.cuerpo)
                .foregroundStyle(NxColors.fg)
            Text(dato.pie)
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
                .lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    /// La cifra completa manda en el ancho: primero se le da lo que pide y el texto de la izquierda toma el resto.
    private func cifra(_ dato: Dato) -> some View {
        Text(dato.valor)
            .font(NxV2Type.cifra)
            .monospacedDigit()
            .foregroundStyle(dato.negativa ? NxColors.dangerText : NxColors.fg)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .layoutPriority(1)
    }

    private func filaDeAlerta(_ texto: String) -> some View {
        HStack(alignment: .top, spacing: 8) {
            Image(systemName: "exclamationmark.triangle")
                .foregroundStyle(NxColors.warningText)
                .accessibilityHidden(true)
            Text(texto)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.warningText)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 12)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Estados

/// Esqueleto con la forma real: la frase, las cifras y las filas de la lista agrupada.
private struct EsqueletoDirector: View {
    var body: some View {
        VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
            NxSkeletonBlock(height: 26, cornerRadius: NxRadius.s)
                .frame(maxWidth: 280, alignment: .leading)
            HStack(spacing: 0) {
                celda
                Rectangle().fill(NxColors.borderSubtle).frame(width: 1)
                celda
            }
            .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
            VStack(alignment: .leading, spacing: 8) {
                NxSkeletonBlock(height: 18, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 190, alignment: .leading)
                    .padding(.horizontal, 4)
                lista(filas: 4)
            }
            VStack(alignment: .leading, spacing: 8) {
                NxSkeletonBlock(height: 18, cornerRadius: NxRadius.s)
                    .frame(maxWidth: 120, alignment: .leading)
                    .padding(.horizontal, 4)
                lista(filas: 2)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Cargando tu tablero")
    }

    private var celda: some View {
        VStack(alignment: .leading, spacing: 8) {
            NxSkeletonBlock(height: 12, cornerRadius: NxRadius.s).frame(maxWidth: 90)
            NxSkeletonBlock(height: 26, cornerRadius: NxRadius.s).frame(maxWidth: 60)
            NxSkeletonBlock(height: 12, cornerRadius: NxRadius.s).frame(maxWidth: 110)
        }
        .padding(16)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func lista(filas: Int) -> some View {
        VStack(spacing: 0) {
            ForEach(0..<filas, id: \.self) { indice in
                if indice > 0 { NxAgrupadaDivisor() }
                HStack(alignment: .center, spacing: 12) {
                    NxSkeletonBlock(height: 40, cornerRadius: 11).frame(width: 40)
                    VStack(alignment: .leading, spacing: 8) {
                        NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s).frame(maxWidth: 180)
                        NxSkeletonBlock(height: 12, cornerRadius: NxRadius.s).frame(maxWidth: 120)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    VStack(alignment: .trailing, spacing: 8) {
                        NxSkeletonBlock(height: 14, cornerRadius: NxRadius.s).frame(width: 64)
                        NxSkeletonBlock(height: 12, cornerRadius: NxRadius.s).frame(width: 48)
                    }
                }
                .padding(.horizontal, NxSpacing.screenH)
                .padding(.vertical, 12)
            }
        }
        .frame(maxWidth: .infinity)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
        .clipShape(RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
    }
}

/// Nada llegó: la causa y «Reintentar». Con la señal caída lo dice (y no se confunde con un fallo del servidor).
private struct ErrorDirector: View {
    let mensaje: String
    let sinConexion: Bool
    let onReintentar: () -> Void

    var body: some View {
        VStack(spacing: 10) {
            ZStack {
                Circle().fill(NxColors.warningSoft)
                Image(systemName: sinConexion ? "wifi.slash" : "exclamationmark.triangle")
                    .font(.system(size: 22, weight: .regular))
                    .foregroundStyle(NxColors.warningText)
            }
            .frame(width: 56, height: 56)
            .accessibilityHidden(true)
            Text(sinConexion ? "Sin conexión" : "No se pudo cargar tu tablero")
                .font(NxV2Type.seccion)
                .foregroundStyle(NxColors.fg)
                .multilineTextAlignment(.center)
            Text(mensaje)
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
            NxSecondaryButton("Reintentar", systemImage: "arrow.clockwise", action: onReintentar)
                .padding(.top, 4)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 32)
        .padding(.horizontal, 24)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous))
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("inicio-director-error")
    }
}
