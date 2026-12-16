import SwiftUI

// Traslados del equipo, vistos por quien los dirige (maqueta «Traslados en vivo», aprobada por Adam el 16-12-2026).
// La API (`GET me/board/traslados`, solo lectura, mismo alcance que la pizarra) trae todo ya ordenado: fuera de ruta
// primero. Igual que la web (Operativo › Traslados, `TrasladosHoy.tsx` y `lib/traslados-equipo-api.ts`). El mapa de la
// maqueta espera la llave de Google con Routes en el servidor: mientras, la ruta se lee por pasos.

// MARK: - DTOs

struct TrasladosDeHoyApi: Decodable, Equatable {
    struct Resumen: Decodable, Equatable {
        var todos: Int = 0
        var enRuta: Int = 0
        var fueraDeRuta: Int = 0
        var porSalir: Int = 0
        var llegaron: Int = 0
        var pasajesHoy: Double = 0
        var llegadasATiempoMes: Int?
    }

    struct Reglas: Decodable, Equatable {
        var desvioMetros: Int = 0
        var tarifa: Double = 0
    }

    var fecha: String?
    var resumen: Resumen
    var traslados: [TrasladoEquipoApi]
    var reglas: Reglas?
}

struct TrasladoEquipoApi: Decodable, Equatable, Identifiable {
    struct Persona: Decodable, Equatable {
        var id: Int
        var nombre: String
        var avatarUrl: String?
    }

    struct Paso: Decodable, Equatable {
        var tipo: String?
        var minutos: Int?
        var metros: Int?
        var texto: String
        var paradas: Int?
    }

    var activityId: Int
    var trayectoId: Int?
    var persona: Persona
    var titulo: String?
    var destino: String?
    var proyecto: String?
    var cliente: String?
    var tipo: String?
    /// `AUTO` | `TRANSPORTE`
    var modo: String?
    /// `por_salir` | `en_ruta` | `fuera_de_ruta` | `llego` | `termino`
    var estado: String
    var salioAt: String?
    var llegoAt: String?
    var llegadaEstimadaAt: String?
    var estimadoMin: Int?
    var minutos: Int?
    var aTiempo: Bool?
    var pasos: [Paso]?
    var km: Double?
    var pasaje: Double?
    var desvioMaxM: Int?

    var id: String { "\(activityId):\(persona.id)" }
}

// MARK: - Reglas

enum TrasladosEquipoRules {
    enum Filtro: String, CaseIterable, Identifiable {
        case todos, enRuta, fueraDeRuta, porSalir, llegaron
        var id: String { rawValue }

        var etiqueta: String {
            switch self {
            case .todos: return "Todos"
            case .enRuta: return "En ruta"
            case .fueraDeRuta: return "Fuera de ruta"
            case .porSalir: return "Por salir"
            case .llegaron: return "Llegaron"
            }
        }

        func conteo(_ r: TrasladosDeHoyApi.Resumen) -> Int {
            switch self {
            case .todos: return r.todos
            case .enRuta: return r.enRuta
            case .fueraDeRuta: return r.fueraDeRuta
            case .porSalir: return r.porSalir
            case .llegaron: return r.llegaron
            }
        }
    }

    static func filtrar(_ lista: [TrasladoEquipoApi], _ filtro: Filtro) -> [TrasladoEquipoApi] {
        switch filtro {
        case .todos: return lista
        case .enRuta: return lista.filter { $0.estado == "en_ruta" }
        case .fueraDeRuta: return lista.filter { $0.estado == "fuera_de_ruta" }
        case .porSalir: return lista.filter { $0.estado == "por_salir" }
        case .llegaron: return lista.filter { $0.estado == "llego" || $0.estado == "termino" }
        }
    }

    static func estado(_ e: String) -> (texto: String, tono: NxTone) {
        switch e {
        case "fuera_de_ruta": return ("Fuera de ruta", .danger)
        case "en_ruta": return ("En ruta", .info)
        case "llego": return ("Llegó", .success)
        case "termino": return ("Terminó", .neutral)
        default: return ("Por salir", .neutral)
        }
    }

    /// Como el boleto: con centavos («$8.50»).
    static func pasaje(_ n: Double) -> String {
        let f = NumberFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.numberStyle = .currency
        f.currencyCode = "MXN"
        f.currencySymbol = "$"
        f.minimumFractionDigits = 2
        f.maximumFractionDigits = 2
        return f.string(from: NSNumber(value: n)) ?? String(format: "$%.2f", n)
    }

    /// «9:58», «13:04»: hora de México, sin cero a la izquierda.
    static func hora(_ iso: String) -> String? {
        guard let fecha = MotivosAvisoRules.fecha(iso) else { return nil }
        let f = DateFormatter()
        f.locale = Locale(identifier: "es_MX")
        f.timeZone = TimeZone(identifier: "America/Mexico_City")
        f.dateFormat = "H:mm"
        return f.string(from: fecha)
    }

