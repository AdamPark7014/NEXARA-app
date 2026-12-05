import SwiftUI
import UIKit

// MARK: - Estado del flujo

/// Lo que lleva capturado la persona en la captura guiada de 5 pasos y lo que hace con ello: guardar el avance en el
/// teléfono (sin señal no se pierde nada), leer el odómetro con IA (si dio permiso) y mandarlo todo. La regla de datos
/// es de `CapturaGuiadaRules` y la del flujo de `CapturaGuiadaFlujoRules`; el envío, de `CapturaGuiadaRepository`.
@MainActor
final class CapturaGuiadaModelo: ObservableObject {
    let accion: ChecklistVehiculoAccion
    let vehiculo: String
    let vehiculoId: Int?
    let odometroInicio: Int?
    /// Quien revisa vehículos puede registrar un km menor al último si el anterior estaba mal.
    let esGestor: Bool
    let clave: String

    @Published private(set) var pasos: [CapturaGuiadaFlujoRules.PasoGuiado]
    @Published private(set) var indice = 0
    @Published private(set) var ultimoRegistroKm: Int?

    @Published private(set) var imagenes: [String: Data] = [:]
    @Published private(set) var tomas: [String: CapturaGuiadaRules.Toma] = [:]
    /// Las fotos de los pasos 2 a 5, para pintarlas.
    @Published private(set) var fotos: [String: UIImage] = [:]
    /// Los ocho cuadros de la vuelta, chicos, para pintarlos.
    @Published private(set) var cuadros: [String: UIImage] = [:]
    @Published private(set) var video: URL?
    @Published private(set) var videoMeta: CapturaGuiadaRules.Video?
    @Published private(set) var procesandoVideo = false

    @Published private(set) var odometro = ""
    @Published private(set) var combustible: NivelCombustible?
    @Published var actividadId: Int?
    @Published var forzarKm = false
    /// La persona prefirió escribir los datos a mano (no se manda la foto a la IA).
    @Published var aMano = false
    @Published private(set) var lectura: LecturaTablero = .sinFoto

    @Published private(set) var enviando = false
    @Published private(set) var error: String?
    /// Cuándo se guardó el avance que se retomó; `nil` si se empezó de cero.
    @Published private(set) var retomadoEn: Date?

    private var lecturaIa: CapturaGuiadaRules.LecturaIa?
    private var odometroEscrito = false
    private var nivelEscrito = false
    private var leyendoFoto: UUID?
    private let tienda = CapturaGuiadaBorradorStore.shared
    private let repo = CapturaGuiadaRepository.shared

    init(accion: ChecklistVehiculoAccion, vehiculo: String, vehiculoId: Int?, odometroInicio: Int?) {
        self.accion = accion
        self.vehiculo = vehiculo
        self.vehiculoId = vehiculoId
        self.odometroInicio = odometroInicio
        self.esGestor = RevisionVehiculosRules.puedeRevisar(SessionStore.shared.currentUser)
        self.clave = CapturaGuiadaFlujoRules.clave(usuario: SessionStore.shared.currentUser?.id, path: accion.path)
        self.pasos = CapturaGuiadaFlujoRules.pasos(servidor: [])
        restaurar()
    }

    // MARK: Lo que se ve

    var pasoActual: CapturaGuiadaFlujoRules.PasoGuiado? {
        pasos.indices.contains(indice) ? pasos[indice] : nil
    }

    var esUltimo: Bool { indice >= pasos.count - 1 }

    var videoListo: Bool {
        video != nil && videoMeta != nil
            && CapturaGuiadaRules.slotsVuelta.allSatisfy { imagenes[$0] != nil && tomas[$0] != nil }
    }

    var avance: CapturaGuiadaFlujoRules.Avance {
        let slotsConFoto = CapturaGuiadaRules.fotosGuiadas.map { $0.slot }.filter { imagenes[$0] != nil }
        return CapturaGuiadaFlujoRules.Avance(
            videoListo: videoListo,
            fotos: Set(slotsConFoto),
            odometro: odometro,
            combustible: combustible,
            actividadLista: !CapturaGuiadaFlujoRules.pideActividad(accion) || actividadId != nil
        )
    }

    var tieneAvance: Bool { CapturaGuiadaFlujoRules.tieneAvance(avance) }

