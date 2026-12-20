import Foundation
import SwiftUI
import UIKit

/// El motor de «Grabar reunión» (Adam, 20-12-2026): une la grabadora (`GrabadoraReunion`), la cola de subida de partes
/// y la minuta, como `useMotorGrabacion.ts` de la web.
///
/// - Cada parte de ~20 s se guarda en el teléfono y sube sola, EN ORDEN; si no hay señal reintenta (3 s, 6 s… hasta 30 s)
///   y despierta en cuanto vuelve la red. Un rechazo del servidor que no se arregla reintentando (409, 413…) tira esa
///   parte con un aviso. Lo que no alcanzó a subir queda en disco y se retoma al volver a abrir la grabación.
/// - Cada 6 s pregunta cómo va (notas en vivo y partes recibidas); al terminar espera a que suban las partes, concluye y
///   pregunta cada 4 s hasta que la minuta está lista.
/// - Mantiene la pantalla encendida mientras graba (`isIdleTimerDisabled`). El audio sigue con la pantalla bloqueada
///   gracias al modo de fondo `audio` de la app; una llamada o Siri cortan la grabación y se retoma con un toque.
///
/// En el modo demostración no abre el micrófono: corre el reloj con una onda de muestra y habla con el servidor demo.
@MainActor
final class MotorGrabacionReunion: ObservableObject {
    enum Fase: Equatable {
        /// Revisando permiso y lo que ya hay de esta reunión.
        case preparando
        case sinPermiso
        /// No se puede grabar (la IA no está disponible, hay una llamada en curso…).
        case noDisponible(String)
        case grabando
        /// La persona pausó.
        case pausada
        /// El sistema se llevó el micrófono.
        case interrumpida
        /// Terminó de grabar y espera a que suban las partes.
        case subiendo
        /// Quedaron partes sin subir (sin señal) y la persona decidió dejarlo para después.
        case sinConcluir
        /// Concluida: el servidor arma la minuta.
        case concluyendo
        case lista
        case fallo(String)
    }

    private struct ParteEnCola: Equatable {
        let numero: Int
        let inicioMs: Int
        let duracionMs: Int
        let archivo: URL
    }

    @Published private(set) var fase: Fase = .preparando
    @Published private(set) var transcurridoMs = 0
    @Published private(set) var nivel = 0.06
    @Published private(set) var enCola = 0
    @Published private(set) var sinRed = false
    @Published private(set) var avisoParte: String?
    @Published private(set) var estado: GrabacionEstado?
    @Published private(set) var notas: [GrabacionNota] = []
    @Published private(set) var avance: GrabacionReglas.Avance = .subiendo
    /// Partes que ya estaban sin subir de una grabación anterior (se avisa una vez).
    @Published private(set) var recuperadas = 0
    /// La persona ya pidió terminar: un fallo se reintenta con `terminar()` (no hay nada más que grabar).
    @Published private(set) var concluyo = false

    let reunionId: Int
    private let repo = ReunionesRepository.shared
    private var grabadora: GrabadoraReunion?
    private var pendientes: [ParteEnCola] = []
    private var colaTarea: Task<Void, Never>?
    private var reloj: Task<Void, Never>?
    private var consulta: Task<Void, Never>?
    private var reintentoSolicitado = false
    private var abandonoEspera = false
    private var yaTermino = false
    private var preparada = false
    private let esDemo = DemoMode.isActive

    init(reunionId: Int) {
        self.reunionId = reunionId
    }

    var grabandoOPausada: Bool {
        switch fase {
        case .grabando, .pausada, .interrumpida: return true
        default: return false
        }
    }

    // MARK: Preparar

