import SwiftUI
import UIKit

// MARK: - «Módulos» (dirección v2, 04-12-2026)
//
// La lanzadera que reemplaza al hub «Más» (quinta pestaña). Va dentro del `NavigationStack` de la pestaña con el título
// grande NATIVO «Módulos» (el mismo de las demás pestañas; tu foto a la derecha, en la barra), así que NO lleva
// `nxBrandNavBar` en el shell. La búsqueda es la del sistema (`.searchable`), bajo el título.
//
// De arriba abajo (Ola 2, 19-12-2026):
//  1. Búsqueda global (módulo, cliente, folio o persona; campo del sistema). Con 2 letras o más consulta personas, clientes y
//     cotizaciones; el resultado sale agrupado Módulos · Personas · Clientes · Cotizaciones (máx. 5 cada uno).
//  2. La REJILLA completa, en un solo lenguaje y arriba del pliegue: las cuatro áreas (Proyectos, Servicios, Comercial,
//     Operativo) y luego todos los módulos del rol, como mosaicos de color con su nombre debajo (cuatro por fila, todos del
//     mismo alto). Debajo, una línea con lo que no vale cero de las áreas. Desde la letra AX1 pasa a listas.
//  3. Favoritos (hasta 4) en UNA fila, con su dato vivo: «5 por aprobar», «$297,134 por cerrar». Se editan con «Editar».
//  4. «Cuenta»: tu perfil (foto, nombre y puesto), Ayuda y Cerrar sesión.
//
// Las reglas viven en `ModulosRules`, el estado de las consultas en `ModulosModelo` y los favoritos en
// `ModulosFavoritosStore`. A dónde va cada módulo lo decide `CoreExtraDestination`.

/// A dónde se navega desde la lanzadera (se apila dentro del `NavigationStack` de la pestaña).
enum ModulosDestino: Hashable {
    case clientes
    case modulo(CoreExtraModule)
    case persona(id: Int, nombre: String)
    case cliente(id: Int)
    case cotizacion(id: Int)
    case perfil
}

struct ModulosView: View {
    let modules: [CoreExtraModule]
    /// Clientes (`erp-clientes`) vive aquí desde el rediseño v2.
    var showClientes: Bool = false
    /// La persona tiene la pestaña Actividades: la vertiente Operativo la abre.
    var tieneActividades: Bool = false
    var onAbrirActividades: () -> Void = {}

    @ObservedObject private var session = SessionStore.shared
    @StateObject private var favoritosStore = ModulosFavoritosStore()
    @StateObject private var modelo = ModulosModelo()
    @Environment(\.dynamicTypeSize) private var tamanoLetra
    @Environment(\.accessibilityReduceMotion) private var sinMovimiento
    @Environment(\.openURL) private var openURL

    @State private var consulta = ""
    @State private var editando = false
    @State private var destino: ModulosDestino?
    @State private var confirmarSalida = false

    init(
        modules: [CoreExtraModule],
        showClientes: Bool = false,
        tieneActividades: Bool = false,
        onAbrirActividades: @escaping () -> Void = {}
    ) {
        self.modules = modules
        self.showClientes = showClientes
        self.tieneActividades = tieneActividades
        self.onAbrirActividades = onAbrirActividades
    }

    // MARK: Estado derivado

    /// Solo lo que el rol abre y que ya tiene pantalla nativa (nada de fichas «en la web»).
    private var visibles: [ModulosRules.Modulo] {
        let nativos = modules.filter { CoreExtraDestination.tienePantallaNativa($0) }
        return ModulosRules.visibles(extras: nativos, tieneClientes: showClientes)
    }

    /// Los cuadros grandes (Proyectos, Servicios, Operativo) de quien lleva Proyectos o Clientes.
    private var vertientes: [ModulosRules.CuadroVertiente] {
        ModulosRules.vertientes(visibles: visibles, tieneActividades: tieneActividades)
    }

    private var rol: RolDelMenu { RolDelMenu.de(session.currentUser) }

    private var usaLista: Bool { ModulosRules.usaLista(tamano: tamanoLetra) }

    private var favoritos: [ModulosRules.Modulo] {
        ModulosRules.favoritos(guardados: favoritosStore.favoritos, visibles: visibles)
    }

    private var clavesFavoritas: [String] { favoritos.map { $0.clave } }

    private var consultaLimpia: String { consulta.trimmingCharacters(in: .whitespacesAndNewlines) }

    private var enBusqueda: Bool { !consultaLimpia.isEmpty }

    /// Cambia cuando cambian los favoritos o los módulos del rol: vuelve a pedir las cifras.
    private var claveDeCifras: String {
        let favoritas = clavesFavoritas.joined(separator: ",")
        let delRol = modules.map { $0.rawValue }.joined(separator: ",")
        return favoritas + "|" + delRol
    }

    private var animacion: Animation? {
        sinMovimiento ? nil : .easeOut(duration: 0.18)
    }

