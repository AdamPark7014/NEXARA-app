import SwiftUI

// «Anteriores» en Actividades (tanda 2 de «funciones que faltan», 20-12-2026): lo que la persona ya cerró, de los últimos
// 30 días y de a 20, con un botón «Ver más». Hasta hoy «Mis actividades» solo mostraba «Hechas hoy».
//
// El contrato es `GET me/activities?from=AAAA-MM-DD&to=AAAA-MM-DD&page=1&limit=20` (apps/api/src/me/anteriores-rango.ts):
// con `from` o `to` la API contesta la misma forma de siempre con las listas vacías y un bloque `anteriores` que trae la
// página (`data`, con las mismas filas que `open`), el total y las páginas. Los días son de México y el servidor completa
// lo que falte (`to` = hoy, `from` = `to` − 29); aquí se mandan los dos para que la pantalla diga qué rango enseña.

// MARK: - Modelo

/// El bloque `anteriores` de la respuesta de `me/activities`.
struct MyActivitiesAnteriores: Equatable {
    var from: String
    var to: String
    var page: Int
    var limit: Int
    var total: Int
    var totalPages: Int
    var data: [MyActivityItem]
}

extension MyActivitiesAnteriores: Decodable {
    private enum CodingKeys: String, CodingKey {
        case from, to, page, limit, total, totalPages, data
    }

    /// Todo opcional salvo la forma: una API que no manda un número deja la página en 1, nunca tumba la pantalla.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        from = (try? c.decode(String.self, forKey: .from)) ?? ""
        to = (try? c.decode(String.self, forKey: .to)) ?? ""
        page = (try? c.decode(Int.self, forKey: .page)) ?? 1
        limit = (try? c.decode(Int.self, forKey: .limit)) ?? ActividadesAnteriores.limitePorOmision
        total = (try? c.decode(Int.self, forKey: .total)) ?? 0
        totalPages = (try? c.decode(Int.self, forKey: .totalPages)) ?? 1
        data = try c.decodeIfPresent([MyActivityItem].self, forKey: .data) ?? []
    }
}

/// La respuesta completa: lo único que importa aquí es `anteriores` (las demás listas vienen vacías).
struct MyActivitiesAnterioresRespuesta: Decodable {
    let anteriores: MyActivitiesAnteriores?
}

// MARK: - Reglas

/// Reglas puras de «Anteriores» (se prueban en `ActividadesAnterioresTests`).
enum ActividadesAnteriores {

    /// Cuántos días atrás se mira por omisión, hoy incluido (igual que `ANTERIORES_DIAS_POR_OMISION` del API).
    static let diasPorOmision = 30
    /// Cuántas actividades por página (el API acepta hasta 100).
    static let limitePorOmision = 20
    static let limiteMaximo = 100

    /// Un rango de días de México, `AAAA-MM-DD`.
    struct Rango: Equatable {
        let from: String
        let to: String
    }

    /// Los últimos 30 días: `to` es hoy (en México, no en la zona del teléfono) y `from`, 29 días antes.
    static func rangoPorOmision(hoy: Date = NxClock.now) -> Rango {
        let atras = NxFormat.calendar.date(byAdding: .day, value: -(diasPorOmision - 1), to: hoy) ?? hoy
        return Rango(from: NxFormat.apiDay(atras), to: NxFormat.apiDay(hoy))
    }

    /// Los parámetros de la consulta: `page` desde 1 y `limit` entre 1 y 100 (como los valida el API).
    static func query(rango: Rango, page: Int, limit: Int = limitePorOmision) -> [String: String] {
        [
            "from": rango.from,
            "to": rango.to,
            "page": String(max(1, page)),
            "limit": String(min(max(1, limit), limiteMaximo)),
        ]
    }

    /// ¿Falta alguna página por traer?
    static func hayMas(pagina: Int, totalPaginas: Int) -> Bool {
        pagina < totalPaginas
    }

    /// Agrega la página nueva sin repetir lo que ya está (si algo se cerró mientras se leía, el corte entre páginas se
    /// mueve y una fila podría llegar dos veces) y conserva el orden del servidor.
    static func fusionar(_ actuales: [MyActivityItem], _ nuevas: [MyActivityItem]) -> [MyActivityItem] {
        var vistos = Set(actuales.map(\.id))
        var resultado = actuales
        for fila in nuevas where !vistos.contains(fila.id) {
            vistos.insert(fila.id)
            resultado.append(fila)
        }
        return resultado
    }

    // MARK: Textos

    /// Lo que dice el acceso desde «Mis actividades».
    static let textoAcceso = "Lo que cerraste en los últimos \(diasPorOmision) días"

    /// «21 nov al 20 dic»: el rango con el formato único de fechas de la app (el año solo si no es el actual).
    static func textoRango(_ rango: Rango) -> String {
        "\(NxFormat.fechaLegible(rango.from)) al \(NxFormat.fechaLegible(rango.to))"
    }