    var kmAnterior: Int? {
        CapturaGuiadaFlujoRules.kmAnterior(
            esSalida: accion.esSalida,
            odometroInicio: odometroInicio,
            ultimoRegistroKm: ultimoRegistroKm
        )
    }

    /// El aviso de un km menor al anterior, mientras no se fuerce.
    var avisoKm: String? {
        CapturaGuiadaFlujoRules.avisoKmMenor(km: CapturaGuiadaFlujoRules.odometroKm(odometro), kmAnterior: kmAnterior)
    }

    var puedeForzarKm: Bool { esGestor && avisoKm != nil }

    var referenciaKm: String? {
        CapturaGuiadaFlujoRules.referenciaKm(
            esSalida: accion.esSalida,
            odometroInicio: odometroInicio,
            ultimoRegistroKm: ultimoRegistroKm,
            km: CapturaGuiadaFlujoRules.odometroKm(odometro)
        )
    }

    /// Por qué «Continuar» o «Enviar» está apagado (nada apagado sin decir por qué); `nil` si se puede.
    var motivoApagado: String? {
        if procesandoVideo { return "Preparando la vuelta…" }
        guard let paso = pasoActual else { return nil }
        if let falta = CapturaGuiadaFlujoRules.motivoApagado(paso, avance) { return falta }
        if paso.esLecturaKm, let aviso = avisoKm, !(forzarKm && esGestor) {
            return esGestor ? "\(aviso). Corrígelo o marca que el anterior estaba mal." : "\(aviso). Corrígelo."
        }
        return nil
    }

    var puedeContinuar: Bool { motivoApagado == nil && !enviando && !procesandoVideo }

    // MARK: Moverse

    func avanzar() {
        guard puedeContinuar, !esUltimo else { return }
        indice += 1
        error = nil
        guardarAvance()
    }

    func retroceder() {
        guard indice > 0, !enviando else { return }
        indice -= 1
        error = nil
        guardarAvance()
    }

    // MARK: Datos que se teclean

    func escribirOdometro(_ nuevo: String) {
        let limpio = GasolinaRules.soloDigitos(nuevo)
        guard limpio != odometro else { return }
        odometro = limpio
        odometroEscrito = true
        error = nil
        guardarAvance()
    }

    func elegirNivel(_ nivel: NivelCombustible) {
        combustible = nivel
        nivelEscrito = true
        error = nil
        guardarAvance()
    }

    // MARK: Fotos

    func registrarFoto(slot: String, foto: CapturedGeoPhoto) {
        imagenes[slot] = foto.jpeg
        tomas[slot] = CapturaGuiadaRules.Toma(
            capturedAt: foto.capturedAt,
            lat: foto.coords?.latitude,
            lng: foto.coords?.longitude
        )
        fotos[slot] = foto.image
        error = nil
        persistir(slot: slot, jpeg: foto.jpeg)
        if slot == CapturaGuiadaRules.slotKmGasolina {
            if PermisoLecturaIa.concedido && !aMano {
                leerKm(foto)
            } else {
                lectura = .sinFoto
            }
        } else if let paso = pasoActual, paso.slot == slot, !esUltimo {
            // Un toque menos: la foto ya se vio en la cámara («Usar esta foto»); sigue el siguiente paso.
            indice += 1
        }
        guardarAvance()
    }

    /// Lee km y gasolina de la foto del tablero. Lo lee el servidor; lo que la persona ya escribió no se pisa.
    private func leerKm(_ foto: CapturedGeoPhoto) {
        leyendoFoto = foto.id
        lectura = .leyendo
        let previo = kmAnterior
        Task { @MainActor in
            let leida = try? await VehiculosRepository.shared.leerTablero(foto: foto, odometroPrevio: previo)
            guard leyendoFoto == foto.id else { return }
            leyendoFoto = nil
            odometro = GasolinaRules.tras(
                lectura: leida?.odometroKm.map { String($0) },
                actual: odometro,
                escrito: odometroEscrito
            )
            let nivel = leida?.combustible.flatMap { NivelCombustible(rawValue: $0) }
            if let nivel, !nivelEscrito || combustible == nil { combustible = nivel }
            lecturaIa = CapturaGuiadaRules.LecturaIa(odometroKm: leida?.odometroKm, combustiblePct: nivel?.pct)
            lectura = (leida?.odometroKm != nil || nivel != nil) ? .leida : .noSePudo
            guardarAvance()
        }
    }

