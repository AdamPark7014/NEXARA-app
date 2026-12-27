import SwiftUI
import MapKit

// MARK: - Ruta del día (Actividades «Obra», 21-12-2026)
//
// El mapa a pantalla completa con las actividades abiertas que SÍ tienen lugar: una parada numerada por actividad (el número
// es su lugar en la cola, el mismo de la lista), la línea entre ellas en el orden de la cola y un carrusel de tarjetas
// abajo. La lista `GET me/activities` no trae dónde es cada actividad: solo el detalle `GET activities/:id` trae
// `destino {direccion, lat, lng}`. Por eso, y SOLO al abrir la Ruta, se pide el detalle de las primeras
// `ActividadesPremiumReglas.maximoParadas` (8) actividades abiertas, con caché y reintento acotado, igual que Inicio
// (`InicioStore.cargarDestinoDeAhora`). Lo que no tenga coordenadas no se pone en el mapa ni se inventa: se lista aparte
// como «Sin ubicación». Si ninguna tiene, un estado vacío lo dice.
//
// El lugar es el DESTINO de la actividad, nunca la captura del usuario (`ActivityGeofenceState.origen` es dónde se tomó la
// foto de entrada y no se usa aquí).

// MARK: - Dónde es cada actividad (caché del detalle)

/// Lo que sabe la app de dónde es cada actividad: el `destino` del detalle, pedido de a una vez y de a pocas. Misma regla que
/// Inicio: una actividad que ya se resolvió con coordenadas no se vuelve a pedir; sin coordenadas espera 10 minutos; un
/// error se reintenta hasta tres veces y luego se rinde (sin mapa, como antes). Nunca enseña un error: el mapa es un extra.
@MainActor
final class ActividadesDestinosModelo: ObservableObject {
    @Published private(set) var destinos: [Int: InicioMapaReglas.Destino] = [:]
    /// Las actividades cuya consulta ya terminó: con lugar, sin lugar o rendidas tras tres errores.
    @Published private(set) var consultadas: Set<Int> = []
    @Published private(set) var consultando = false
    /// Alguna consulta falló y todavía se puede reintentar.
    @Published private(set) var huboFallo = false

    private var resueltas = Set<Int>()
    private var sinLugarAl: [Int: Date] = [:]
    private var enVuelo = Set<Int>()
    private var fallos: [Int: Int] = [:]

    static let esperaSinLugar: TimeInterval = 10 * 60
    static let maximoFallos = 3

    private enum Respuesta {
        case lugar(InicioMapaReglas.Destino)
        case sinLugar
        case fallo
        case cancelada
    }

    private func debePedir(_ id: Int, ahora: Date) -> Bool {
        if resueltas.contains(id) || enVuelo.contains(id) { return false }
        if let revisado = sinLugarAl[id], ahora.timeIntervalSince(revisado) < Self.esperaSinLugar { return false }
        return true
    }

    /// Pide el detalle de las que falten (todas a la vez; son pocas) y deja el resultado en `destinos`.
    func cargar(ids: [Int]) async {
        let ahora = Date()
        let pendientes = ids.filter { debePedir($0, ahora: ahora) }
        if pendientes.isEmpty { return }
        enVuelo.formUnion(pendientes)
        consultando = true
        var respuestas: [(Int, Respuesta)] = []
        await withTaskGroup(of: (Int, Respuesta).self) { grupo in
            for id in pendientes {
                grupo.addTask { (id, await Self.pedir(id)) }
            }
            for await par in grupo {
                respuestas.append(par)
            }
        }
        for (id, respuesta) in respuestas {
            aplicar(respuesta, a: id)
        }
        enVuelo.subtract(pendientes)
        // Quedan por reintentar las que fallaron y todavía no se rinden (tres fallos). Una que luego sí respondió ya no cuenta.
        huboFallo = fallos.keys.contains { !resueltas.contains($0) }
        consultando = false
    }

    /// «Reintentar»: olvida los errores y vuelve a pedir lo que no se resolvió.
    func reintentar(ids: [Int]) async {
        fallos = [:]
        huboFallo = false
        await cargar(ids: ids)
    }

    private static func pedir(_ id: Int) async -> Respuesta {
        do {
            let detalle = try await CoreRepository.shared.activityDetail(activityId: id)
            if let destino = InicioMapaReglas.destino(desde: detalle) { return .lugar(destino) }
            return .sinLugar
        } catch {
            return Task.isCancelled ? .cancelada : .fallo
        }
    }