    /// Revisa permiso y estado, recupera lo que quedó sin subir y empieza a grabar.
    func preparar() async {
        guard !preparada else { return }
        preparada = true
        avisoParte = nil

        if esDemo {
            fase = .grabando
            arrancarReloj()
            return
        }

        if LlamadasCentro.shared.activa {
            fase = .noDisponible("Hay una llamada en curso. Cuélgala para grabar la reunión.")
            return
        }

        // Lo que el servidor ya tiene de esta reunión (si no hay señal, se graba igual y se sube después).
        var servidor: GrabacionEstado?
        do {
            servidor = try await repo.grabacion(reunionId: reunionId)
        } catch {
            servidor = nil
        }
        if let servidor {
            estado = servidor
            if !servidor.disponible {
                fase = .noDisponible("La grabación con IA no está disponible por ahora. Inténtalo más tarde.")
                return
            }
            if servidor.existe {
                switch servidor.estado {
                case "LISTA":
                    fase = .lista
                    return
                case "CONCLUYENDO":
                    fase = .concluyendo
                    arrancarConsultaFinal()
                    return
                case "ERROR":
                    fase = .lista
                    return
                default:
                    break
                }
            }
        }

        // Permiso del micrófono.
        switch GrabadoraReunion.permiso() {
        case .negado:
            fase = .sinPermiso
            preparada = false
            return
        case .noPreguntado:
            let concedido = await GrabadoraReunion.pedirPermiso()
            if !concedido {
                fase = .sinPermiso
                preparada = false
                return
            }
        case .concedido:
            break
        }

        // Lo que quedó sin subir de la vez anterior, y desde dónde se sigue.
        let carpeta = GrabadoraReunion.carpeta(reunionId: reunionId)
        let enDisco = PartesEnDisco.leer(carpeta: carpeta)
        for parte in enDisco {
            pendientes.append(ParteEnCola(numero: parte.datos.numero, inicioMs: parte.datos.inicioMs, duracionMs: parte.datos.duracionMs, archivo: parte.archivo))
        }
        recuperadas = enDisco.count
        enCola = pendientes.count
        let base = GrabacionReglas.continuar(
            servidorUltima: servidor?.existe == true ? (servidor?.ultima ?? 0) : 0,
            servidorDuracionMs: servidor?.existe == true ? (servidor?.duracionMs ?? 0) : 0,
            enDisco: enDisco.map(\.datos)
        )

        let g = GrabadoraReunion(carpeta: carpeta, baseParte: base.baseParte, baseMs: base.baseMs)
        g.onParte = { [weak self] parte in self?.encolar(parte) }
        g.onInterrupcion = { [weak self] in
            guard let self, self.fase == .grabando else { return }
            self.fase = .interrumpida
            NxHaptics.rechazo()
        }
        g.onPuedeRetomar = { [weak self] in self?.reanudar() }
        grabadora = g
        do {
            try g.iniciar()
        } catch {
            grabadora = nil
            fase = .fallo("No se pudo abrir el micrófono. Revisa que no haya una llamada ni otra app grabando.")
            preparada = false
            return
        }
        transcurridoMs = g.totalMs
        fase = .grabando
        UIApplication.shared.isIdleTimerDisabled = true
        arrancarReloj()
        arrancarConsulta()
        arrancarCola()
    }

    /// Después de ir a Ajustes y dar el permiso.
    func reintentarPermiso() async {
        preparada = false
        fase = .preparando
        await preparar()
    }

    // MARK: Pausa y reanudar

    func pausar() {
        guard fase == .grabando else { return }
        grabadora?.pausar()
        fase = .pausada
        nivel = 0.06
        NxHaptics.tick()
    }

    func reanudar() {
        guard fase == .pausada || fase == .interrumpida else { return }
        if esDemo {
            fase = .grabando
            return
        }
        do {
            try grabadora?.continuar()
            fase = .grabando
            NxHaptics.tick()
        } catch {
            // El micrófono sigue ocupado: se queda donde estaba y se dice por qué.
            fase = .interrumpida
            avisoParte = "El micrófono sigue ocupado. Cuando termine la llamada, toca «Seguir grabando»."
        }
    }

    // MARK: Terminar