    /// «1 actividad cerrada» / «37 actividades cerradas».
    static func textoTotal(_ total: Int) -> String {
        total == 1 ? "1 actividad cerrada" : "\(NxFormat.integer(total)) actividades cerradas"
    }

    /// Nada que mostrar en el rango.
    static let vacioTitulo = "Sin actividades anteriores"
    static let vacioDetalle = "Aquí aparece lo que cierres durante los últimos \(diasPorOmision) días."

    /// El título del botón de abajo, con lo que falta: «Ver más (17 más)».
    static func textoVerMas(restantes: Int) -> String {
        restantes > 0 ? "Ver más (\(NxFormat.integer(restantes)))" : "Ver más"
    }

    /// Cuántas faltan por traer.
    static func restantes(total: Int, cargadas: Int) -> Int {
        max(0, total - cargadas)
    }

    // MARK: Cada fila

    /// «Clínica Santa Elena · AN-0156» (cliente o proyecto, y el folio). Vacío si no hay ninguno.
    static func contexto(_ a: MyActivityItem) -> String {
        let lugar = ActividadesTexto.limpio(a.cliente) ?? ActividadesTexto.limpio(a.proyecto)
        return [lugar, ActividadesTexto.limpio(a.anNumber)].compactMap { $0 }.joined(separator: " · ")
    }

    /// Cuándo se cerró: «ayer 18:11» o «lun 14 dic 09:30». Una «No cumplida» nunca se finalizó y no trae fecha de cierre:
    /// dice su estado.
    static func cierreTexto(_ a: MyActivityItem, ahora: Date = NxClock.now) -> String {
        let cierre = ActividadesTexto.cuandoMx(a.fechaFinalizacion, ahora: ahora)
        if !cierre.isEmpty { return cierre }
        return CoreStatusUI.estatus(a.estatus).label
    }

    /// El estado, solo cuando no es el normal: «Terminada» ya lo dice la palomita; «No cumplida» o «Cancelada» no.
    static func estadoAparte(_ a: MyActivityItem) -> String? {
        let etiqueta = CoreStatusUI.estatus(a.estatus).label
        return etiqueta == "Terminada" ? nil : etiqueta
    }
}

// MARK: - Datos

extension CoreRepository {
    /// `GET me/activities` con rango y página. Sin el bloque `anteriores` (una API anterior que ignora `from` y `to`) la
    /// lista queda vacía: nada se inventa con la cola de hoy.
    func actividadesAnteriores(
        rango: ActividadesAnteriores.Rango,
        page: Int,
        limit: Int = ActividadesAnteriores.limitePorOmision
    ) async throws -> MyActivitiesAnteriores {
        let data = try await ApiClient.shared.get(
            "me/activities",
            query: ActividadesAnteriores.query(rango: rango, page: page, limit: limit)
        )
        if CoreRepository.isQueuedOffline(data) { throw CoreError.queuedOffline }
        do {
            let respuesta = try JSONDecoder().decode(MyActivitiesAnterioresRespuesta.self, from: data)
            return respuesta.anteriores ?? MyActivitiesAnteriores(
                from: rango.from, to: rango.to, page: page, limit: limit, total: 0, totalPages: 1, data: []
            )
        } catch {
            throw ApiError.decoding(error)
        }
    }
}

// MARK: - Pantalla

/// «Anteriores»: las actividades que ya cerraste en los últimos 30 días, de a 20. Cada fila abre su detalle (la misma
/// ruta que «Hechas hoy»). Jalar para actualizar vuelve a la primera página.
struct AnterioresActividadesView: View {
    let myId: Int?

    @State private var rango = ActividadesAnteriores.rangoPorOmision()
    @State private var items: [MyActivityItem] = []
    /// La última página que ya se trajo (0 = ninguna).
    @State private var pagina = 0
    @State private var totalPaginas = 1
    @State private var total = 0
    @State private var cargando = true
    @State private var cargandoMas = false
    @State private var error: String?
    /// Un fallo con filas ya en pantalla: se dice arriba y se deja lo que se veía.
    @State private var aviso: String?
    @State private var ruta: ActividadesRuta?

    private var estado: ActividadesPantalla {
        .de(cargando: cargando && items.isEmpty, error: error, hayDatos: !items.isEmpty)
    }