    private func aplicar(_ respuesta: Respuesta, a id: Int) {
        switch respuesta {
        case .lugar(let destino):
            resueltas.insert(id)
            sinLugarAl[id] = nil
            fallos[id] = nil
            destinos[id] = destino
            consultadas.insert(id)
        case .sinLugar:
            sinLugarAl[id] = Date()
            fallos[id] = nil
            if destinos[id] != nil { destinos[id] = nil }
            consultadas.insert(id)
        case .fallo:
            let intentos = (fallos[id] ?? 0) + 1
            fallos[id] = intentos
            if intentos >= Self.maximoFallos {
                resueltas.insert(id)
                consultadas.insert(id)
            }
        case .cancelada:
            break
        }
    }
}

// MARK: - La pantalla

struct ActividadesRutaDelDiaView: View {
    @StateObject private var modelo = ActividadesDestinosModelo()
    @ObservedObject private var session = SessionStore.shared
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reducirMovimiento

    @State private var data: MyActivitiesResponse?
    @State private var cargando = true
    @State private var error: String?
    @State private var consultaTerminada = false
    @State private var seleccionada: Int?
    @State private var posicionTarjeta: Int?
    @State private var camara: MapCameraPosition = .automatic
    @State private var propia: InicioMapaReglas.Punto?
    @State private var mostrarSinUbicacion = false
    @State private var ruta: ActividadesRuta?
    @State private var iniciandoId: Int?
    @State private var iniciarError: String?
    @State private var iniciarErrorId: Int?

    private var myId: Int? { session.currentUser.flatMap { Int($0.id) } }
    private var cola: [MyActivityItem] { data?.open ?? [] }
    private var paradas: [ActividadesPremiumReglas.Parada] {
        ActividadesPremiumReglas.paradas(cola: cola, destinos: modelo.destinos)
    }
    /// Terminada la consulta, todo lo que no quedó con lugar se lista aparte (no tiene lugar o no se pudo preguntar): nada
    /// desaparece sin aviso.
    private var sinUbicacion: [MyActivityItem] {
        ActividadesPremiumReglas.sinUbicacion(
            cola: cola,
            destinos: modelo.destinos,
            consultadas: modelo.consultadas,
            consultaTerminada: consultaTerminada && !modelo.consultando
        )
    }

    private func reintentar() {
        Task { await modelo.reintentar(ids: ActividadesPremiumReglas.idsParaDestino(cola)) }
    }