    /// «Terminar y generar minuta»: cierra la grabación, espera a que suba todo, concluye y espera la minuta.
    /// Se puede repetir si algo falla: no vuelve a tocar el micrófono.
    func terminar() async {
        guard !yaTermino else { return }
        switch fase {
        case .grabando, .pausada, .interrumpida, .sinConcluir, .fallo: break
        default: return
        }
        yaTermino = true
        defer { yaTermino = false }
        concluyo = true
        abandonoEspera = false
        avisoParte = nil
        fase = .subiendo
        consulta?.cancel()
        consulta = nil
        reloj?.cancel()
        reloj = nil
        if let g = grabadora {
            g.detener()
            transcurridoMs = g.totalMs
        }
        UIApplication.shared.isIdleTimerDisabled = false
        nivel = 0.06

        // Que suba todo lo que falta, en orden. Sin señal se espera; «Dejar para después» lo suelta.
        reintentoSolicitado = true
        while (!pendientes.isEmpty || colaTarea != nil) && !abandonoEspera && !Task.isCancelled {
            arrancarCola()
            try? await Task.sleep(nanoseconds: 500_000_000)
        }
        if Task.isCancelled { return }
        if abandonoEspera, !pendientes.isEmpty {
            fase = .sinConcluir
            return
        }

        fase = .concluyendo
        avance = .subiendo
        do {
            if esDemo || estado?.estado != "ERROR" {
                estado = try await repo.concluirGrabacion(reunionId: reunionId)
            } else {
                estado = try await repo.regenerarMinuta(reunionId: reunionId)
            }
        } catch {
            fase = .fallo(error.toUserMessage(fallback: "No se pudo concluir la grabación. Inténtalo de nuevo."))
            return
        }
        PartesEnDisco.borrar(carpeta: GrabadoraReunion.carpeta(reunionId: reunionId))
        await esperarMinuta()
    }

    /// Suelta la espera de las partes sin subir (sin señal): quedan en el teléfono y se retoman al volver.
    func dejarParaDespues() {
        abandonoEspera = true
    }

    /// Reintenta subir ya, sin esperar el siguiente turno.
    func reintentarSubida() {
        reintentoSolicitado = true
        arrancarCola()
    }

    /// Para todo lo que corre (al cerrar la pantalla). Lo que no subió queda en disco.
    func salir() {
        reloj?.cancel()
        consulta?.cancel()
        colaTarea?.cancel()
        reloj = nil
        consulta = nil
        colaTarea = nil
        grabadora?.detener()
        grabadora = nil
        UIApplication.shared.isIdleTimerDisabled = false
        if grabandoOPausada { fase = .pausada }
    }

    // MARK: Reloj y consulta