    // MARK: Cuerpo

    var body: some View {
        NxPantallaGrande(
            titulo: "Módulos",
            refrescar: {
                await modelo.refrescar(favoritos: clavesFavoritas, extras: modules)
                await modelo.cargarVertientes(vertientes.map(\.vertiente))
            },
            accesorio: { avatarPerfil },
            content: { contenido }
        )
        .searchable(
            text: $consulta,
            placement: .navigationBarDrawer(displayMode: .always),
            prompt: "Módulo, cliente, folio o persona"
        )
        .navigationDestination(item: $destino) { abierto in
            vistaDestino(abierto)
        }
        .task(id: vertientes.map(\.id).joined(separator: ",")) {
            await modelo.cargarVertientes(vertientes.map(\.vertiente))
        }
        .task(id: claveDeCifras) {
            await modelo.cargarCifras(favoritos: clavesFavoritas, extras: modules)
        }
        .task(id: consulta) {
            await modelo.buscar(
                consulta: consulta,
                conClientes: showClientes,
                conCotizaciones: modules.contains(CoreExtraModule.cotizaciones)
            )
        }
        .alert("¿Cerrar sesión?", isPresented: $confirmarSalida) {
            Button("Cancelar", role: .cancel) {}
            Button("Cerrar sesión", role: .destructive) { AuthRepository.shared.logout() }
        } message: {
            Text("Tendrás que volver a entrar con tu correo y contraseña.")
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("modulos")
    }

    private var contenido: some View {
        VStack(alignment: .leading, spacing: NxSpacing.sectionGap) {
            if enBusqueda {
                resultados
            } else {
                bloqueDeModulos
                cuenta
                NxAppMetaFooter(mostrarPrivacidad: false, mostrarSoporte: false)
            }
        }
        .animation(animacion, value: enBusqueda)
        .animation(animacion, value: editando)
        .animation(animacion, value: clavesFavoritas)
    }

    /// Ola 2 (19-12-2026): la rejilla de módulos va PRIMERO y completa (las cuatro áreas y todos los módulos del rol, en
    /// un solo lenguaje: mosaico de color con su nombre debajo), de modo que cabe arriba del pliegue sin bajar. Debajo,
    /// una línea con lo que no vale cero de las áreas y, al final, los favoritos con su dato vivo en UNA fila.
    /// Con letra de accesibilidad todo pasa a listas (los mosaicos de cuatro columnas ya no caben).
    @ViewBuilder
    private var bloqueDeModulos: some View {
        if usaLista {
            if !vertientes.isEmpty && !editando {
                seccionVertientes
            }
            seccionFavoritos
            familias
        } else {
            rejilla
            seccionFavoritos
        }
        if visibles.isEmpty {
            NxEmptyState(
                title: "Sin módulos",
                subtitle: "Tu cuenta todavía no tiene módulos. Pídele a dirección que te los active.",
                systemImage: "square.grid.2x2"
            )
        }
    }

    // MARK: Cabecera

    /// Tu foto (o tus iniciales) junto al título: abre tu perfil. El mismo acceso está en «Cuenta».
    @ViewBuilder
    private var avatarPerfil: some View {
        if let user = session.currentUser {
            Button {
                NxHaptics.tick()
                destino = .perfil
            } label: {
                NxAvatar(nombre: user.nombre, url: user.avatarUrl, size: 40, estilo: .persona)
                    .frame(width: NxMetrics.minTap, height: NxMetrics.minTap)
                    .contentShape(Rectangle())
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityLabel("Tu perfil")
            .accessibilityIdentifier("modulos-perfil-avatar")
        }
    }

    // MARK: Rejilla (áreas + módulos)

    /// Una celda de la rejilla: un área (los cuadros grandes de antes) o un módulo.
    private enum CeldaRejilla: Identifiable {
        case area(ModulosRules.CuadroVertiente)
        case modulo(ModulosRules.Modulo)

        var id: String {
            switch self {
            case .area(let cuadro): return "area-" + cuadro.id
            case .modulo(let modulo): return "modulo-" + modulo.clave
            }
        }
    }

    /// Las áreas primero y luego los módulos por familia (el color de cada familia los agrupa a la vista). Los favoritos
    /// SÍ están: la fila de abajo les suma su dato vivo, no los reemplaza.
    /// Maqueta v4 (21-12): las áreas van arriba como tarjetas con su cifra; la rejilla de «Todos» lleva solo los módulos.
    private var celdasDeRejilla: [CeldaRejilla] {
        let abajo = ModulosRules.sinVertientes(visibles: visibles, vertientes: vertientes)
        let ordenados = ModulosRules.porFamilia(abajo).flatMap { $0.modulos }
        return ordenados.map { CeldaRejilla.modulo($0) }
    }

    /// El color de la cifra de cada área (el mismo del dibujo).
    private func colorDeArea(_ v: ModulosRules.Vertiente) -> Color {
        switch v {
        case .proyectos, .comercial: return Color(red: 59 / 255, green: 125 / 255, blue: 216 / 255)
        case .servicios: return Color(red: 124 / 255, green: 98 / 255, blue: 201 / 255)
        case .operativo: return Color(red: 230 / 255, green: 120 / 255, blue: 40 / 255)
        }
    }

    /// Una tarjeta de área: dibujo, nombre, la cifra principal grande y su etiqueta («4 · en obra»). Sin cifra, la frase.
    private func tarjetaArea(_ cuadro: ModulosRules.CuadroVertiente) -> some View {
        let partes = modelo.cifrasVertientes[cuadro.vertiente].map { CifrasDeVertientes.sinCeros($0.linea) } ?? []
        let primera = partes.first
        let corte = primera?.firstIndex(of: " ")
        let valor = corte.map { String(primera![..<$0]) }
        let etiqueta = corte.map { String(primera![primera!.index(after: $0)...]) } ?? cuadro.vertiente.frase
        let forma = RoundedRectangle(cornerRadius: 20, style: .continuous)
        return Button {
            abrirArea(cuadro)
        } label: {
            VStack(alignment: .leading, spacing: 4) {
                NxIconoTintado(clave: cuadro.vertiente.rawValue, lado: 40)
                    .padding(.bottom, 6)
                Text(cuadro.vertiente.titulo)
                    .font(.system(size: 15, weight: .semibold))
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                if let valor {
                    Text(valor)
                        .font(NxFont.titulo(28, relativeTo: .title2))
                        .monospacedDigit()
                        .foregroundStyle(colorDeArea(cuadro.vertiente))
                        .lineLimit(1)
                }
                Text(etiqueta)
                    .font(.system(size: 13))
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(valor == nil ? 3 : 1)
                    .minimumScaleFactor(0.85)
                    .fixedSize(horizontal: false, vertical: true)
            }
            .padding(12)
            .frame(maxWidth: .infinity, minHeight: 132, alignment: .topLeading)
            .nxVidrio()
            .contentShape(forma)
        }
        .buttonStyle(NxPressableStyle())
        .disabled(editando)
        .opacity(editando ? 0.4 : 1)
        .accessibilityIdentifier("modulos-vertiente-\(cuadro.vertiente.rawValue)")
        .accessibilityLabel("\(cuadro.vertiente.titulo), \(primera ?? cuadro.vertiente.frase)")
        .accessibilityHint("Abre \(cuadro.vertiente.titulo)")
    }

    @ViewBuilder
    private var filaDeAreas: some View {
        if !vertientes.isEmpty {
            if vertientes.count <= 3 {
                HStack(alignment: .top, spacing: 10) {
                    ForEach(vertientes) { tarjetaArea($0) }
                }
            } else {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(alignment: .top, spacing: 10) {
                        ForEach(vertientes) { tarjetaArea($0).frame(width: 118) }
                    }
                    .padding(.vertical, 2)
                }
            }
        }
    }

    private var rejilla: some View {
        let columnas = ModulosRules.columnasMosaico
        let filas = ModulosRules.partir(celdasDeRejilla, de: columnas)
        return VStack(alignment: .leading, spacing: 16) {
            filaDeAreas
            // Editando favoritos las estrellas están en la rejilla: la instrucción va junto a ellas.
            if editando {
                Text(ModulosRules.textoDeEdicion(cantidad: favoritos.count))
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.horizontal, 4)
            }
            Text("Todos")
                .font(NxFont.titulo(19, relativeTo: .title3))
                .foregroundStyle(NxColors.fg)
                .accessibilityAddTraits(.isHeader)
                .padding(.horizontal, 4)
            VStack(spacing: 10) {
                ForEach(Array(filas.enumerated()), id: \.offset) { _, fila in
                    HStack(alignment: .top, spacing: 8) {
                        ForEach(fila) { celda in
                            celdaDeRejilla(celda)
                        }
                        ForEach(0..<(columnas - fila.count), id: \.self) { _ in
                            Color.clear.frame(maxWidth: .infinity, maxHeight: 0)
                        }
                    }
                }
            }
            .padding(.vertical, 14)
            .padding(.horizontal, 6)
            .nxVidrio()
        }
    }