    private var hayMas: Bool {
        ActividadesAnteriores.hayMas(pagina: pagina, totalPaginas: totalPaginas)
    }

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: NxSpacing.listGap) {
                switch estado {
                case .cargando:
                    NxSkeletonList(itemCount: 5, itemHeight: 64)
                case .error:
                    NxErrorBlock(message: error) { Task { await recargar() } }
                case .vacio:
                    NxEmptyState(
                        title: ActividadesAnteriores.vacioTitulo,
                        subtitle: ActividadesAnteriores.vacioDetalle,
                        systemImage: "clock.arrow.circlepath"
                    )
                case .contenido:
                    contenido
                }
                Color.clear.frame(height: NxSpacing.sectionGap)
            }
            .padding(NxSpacing.screenH)
        }
        .background(NxFondoProfundo().ignoresSafeArea())
        .nxRecargable { await recargar() }
        .task { await primeraCarga() }
        .navigationDestination(item: $ruta) { destino in
            destino.destino(myId: myId)
        }
    }

    // MARK: Contenido

    @ViewBuilder
    private var contenido: some View {
        NxDenseSectionHeader(
            title: ActividadesAnteriores.textoRango(rango),
            hint: ActividadesAnteriores.textoTotal(total)
        )
        if let aviso {
            Text(aviso)
                .font(NxType.bodySmall)
                .foregroundStyle(NxColors.dangerText)
                .fixedSize(horizontal: false, vertical: true)
        }
        VStack(spacing: 0) {
            ForEach(Array(items.enumerated()), id: \.element.id) { indice, a in
                if indice > 0 { NxInsetDivider() }
                fila(a)
            }
        }
        .background(NxColors.card)
        .clipShape(RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: NxRadius.l, style: .continuous)
                .strokeBorder(NxColors.border, lineWidth: 1)
        )
        if hayMas {
            NxSecondaryButton(
                ActividadesAnteriores.textoVerMas(restantes: ActividadesAnteriores.restantes(total: total, cargadas: items.count)),
                loading: cargandoMas,
                enabled: !cargandoMas,
                fullWidth: true
            ) {
                Task { await cargarMas() }
            }
            .accessibilityIdentifier("anteriores-ver-mas")
        }
    }

    private func fila(_ a: MyActivityItem) -> some View {
        let cierre = ActividadesAnteriores.cierreTexto(a)
        let contexto = ActividadesAnteriores.contexto(a)
        let noCumplida = CoreStatusUI.esNoCumplida(a.estatus)
        return Button {
            ruta = .actividad(id: a.id, tab: nil)
        } label: {
            HStack(alignment: .center, spacing: 10) {
                Image(systemName: noCumplida ? "xmark.circle" : "checkmark.circle")
                    .font(.system(size: 17, weight: .regular))
                    .foregroundStyle(noCumplida ? NxColors.dangerText : NxColors.successText)
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(a.displayTitle)
                        .font(NxType.titleSmall)
                        .foregroundStyle(NxColors.fg)
                        .lineLimit(2)
                        .multilineTextAlignment(.leading)
                    if !contexto.isEmpty {
                        Text(contexto)
                            .font(NxType.bodySmall)
                            .foregroundStyle(NxColors.muted)
                            .lineLimit(1)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                VStack(alignment: .trailing, spacing: 2) {
                    Text(cierre)
                        .font(NxType.bodySmall)
                        .monospacedDigit()
                        .foregroundStyle(NxColors.muted)
                        .lineLimit(1)
                    if let aparte = ActividadesAnteriores.estadoAparte(a), aparte != cierre {
                        Text(aparte)
                            .font(NxType.labelMedium)
                            .foregroundStyle(CoreStatusUI.estatus(a.estatus).color ?? NxColors.muted)
                            .lineLimit(1)
                    }
                }
                Image(systemName: "chevron.right")
                    .font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(NxColors.muted)
                    .accessibilityHidden(true)
            }
            .padding(.horizontal, NxSpacing.m)
            .padding(.vertical, 10)
            .frame(minHeight: NxMetrics.minTap)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityHint("Abre el detalle de la actividad")
    }

    // MARK: Datos

    /// Solo la primera vez que aparece la pantalla: al volver del detalle no se pierde la página en que iba.
    @MainActor
    private func primeraCarga() async {
        guard pagina == 0 else { return }
        await recargar()
    }

    /// Vuelve a la primera página con el rango de hoy.
    @MainActor
    private func recargar() async {
        let nuevo = ActividadesAnteriores.rangoPorOmision()
        do {
            let respuesta = try await CoreRepository.shared.actividadesAnteriores(rango: nuevo, page: 1)
            rango = nuevo
            items = ActividadesAnteriores.fusionar([], respuesta.data)
            pagina = 1
            totalPaginas = max(1, respuesta.totalPages)
            total = respuesta.total
            error = nil
            aviso = nil
        } catch {
            if Task.isCancelled { return }
            let mensaje = error.toUserMessage(fallback: "No se pudieron cargar tus actividades anteriores")
            if items.isEmpty { self.error = mensaje } else { aviso = mensaje }
        }
        cargando = false
    }

    /// La página que sigue, con el mismo rango de la primera.
    @MainActor
    private func cargarMas() async {
        guard !cargandoMas, hayMas else { return }
        cargandoMas = true
        defer { cargandoMas = false }
        let siguiente = pagina + 1
        do {
            let respuesta = try await CoreRepository.shared.actividadesAnteriores(rango: rango, page: siguiente)
            items = ActividadesAnteriores.fusionar(items, respuesta.data)
            pagina = siguiente
            totalPaginas = max(1, respuesta.totalPages)
            total = respuesta.total
            aviso = nil
        } catch {
            if Task.isCancelled { return }
            aviso = error.toUserMessage(fallback: "No se pudo cargar más")
        }
    }
}
