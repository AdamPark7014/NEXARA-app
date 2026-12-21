import Foundation

// «Tu lugar» del Inicio (Adam, 20-12-2026): en qué posición está cada quien entre los de su rango, para que haya
// competencia sana. La regla vive en la API (`GET desempeno/mi-lugar?periodo=semana|mes`, `desempeno-reglas.ts`): aquí
// solo se lee y se presenta. Nunca llega el nombre ni el dato de otra persona: solo posición, total, promedio y el
// mejor índice. Espejo 1:1 de `apps/web/lib/inicio-lugar.ts` (`lecturaDeLugar`) y de `MiLugarReglas.kt` de Android;
// las pruebas (`MiLugarReglasTests`) copian los casos de `inicio-lugar.spec.ts`.

/// Respuesta de `GET desempeno/mi-lugar`. Todo es opcional salvo lo que la lectura necesita: una API vieja o una
/// respuesta a medias no tira la tarjeta, solo la esconde.
struct MiLugar: Decodable, Equatable {
    struct Tendencia: Decodable, Equatable {
        var indiceAnterior: Int?
        var delta: Int
        /// `sube` | `baja` | `igual`.
        var sentido: String

        init(indiceAnterior: Int?, delta: Int, sentido: String) {
            self.indiceAnterior = indiceAnterior
            self.delta = delta
            self.sentido = sentido
        }

        private enum CodingKeys: String, CodingKey { case indiceAnterior, delta, sentido }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            indiceAnterior = MiLugar.entero(c, .indiceAnterior)
            delta = MiLugar.entero(c, .delta) ?? 0
            sentido = (try? c.decodeIfPresent(String.self, forKey: .sentido)) ?? "igual"
        }
    }

    struct SinLugar: Decodable, Equatable {
        /// `no_se_mide` | `pocas_actividades`.
        var codigo: String
        var motivo: String?

        init(codigo: String, motivo: String?) {
            self.codigo = codigo
            self.motivo = motivo
        }

        private enum CodingKeys: String, CodingKey { case codigo, motivo }

        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: CodingKeys.self)
            codigo = (try? c.decodeIfPresent(String.self, forKey: .codigo)) ?? ""
            motivo = try? c.decodeIfPresent(String.self, forKey: .motivo)
        }
    }

    /// `semana` | `mes`.
    var periodo: String
    var desde: String
    var hasta: String
    /// `campo` | `mandos`…; nil = esta persona no compite (dirección, RH, gestora).
    var grupo: String?
    var tituloGrupo: String?
    var posicion: Int?
    var total: Int
    var indice: Int?
    var nivel: String?
    var promedioGrupo: Int?
    var mejorIndice: Int?
    var medidas: Int
    var minimoMedidas: Int
    var tendencia: Tendencia?
    var sinLugar: SinLugar?

    init(
        periodo: String = "semana",
        desde: String = "",
        hasta: String = "",
        grupo: String? = nil,
        tituloGrupo: String? = nil,
        posicion: Int? = nil,
        total: Int = 0,
        indice: Int? = nil,
        nivel: String? = nil,
        promedioGrupo: Int? = nil,
        mejorIndice: Int? = nil,
        medidas: Int = 0,
        minimoMedidas: Int = 3,
        tendencia: Tendencia? = nil,
        sinLugar: SinLugar? = nil
    ) {
        self.periodo = periodo
        self.desde = desde
        self.hasta = hasta
        self.grupo = grupo
        self.tituloGrupo = tituloGrupo
        self.posicion = posicion
        self.total = total
        self.indice = indice
        self.nivel = nivel
        self.promedioGrupo = promedioGrupo
        self.mejorIndice = mejorIndice
        self.medidas = medidas
        self.minimoMedidas = minimoMedidas
        self.tendencia = tendencia
        self.sinLugar = sinLugar
    }

    private enum CodingKeys: String, CodingKey {
        case periodo, desde, hasta, grupo, tituloGrupo, posicion, total, indice, nivel
        case promedioGrupo, mejorIndice, medidas, minimoMedidas, tendencia, sinLugar
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        periodo = (try? c.decodeIfPresent(String.self, forKey: .periodo)) ?? "semana"
        desde = (try? c.decodeIfPresent(String.self, forKey: .desde)) ?? ""
        hasta = (try? c.decodeIfPresent(String.self, forKey: .hasta)) ?? ""
        grupo = try? c.decodeIfPresent(String.self, forKey: .grupo)
        tituloGrupo = try? c.decodeIfPresent(String.self, forKey: .tituloGrupo)
        posicion = Self.entero(c, .posicion)
        total = Self.entero(c, .total) ?? 0
        indice = Self.entero(c, .indice)
        nivel = try? c.decodeIfPresent(String.self, forKey: .nivel)
        promedioGrupo = Self.entero(c, .promedioGrupo)
        mejorIndice = Self.entero(c, .mejorIndice)
        medidas = Self.entero(c, .medidas) ?? 0
        minimoMedidas = Self.entero(c, .minimoMedidas) ?? 3
        tendencia = try? c.decodeIfPresent(Tendencia.self, forKey: .tendencia)
        sinLugar = try? c.decodeIfPresent(SinLugar.self, forKey: .sinLugar)
    }

    /// Un número del API como entero: el índice ya llega redondeado, pero se tolera un decimal o un texto.
    fileprivate static func entero<K: CodingKey>(_ c: KeyedDecodingContainer<K>, _ clave: K) -> Int? {
        if let n = try? c.decodeIfPresent(Int.self, forKey: clave) { return n }
        if let d = try? c.decodeIfPresent(Double.self, forKey: clave), d.isFinite { return Int(d.rounded()) }
        if let s = try? c.decodeIfPresent(String.self, forKey: clave), let d = Double(s), d.isFinite { return Int(d.rounded()) }
        return nil
    }
}

