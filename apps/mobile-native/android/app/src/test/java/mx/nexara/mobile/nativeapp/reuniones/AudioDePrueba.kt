package mx.nexara.mobile.nativeapp.reuniones

/** Frames AAC «ADTS» inventados para probar el partidor en la JVM (el relleno nunca arranca con 0xFF). */
internal object AudioDePrueba {
    /** Un frame de [largo] bytes (incluye el encabezado de 7). */
    fun frame(largo: Int = 400, relleno: Int = 0x55): ByteArray {
        require(largo in 8..8191)
        val f = ByteArray(largo) { relleno.toByte() }
        f[0] = 0xFF.toByte()
        f[1] = 0xF1.toByte() // MPEG-4, sin CRC
        f[2] = 0x60
        f[3] = (0x40 or ((largo shr 11) and 0x03)).toByte()
        f[4] = ((largo shr 3) and 0xFF).toByte()
        f[5] = (((largo and 0x07) shl 5) or 0x1F).toByte()
        f[6] = 0xFC.toByte()
        return f
    }

    /** [n] frames sueltos; el tamaño cambia un poco de uno a otro, como el audio real. */
    fun frames(n: Int): List<ByteArray> = List(n) { i -> frame(largo = 300 + (i * 37) % 200, relleno = 0x10 + i % 0x40) }

    /** [n] frames seguidos en un solo arreglo. */
    fun cadena(n: Int): ByteArray = frames(n).fold(ByteArray(0)) { acc, f -> acc + f }
}