    // MARK: Video

    /// La vuelta ya grabada: se pasa a MP4, se sacan los 8 cuadros y se valida lo que valida la API.
    func procesarGrabacion(_ grabacion: GrabacionVuelta) async {
        procesandoVideo = true
        error = nil
        let mp4 = await CuadrosVuelta.aMp4(grabacion.archivo)
        do {
            let resultado = try await CuadrosVuelta.extraer(mp4)
            guard CapturaGuiadaRules.duracionValida(resultado.duracionSeg) else {
                quitarArchivos(grabacion.archivo, mp4)
                self.error = "La vuelta debe durar entre \(CapturaGuiadaRules.duracionMinSeg) y \(CapturaGuiadaRules.duracionMaxSeg) segundos. Grábala otra vez."
                procesandoVideo = false
                return
            }
            let bytes = tamano(de: mp4)
            guard bytes > 0, bytes <= CapturaGuiadaRules.videoMaxBytes else {
                quitarArchivos(grabacion.archivo, mp4)
                self.error = "El video pesa demasiado; vuelve a grabar la vuelta."
                procesandoVideo = false
                return
            }
            aplicarVuelta(
                inicio: grabacion.inicio,
                duracion: resultado.duracionSeg,
                cuadrosJpeg: resultado.cuadros,
                archivo: mp4,
                bytes: bytes,
                coords: grabacion.coords
            )
            if mp4 != grabacion.archivo { quitarArchivos(grabacion.archivo) }
        } catch {
            quitarArchivos(grabacion.archivo, mp4)
            self.error = error.toUserMessage(fallback: "No se pudo preparar la vuelta. Grábala otra vez.")
        }
        procesandoVideo = false
    }

    /// Modo demostración: el simulador no tiene cámara. Se da por grabada una vuelta de 14 s con cuadros de muestra.
    func grabarDemo() {
        let duracion = 14.2
        let inicio = NxClock.now.addingTimeInterval(-(duracion + 2))
        let archivo = FileManager.default.temporaryDirectory.appendingPathComponent("demo-vuelta.mp4")
        try? Data(count: 4096).write(to: archivo)
        var jpegs: [String: Data] = [:]
        for (i, slot) in CapturaGuiadaRules.slotsVuelta.enumerated() {
            jpegs[slot] = DemoImages.capturedPhoto(title: "Vuelta \(i + 1)").jpeg
        }
        aplicarVuelta(inicio: inicio, duracion: duracion, cuadrosJpeg: jpegs, archivo: archivo, bytes: 4096, coords: DemoImages.coords)
    }

    private func aplicarVuelta(
        inicio: Date,
        duracion: Double,
        cuadrosJpeg: [String: Data],
        archivo: URL,
        bytes: Int,
        coords: DeviceCoords?
    ) {
        let slots = CapturaGuiadaRules.slotsVuelta
        let horas = CapturaGuiadaRules.horasCuadros(inicio: inicio, duracionSeg: duracion)
        for (i, slot) in slots.enumerated() {
            guard let jpeg = cuadrosJpeg[slot] else { continue }
            imagenes[slot] = jpeg
            tomas[slot] = CapturaGuiadaRules.Toma(
                capturedAt: horas.indices.contains(i) ? horas[i] : inicio,
                lat: coords?.latitude,
                lng: coords?.longitude
            )
            cuadros[slot] = miniatura(jpeg)
            persistir(slot: slot, jpeg: jpeg)
        }
        if DemoMode.isActive {
            video = archivo
        } else {
            video = tienda.guardarVideo(desde: archivo, clave: clave) ?? archivo
        }
        videoMeta = CapturaGuiadaRules.Video(capturedAt: inicio, duracionSeg: duracion, bytes: bytes)
        error = nil
        guardarAvance()
    }

    private func miniatura(_ jpeg: Data) -> UIImage? {
        guard let imagen = UIImage(data: jpeg) else { return nil }
        return imagen.preparingThumbnail(of: CGSize(width: 240, height: 240)) ?? imagen
    }

    private func tamano(de archivo: URL) -> Int {
        let atributos = try? FileManager.default.attributesOfItem(atPath: archivo.path)
        return (atributos?[.size] as? NSNumber)?.intValue ?? 0
    }