enum MiLugarRepository {
    /// `GET desempeno/mi-lugar?periodo=semana|mes` (`@RBAC({})`: cualquiera con sesión). El 403 y los demás errores los
    /// maneja quien llama: la tarjeta simplemente no sale.
    static func cargar(periodo: DesempenoRules.Periodo) async throws -> MiLugar {
        let data = try await ApiClient.shared.get("desempeno/mi-lugar", query: ["periodo": periodo.rawValue])
        return try JSONDecoder().decode(MiLugar.self, from: data)
    }
}

enum MiLugarReglas {

    enum Sentido: String, Equatable {
        case sube
        case baja
        case igual
    }

    struct Cifra: Equatable {
        let etiqueta: String
        let valor: Int
        var destaca = false
    }

    struct TendenciaLeida: Equatable {
        /// «▲ 4 vs semana pasada» / «▼ 1 vs mes pasado» / «Igual que la semana pasada».
        let texto: String
        /// Lo que lee VoiceOver: «Subes 4 puntos contra la semana pasada».
        let lectura: String
        let sentido: Sentido
    }

    /// La barra: dónde cae el índice, el promedio y el mejor (0–100 %, con 100 de índice a la mitad).
    struct Barra: Equatable {
        let indice: Int
        let promedio: Int?
        let mejor: Int?
    }

    struct Lectura: Equatable {
        /// «3.º de 8», o «Sin lugar aún» si todavía no llega al mínimo de actividades medidas.
        let principal: String
        let conLugar: Bool
        /// Una línea que dice cómo va frente a su rango.
        let mensaje: String?
        let motivo: String?
        let cifras: [Cifra]
        let tendencia: TendenciaLeida?
        let barra: Barra?
    }

    /// «de 9 en Campo y soporte» (o «de 9» sin rango).
    static func deCuantos(_ l: MiLugar) -> String {
        guard let titulo = l.tituloGrupo, !titulo.isEmpty else { return "de \(l.total)" }
        return "de \(l.total) en \(titulo)"
    }

    /// «3.º».
    static func ordinal(_ n: Int) -> String { "\(n).º" }

    /// Ancho de una marca de la barra: 100 de índice cae a la mitad y no se sale de 4–100.
    static func ancho(_ n: Int) -> Int { max(4, min(100, n - 50)) }