    /// «Camión · salió 10:10 · llega 10:42», «En auto · llegó 9:58 · 4 min antes», «Aún no sale».
    static func lineaDeTiempo(_ t: TrasladoEquipoApi) -> String {
        guard let salio = t.salioAt else { return "Aún no sale" }
        var partes: [String] = []
        switch t.modo {
        case "TRANSPORTE": partes.append("Camión")
        case "AUTO": partes.append("En auto")
        default: break
        }
        if let llego = t.llegoAt {
            if let h = hora(llego) { partes.append("llegó \(h)") }
            if let estimada = t.llegadaEstimadaAt, let a = MotivosAvisoRules.fecha(llego), let b = MotivosAvisoRules.fecha(estimada) {
                let dif = Int((a.timeIntervalSince(b) / 60).rounded())
                partes.append(dif < 0 ? "\(-dif) min antes" : dif > 0 ? "\(dif) min tarde" : "a la hora")
            }
        } else {
            if let h = hora(salio) { partes.append("salió \(h)") }
            if let estimada = t.llegadaEstimadaAt, let h = hora(estimada) { partes.append("llega \(h)") }
        }
        return partes.joined(separator: " · ")
    }

    private static func distancia(_ m: Int) -> String {
        m >= 1000 ? String(format: "%.1f km", Double(m) / 1000) : "\(m) m"
    }

    /// Lo que el jefe necesita saber del renglón, en una frase: el desvío o a dónde va el pasaje.
    static func quePasaCon(_ t: TrasladoEquipoApi) -> String? {
        if t.estado == "fuera_de_ruta" {
            let hasta = t.desvioMaxM.map { " hasta \(distancia($0))" } ?? ""
            return "Se salió\(hasta) de la ruta. Ya le avisamos en su teléfono."
        }
        guard let p = t.pasaje, p > 0 else { return nil }
        let aQuien = t.proyecto.map { "al proyecto \($0)" } ?? t.cliente.map { "al servicio de \($0)" } ?? "a su actividad"
        let nombre = t.persona.nombre.split(separator: " ").first.map(String.init) ?? t.persona.nombre
        return "\(pasaje(p)) \(aQuien). Entra como viático de \(nombre): lo confirma al llegar."
    }

    /// «9 paradas · 15 min», «4 min · 300 m».
    static func datoDelPaso(_ p: TrasladoEquipoApi.Paso) -> String {
        var partes: [String] = []
        if let paradas = p.paradas, paradas > 0 { partes.append("\(paradas) paradas") }
        if let min = p.minutos { partes.append("\(min) min") }
        if (p.paradas ?? 0) == 0, let m = p.metros, m > 0 { partes.append("\(m) m") }
        return partes.joined(separator: " · ")
    }
}

extension CoreRepository {
    /// `GET me/board/traslados`: los traslados de hoy del equipo.
    func trasladosDeHoy() async throws -> TrasladosDeHoyApi {
        let data = try await ApiClient.shared.get("me/board/traslados")
        return try JSONDecoder().decode(TrasladosDeHoyApi.self, from: data)
    }
}

// MARK: - Vista

/// Quién va en camino, quién se salió de la ruta, quién está por salir y cuánto se lleva de pasajes. Se actualiza
/// sola cada minuto mientras se ve.
struct TrasladosEquipoView: View {
    let onOpenActivity: (Int) -> Void

