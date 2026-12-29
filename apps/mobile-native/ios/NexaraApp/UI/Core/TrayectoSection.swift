import SwiftUI

/// Tarjeta «Trayecto» del detalle (Android `TrayectoCard`): «Iniciar trayecto» antes de iniciar
/// la actividad, «Llegué» mientras va en camino y «Regreso a la oficina» después de entregar
/// (`TrayectoRules`). Solo la ve quien hace la actividad. Si la API todavía no tiene el trayecto
/// (o falla), no se pinta nada.
///
/// Sin tarjeta queda un ancla de alto cero para que la carga corra igual (en un `EmptyView` no
/// correría). Por eso no lleva separación propia hacia arriba salvo cuando se pinta: quien la
/// pone la mete en una columna sin espaciado, junto a lo que va encima.
struct ActivityTrayectoCard: View {
    let activityId: Int
    let miId: Int?
    let iniciada: Bool
    let entregada: Bool
    let cancelada: Bool
    /// Trabajo de escritorio (`TrayectoRules.deOficina`): no se ofrece salir al sitio.
    var deOficina: Bool = false
    /// Cambia al recargar el detalle, al cambiar el estatus o la hora real de inicio y al capturar.
    var refreshToken: String = ""
    /// Separación hacia lo de arriba cuando sí se pinta (la de la columna del detalle).
    var separacionArriba: CGFloat = 10
    /// Aviso corto (el snackbar del detalle).
    let onAviso: (String) -> Void

    @State private var tramos: [ActivityTrayecto]?
    @State private var tick = 0
    @State private var enviando = false
    // La ruta antes de salir: modo, lo calculado y si se está pidiendo.
    @State private var modo: TrayectoRutaRules.Modo = .transporte
    @State private var ruta: RutaTrayecto?
    @State private var pidiendoRuta = false
    @State private var errorRuta: String?
    @State private var verRutaEnCamino = false
    @State private var desvio: DesvioRuta?

    private var taskKey: String { "\(activityId)-\(refreshToken)-\(tick)" }

    /// El tramo en camino; al cerrarse, se deja de mandar la ubicación.
    private var abiertoId: Int? { tramos.flatMap { TrayectoRules.abierto($0) }?.id }

