import SwiftUI

/// Lo que la pantalla del Historial sabe en cada momento: el historial que llegó, por qué falló lo
/// que falló, la nota que se está escribiendo y las que esperan señal.
///
/// Reglas que sostiene:
///  · Un fallo al actualizar no borra lo que ya se veía (salvo un «sin permiso»: eso ya no se debe ver).
///  · Mandar una nota no se repite con un doble toque, y si falla el texto se queda en el campo.
///  · Una nota escrita sin señal queda a la vista como «Guardado en el teléfono…» hasta que sale.
@MainActor
final class HistorialStore: ObservableObject {
    let tipo: String
    let registroId: Int

    @Published private(set) var historial: ExpedienteHistorial?
    @Published private(set) var cargando = false
    @Published private(set) var fallo: HistorialFallo?
    @Published private(set) var enCola: [NotaEnCola] = []
    @Published private(set) var enviando = false
    @Published private(set) var errorDeNota: String?
    @Published var filtro: HistorialFiltro = .todo
    @Published var texto = ""
    /// Aviso pasajero al pie («Nota agregada.»).
    @Published var aviso: String?

    init(tipo: String, registroId: Int) {
        self.tipo = tipo
        self.registroId = registroId
        self.enCola = HistorialReglas.notasEnCola(OfflineMutationQueue.shared.load(), tipo: tipo, registroId: registroId)
    }

    // MARK: Lo que se muestra

    var entradas: [ExpedienteEntrada] { historial?.entradas ?? [] }
    var puedeComentar: Bool { historial?.puedeComentar ?? false }

    /// Todo lo que hay, sin filtrar (las notas en cola cuentan).
    var total: Int { entradas.count + enCola.count }

    /// Lo que se ve con el filtro de ahora.
    var visibles: Int { HistorialReglas.cuantos(entradas: entradas, enCola: enCola, filtro: filtro) }

    /// Quién escribe las notas de este teléfono: la persona con sesión.
    var autorActual: String {
        let nombre = SessionStore.shared.currentUser?.nombre.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return nombre.isEmpty ? "Tú" : nombre
    }

    func secciones(ahora: Date = Date()) -> [HistorialSeccion] {
        HistorialReglas.secciones(
            entradas: entradas,
            enCola: enCola,
            filtro: filtro,
            autorActual: autorActual,
            ahora: ahora
        )
    }

    /// El texto de la cinta cuando no se pudo actualizar y todavía hay historial a la vista.
    var mensajeDeActualizacion: String? {
        guard let fallo else { return nil }
        switch fallo {
        // Este aviso sale cuando ya hay historial en pantalla: dice que lo visto no se perdió, igual que en Android.
        case .sinConexion: return "Sin conexión. Lo que ya habías visto sigue aquí."
        case .sesionVencida: return "Tu sesión venció. Inicia sesión de nuevo."
        case .sinPermiso: return nil
        case .otro(let mensaje): return "\(mensaje) Lo que ya habías visto sigue aquí."
        }
    }

    // MARK: Cargar

    /// Pide el historial. Si ya hay una carga en curso no empieza otra.
    func cargar() async {
        guard !cargando else { return }
        cargando = true
        defer { cargando = false }
        do {
            let nuevo = try await ExpedienteRepository.shared.historial(tipo: tipo, registroId: registroId)
            if Task.isCancelled { return }
            historial = nuevo
            fallo = nil
        } catch {
            // La pantalla se cerró a la mitad: no es un fallo, no se dice nada.
            if Task.isCancelled { return }
            let nuevo = HistorialReglas.fallo(de: error)
            if nuevo == .sinPermiso { historial = nil }
            fallo = nuevo
        }
    }

    // MARK: Notas

    /// Manda la nota que está en el campo.
    func agregarNota() async {
        // Primero y sin esperar nada: un segundo toque encuentra `enviando` ya puesto.
        guard !enviando else { return }
        if let problema = HistorialReglas.errorDeNota(texto) {
            errorDeNota = problema
            return
        }
        let nota = HistorialReglas.limpiarNota(texto)
        enviando = true
        errorDeNota = nil
        defer { enviando = false }
        do {
            let resultado = try await ExpedienteRepository.shared.agregarNota(tipo: tipo, registroId: registroId, nota: nota)
            // Con «Cambios» la nota nueva quedaría escondida: se vuelve a «Todo» para que se vea.
            if filtro == .cambios { filtro = .todo }
            switch resultado {
            case .creada(let entrada):
                insertar(entrada)
                texto = ""
                aviso = "Nota agregada."
            case .enCola:
                actualizarCola()
                texto = ""
                aviso = "Nota guardada en el teléfono. Se enviará al volver la señal."
            case .sinEco:
                texto = ""
                aviso = "Nota agregada."
                Task { await cargar() }
            }
        } catch {
            // El texto no se toca: la persona puede reintentar con un toque.
            errorDeNota = HistorialReglas.mensajeDeNota(error)
        }
    }

    /// Cuando el usuario empieza a corregir el texto, el aviso de error ya no aplica.
    func textoCambio() {
        if errorDeNota != nil { errorDeNota = nil }
    }

    private func insertar(_ entrada: ExpedienteEntrada) {
        guard var actual = historial else { return }
        if !actual.entradas.contains(where: { $0.id == entrada.id }) {
            actual.entradas.insert(entrada, at: 0)
        }
        historial = actual
    }

    // MARK: Cola sin conexión

    private func actualizarCola() {
        enCola = HistorialReglas.notasEnCola(OfflineMutationQueue.shared.load(), tipo: tipo, registroId: registroId)
    }

    /// La cola del teléfono cambió. Si salió una nota (o se descartó), se vuelve a pedir el historial
    /// para que aparezca la real.
    func colaCambio() {
        let antes = enCola.count
        actualizarCola()
        if enCola.count < antes {
            Task { await cargar() }
        }
    }
}