    private func arrancarReloj() {
        reloj?.cancel()
        reloj = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 200_000_000)
                guard let self else { return }
                self.pulso()
            }
        }
    }

    private func pulso() {
        if esDemo {
            guard fase == .grabando else { return }
            transcurridoMs += 200
            nivel = 0.25 + 0.6 * abs(sin(Double(transcurridoMs) / 700))
            return
        }
        guard let g = grabadora else { return }
        g.pulso()
        transcurridoMs = g.totalMs
        nivel = fase == .grabando ? g.nivel() : 0.06
        if fase == .grabando, transcurridoMs >= GrabacionReglas.maxMs {
            NxHaptics.exito()
            Task { await terminar() }
        }
    }

    private func arrancarConsulta() {
        consulta?.cancel()
        consulta = Task { [weak self] in
            while !Task.isCancelled {
                guard let self else { return }
                await self.consultarUnaVez()
                try? await Task.sleep(nanoseconds: UInt64(GrabacionReglas.consultaGrabandoSegundos) * 1_000_000_000)
            }
        }
    }

    /// Estado y notas nuevas; sin señal no pasa nada, la siguiente consulta lo vuelve a intentar.
    private func consultarUnaVez() async {
        guard let e = try? await repo.grabacion(reunionId: reunionId, notasDesde: notas.count), e.existe else { return }
        estado = e
        if !e.notas.isEmpty {
            notas = GrabacionReglas.juntarNotas(previas: notas, nuevas: e.notas, desde: e.notasDesde)
        }
    }

    // MARK: Cola de partes

    private func encolar(_ parte: GrabadoraReunion.ParteLista) {
        pendientes.append(ParteEnCola(numero: parte.numero, inicioMs: parte.inicioMs, duracionMs: parte.duracionMs, archivo: parte.archivo))
        pendientes.sort { $0.numero < $1.numero }
        enCola = pendientes.count
        arrancarCola()
    }

    private func arrancarCola() {
        guard colaTarea == nil, !pendientes.isEmpty else { return }
        colaTarea = Task { [weak self] in
            await self?.vaciarCola()
            guard let self else { return }
            self.colaTarea = nil
            // Si entró otra parte mientras terminaba, sigue.
            if !self.pendientes.isEmpty, !Task.isCancelled { self.arrancarCola() }
        }
    }

    private func vaciarCola() async {
        var espera = GrabacionReglas.esperaInicialSegundos
        while !Task.isCancelled, let parte = pendientes.first {
            guard let datos = try? Data(contentsOf: parte.archivo), !datos.isEmpty else {
                quitar(parte)
                continue
            }
            do {
                try await repo.subirParte(
                    reunionId: reunionId,
                    parte: parte.numero,
                    inicioMs: parte.inicioMs,
                    duracionMs: parte.duracionMs,
                    audio: datos
                )
                quitar(parte)
                sinRed = false
                espera = GrabacionReglas.esperaInicialSegundos
            } catch {
                if let api = error as? ApiError, case .http(let codigo, _) = api, GrabacionReglas.esRechazoDefinitivo(codigo: codigo) {
                    quitar(parte)
                    avisoParte = codigo == 409
                        ? "La grabación ya estaba cerrada: una parte del audio no se pudo agregar."
                        : api.toUserMessage(fallback: "El servidor rechazó una parte de la grabación.")
                    continue
                }
                sinRed = true
                await esperar(segundos: espera)
                espera = GrabacionReglas.esperaSiguiente(espera)
            }
        }
    }

    private func quitar(_ parte: ParteEnCola) {
        pendientes.removeAll { $0.numero == parte.numero }
        try? FileManager.default.removeItem(at: parte.archivo)
        enCola = pendientes.count
    }

    /// Espera entre reintentos; se corta si vuelve la señal o si la persona toca «Reintentar».
    private func esperar(segundos: Int) async {
        var restantes = segundos
        var estabaSinRed = !NetworkMonitor.shared.isOnline
        while restantes > 0, !Task.isCancelled {
            try? await Task.sleep(nanoseconds: 1_000_000_000)
            let enLinea = NetworkMonitor.shared.isOnline
            if reintentoSolicitado || (estabaSinRed && enLinea) {
                reintentoSolicitado = false
                return
            }
            estabaSinRed = !enLinea
            restantes -= 1
        }
    }

    // MARK: La minuta

    private func arrancarConsultaFinal() {
        Task { await esperarMinuta() }
    }

    /// Pregunta cada 4 s hasta que la minuta esté lista (o falle, o tarde demasiado).
    private func esperarMinuta() async {
        fase = .concluyendo
        let intentos = max(1, GrabacionReglas.esperaMaximaMinutaSegundos / GrabacionReglas.consultaConcluyendoSegundos)
        for _ in 0..<intentos {
            if Task.isCancelled { return }
            if let e = try? await repo.grabacion(reunionId: reunionId), e.existe {
                estado = e
                avance = GrabacionReglas.avance(e)
                switch avance {
                case .lista:
                    fase = .lista
                    NxHaptics.exito()
                    return
                case .fallo(let motivo):
                    fase = .fallo(motivo)
                    return
                default:
                    break
                }
            } else if esDemo {
                fase = .lista
                return
            }
            try? await Task.sleep(nanoseconds: UInt64(GrabacionReglas.consultaConcluyendoSegundos) * 1_000_000_000)
        }
        fase = .fallo("La minuta tarda más de lo normal. Puedes cerrar esta pantalla: se sigue armando y la verás en la reunión.")
    }
}
