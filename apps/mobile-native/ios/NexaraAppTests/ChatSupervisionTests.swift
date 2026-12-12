import XCTest
@testable import NexaraApp

/// Supervisión aparte (Adam, 12-12-2026): las conversaciones de otros y el canal de procesos no estorban en «Todos».
/// Paridad Android `ChatListFilterTest.supervisionVaAparteYNoEstorbaEnTodos`.
final class ChatSupervisionTests: XCTestCase {
    private func canal(_ id: Int, _ name: String, kind: String = "DIRECT", supervised: Bool = false) -> ChatChannelRow {
        ChatChannelRow(raw: ["id": id, "kind": kind, "name": name, "supervised": supervised])
    }

    private var lista: [ChatChannelRow] {
        [
            canal(1, "general", kind: "PUBLIC"),
            canal(2, "Luis"),
            canal(5, "Liz · Javier", supervised: true),
            canal(6, "Supervisión de Actividades", kind: "PUBLIC"),
        ]
    }

    private func ids(_ canales: [ChatChannelRow]) -> [Int64] { canales.map { $0.id } }

    func testSupervisionVaAparteYNoEstorbaEnTodos() {
        XCTAssertEqual(ids(ChatListFiltering.apply(lista, query: "", filter: .todos, favorites: [])), [1, 2])
        XCTAssertEqual(ids(ChatListFiltering.apply(lista, query: "", filter: .directos, favorites: [])), [2])
        XCTAssertEqual(ids(ChatListFiltering.apply(lista, query: "", filter: .supervision, favorites: [])), [5, 6])
        // Fijada a propósito, sí sale en Todos.
        XCTAssertEqual(ids(ChatListFiltering.apply(lista, query: "", filter: .todos, favorites: [6])), [1, 2, 6])
    }

    func testLaEtiquetaDelFiltro() {
        XCTAssertEqual(ChatListFilter.supervision.label, "Supervisión")
    }
}