    var body: some View {
        Group {
            if cargando && data == nil {
                ScrollView { NxLoadingState(text: "Cargando tu ruta…") }
            } else if data == nil {
                VStack(spacing: 0) {
                    NxErrorBlock(message: error) { Task { await cargar() } }
                        .padding(NxSpacing.screenH)
                    Spacer(minLength: 0)
                }
            } else if cola.isEmpty {
                NxEmptyState(
                    title: "Todo al día",
                    subtitle: "Cuando te asignen algo aparecerá aquí.",
                    systemImage: "checklist"
                )
                .padding(NxSpacing.screenH)
            } else if paradas.isEmpty {
                sinMapa
            } else {
                mapaConTarjetas
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(NxFondoProfundo().ignoresSafeArea())
        .task { await cargar() }
        .task { propia = InicioMapaReglas.posicionPropia(DeviceLocation.shared.ultimaConocida()) }
        .sheet(isPresented: $mostrarSinUbicacion) { hojaSinUbicacion }
        .navigationDestination(item: $ruta) { destino in
            destino.destino(myId: myId)
        }
        .onChange(of: posicionTarjeta) { _, nuevo in
            // El carrusel se deslizó con el dedo: el mapa sigue a la tarjeta que quedó.
            if let nuevo, nuevo != seleccionada { elegir(nuevo, desdeCarrusel: true) }
        }
    }

    // MARK: Sin mapa: consultando, sin lugares o con error

    @ViewBuilder
    private var sinMapa: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.listGap) {
                if !consultaTerminada || modelo.consultando {
                    NxLoadingState(text: "Buscando dónde es cada actividad…")
                } else {
                    if modelo.huboFallo {
                        NxErrorBlock(message: "No se pudo consultar el lugar de algunas actividades.") { reintentar() }
                    } else {
                        NxEmptyState(
                            title: ActividadesPremiumReglas.vacioDeRuta.titulo,
                            subtitle: ActividadesPremiumReglas.vacioDeRuta.detalle,
                            systemImage: "map"
                        )
                    }
                    if !sinUbicacion.isEmpty {
                        NxDenseSectionHeader(title: ActividadesPremiumReglas.textoSinUbicacion(sinUbicacion.count))
                        filasSinUbicacion
                    }
                }
            }
            .padding(NxSpacing.screenH)
        }
    }

    // MARK: El mapa y el carrusel

    private var mapaConTarjetas: some View {
        ZStack(alignment: .bottom) {
            ActividadesMapaRuta(
                paradas: paradas,
                propia: propia,
                seleccionada: seleccionada,
                camara: $camara,
                onSeleccionar: { id in elegir(id, desdeCarrusel: false) }
            )
            .ignoresSafeArea(edges: .bottom)
            VStack(spacing: 0) {
                barraSuperior
                Spacer(minLength: 0)
                carrusel
            }
        }
    }

    private var barraSuperior: some View {
        HStack(alignment: .top, spacing: 8) {
            VStack(alignment: .leading, spacing: 6) {
                ActividadesMapaChip {
                    Text(ActividadesPremiumReglas.textoParadas(paradas.count))
                        .font(NxV2Type.notaFuerte)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                }
                .accessibilityLabel("\(ActividadesPremiumReglas.tituloRuta): \(ActividadesPremiumReglas.textoParadas(paradas.count))")
                if !sinUbicacion.isEmpty {
                    Button {
                        NxHaptics.tick()
                        mostrarSinUbicacion = true
                    } label: {
                        ActividadesMapaChip {
                            Text(ActividadesPremiumReglas.textoSinUbicacion(sinUbicacion.count))
                                .font(NxV2Type.notaFuerte)
                                .foregroundStyle(NxColors.fg2)
                                .lineLimit(1)
                        }
                        .frame(minHeight: NxMetrics.minTap)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(NxPressableStyle())
                    .accessibilityHint("Muestra las actividades que no tienen lugar en el mapa")
                    .accessibilityIdentifier("ruta-sin-ubicacion")
                }
            }
            Spacer(minLength: 8)
            botonRedondo(systemImage: "list.bullet", etiqueta: "Ver la lista", identificador: "ruta-lista") {
                dismiss()
            }
            botonRedondo(systemImage: "scope", etiqueta: "Centrar el mapa", identificador: "ruta-centrar") {
                centrarTodo()
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.top, 8)
    }

    private func botonRedondo(
        systemImage: String,
        etiqueta: String,
        identificador: String,
        accion: @escaping () -> Void
    ) -> some View {
        Button {
            NxHaptics.tick()
            accion()
        } label: {
            Image(systemName: systemImage)
                .font(.system(size: 17, weight: .semibold))
                .foregroundStyle(NxColors.fg)
                .frame(width: 48, height: 48)
                .nxVidrioCirculo()
                .contentShape(Circle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityLabel(etiqueta)
        .accessibilityIdentifier(identificador)
    }

    private var carrusel: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            LazyHStack(alignment: .top, spacing: 12) {
                ForEach(paradas) { parada in
                    if let a = cola.first(where: { $0.id == parada.id }) {
                        tarjeta(a, parada: parada)
                            .frame(width: 304)
                    }
                }
            }
            .scrollTargetLayout()
            .padding(.horizontal, NxSpacing.screenH)
        }
        .scrollTargetBehavior(.viewAligned)
        .scrollPosition(id: $posicionTarjeta)
        .padding(.bottom, 8)
    }

    private func tarjeta(_ a: MyActivityItem, parada: ActividadesPremiumReglas.Parada) -> some View {
        ActividadesRutaTarjeta(
            a: a,
            numero: parada.numero,
            seleccionada: seleccionada == parada.id,
            cercania: ActividadesPremiumReglas.textoCercania(lugar: parada.punto, propia: propia),
            iniciando: iniciandoId == a.id,
            error: iniciarErrorId == a.id ? iniciarError : nil,
            voz: ActividadesPremiumReglas.vozParada(parada, cola: cola),
            onAbrir: { ruta = .actividad(id: a.id, tab: nil) },
            onPrimaria: { alPulsar(a) },
            onIndicaciones: {
                NxHaptics.tick()
                InicioMapaIndicaciones.abrir(punto: parada.punto, nombre: ActividadesPremiumReglas.lugar(a) ?? parada.direccion)
            }
        )
    }

    // MARK: Sin ubicación

    private var hojaSinUbicacion: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            Text(ActividadesPremiumReglas.tituloSinUbicacion)
                .font(NxV2Type.titulo)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            Text("Estas actividades no tienen lugar con mapa. Se abren igual desde aquí.")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
            if modelo.huboFallo {
                // Alguna no se pudo consultar (sin señal, por ejemplo): se puede volver a intentar sin salir del mapa.
                NxSecondaryButton("Reintentar", systemImage: "arrow.clockwise") {
                    NxHaptics.tick()
                    reintentar()
                }
                .accessibilityIdentifier("ruta-reintentar")
            }
            ScrollView { filasSinUbicacion }
        }
        .padding(NxSpacing.screenH)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(NxColors.surface)
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
    }

    private var filasSinUbicacion: some View {
        VStack(spacing: 0) {
            ForEach(Array(sinUbicacion.enumerated()), id: \.element.id) { indice, a in
                if indice > 0 { NxInsetDivider() }
                Button {
                    mostrarSinUbicacion = false
                    ruta = .actividad(id: a.id, tab: nil)
                } label: {
                    HStack(alignment: .center, spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(ActividadesTexto.limpio(a.titulo) ?? "Actividad")
                                .font(NxType.titleSmall)
                                .foregroundStyle(NxColors.fg)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                            let secundaria = ActividadesPremiumReglas.clienteYFolio(a)
                            if !secundaria.isEmpty {
                                Text(secundaria)
                                    .font(NxType.bodySmall)
                                    .foregroundStyle(NxColors.muted)
                                    .lineLimit(1)
                            }
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        Image(systemName: "chevron.right")
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    .padding(.horizontal, NxSpacing.screenH)
                    .padding(.vertical, 8)
                    .frame(minHeight: NxMetrics.minTap)
                    .contentShape(Rectangle())
                }
                .buttonStyle(.plain)
            }
        }
        .background(NxColors.card)
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
        )
    }

    // MARK: Cámara y selección

    private func moverCamara(_ encuadre: InicioMapaReglas.Encuadre) {
        if reducirMovimiento {
            camara = .region(encuadre.region)
        } else {
            withAnimation(.easeInOut(duration: 0.4)) { camara = .region(encuadre.region) }
        }
    }

    /// El mapa deja ver todas las paradas (y a quien mira, si ya se sabe dónde está).
    private func centrarTodo() {
        if let encuadre = ActividadesPremiumReglas.encuadreRuta(paradas, propia: propia) {
            moverCamara(encuadre)
        }
    }

    /// Elige una parada: su pin crece, el carrusel se acomoda en su tarjeta y, si la eligió el mapa, el mapa se acerca a ella.
    private func elegir(_ id: Int, desdeCarrusel: Bool) {
        seleccionada = id
        if !desdeCarrusel { posicionTarjeta = id }
        guard let parada = paradas.first(where: { $0.id == id }) else { return }
        if let encuadre = InicioMapaReglas.encuadre([parada.punto], minimoMetros: InicioMapaReglas.Medidas.metrosSoloLugar) {
            moverCamara(encuadre)
        }
    }

    // MARK: Carga

    @MainActor
    private func cargar() async {
        do {
            data = try await CoreRepository.shared.myActivities()
            error = nil
        } catch {
            if Task.isCancelled { return }
            self.error = error.toUserMessage(fallback: "No se pudieron cargar tus actividades")
        }
        cargando = false
        guard data != nil else { return }
        await modelo.cargar(ids: ActividadesPremiumReglas.idsParaDestino(cola))
        consultaTerminada = true
        // Primera vez con lugares: la elegida es la «de ahora» (si tiene lugar) o la primera parada, y el mapa deja ver todas.
        if seleccionada == nil {
            let actual = InicioRules.actual(cola).map { $0.id }
            let inicial = paradas.first(where: { $0.id == actual })?.id ?? paradas.first?.id
            seleccionada = inicial
            posicionTarjeta = inicial
            centrarTodo()
        }
    }

    // MARK: Acción principal de la tarjeta (la misma que en la lista)

    private func alPulsar(_ a: MyActivityItem) {
        let accion = ActividadesUx.primaryAction(a)
        if accion.kind == .repartir, let myId {
            ruta = .persona(id: myId, nombre: ActividadesTexto.primerNombre(session.currentUser?.nombre))
        } else if accion.kind == .abrir || accion.kind == .repartir {
            ruta = .actividad(id: a.id, tab: nil)
        } else if accion.marcaInicio {
            Task { await iniciar(a, tab: accion.tab) }
        } else {
            ruta = .actividad(id: a.id, tab: accion.tab)
        }
    }

    /// «Iniciar actividad»: guarda la hora real y abre la pestaña indicada (igual que la lista).
    @MainActor
    private func iniciar(_ a: MyActivityItem, tab: String?) async {
        guard iniciandoId == nil else { return }
        iniciandoId = a.id
        iniciarError = nil
        defer { iniciandoId = nil }
        do {
            try await CoreRepository.shared.iniciarActividad(activityId: a.id)
            EvidenciaApertura.pedirCamara(a.id)
            ruta = .actividad(id: a.id, tab: tab)
            if let siguiente = try? await CoreRepository.shared.myActivities() { data = siguiente }
        } catch {
            if !NetworkMonitor.shared.isOnline || error is URLError {
                // Sin señal no se inventa la hora: la foto de entrada marca el inicio al subirse.
                ruta = .actividad(id: a.id, tab: tab)
            } else {
                iniciarErrorId = a.id
                iniciarError = error.toUserMessage(fallback: "No se pudo iniciar la actividad")
            }
        }
    }
}