    private func quitarArchivos(_ urls: URL...) {
        for url in urls { try? FileManager.default.removeItem(at: url) }
    }

    // MARK: Info del servidor (sin bloquear: sin señal se captura con los pasos de siempre)

    func cargarInfo() async {
        if !DemoMode.isActive { tienda.limpiarVencidos() }
        guard let info = try? await repo.info(vehiculoId: vehiculoId) else { return }
        pasos = CapturaGuiadaFlujoRules.pasos(servidor: info.pasosParaMostrar)
        ultimoRegistroKm = info.ultimoRegistro?.km
    }

    // MARK: Enviar

    /// Valida con las reglas de la API y manda todo. `true` si el servidor lo aceptó (se borra el avance guardado);
    /// si no, `error` dice por qué y el avance sigue en el teléfono.
    func enviar() async -> Bool {
        guard !enviando else { return false }
        guard let video, let videoMeta,
              let km = CapturaGuiadaFlujoRules.odometroKm(odometro),
              let nivel = combustible else {
            error = "Falta algo por capturar."
            return false
        }
        enviando = true
        error = nil
        let envio = EnvioCapturaGuiada(
            imagenes: imagenes,
            tomas: tomas,
            video: video,
            videoMeta: videoMeta,
            odometroKm: km,
            combustible: nivel,
            lecturaIa: lecturaIa,
            forzarKm: forzarKm && esGestor,
            actividadId: actividadId,
            encargadoId: nil
        )
        do {
            try await repo.enviar(accion: accion, envio: envio, kmAnterior: kmAnterior)
            descartarBorrador()
            enviando = false
            return true
        } catch {
            self.error = CapturaGuiadaFlujoRules.errorDeEnvio(error.toUserMessage(fallback: "No se pudo enviar la captura"))
            enviando = false
            guardarAvance()
            return false
        }
    }

    // MARK: Avance guardado

    private func persistir(slot: String, jpeg: Data) {
        guard !DemoMode.isActive else { return }
        tienda.guardarImagen(jpeg, slot: slot, clave: clave)
    }

    /// Guarda en el teléfono lo capturado (mejor esfuerzo): la app se puede cerrar o la red caer y se retoma.
    func guardarAvance() {
        guard !DemoMode.isActive, tieneAvance else { return }
        var tomasGuardadas: [String: TomaGuardada] = [:]
        for (slot, toma) in tomas {
            guard imagenes[slot] != nil, let hora = toma.capturedAt else { continue }
            tomasGuardadas[slot] = TomaGuardada(capturedAt: hora, lat: toma.lat, lng: toma.lng)
        }
        var videoGuardado: VideoGuardado?
        if let meta = videoMeta, let hora = meta.capturedAt, video != nil {
            videoGuardado = VideoGuardado(capturedAt: hora, duracionSeg: meta.duracionSeg, bytes: meta.bytes)
        }
        tienda.guardar(BorradorCapturaGuiada(
            clave: clave,
            guardadoEn: Date(),
            indice: indice,
            odometro: odometro,
            combustible: combustible?.rawValue,
            odometroEscrito: odometroEscrito,
            nivelEscrito: nivelEscrito,
            lecturaKm: lecturaIa?.odometroKm,
            lecturaPct: lecturaIa?.combustiblePct,
            actividadId: actividadId,
            video: videoGuardado,
            tomas: tomasGuardadas
        ))
    }

    func descartarBorrador() {
        guard !DemoMode.isActive else { return }
        tienda.borrar(clave: clave)
    }

    /// «Empezar de nuevo»: se tira lo guardado y se vuelve al paso 1.
    func empezarDeNuevo() {
        descartarBorrador()
        imagenes = [:]
        tomas = [:]
        fotos = [:]
        cuadros = [:]
        video = nil
        videoMeta = nil
        odometro = ""
        combustible = nil
        actividadId = nil
        forzarKm = false
        lectura = .sinFoto
        lecturaIa = nil
        odometroEscrito = false
        nivelEscrito = false
        indice = 0
        retomadoEn = nil
        error = nil
    }