    @State private var datos: TrasladosDeHoyApi?
    @State private var error: String?
    @State private var filtro: TrasladosEquipoRules.Filtro = .todos
    @State private var abierto: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
                if let datos {
                    contenido(datos)
                } else if let error {
                    NxErrorBlock(message: error) { Task { await cargar() } }
                } else {
                    NxSkeletonList(itemCount: 4, itemHeight: 88)
                }
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 12)
        }
        .refreshable { await cargar() }
        .background(NxColors.surface)
        .navigationTitle("Traslados de hoy")
        .navigationBarTitleDisplayMode(.inline)
        .task {
            await cargar()
            while !Task.isCancelled {
                try? await Task.sleep(nanoseconds: 60_000_000_000)
                if Task.isCancelled { break }
                await cargar()
            }
        }
    }

    @MainActor
    private func cargar() async {
        do {
            datos = try await CoreRepository.shared.trasladosDeHoy()
            error = nil
        } catch {
            if Task.isCancelled { return }
            if datos == nil { self.error = error.toUserMessage(fallback: "No se pudieron cargar los traslados") }
        }
    }

    @ViewBuilder
    private func contenido(_ d: TrasladosDeHoyApi) -> some View {
        let r = d.resumen
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 12), GridItem(.flexible(), spacing: 12)], spacing: 12) {
            cifra("\(r.enRuta + r.fueraDeRuta)", "en traslado ahora")
            cifra("\(r.fueraDeRuta)", "fuera de ruta", peligro: r.fueraDeRuta > 0)
            cifra(TrasladosEquipoRules.pasaje(r.pasajesHoy), "pasajes de hoy, cada uno a su proyecto")
            cifra(r.llegadasATiempoMes.map { "\($0) %" } ?? "—", "llegadas a tiempo este mes")
        }
        if r.todos == 0 {
            NxEmptyState(
                title: "Nadie tiene traslados hoy",
                subtitle: "Cuando alguien de tu equipo inicie un trayecto desde su teléfono, aquí verás su ruta, si se sale de ella y su pasaje.",
                systemImage: "bus"
            )
        } else {
            FilaDePastillasDeConsulta(
                pastillas: TrasladosEquipoRules.Filtro.allCases.map { f in
                    PastillaDeConsulta(etiqueta: f.etiqueta, conteo: f.conteo(r), seleccionada: filtro == f, onClick: { filtro = f })
                },
                alBorde: true
            )
            let lista = TrasladosEquipoRules.filtrar(d.traslados, filtro)
            if lista.isEmpty {
                NxEmptyState(title: "Nadie en «\(filtro.etiqueta)»", subtitle: "Ahora nadie de tu equipo está en ese estado.", systemImage: "bus")
            } else {
                NxAgrupadaLista(lista) { t in renglon(t) }
            }
        }
        if let reglas = d.reglas {
            Text("Fuera de ruta es estar a más de \(reglas.desvioMetros) m del camino por varios minutos. La distancia y la tarifa del pasaje (\(TrasladosEquipoRules.pasaje(reglas.tarifa))) se cambian en Parámetros › Traslados. Solo se sigue a la persona durante el traslado, nunca fuera de jornada.")
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private func cifra(_ valor: String, _ texto: String, peligro: Bool = false) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(valor)
                .font(.system(size: 22, weight: .semibold))
                .monospacedDigit()
                .foregroundStyle(peligro ? NxColors.dangerText : NxColors.fg)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(texto)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.muted)
                .lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(NxColors.card, in: RoundedRectangle(cornerRadius: NxRadius.m, style: .continuous))
        .accessibilityElement(children: .combine)
    }

    private func renglon(_ t: TrasladoEquipoApi) -> some View {
        let estado = TrasladosEquipoRules.estado(t.estado)
        let nota = TrasladosEquipoRules.quePasaCon(t)
        let deQue = t.proyecto ?? t.cliente
        let pasos = t.pasos ?? []
        let estaAbierto = abierto == t.id
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .top, spacing: 12) {
                NxAvatar(nombre: t.persona.nombre, url: t.persona.avatarUrl, size: 40)
                VStack(alignment: .leading, spacing: 2) {
                    Text(t.destino.map { "\(t.persona.nombre) a \($0)" } ?? t.persona.nombre)
                        .font(.system(size: 15, weight: .semibold))
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                    Text(TrasladosEquipoRules.lineaDeTiempo(t))
                        .font(.system(size: 13))
                        .monospacedDigit()
                        .foregroundStyle(NxColors.muted)
                    if let deQue {
                        Text(deQue)
                            .font(.system(size: 13))
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                    }
                }
                Spacer(minLength: 0)
                NxStatusChip(text: estado.texto, tone: estado.tono)
            }
            if t.estado == "fuera_de_ruta", let nota {
                Text(nota)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.dangerText)
                    .fixedSize(horizontal: false, vertical: true)
            }
            if !pasos.isEmpty || (nota != nil && t.estado != "fuera_de_ruta") {
                Button(estaAbierto ? "Ocultar la ruta" : "Ver la ruta") {
                    withAnimation(.easeOut(duration: 0.2)) { abierto = estaAbierto ? nil : t.id }
                }
                .font(NxType.labelLarge)
                .foregroundStyle(NxColors.brandText)
                .nxTapTarget()
                .accessibilityHint("La ruta de \(t.persona.nombre)")
            }
            if estaAbierto {
                VStack(alignment: .leading, spacing: 6) {
                    ForEach(Array(pasos.enumerated()), id: \.offset) { _, p in
                        VStack(alignment: .leading, spacing: 1) {
                            Text(p.texto).font(.system(size: 13)).foregroundStyle(NxColors.fg)
                                .fixedSize(horizontal: false, vertical: true)
                            Text(TrasladosEquipoRules.datoDelPaso(p)).font(.system(size: 12)).foregroundStyle(NxColors.muted)
                        }
                    }
                    if let nota, t.estado != "fuera_de_ruta" {
                        Text(nota).font(.system(size: 13)).foregroundStyle(NxColors.fg2)
                            .fixedSize(horizontal: false, vertical: true)
                    }
                    Button("Abrir la actividad") { onOpenActivity(t.activityId) }
                        .font(NxType.labelLarge)
                        .foregroundStyle(NxColors.brandText)
                        .nxTapTarget()
                }
            }
        }
        .padding(.vertical, 12)
        .padding(.horizontal, 16)
    }
}