    @ViewBuilder
    private func celdaDeRejilla(_ celda: CeldaRejilla) -> some View {
        switch celda {
        case .area(let cuadro):
            celdaArea(cuadro)
        case .modulo(let modulo):
            celdaMosaico(modulo)
        }
    }

    /// Un área en la rejilla: el mismo mosaico y la misma letra que un módulo, con su color de la web.
    private func celdaArea(_ cuadro: ModulosRules.CuadroVertiente) -> some View {
        let dato = modelo.cifrasVertientes[cuadro.vertiente].flatMap { CifrasDeVertientes.lineaSinCeros($0.linea) }
        return Button {
            abrirArea(cuadro)
        } label: {
            VStack(spacing: 6) {
                if NxIconoColor.tiene(cuadro.vertiente.rawValue) {
                    NxIconoColorCuadro(clave: cuadro.vertiente.rawValue, lado: 56)
                } else {
                    ModulosMosaico(tinta: cuadro.tinta, simbolo: cuadro.icono, lado: 52)
                }
                Text(cuadro.vertiente.titulo)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        // Editando favoritos las áreas no se eligen: se atenúan y no abren nada.
        .disabled(editando)
        .opacity(editando ? 0.4 : 1)
        .accessibilityIdentifier("modulos-vertiente-\(cuadro.vertiente.rawValue)")
        .accessibilityLabel("\(cuadro.vertiente.titulo), \(dato ?? cuadro.vertiente.frase)")
        .accessibilityHint("Abre \(cuadro.vertiente.titulo)")
    }

    private func abrirArea(_ cuadro: ModulosRules.CuadroVertiente) {
        NxHaptics.tick()
        OperativoRules.areaPedida = OperativoRules.area(deTarjeta: cuadro.vertiente)
        if let modulo = cuadro.modulo {
            destino = destinoDe(modulo)
        } else {
            onAbrirActividades()
        }
    }

    /// «2 en obra · 3 tickets abiertos · 1 venta abierta»: lo que no vale cero de las áreas, en una línea. Primero la
    /// cifra principal de cada área y luego las demás, hasta cinco.
    private var cifrasDeAreas: [NxCifraEnLinea] {
        let porArea: [[NxCifraEnLinea]] = vertientes.map { cuadro in
            guard let cifras = modelo.cifrasVertientes[cuadro.vertiente] else { return [] }
            var lista: [NxCifraEnLinea] = []
            for (indice, parte) in CifrasDeVertientes.sinCeros(cifras.linea).enumerated() {
                guard let corte = parte.firstIndex(of: " ") else { continue }
                lista.append(NxCifraEnLinea(
                    id: "\(cuadro.id)-\(indice)",
                    valor: String(parte[..<corte]),
                    etiqueta: String(parte[parte.index(after: corte)...])
                ))
            }
            return lista
        }
        var salida: [NxCifraEnLinea] = []
        var nivel = 0
        while salida.count < 5, porArea.contains(where: { nivel < $0.count }) {
            for lista in porArea where nivel < lista.count && salida.count < 5 {
                salida.append(lista[nivel])
            }
            nivel += 1
        }
        return salida
    }

    // MARK: Vertientes (letra de accesibilidad: una fila grande por área)

    /// Un renglón por área, de lado a lado: mosaico de 48, el nombre y lo que no vale cero.
    private var seccionVertientes: some View {
        VStack(spacing: 8) {
            ForEach(vertientes) { cuadro in
                filaDeVertiente(cuadro)
            }
        }
    }

    private func filaDeVertiente(_ cuadro: ModulosRules.CuadroVertiente) -> some View {
        let forma = RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous)
        let cifras = modelo.cifrasVertientes[cuadro.vertiente]
        // Sin ceros (Ola 2): «0 en obra · 0 por cerrar · 0 en riesgo» no dice nada; si todo vale cero, la frase del área.
        let dato = cifras.flatMap { CifrasDeVertientes.lineaSinCeros($0.linea) } ?? cuadro.vertiente.frase
        return Button {
            abrirArea(cuadro)
        } label: {
            HStack(spacing: 16) {
                if NxIconoColor.tiene(cuadro.vertiente.rawValue) {
                    NxIconoColorCuadro(clave: cuadro.vertiente.rawValue, lado: 52)
                } else {
                    ModulosMosaico(tinta: cuadro.tinta, simbolo: cuadro.icono, lado: 48)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(cuadro.vertiente.titulo)
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                    Text(dato)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.fg2)
                        .monospacedDigit()
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right")
                    .font(.system(size: 14, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(16)
            .frame(maxWidth: .infinity, minHeight: 80, alignment: .leading)
            .background(NxColors.card, in: forma)
            .contentShape(forma)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("modulos-vertiente-\(cuadro.vertiente.rawValue)")
        .accessibilityLabel("\(cuadro.vertiente.titulo), \(dato)")
        .accessibilityHint("Abre \(cuadro.vertiente.titulo)")
    }

    // MARK: Favoritos

    @ViewBuilder
    private var seccionFavoritos: some View {
        if !favoritos.isEmpty || editando {
            VStack(alignment: .leading, spacing: 12) {
                NxSectionHeader(title: "Favoritos") { botonEditar }
                filaDeFavoritos
            }
        } else if !visibles.isEmpty {
            botonElegirFavoritos
        }
    }

    private var botonEditar: some View {
        Button {
            NxHaptics.tick()
            editando.toggle()
        } label: {
            Text(editando ? "Listo" : "Editar")
                .font(NxV2Type.cuerpoFuerte)
                .foregroundStyle(NxColors.brandText)
                .frame(minWidth: NxMetrics.minTap, minHeight: NxMetrics.minTap)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("modulos-editar")
        .accessibilityHint(editando ? "Termina de elegir favoritos" : "Elige hasta 4 módulos favoritos")
    }

    private var botonElegirFavoritos: some View {
        Button {
            NxHaptics.tick()
            editando = true
        } label: {
            Label("Elegir favoritos", systemImage: "star")
                .font(NxV2Type.secundarioFuerte)
                .foregroundStyle(NxColors.brandText)
                .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap, alignment: .leading)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("modulos-elegir-favoritos")
        .accessibilityHint("Elige hasta 4 módulos para tenerlos arriba, con su cifra del día")
    }

    /// Los favoritos en UNA fila (Ola 2): con uno o dos, repartidos a lo ancho y del mismo alto; con tres o cuatro, la fila
    /// se desliza hacia un lado (la tarjeta de 168 deja ver la siguiente). Con letra de accesibilidad, una columna.
    @ViewBuilder
    private var filaDeFavoritos: some View {
        if usaLista {
            VStack(spacing: 10) {
                ForEach(favoritos) { modulo in
                    tarjetaFavorito(modulo)
                }
            }
        } else if favoritos.count <= 2 {
            HStack(alignment: .top, spacing: 10) {
                ForEach(favoritos) { modulo in
                    tarjetaFavorito(modulo)
                }
                if favoritos.count == 1 {
                    Color.clear.frame(maxWidth: .infinity, maxHeight: 0)
                }
            }
            .fixedSize(horizontal: false, vertical: true)
        } else {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(alignment: .top, spacing: 10) {
                    ForEach(favoritos) { modulo in
                        tarjetaFavorito(modulo)
                            .frame(width: 168)
                    }
                }
                .fixedSize(horizontal: false, vertical: true)
            }
            // La fila llega al borde de la pantalla al deslizarse (no se corta en el margen de 16).
            .scrollClipDisabled()
        }
    }

    /// Favorito: mosaico de 40 a la izquierda; a la derecha el nombre y su dato del día (17 seminegrita, centavos chicos) o,
    /// sin dato vivo, lo que hace el módulo. Todas del mismo alto.
    @ViewBuilder
    private func tarjetaFavorito(_ modulo: ModulosRules.Modulo) -> some View {
        let cifra = modelo.cifras[modulo.clave]
        let forma = RoundedRectangle(cornerRadius: NxAgrupadaMedidas.radio, style: .continuous)
        Button {
            tocar(modulo)
        } label: {
            HStack(alignment: .center, spacing: 10) {
                ModulosMosaico(tinta: ModulosRules.tinta(de: modulo), simbolo: modulo.icono, lado: 40)
                VStack(alignment: .leading, spacing: 1) {
                    Text(modulo.etiqueta)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                    datoDeFavorito(modulo)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if editando {
                    estrella(activa: true, lado: 28)
                }
            }
            .padding(12)
            .frame(maxWidth: .infinity, minHeight: 72, maxHeight: .infinity, alignment: .leading)
            .background(NxColors.card, in: forma)
            .contentShape(forma)
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("modulos-favorito-\(modulo.clave)")
        .accessibilityLabel(ModulosRules.descripcion(modulo, cifra: editando ? nil : cifra, favorito: true))
        .accessibilityHint(editando ? "Quita de favoritos" : "Abre el módulo")
        .accessibilityAction(named: Text("Quitar de favoritos")) { alternar(modulo) }
    }

    @ViewBuilder
    private func datoDeFavorito(_ modulo: ModulosRules.Modulo) -> some View {
        if let cifra = modelo.cifras[modulo.clave] {
            VStack(alignment: .leading, spacing: 0) {
                NxDinero.total(cifra.valor)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                Text(cifra.pie)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.muted)
                    .lineLimit(1)
            }
        } else if modelo.cargandoCifras && ModulosRules.tieneCifraViva(modulo) {
            VStack(alignment: .leading, spacing: 4) {
                NxSkeletonBlock(height: 18, cornerRadius: NxRadius.s)
                    .frame(width: 64)
                NxSkeletonBlock(height: 12, cornerRadius: NxRadius.s)
                    .frame(width: 80)
            }
        } else {
            Text(ModulosRules.resumen(modulo, rol: rol))
                .font(NxV2Type.nota)
                .foregroundStyle(NxColors.muted)
                .lineLimit(2)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    // MARK: Familias (letra de accesibilidad)

    /// Letra grande: una lista por familia (los mosaicos de cuatro columnas ya no caben). Con letra normal la rejilla de
    /// arriba (`rejilla`) ya trae todos los módulos.
    @ViewBuilder
    private var familias: some View {
        // Lo que ya abre un cuadro grande no se repite en la lista.
        let abajo = ModulosRules.sinVertientes(visibles: visibles, vertientes: vertientes)
        let restantes = ModulosRules.restantes(visibles: abajo, favoritos: favoritos, editando: editando)
        let grupos = ModulosRules.porFamilia(restantes)
        ForEach(grupos) { grupo in
            listaDeFamilia(grupo)
        }
    }

    /// Un módulo de la rejilla: mosaico de 52 con glifo blanco y la etiqueta de 13 en una línea (todos del mismo alto).
    @ViewBuilder
    private func celdaMosaico(_ modulo: ModulosRules.Modulo) -> some View {
        let esFavorito = clavesFavoritas.contains(modulo.clave)
        Button {
            tocar(modulo)
        } label: {
            VStack(spacing: 6) {
                ZStack(alignment: .topTrailing) {
                    if NxIconoColor.tiene(modulo.extra?.rawValue) {
                        NxIconoColorCuadro(clave: modulo.extra?.rawValue ?? "", lado: 56)
                    } else {
                        ModulosMosaico(tinta: ModulosRules.tinta(de: modulo), simbolo: modulo.icono, lado: 52)
                    }
                    if editando {
                        estrella(activa: esFavorito, lado: 24)
                            .offset(x: 8, y: -8)
                    }
                }
                Text(modulo.etiquetaCorta)
                    .font(NxV2Type.nota)
                    .foregroundStyle(NxColors.fg)
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 4)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier(editando && esFavorito ? "modulos-editar-\(modulo.clave)" : "modulos-\(modulo.clave)")
        .accessibilityLabel(ModulosRules.descripcion(modulo, cifra: nil, favorito: esFavorito))
        .accessibilityHint(textoDeAyuda(esFavorito: esFavorito))
        .accessibilityAction(named: Text(esFavorito ? "Quitar de favoritos" : "Añadir a favoritos")) { alternar(modulo) }
    }

    private func listaDeFamilia(_ grupo: ModulosRules.Grupo) -> some View {
        NxAgrupada(titulo: grupo.familia.titulo) {
            ForEach(Array(grupo.modulos.enumerated()), id: \.element.id) { indice, modulo in
                if indice > 0 { NxAgrupadaDivisor() }
                filaDeModulo(modulo)
            }
        }
    }

    /// El mismo módulo en la lista de letra grande: mosaico de 40, nombre, lo que hace y flecha (o estrella).
    private func filaDeModulo(_ modulo: ModulosRules.Modulo) -> some View {
        let esFavorito = clavesFavoritas.contains(modulo.clave)
        return NxFila(
            titulo: modulo.etiqueta,
            subtitulo: ModulosRules.resumen(modulo, rol: rol),
            chevron: !editando,
            onClick: { tocar(modulo) },
            leading: { ModulosMosaico(tinta: ModulosRules.tinta(de: modulo), simbolo: modulo.icono, lado: 40) },
            trailing: {
                if editando {
                    estrella(activa: esFavorito, lado: 28)
                }
            }
        )
        .accessibilityIdentifier(editando && esFavorito ? "modulos-editar-\(modulo.clave)" : "modulos-\(modulo.clave)")
        .accessibilityLabel(ModulosRules.descripcion(modulo, cifra: nil, favorito: esFavorito))
        .accessibilityHint(textoDeAyuda(esFavorito: esFavorito))
        .accessibilityAction(named: Text(esFavorito ? "Quitar de favoritos" : "Añadir a favoritos")) { alternar(modulo) }
    }

    private func textoDeAyuda(esFavorito: Bool) -> String {
        if editando { return esFavorito ? "Quita de favoritos" : "Añade a favoritos" }
        return "Abre el módulo"
    }

    /// La estrella del modo «Editar»: llena (ámbar) si es favorito, de contorno si no.
    private func estrella(activa: Bool, lado: CGFloat) -> some View {
        Image(systemName: activa ? "star.fill" : "star")
            .font(.system(size: lado * 0.6, weight: .semibold))
            .foregroundStyle(activa ? NxColors.warning : NxColors.muted)
            .frame(width: lado, height: lado)
            .background(NxColors.card, in: Circle())
            .accessibilityHidden(true)
    }

    // MARK: Resultados de la búsqueda

    @ViewBuilder
    private var resultados: some View {
        let locales = ModulosRules.resultadosDeModulos(visibles, consulta: consulta, rol: rol)
        let grupos = ModulosRules.agruparResultados(locales + modelo.remotos)
        if grupos.isEmpty {
            if modelo.buscando {
                estadoBuscando
            } else {
                NxEmptyState(
                    title: "Sin resultados",
                    subtitle: "Nada coincide con «\(consultaLimpia)». Prueba con el nombre de un módulo, un cliente, un folio o una persona.",
                    systemImage: "magnifyingglass",
                    actionLabel: "Borrar búsqueda",
                    onAction: { consulta = "" }
                )
            }
        } else {
            ForEach(grupos) { grupo in
                grupoDeResultados(grupo)
            }
            if modelo.buscando {
                estadoBuscando
            }
        }
    }

    private var estadoBuscando: some View {
        HStack(spacing: 10) {
            ProgressView()
                .tint(NxColors.brand)
            Text("Buscando…")
                .font(NxV2Type.secundario)
                .foregroundStyle(NxColors.muted)
        }
        .frame(maxWidth: .infinity, minHeight: NxMetrics.minTap, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("Buscando")
        .accessibilityIdentifier("modulos-buscando")
    }

    private func grupoDeResultados(_ grupo: ModulosRules.GrupoResultados) -> some View {
        NxAgrupada(titulo: grupo.tipo.titulo) {
            ForEach(Array(grupo.resultados.enumerated()), id: \.element.id) { indice, resultado in
                if indice > 0 { NxAgrupadaDivisor() }
                filaDeResultado(resultado)
            }
        }
    }

    private func filaDeResultado(_ resultado: ModulosRules.Resultado) -> some View {
        NxFila(
            titulo: resultado.titulo,
            subtitulo: resultado.detalle,
            chevron: true,
            onClick: { abrir(resultado) },
            leading: { iconoDeResultado(resultado) },
            trailing: { EmptyView() }
        )
        .accessibilityLabel(ModulosRules.descripcion(resultado))
        .accessibilityHint("Abre el resultado")
        .accessibilityIdentifier("modulos-resultado-\(resultado.clave)")
    }

    @ViewBuilder
    private func iconoDeResultado(_ resultado: ModulosRules.Resultado) -> some View {
        switch resultado.tipo {
        case .modulo:
            if let modulo = ModulosRules.porClave(resultado.clave) {
                ModulosMosaico(tinta: ModulosRules.tinta(de: modulo), simbolo: modulo.icono, lado: 40)
            }
        case .persona:
            NxAvatar(nombre: resultado.titulo, size: 40, estilo: .persona)
        case .cliente:
            ModulosMosaico(tinta: ModulosRules.tintaDe(ModulosRules.claveClientes), simbolo: "person.2", lado: 40)
        case .cotizacion:
            ModulosMosaico(
                tinta: ModulosRules.tintaDe(CoreExtraModule.cotizaciones.rawValue),
                simbolo: "doc.text",
                lado: 40
            )
        }
    }

    // MARK: Cuenta

    /// «Cuenta»: tu perfil como primera fila, Ayuda (abre la página de contacto) y Cerrar sesión con la misma
    /// confirmación que Mi perfil (`AuthRepository.logout`). Rojo de texto solo en la fila destructiva.
    private var cuenta: some View {
        NxAgrupada(titulo: "Cuenta") {
            if let user = session.currentUser {
                filaDePerfil(user)
                NxAgrupadaDivisor()
            }
            Button {
                openURL(NxAppMeta.soporteURL)
            } label: {
                ModulosFilaCuenta(
                    systemImage: "questionmark.circle",
                    titulo: "Ayuda",
                    resumen: "Contacto y soporte",
                    trailingSymbol: "arrow.up.right"
                )
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityIdentifier("modulos-ayuda")
            .accessibilityHint("Abre la página de contacto")
            NxAgrupadaDivisor()
            Button {
                confirmarSalida = true
            } label: {
                ModulosFilaCuenta(
                    systemImage: "rectangle.portrait.and.arrow.right",
                    titulo: "Cerrar sesión",
                    resumen: "",
                    tint: NxColors.dangerText,
                    tituloColor: NxColors.dangerText,
                    trailingSymbol: nil
                )
            }
            .buttonStyle(NxPressableStyle())
            .accessibilityIdentifier("modulos-cerrar-sesion")
        }
    }

    private func puesto(de user: SessionUser) -> String {
        MyProfileView.rolLegible(
            esSuperAdmin: user.isSuperAdmin,
            esCliente: user.isClient,
            esSucursal: user.isBranchUser,
            puestoPerfil: nil,
            rolSesion: user.role
        )
    }

    private func filaDePerfil(_ user: SessionUser) -> some View {
        Button {
            NxHaptics.tick()
            destino = .perfil
        } label: {
            HStack(alignment: .center, spacing: 12) {
                NxAvatar(nombre: user.nombre, url: user.avatarUrl, size: 48, estilo: .persona)
                VStack(alignment: .leading, spacing: 2) {
                    Text(user.nombre.isEmpty ? "Tu cuenta" : user.nombre)
                        .font(NxV2Type.cuerpoFuerte)
                        .foregroundStyle(NxColors.fg)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    Text(puesto(de: user))
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.screenH)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity, minHeight: 68, alignment: .leading)
            .contentShape(Rectangle())
        }
        .buttonStyle(NxPressableStyle())
        .accessibilityIdentifier("modulos-perfil")
        .accessibilityHint("Abre tu perfil")
    }

    // MARK: Acciones

    /// Fuera de edición abre el módulo; en edición marca o desmarca el favorito.
    private func tocar(_ modulo: ModulosRules.Modulo) {
        if editando {
            alternar(modulo)
        } else {
            NxHaptics.tick()
            destino = destinoDe(modulo)
        }
    }

    private func destinoDe(_ modulo: ModulosRules.Modulo) -> ModulosDestino {
        if let extra = modulo.extra { return .modulo(extra) }
        return .clientes
    }

    /// Marca o desmarca (hasta 4). Si ya hay cuatro, no cabe: háptico de aviso y lo dice a VoiceOver.
    private func alternar(_ modulo: ModulosRules.Modulo) {
        let resultado = ModulosRules.alternarFavorito(actuales: clavesFavoritas, clave: modulo.clave)
        if resultado.cupo {
            NxHaptics.tick()
            favoritosStore.guardar(resultado.lista)
        } else {
            NxHaptics.rechazo()
            UIAccessibility.post(
                notification: .announcement,
                argument: ModulosRules.textoDeEdicion(cantidad: ModulosRules.maxFavoritos)
            )
        }
    }

    private func abrir(_ resultado: ModulosRules.Resultado) {
        NxHaptics.tick()
        switch resultado.tipo {
        case .modulo:
            if let modulo = ModulosRules.porClave(resultado.clave) {
                destino = destinoDe(modulo)
            }
        case .persona:
            destino = .persona(id: resultado.idNumero, nombre: resultado.titulo)
        case .cliente:
            destino = .cliente(id: resultado.idNumero)
        case .cotizacion:
            destino = .cotizacion(id: resultado.idNumero)
        }
    }

    @ViewBuilder
    private func vistaDestino(_ abierto: ModulosDestino) -> some View {
        switch abierto {
        case .clientes:
            ClientesHomeView()
                .nxBrandNavBar(title: CoreModule.clientes.title, modulo: ModulosRules.claveClientes)
        case .modulo(let modulo):
            CoreExtraDestination(module: modulo)
                .nxBrandNavBar(title: modulo.title, modulo: modulo.rawValue)
        case .persona(let id, let nombre):
            TeamMemberDetailView(userId: id, nombre: nombre, isSelf: String(id) == session.currentUser?.id)
                .nxBrandNavBar()
        case .cliente(let id):
            ClientesHomeView(initialClientId: id)
                .nxBrandNavBar(title: CoreModule.clientes.title)
        case .cotizacion(let id):
            CotizacionDetalleView(cotizacionId: id)
                .nxBrandNavBar(title: "Cotización")
        case .perfil:
            MyProfileView()
                .nxBrandNavBar(title: CoreModule.perfil.title)
        }
    }
}

// MARK: - Piezas

/// Mosaico de módulo: tinta de su familia (igual luminosidad en todas), glifo de línea BLANCO y radio continuo de
/// ~22 %. Lo usan la lanzadera, los resultados de la búsqueda y, con la misma tinta, quien muestre ese módulo.
struct ModulosMosaico: View {
    let tinta: NxTinta
    let simbolo: String
    var lado: CGFloat = 56

    var body: some View {
        Image(systemName: simbolo)
            // Ola 1: glifo en `.medium` (antes `.regular`): sobre la tinta más viva se lee más firme.
            .font(.system(size: lado * 0.46, weight: .medium))
            .foregroundStyle(Color.white)
            .frame(width: lado, height: lado)
            .background(tinta.relleno, in: RoundedRectangle(cornerRadius: lado * 0.22, style: .continuous))
            .accessibilityHidden(true)
    }
}

/// Fila de «Cuenta» (Ayuda y Cerrar sesión): baldosa de 40 con el icono de línea, nombre y, si lo hay, una línea
/// debajo. 56 pt de alto como mínimo; toda la fila se toca.
private struct ModulosFilaCuenta: View {
    let systemImage: String
    let titulo: String
    var resumen: String = ""
    var tint: Color = NxColors.fg2
    var tituloColor: Color = NxColors.fg
    var trailingSymbol: String? = "chevron.right"

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            NxIconBadge(systemName: systemImage, tint: tint, size: 40)
            VStack(alignment: .leading, spacing: 2) {
                Text(titulo)
                    .font(NxV2Type.cuerpo)
                    .foregroundStyle(tituloColor)
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                if !resumen.isEmpty {
                    Text(resumen)
                        .font(NxV2Type.secundario)
                        .foregroundStyle(NxColors.muted)
                        .multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            if let trailingSymbol {
                Image(systemName: trailingSymbol)
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
        }
        .padding(.horizontal, NxSpacing.screenH)
        .padding(.vertical, 10)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .contentShape(Rectangle())
    }
}