    private func restaurar() {
        guard !DemoMode.isActive, let cargado = tienda.cargar(clave: clave) else { return }
        let guardado = cargado.borrador
        imagenes = cargado.imagenes
        tomas = guardado.tomas.mapValues {
            CapturaGuiadaRules.Toma(capturedAt: $0.capturedAt, lat: $0.lat, lng: $0.lng)
        }
        for slot in CapturaGuiadaRules.slotsVuelta {
            if let jpeg = imagenes[slot] { cuadros[slot] = miniatura(jpeg) }
        }
        for slot in CapturaGuiadaRules.fotosGuiadas.map({ $0.slot }) {
            if let jpeg = imagenes[slot], let imagen = UIImage(data: jpeg) { fotos[slot] = imagen }
        }
        if let datosVideo = guardado.video, let archivo = cargado.video {
            video = archivo
            videoMeta = CapturaGuiadaRules.Video(
                capturedAt: datosVideo.capturedAt,
                duracionSeg: datosVideo.duracionSeg,
                bytes: datosVideo.bytes
            )
        }
        odometro = guardado.odometro
        combustible = guardado.combustible.flatMap { NivelCombustible(rawValue: $0) }
        odometroEscrito = guardado.odometroEscrito
        nivelEscrito = guardado.nivelEscrito
        actividadId = guardado.actividadId
        if guardado.lecturaKm != nil || guardado.lecturaPct != nil {
            lecturaIa = CapturaGuiadaRules.LecturaIa(odometroKm: guardado.lecturaKm, combustiblePct: guardado.lecturaPct)
            lectura = .leida
        }
        indice = min(max(guardado.indice, 0), max(pasos.count - 1, 0))
        retomadoEn = guardado.guardadoEn
    }
}

// MARK: - Pantalla

/// Qué pantalla completa de cámara está abierta.
private enum PantallaCaptura: Identifiable {
    case video
    case foto(slot: String, titulo: String)

    var id: String {
        switch self {
        case .video: return "video"
        case .foto(let slot, _): return "foto-\(slot)"
        }
    }
}

/// Salida y regreso de un vehículo con la captura guiada de 5 pasos (detrás del interruptor `vehiculos.captura_guiada`):
/// 1. la vuelta completa en video (de ahí salen 8 cuadros), 2. asientos traseros, 3. asientos delanteros,
/// 4. tablero completo y 5. kilometraje y gasolina de cerca, que la IA lee y la persona confirma.
///
/// Pensada para el campo: un paso por pantalla, «Paso 2 de 5», la cámara en vivo (nunca la galería: la API exige la
/// hora de cada toma), una foto se da por buena con «Usar esta foto» y sigue el siguiente paso, y todo lo capturado se
/// guarda en el teléfono: sin señal se puede capturar y enviar después, y se retoma donde se iba.
///
/// Es una `NxSheet` (la hoja única): «Cancelar» o «Atrás» a la izquierda y «Continuar» o «Enviar» a la derecha.
struct CapturaGuiadaView: View {
    let accion: ChecklistVehiculoAccion
    let vehiculo: String
    let encabezadoRegreso: [String]?
    /// Para la salida de inventario: la actividad a la que va la unidad.
    let actividades: [MyActivityItem]
    /// Se llama cuando el API aceptó la captura.
    let onDone: () -> Void

    @Environment(\.dismiss) private var dismiss
    @StateObject private var modelo: CapturaGuiadaModelo
    @State private var pantalla: PantallaCaptura?
    @State private var preguntandoIA = false
    @State private var confirmaSalir = false

    init(
        accion: ChecklistVehiculoAccion,
        vehiculo: String,
        vehiculoId: Int?,
        odometroInicio: Int? = nil,
        encabezadoRegreso: [String]? = nil,
        actividades: [MyActivityItem] = [],
        onDone: @escaping () -> Void
    ) {
        self.accion = accion
        self.vehiculo = vehiculo
        self.encabezadoRegreso = encabezadoRegreso
        self.actividades = actividades
        self.onDone = onDone
        _modelo = StateObject(wrappedValue: CapturaGuiadaModelo(
            accion: accion,
            vehiculo: vehiculo,
            vehiculoId: vehiculoId,
            odometroInicio: odometroInicio
        ))
    }

    private var tituloDeLaHoja: String {
        accion.esSalida ? "Salida del vehículo" : "Regreso del vehículo"
    }