    /// Qué mostrar. nil = la tarjeta no va (dirección, RH y quien no se mide no compiten; sin dato tampoco).
    static func lectura(_ l: MiLugar?) -> Lectura? {
        guard let l, let grupo = l.grupo, !grupo.isEmpty, l.sinLugar?.codigo != "no_se_mide" else { return nil }
        let anterior = l.periodo == "mes" ? "el mes pasado" : "la semana pasada"
        let anteriorCorto = l.periodo == "mes" ? "mes pasado" : "semana pasada"

        guard let posicion = l.posicion, let indice = l.indice, l.sinLugar == nil else {
            return Lectura(
                principal: "Sin lugar aún",
                conLugar: false,
                mensaje: nil,
                motivo: l.sinLugar?.motivo,
                cifras: [],
                tendencia: nil,
                barra: nil
            )
        }

        let promedio = l.promedioGrupo
        let mensaje: String?
        if l.total > 1 && posicion == 1 {
            mensaje = "Vas al frente de tu rango."
        } else if let promedio, l.total >= 2 {
            if indice > promedio {
                mensaje = "Estás arriba del promedio de tu rango."
            } else if indice < promedio {
                mensaje = "Estás por debajo del promedio de tu rango."
            } else {
                mensaje = "Vas justo en el promedio de tu rango."
            }
        } else {
            mensaje = nil
        }

        var tendencia: TendenciaLeida?
        if let t = l.tendencia {
            if t.sentido == "igual" {
                tendencia = TendenciaLeida(texto: "Igual que \(anterior)", lectura: "Igual que \(anterior)", sentido: .igual)
            } else {
                let sube = t.sentido == "sube"
                let magnitud = abs(t.delta)
                let puntos = "\(magnitud) \(magnitud == 1 ? "punto" : "puntos")"
                tendencia = TendenciaLeida(
                    texto: "\(sube ? "▲" : "▼") \(magnitud) vs \(anteriorCorto)",
                    lectura: "\(sube ? "Subes" : "Bajas") \(puntos) contra \(anterior)",
                    sentido: sube ? .sube : .baja
                )
            }
        }

        let hayMejor = l.mejorIndice != nil && l.total > 1
        var cifras = [Cifra(etiqueta: "Tu índice", valor: indice, destaca: true)]
        if let promedio { cifras.append(Cifra(etiqueta: "Promedio", valor: promedio)) }
        if hayMejor, let mejor = l.mejorIndice { cifras.append(Cifra(etiqueta: "El mejor", valor: mejor)) }

        return Lectura(
            principal: "\(ordinal(posicion)) de \(l.total)",
            conLugar: true,
            mensaje: mensaje,
            motivo: nil,
            cifras: cifras,
            tendencia: tendencia,
            barra: Barra(
                indice: ancho(indice),
                promedio: promedio.map { ancho($0) },
                mejor: hayMejor ? l.mejorIndice.map { ancho($0) } : nil
            )
        )
    }

    /// Lo que lee VoiceOver de la tarjeta, de una vez: «Tu lugar, Campo y soporte, esta semana: 3.º de 8. Estás arriba del
    /// promedio de tu rango. Tu índice 92, Promedio 85, El mejor 120. Subes 4 puntos contra la semana pasada».
    static func etiquetaVoz(_ lectura: Lectura, titulo: String?, periodo: DesempenoRules.Periodo) -> String {
        var partes = ["Tu lugar"]
        if let titulo, !titulo.isEmpty { partes.append(titulo) }
        partes.append(periodo == .mes ? "este mes" : "esta semana")
        var texto = partes.joined(separator: ", ") + ": " + lectura.principal + "."
        if let mensaje = lectura.mensaje { texto += " " + mensaje }
        if let motivo = lectura.motivo, !motivo.isEmpty { texto += " " + motivo }
        if !lectura.cifras.isEmpty {
            texto += " " + lectura.cifras.map { "\($0.etiqueta) \($0.valor)" }.joined(separator: ", ") + "."
        }
        if let tendencia = lectura.tendencia { texto += " " + tendencia.lectura + "." }
        return texto
    }
}
