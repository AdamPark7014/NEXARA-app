import SwiftUI

// MARK: - Las 3 vertientes en el Inicio (maqueta «reestructura por vertientes», 21-12-2026)
//
// Bajo el saludo, como la web `/erp/inicio`: Proyectos, Servicios y Operativo en tres tarjetas iguales, cada una con su
// ícono de color, su nombre y la cifra que no vale cero («3 en obra»), o una frase corta si todavía no hay cifra. Las
// reglas de quién las ve son las de Módulos (`ModulosRules.vertientes`): solo quien lleva Proyectos o Clientes. Comercial
// vive dentro de Operativo, así que aquí no lleva tarjeta propia. Android: `InicioVertientes.kt`.

enum InicioVertientesRules {
    /// La frase corta de la tarjeta cuando no hay cifra que contar.
    static func frase(_ vertiente: ModulosRules.Vertiente) -> String {
        switch vertiente {
        case .proyectos: return "Obra y cotizaciones"
        case .servicios: return "Pólizas y tickets"
        case .comercial: return "Ventas y entregas"
        case .operativo: return "Actividades y traslados"
        }
    }

    /// La cifra principal: la primera parte que no vale cero de la línea de su área.
    static func cifra(_ linea: String?) -> String? {
        guard let linea else { return nil }
        return CifrasDeVertientes.sinCeros(linea).first
    }

    /// Las tarjetas del Inicio: las de Módulos sin Comercial, máximo tres.
    static func cuadros(_ todos: [ModulosRules.CuadroVertiente]) -> [ModulosRules.CuadroVertiente] {
        // Sin pantalla que abrir desde Inicio (Clientes no es un módulo extra) no hay tarjeta.
        Array(todos.filter { $0.vertiente != .comercial && ($0.modulo == nil || $0.modulo?.extra != nil) }.prefix(3))
    }
}

struct InicioVertientes: View {
    let extras: [CoreExtraModule]
    let tieneClientes: Bool
    let tieneActividades: Bool
    let refreshToken: Int
    let onAbrir: (CoreExtraModule) -> Void
    let onActividades: () -> Void

    @StateObject private var modelo = ModulosModelo()

    private var cuadros: [ModulosRules.CuadroVertiente] {
        let visibles = ModulosRules.visibles(extras: extras, tieneClientes: tieneClientes)
        return InicioVertientesRules.cuadros(ModulosRules.vertientes(visibles: visibles, tieneActividades: tieneActividades))
    }

    var body: some View {
        let lista = cuadros
        if !lista.isEmpty {
            HStack(alignment: .top, spacing: 10) {
                ForEach(lista) { cuadro in
                    tarjeta(cuadro)
                }
            }
            .task(id: "\(refreshToken)-\(lista.map(\.id).joined(separator: ","))") {
                await modelo.cargarVertientes(lista.map(\.vertiente))
            }
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("inicio-vertientes")
        }
    }

    private func tarjeta(_ cuadro: ModulosRules.CuadroVertiente) -> some View {
        let cifra = InicioVertientesRules.cifra(modelo.cifrasVertientes[cuadro.vertiente]?.linea)
        let texto = cifra ?? InicioVertientesRules.frase(cuadro.vertiente)
        let forma = RoundedRectangle(cornerRadius: 20, style: .continuous)
        return Button {
            abrir(cuadro)
        } label: {
            VStack(alignment: .leading, spacing: 8) {
                NxIconoColorCuadro(clave: cuadro.vertiente.rawValue, lado: 44)
                Text(cuadro.vertiente.titulo)
                    .font(NxV2Type.cuerpoFuerte)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                Text(texto)
                    .font(cifra == nil ? NxV2Type.nota : NxV2Type.notaFuerte)
                    .foregroundStyle(cifra == nil ? NxColors.fg2 : cuadro.tinta.relleno)
                    .lineLimit(2)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Spacer(minLength: 0)
            }
            .padding(12)
            .frame(maxWidth: .infinity, minHeight: 132, alignment: .topLeading)
            .background { NxVidrioFondo(forma: forma) }
            .clipShape(forma)
            .contentShape(forma)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("\(cuadro.vertiente.titulo), \(texto)")
        .accessibilityHint("Abre \(cuadro.vertiente.titulo)")
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("inicio-vertiente-\(cuadro.vertiente.rawValue)")
    }

    private func abrir(_ cuadro: ModulosRules.CuadroVertiente) {
        NxHaptics.tick()
        OperativoRules.areaPedida = OperativoRules.area(deTarjeta: cuadro.vertiente)
        if let extra = cuadro.modulo?.extra {
            onAbrir(extra)
        } else {
            onActividades()
        }
    }
}