    var body: some View {
        NxSheet(
            title: tituloDeLaHoja,
            cancelLabel: modelo.indice == 0 ? "Cancelar" : "Atrás",
            actionLabel: modelo.esUltimo ? (modelo.enviando ? "Enviando…" : "Enviar") : "Continuar",
            actionEnabled: modelo.puedeContinuar,
            actionLoading: modelo.enviando,
            disabledReason: modelo.motivoApagado,
            size: .completa,
            dismissDisabled: modelo.enviando,
            swipeDisabled: modelo.tieneAvance,
            onCancel: { cancelar() },
            onAction: { accionPrincipal() }
        ) {
            contenido
        }
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button("Listo") { cerrarTeclado() }
            }
        }
        .task { await modelo.cargarInfo() }
        .fullScreenCover(item: $pantalla) { actual in
            switch actual {
            case .video:
                VueltaVideoView(
                    onGrabada: { grabacion in
                        pantalla = nil
                        Task { await modelo.procesarGrabacion(grabacion) }
                    },
                    onCancel: { pantalla = nil }
                )
            case .foto(let slot, let titulo):
                GeoPhotoCaptureView(
                    title: titulo,
                    confirmLabel: "Usar esta foto",
                    // El API acepta lat/lng nulos: en un sótano la foto sigue valiendo.
                    requireLocation: false,
                    onConfirm: { foto in
                        modelo.registrarFoto(slot: slot, foto: foto)
                        pantalla = nil
                        return nil
                    },
                    onCancel: { pantalla = nil }
                )
            }
        }
        .alert(PermisoLecturaIa.titulo, isPresented: $preguntandoIA) {
            Button(PermisoLecturaIa.permitir) {
                PermisoLecturaIa.conceder()
                abrirCamaraDelKm()
            }
            Button(PermisoLecturaIa.aMano) {
                modelo.aMano = true
                abrirCamaraDelKm()
            }
            Button("Cancelar", role: .cancel) {}
        } message: {
            Text(PermisoLecturaIa.mensaje)
        }
        .alert("¿Salir de la captura?", isPresented: $confirmaSalir) {
            Button("Seguir aquí", role: .cancel) {}
            Button("Guardar y salir") {
                modelo.guardarAvance()
                dismiss()
            }
            Button("Descartar avance", role: .destructive) {
                modelo.descartarBorrador()
                dismiss()
            }
        } message: {
            Text("Tu avance queda guardado en este teléfono: la próxima vez que abras esta pantalla retomas donde ibas.")
        }
    }

    // MARK: Acciones

    private func cancelar() {
        if modelo.indice > 0 {
            modelo.retroceder()
        } else if modelo.tieneAvance {
            confirmaSalir = true
        } else {
            dismiss()
        }
    }

    private func accionPrincipal() {
        cerrarTeclado()
        if modelo.esUltimo {
            Task { @MainActor in
                if await modelo.enviar() {
                    onDone()
                    dismiss()
                }
            }
        } else {
            modelo.avanzar()
        }
    }

    private func grabarVuelta() {
        if DemoMode.isActive {
            modelo.grabarDemo()
        } else {
            pantalla = .video
        }
    }

    /// Solo el kilometraje se lee con IA, y sin permiso no se manda a nadie: se pregunta antes de la primera foto.
    private func tomarFoto(_ paso: CapturaGuiadaFlujoRules.PasoGuiado, slot: String) {
        if paso.esLecturaKm, !PermisoLecturaIa.concedido, !modelo.aMano {
            preguntandoIA = true
        } else {
            pantalla = .foto(slot: slot, titulo: paso.etiqueta)
        }
    }

    /// Tras cerrar el aviso: una pantalla completa no se presenta mientras el aviso sigue saliendo.
    private func abrirCamaraDelKm() {
        let titulo = modelo.pasos.first { $0.esLecturaKm }?.etiqueta ?? "Kilometraje y gasolina"
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) {
            pantalla = .foto(slot: CapturaGuiadaRules.slotKmGasolina, titulo: titulo)
        }
    }

    // MARK: Contenido

    private var contenido: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            EncabezadoVehiculo(titulo: tituloDeLaHoja, lineas: encabezadoRegreso ?? [vehiculo])
            if let guardadoEn = modelo.retomadoEn {
                NxAlertBanner(
                    alert: NxAlert(
                        id: "captura-retomada",
                        title: "Retomaste tu avance",
                        subtitle: CapturaGuiadaFlujoRules.textoRetomado(
                            guardadoEn: guardadoEn,
                            indice: modelo.indice,
                            total: modelo.pasos.count
                        ),
                        tone: .info
                    ),
                    actionLabel: "Empezar de nuevo",
                    onAction: { modelo.empezarDeNuevo() }
                )
            }
            progreso
            if let error = modelo.error {
                NxAlertBanner(alert: NxAlert(id: "captura-error", title: error, tone: .danger))
            }
            if let paso = modelo.pasoActual {
                pasoView(paso)
            }
        }
    }

    /// «Paso 2 de 5» y cinco barritas: las del paso en curso y las de antes en el verde de marca.
    private var progreso: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(CapturaGuiadaFlujoRules.progresoTexto(indice: modelo.indice, total: modelo.pasos.count))
                .font(NxType.titleSmall)
                .foregroundStyle(NxColors.fg2)
            HStack(spacing: 6) {
                ForEach(modelo.pasos) { paso in
                    Capsule()
                        .fill(paso.numero <= modelo.indice + 1 ? NxColors.brand : NxColors.borderStrong)
                        .frame(height: 4)
                        .accessibilityHidden(true)
                }
            }
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder
    private func pasoView(_ paso: CapturaGuiadaFlujoRules.PasoGuiado) -> some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            Text(paso.etiqueta)
                .font(NxType.titleLarge)
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
            Text(paso.instruccion)
                .font(NxType.bodyMedium)
                .foregroundStyle(NxColors.fg2)
                .fixedSize(horizontal: false, vertical: true)
            if paso.esVideo {
                videoPaso
            } else if let slot = paso.slot {
                fotoPaso(paso, slot: slot)
            }
        }
    }

    // MARK: Paso 1: la vuelta

    @ViewBuilder
    private var videoPaso: some View {
        if CapturaGuiadaFlujoRules.pideActividad(accion) {
            selectorActividad
        }
        CasillaFotoVehiculo(
            etiqueta: "Vuelta completa",
            icono: "video",
            foto: modelo.cuadros[CapturaGuiadaRules.slotsVuelta[0]],
            leyendo: modelo.procesandoVideo,
            alto: 200,
            pie: pieVideo,
            habilitada: !modelo.enviando && !modelo.procesandoVideo
        ) {
            grabarVuelta()
        }
        if modelo.videoListo {
            mallaDeCuadros
        }
    }

    private var pieVideo: String {
        if modelo.procesandoVideo { return "Preparando los cuadros…" }
        if let meta = modelo.videoMeta, let inicio = meta.capturedAt, modelo.videoListo {
            return "Grabada a las \(NxFormat.time(inicio)) · \(CapturaGuiadaRules.reloj(meta.duracionSeg)) · toca para repetir"
        }
        return "Toca para empezar · de \(CapturaGuiadaRules.duracionMinSeg) a \(CapturaGuiadaRules.duracionMaxSeg) s, sin audio"
    }

    private var mallaDeCuadros: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text("Los 8 cuadros que se mandan")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 6), count: 4), spacing: 6) {
                ForEach(CapturaGuiadaRules.vistasVuelta, id: \.slot) { vista in
                    ZStack {
                        NxColors.sunken
                        if let imagen = modelo.cuadros[vista.slot] {
                            Image(uiImage: imagen)
                                .resizable()
                                .scaledToFill()
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .frame(height: 64)
                    .clipShape(RoundedRectangle(cornerRadius: NxRadius.s, style: .continuous))
                    .accessibilityLabel("Cuadro: \(vista.etiqueta)")
                }
            }
        }
    }

    /// Salida de inventario: la API pide la actividad a la que va la unidad.
    private var selectorActividad: some View {
        NxFormGroup(
            header: "¿Para qué actividad?",
            footer: actividades.isEmpty ? "Necesitas una actividad abierta para sacar una unidad." : nil
        ) {
            NxFormRow("Actividad", trailing: {
                Menu {
                    ForEach(actividades) { actividad in
                        Button(etiqueta(actividad)) { modelo.actividadId = actividad.id }
                    }
                } label: {
                    HStack(spacing: 4) {
                        Text(textoActividad)
                            .font(NxType.bodyMedium)
                            .foregroundStyle(actividades.isEmpty ? NxColors.muted : NxColors.brandText)
                            .lineLimit(2)
                            .multilineTextAlignment(.trailing)
                        Image(systemName: "chevron.up.chevron.down")
                            .font(.system(size: 12, weight: .semibold))
                            .foregroundStyle(NxColors.muted)
                            .accessibilityHidden(true)
                    }
                    .frame(maxWidth: 220, minHeight: NxMetrics.minTap, alignment: .trailing)
                    .contentShape(Rectangle())
                }
                .disabled(modelo.enviando || actividades.isEmpty)
            })
        }
    }

    private func etiqueta(_ actividad: MyActivityItem) -> String {
        CapturaGuiadaFlujoRules.etiquetaActividad(id: actividad.id, anNumber: actividad.anNumber, titulo: actividad.titulo)
    }

    private var textoActividad: String {
        if let elegida = actividades.first(where: { $0.id == modelo.actividadId }) { return etiqueta(elegida) }
        return actividades.isEmpty ? "Sin actividades abiertas" : "Elegir"
    }

    // MARK: Pasos 2 a 5: una foto cada uno

    @ViewBuilder
    private func fotoPaso(_ paso: CapturaGuiadaFlujoRules.PasoGuiado, slot: String) -> some View {
        CasillaFotoVehiculo(
            etiqueta: paso.etiqueta,
            icono: paso.icono,
            foto: modelo.fotos[slot],
            leyendo: paso.esLecturaKm && modelo.lectura == .leyendo,
            alto: paso.esLecturaKm ? 200 : 280,
            pie: pieFoto(slot),
            habilitada: !modelo.enviando
        ) {
            tomarFoto(paso, slot: slot)
        }
        if paso.esLecturaKm {
            lecturaKm
        }
    }

    private func pieFoto(_ slot: String) -> String {
        if let hora = modelo.tomas[slot]?.capturedAt, modelo.imagenes[slot] != nil {
            return "Tomada a las \(NxFormat.time(hora)) · toca para repetir"
        }
        return "Toca para tomarla con la cámara"
    }

    /// Lo que se confirma en el paso 5: kilómetros y gasolina, con lo que leyó la IA ya puesto.
    private var lecturaKm: some View {
        VStack(alignment: .leading, spacing: NxSpacing.listGap) {
            TarjetaVehiculo {
                RotuloLectura(
                    texto: CapturaGuiadaFlujoRules.rotuloLectura(modelo.lectura),
                    leyendo: modelo.lectura == .leyendo
                )
                CampoVehiculo(
                    etiqueta: "Kilómetros del tablero",
                    texto: odometroBinding,
                    habilitado: !modelo.enviando
                )
                VStack(alignment: .leading, spacing: 4) {
                    Text("Gasolina")
                        .font(.system(size: 13))
                        .foregroundStyle(NxColors.fg2)
                    selectorNivel
                }
                if let referencia = modelo.referenciaKm {
                    Text(referencia)
                        .font(NxType.bodySmall)
                        .foregroundStyle(NxColors.muted)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            if let aviso = modelo.avisoKm {
                Text(aviso)
                    .font(NxType.bodySmall)
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if modelo.puedeForzarKm {
                Toggle(isOn: $modelo.forzarKm) {
                    Text("El km anterior estaba mal: registrar de todos modos")
                        .font(NxType.bodyMedium)
                        .foregroundStyle(NxColors.fg)
                }
                .tint(NxColors.brand)
                .frame(minHeight: NxMetrics.minTap)
            }
            Text("Si la foto no se lee o el número no cuadra, lo corriges aquí y queda la foto de respaldo.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    /// Lo tecleado, con comas solo para leerlo: lo que se guarda son los dígitos.
    private var odometroBinding: Binding<String> {
        Binding(
            get: { GasolinaRules.agrupado(modelo.odometro) },
            set: { modelo.escribirOdometro($0) }
        )
    }

    private var selectorNivel: some View {
        let niveles = Array(NivelCombustible.allCases)
        return NxSegmented(
            options: niveles.map { $0.label },
            selectedIndex: modelo.combustible.flatMap { niveles.firstIndex(of: $0) } ?? -1,
            onSelect: { indice in
                guard niveles.indices.contains(indice) else { return }
                modelo.elegirNivel(niveles[indice])
            }
        )
    }
}