// MARK: - La tarjeta del carrusel

private struct ActividadesRutaTarjeta: View {
    let a: MyActivityItem
    let numero: Int
    let seleccionada: Bool
    let cercania: String?
    let iniciando: Bool
    let error: String?
    let voz: String
    let onAbrir: () -> Void
    let onPrimaria: () -> Void
    let onIndicaciones: () -> Void

    private var accion: ActividadesUx.PrimaryAction { ActividadesUx.primaryAction(a) }

    private var sublinea: String {
        [ActividadesPremiumReglas.clienteYFolio(a), cercania]
            .compactMap { $0 }
            .filter { !$0.isEmpty }
            .joined(separator: " · ")
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Button(action: onAbrir) {
                HStack(alignment: .top, spacing: 10) {
                    ActividadesMapaPin(numero: numero, seleccionada: false)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(ActividadesTexto.limpio(a.titulo) ?? "Actividad")
                            .font(NxType.titleSmall)
                            .foregroundStyle(NxColors.fg)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                        if !sublinea.isEmpty {
                            Text(sublinea)
                                .font(NxType.bodySmall)
                                .foregroundStyle(NxColors.muted)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                        }
                        ActividadesLineaCuando(a: a)
                            .font(NxType.bodySmall)
                            .lineLimit(2)
                            .multilineTextAlignment(.leading)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(voz)
            .accessibilityHint("Abre la actividad")
            .accessibilityAddTraits(.isButton)
            HStack(spacing: 8) {
                NxBotonMarca(
                    accion.label,
                    systemImage: ActividadesPremiumReglas.iconoDeAccion(accion.kind, etiqueta: accion.label),
                    loading: iniciando,
                    enabled: !iniciando,
                    compacto: true,
                    action: onPrimaria
                )
                Button(action: onIndicaciones) {
                    Image(systemName: "location.fill")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                        .frame(width: NxProfundidad.botonAltoCompacto, height: NxProfundidad.botonAltoCompacto)
                        .background(NxColors.brandSoft, in: RoundedRectangle(cornerRadius: NxRadius.boton, style: .continuous))
                        .contentShape(Rectangle())
                }
                .buttonStyle(NxPressableStyle())
                .accessibilityLabel(InicioMapaReglas.tituloComoLlegar)
                .accessibilityHint("Abre Mapas con las indicaciones")
            }
            if let error {
                Text(error).nxSeVe(error)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .nxVidrio()
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .strokeBorder(seleccionada ? NxColors.brand : Color.clear, lineWidth: 1.5)
                .allowsHitTesting(false)
        )
        .accessibilityElement(children: .contain)
    }
}