    private var estado: TrayectoRules.Estado? {
        guard let tramos else { return nil }
        let e = TrayectoRules.estado(
            tramos: tramos,
            iniciada: iniciada,
            entregada: entregada,
            cancelada: cancelada,
            deOficina: deOficina
        )
        return e.vacio ? nil : e
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Color.clear.frame(height: 0)
            if let estado, let tramos {
                tarjeta(estado, tramos: tramos)
                    .padding(.top, separacionArriba)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .task(id: taskKey) { await cargar() }
        .task(id: abiertoId) { await seguirRuta() }
    }

    // MARK: Vista

    private func tarjeta(_ estado: TrayectoRules.Estado, tramos: [ActivityTrayecto]) -> some View {
        let deRegreso = TrayectoRules.abierto(tramos)?.tipo == TrayectoRules.regreso || estado.accion == .regreso
        return NxPanelShell(padding: 16, spacing: 10) {
            if let titulo = estado.titulo {
                HStack(alignment: .center, spacing: 12) {
                    Image(systemName: deRegreso ? "house" : "car")
                        .font(.system(size: 17, weight: .semibold))
                        .foregroundStyle(NxColors.brandText)
                        .frame(width: 36, height: 36)
                        .background(NxColors.brandSoft, in: Circle())
                        .accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(titulo)
                            .font(NxFont.fijo(size: 15, weight: .semibold))
                            .foregroundStyle(NxColors.fg)
                            .fixedSize(horizontal: false, vertical: true)
                        if let detalle = estado.detalle {
                            Text(detalle)
                                .font(NxFont.fijo(size: 13))
                                .foregroundStyle(NxColors.muted)
                                .lineSpacing(2)
                                .fixedSize(horizontal: false, vertical: true)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            if estado.accion == .iniciarIda || estado.accion == .regreso {
                antesDeSalir(tipo: estado.accion == .regreso ? TrayectoRules.regreso : TrayectoRules.ida)
            }
            if let enCamino = TrayectoRules.abierto(tramos) {
                rutaEnCamino(enCamino)
            }
            switch estado.accion {
            case .iniciarIda:
                // El botón lleno es «Iniciar actividad», en la barra de abajo: dos llenos no dicen cuál va primero.
                TrayectoBoton(texto: "Iniciar trayecto", icono: "car", primario: false, enviando: enviando) {
                    Task { await enviar(.iniciarIda) }
                }
            case .regreso:
                TrayectoBoton(texto: "Regreso a la oficina", icono: "house", primario: true, enviando: enviando) {
                    Task { await enviar(.regreso) }
                }
            case .llegue:
                TrayectoBoton(texto: "Llegué", icono: "flag", primario: false, enviando: enviando) {
                    Task { await enviar(.llegue) }
                }
            case .ninguna:
                EmptyView()
            }
            if !estado.resumen.isEmpty {
                VStack(alignment: .leading, spacing: 2) {
                    if estado.titulo == nil {
                        Text("Trayecto")
                            .font(NxFont.fijo(size: 13, weight: .semibold))
                            .foregroundStyle(NxColors.fg)
                    }
                    ForEach(Array(estado.resumen.enumerated()), id: \.offset) { _, linea in
                        Text(linea)
                            .font(NxFont.fijo(size: 13))
                            .foregroundStyle(NxColors.muted)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                }
            }
        }
    }

    /// En qué se va y, si lo pide, la ruta con su pasaje. Salir sin verla también se puede.
    @ViewBuilder
    private func antesDeSalir(tipo: String) -> some View {
        OpcionesEnChips(
            opciones: TrayectoRutaRules.Modo.allCases.map { (valor: $0, texto: $0.etiqueta) },
            elegida: modo
        ) { nuevo in
            guard nuevo != modo else { return }
            modo = nuevo
            ruta = nil
            errorRuta = nil
        }
        .disabled(pidiendoRuta || enviando)
        if let ruta {
            TrayectoRutaVista(
                resumen: TrayectoRutaRules.resumen(ruta),
                pasaje: TrayectoRutaRules.pasaje(ruta),
                aviso: TrayectoRutaRules.avisoAproximada(ruta),
                pasos: ruta.pasos ?? [],
                polilinea: ruta.polilinea,
                destino: ruta.destino
            )
        } else {
            NxSecondaryButton("Ver la ruta y el pasaje", systemImage: "map", loading: pidiendoRuta, fullWidth: true) {
                Task { await pedirRuta(tipo: tipo) }
            }
        }
        if let errorRuta {
            Text(errorRuta).nxSeVe(errorRuta)
                .font(NxFont.fijo(size: 13))
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    /// Ya en camino: el aviso si se salió de la ruta y la ruta que se le enseñó al salir.
    @ViewBuilder
    private func rutaEnCamino(_ tramo: ActivityTrayecto) -> some View {
        if let aviso = TrayectoRutaRules.avisoDesvio(desvio) {
            Text(aviso)
                .font(NxFont.fijo(size: 14, weight: .semibold))
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
        if TrayectoRutaRules.tieneRuta(tramo) {
            if verRutaEnCamino {
                TrayectoRutaVista(
                    resumen: nil,
                    pasaje: TrayectoRutaRules.pasajeEnCamino(tramo),
                    aviso: nil,
                    pasos: tramo.pasos ?? [],
                    polilinea: tramo.polilinea,
                    destino: nil
                )
            }
            NxSecondaryButton(
                verRutaEnCamino ? "Ocultar la ruta" : "Ver la ruta", systemImage: "map", loading: false, fullWidth: true
            ) { verRutaEnCamino.toggle() }
        }
    }

    // MARK: Datos

    @MainActor
    private func pedirRuta(tipo: String) async {
        guard !pidiendoRuta else { return }
        pidiendoRuta = true
        errorRuta = nil
        defer { pidiendoRuta = false }
        let punto = await TrayectoUbicacion.punto()
        do {
            ruta = try await CoreRepository.shared.rutaTrayecto(
                activityId: activityId, tipo: tipo, modo: modo.rawValue, lat: punto?.latitude, lng: punto?.longitude
            )
        } catch {
            errorRuta = error.toUserMessage(fallback: "No se pudo calcular la ruta")
        }
    }

    /// En camino: la ubicación cada minuto y medio; la API dice si ya se salió de la ruta (y le avisa).
    /// Sin señal o sin permiso se salta esa vuelta y se intenta en la siguiente.
    @MainActor
    private func seguirRuta() async {
        desvio = nil
        guard abiertoId != nil else { return }
        while !Task.isCancelled {
            if let punto = await TrayectoUbicacion.punto(segundos: 10) {
                if let nuevo = try? await CoreRepository.shared.puntoTrayecto(
                    activityId: activityId, lat: punto.latitude, lng: punto.longitude
                ), !Task.isCancelled {
                    desvio = nuevo
                }
            }
            try? await Task.sleep(nanoseconds: TrayectoRutaRules.cadaNanosegundos)
        }
    }

    @MainActor
    private func cargar() async {
        do {
            let lista = try await CoreRepository.shared.trayectos(activityId: activityId, miId: miId)
            if !Task.isCancelled { tramos = lista }
        } catch {
            // Cancelada (otra carga la reemplaza): se queda lo que había.
            if Task.isCancelled { return }
            // La API aún sin trayectos (404), sin permiso o sin red: la tarjeta no se pinta.
            tramos = nil
        }
    }

    @MainActor
    private func enviar(_ accion: TrayectoRules.Accion) async {
        guard !enviando, accion != .ninguna else { return }
        enviando = true
        defer {
            enviando = false
            tick += 1
        }
        let punto = await TrayectoUbicacion.punto()
        do {
            let repo = CoreRepository.shared
            switch accion {
            case .iniciarIda:
                _ = try await repo.iniciarTrayecto(
                    activityId: activityId, tipo: TrayectoRules.ida, lat: punto?.latitude, lng: punto?.longitude,
                    modo: modo.rawValue
                )
                onAviso("Trayecto iniciado")
            case .regreso:
                _ = try await repo.iniciarTrayecto(
                    activityId: activityId, tipo: TrayectoRules.regreso, lat: punto?.latitude, lng: punto?.longitude,
                    modo: modo.rawValue
                )
                onAviso("Regreso iniciado")
            case .llegue:
                _ = try await repo.terminarTrayecto(activityId: activityId, lat: punto?.latitude, lng: punto?.longitude)
                onAviso("Llegada registrada")
            case .ninguna:
                break
            }
        } catch {
            onAviso(error.toUserMessage(fallback: "No se pudo registrar el trayecto"))
        }
    }
}

// MARK: - Botón

/// Botón del trayecto: el primario único (relleno `brand`) para iniciar o regresar y el de contorno para
/// «Llegué». Mientras se envía, un indicador en lugar del ícono.
private struct TrayectoBoton: View {
    let texto: String
    let icono: String
    let primario: Bool
    let enviando: Bool
    let accion: () -> Void

    var body: some View {
        if primario {
            NxPrimaryButton(texto, systemImage: icono, loading: enviando, action: accion)
        } else {
            NxSecondaryButton(texto, systemImage: icono, loading: enviando, fullWidth: true, action: accion)
        }
    }
}

// MARK: - Ubicación

/// El punto de salida o de llegada, si YA hay permiso (no lo pide) y en unos 5 s; sin él, el
/// tramo se mide igual. Espejo del `withTimeoutOrNull(5_000) { DeviceLocation.current }` de
/// Android: `DeviceLocation.current()` espera hasta 8 s por su cuenta.
@MainActor
enum TrayectoUbicacion {
    static func punto(segundos: UInt64 = 5) async -> DeviceCoords? {
        let ubicacion = DeviceLocation.shared
        guard DemoMode.isActive || ubicacion.hasPermission else { return nil }
        return await withCheckedContinuation { (continuacion: CheckedContinuation<DeviceCoords?, Never>) in
            let espera = TrayectoEsperaUbicacion(continuacion)
            Task { @MainActor in
                let coords = await ubicacion.current()
                espera.resolver(coords)
            }
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: segundos * 1_000_000_000)
                espera.resolver(nil)
            }
        }
    }
}

/// Contesta una sola vez: lo que llegue primero, la lectura o el plazo.
@MainActor
private final class TrayectoEsperaUbicacion {
    private var continuacion: CheckedContinuation<DeviceCoords?, Never>?

    init(_ continuacion: CheckedContinuation<DeviceCoords?, Never>) {
        self.continuacion = continuacion
    }

    func resolver(_ coords: DeviceCoords?) {
        continuacion?.resume(returning: coords)
        continuacion = nil
    }
}
