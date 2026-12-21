import SwiftUI

// MARK: - «Cómo va cada puesto» en el Inicio de dirección (Adam, 21-12-2026)
//
// «Métele muchísimo a la vista del CEO… que vean cómo van con base a sus compañeros». Dirección ve los dos rangos del
// ranking (`GET desempeno?grupo=`): los tres primeros con su medalla y, si no está entre ellos, quien va al final.
// La regla (quién tiene lugar, el orden) vive en la API; aquí solo se elige qué filas se enseñan.

enum InicioRankingReglas {
    struct Fila: Identifiable, Equatable {
        let persona: DesempenoPersona
        let lugar: Int
        let resumen: DesempenoResumen
        let ultimo: Bool
        var id: Int { persona.id }
    }

    /// Los tres primeros con lugar y, si hay más, el último con lugar (el que necesita atención).
    static func filas(_ ranking: DesempenoRanking) -> [Fila] {
        let con = ranking.filas.compactMap { f -> (DesempenoFila, Int)? in f.lugar.map { (f, $0) } }
        guard !con.isEmpty else { return [] }
        var salida = con.prefix(3).map { Fila(persona: $0.0.persona, lugar: $0.1, resumen: $0.0.resumen, ultimo: false) }
        if con.count > 3, let fin = con.last {
            salida.append(Fila(persona: fin.0.persona, lugar: fin.1, resumen: fin.0.resumen, ultimo: true))
        }
        return salida
    }

    /// «12 de 14 a tiempo · 1 no cumplida».
    static func detalle(_ r: DesempenoResumen) -> String {
        let aTiempo = r.alto + r.enTiempo
        var texto = "\(aTiempo) de \(r.medidas) a tiempo"
        if r.noCumplidas == 1 { texto += " · 1 no cumplida" }
        if r.noCumplidas > 1 { texto += " · \(r.noCumplidas) no cumplidas" }
        return texto
    }

    /// El nombre corto del chip: «Campo y soporte» → «Campo».
    static func chip(_ grupo: DesempenoGrupo) -> String {
        switch grupo.id {
        case "campo": return "Campo y soporte"
        case "mandos": return "Administración y mandos"
        default: return grupo.titulo
        }
    }
}

@MainActor
final class InicioRankingModelo: ObservableObject {
    @Published var grupo = "campo"
    @Published private(set) var ranking: DesempenoRanking?
    @Published private(set) var fallo = false

    func cargar() async {
        let rango = DesempenoRules.periodoDe(.semana, DesempenoRules.hoyMx())
        do {
            ranking = try await DesempenoRepository.ranking(desde: rango.desde, hasta: rango.hasta, grupo: grupo)
            fallo = false
        } catch {
            // Sin ranking (403 o red) la sección no sale: el resto del Inicio sigue igual.
            if ranking == nil { fallo = true }
        }
    }
}

struct InicioRankingPuestos: View {
    let refreshToken: Int
    let onAbrir: (() -> Void)?
    let onPersona: (Int) -> Void

    @StateObject private var modelo = InicioRankingModelo()

    private struct Clave: Equatable { let grupo: String; let token: Int }

    var body: some View {
        VStack(spacing: 0) {
            Color.clear
                .frame(height: 0)
                .accessibilityHidden(true)
                .task(id: Clave(grupo: modelo.grupo, token: refreshToken)) { await modelo.cargar() }
            if let ranking = modelo.ranking {
                let filas = InicioRankingReglas.filas(ranking)
                NxSeccionMaqueta("Cómo va cada puesto", accion: onAbrir == nil ? nil : "Ranking completo",
                                 identificador: "inicio-ranking", onAccion: onAbrir) {
                    chips(ranking)
                    if filas.isEmpty {
                        NxAgrupada(vidrio: true) {
                            Text("Aún nadie junta \(ranking.minimoMedidas) actividades medidas esta semana.")
                                .font(.system(size: 13))
                                .foregroundStyle(NxColors.muted)
                                .padding(14)
                                .frame(maxWidth: .infinity, alignment: .leading)
                        }
                    } else {
                        NxAgrupada(vidrio: true) {
                            ForEach(Array(filas.enumerated()), id: \.element.id) { i, fila in
                                if i > 0 { NxAgrupadaDivisor() }
                                Button { onPersona(fila.persona.id) } label: { filaVista(fila) }
                                    .buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
        }
    }

    private func chips(_ ranking: DesempenoRanking) -> some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 6) {
                ForEach(ranking.grupos) { g in
                    let activo = g.id == modelo.grupo
                    Button {
                        guard !activo else { return }
                        NxHaptics.tick()
                        modelo.grupo = g.id
                    } label: {
                        Text(InicioRankingReglas.chip(g))
                            .font(.system(size: 13, weight: .semibold))
                            .foregroundStyle(activo ? NxColors.surface : NxColors.fg2)
                            .padding(.horizontal, 12)
                            .frame(height: 32)
                            .background(activo ? NxColors.fg : NxColors.card.opacity(0.7), in: Capsule())
                            .overlay(Capsule().stroke(activo ? Color.clear : NxColors.borderSubtle, lineWidth: 1))
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(activo ? .isSelected : [])
                }
            }
            .padding(.horizontal, 2)
        }
    }

    private func filaVista(_ fila: InicioRankingReglas.Fila) -> some View {
        let nivel = fila.resumen.nivel
        let color: Color = fila.ultimo || nivel == "BAJO" ? NxColors.dangerText : (nivel == "ALTO" ? NxColors.successText : NxColors.fg)
        return HStack(spacing: 10) {
            medalla(fila.lugar)
            NxFilaMaqueta(
                .persona(nombre: fila.persona.nombre, url: fila.persona.avatarUrl, punto: nil),
                titulo: fila.persona.nombre,
                subtitulo: InicioRankingReglas.detalle(fila.resumen)
            ) {
                NxValorFila(valor: fila.resumen.indice.map(String.init) ?? "—", nota: "índice", color: color)
            }
            .padding(.leading, -14)
        }
        .padding(.leading, 14)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Lugar \(fila.lugar), \(fila.persona.nombre), índice \(fila.resumen.indice ?? 0)")
    }

    private func medalla(_ lugar: Int) -> some View {
        let fondo: Color
        switch lugar {
        case 1: fondo = Color(red: 0.88, green: 0.64, blue: 0.13)
        case 2: fondo = Color(red: 0.60, green: 0.65, blue: 0.71)
        case 3: fondo = Color(red: 0.76, green: 0.49, blue: 0.29)
        default: fondo = NxColors.borderSubtle
        }
        return Text("\(lugar)")
            .font(.system(size: 11, weight: .bold))
            .monospacedDigit()
            .foregroundStyle(lugar <= 3 ? Color.white : NxColors.fg2)
            .frame(width: 22, height: 22)
            .background(fondo, in: Circle())
            .accessibilityHidden(true)
    }
}
