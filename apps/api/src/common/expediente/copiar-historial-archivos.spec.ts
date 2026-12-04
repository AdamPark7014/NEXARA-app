import { readFileSync } from 'fs';
import { join } from 'path';
import { SQL_COPIA_IDA, SQL_COPIA_VUELTA } from './copiar-historial';

/**
 * Los archivos listos para `psql` (PILOTO.md 7.3.1) deben llevar exactamente las constantes del código, dentro de
 * una transacción. Si alguien cambia la constante y no el archivo, esta prueba falla.
 */
const leer = (nombre: string) => readFileSync(join(__dirname, '../../../scripts', nombre), 'utf8').replace(/\r\n/g, '\n');

describe('archivos .sql de las copias del Historial', () => {
  it.each([
    ['copiar-historial-exp.sql', SQL_COPIA_IDA],
    ['devolver-historial-exp.sql', SQL_COPIA_VUELTA],
  ])('%s = BEGIN; constante; COMMIT;', (archivo, sql) => {
    const texto = leer(archivo);
    const cuerpo = texto.split('\n').filter((l) => !l.startsWith('--')).join('\n');
    expect(cuerpo.trim()).toBe(`BEGIN;\n${sql};\nCOMMIT;`);
  });
});
