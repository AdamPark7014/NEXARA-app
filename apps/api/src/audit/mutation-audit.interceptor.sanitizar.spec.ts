import { lastValueFrom, of, throwError } from 'rxjs';
import {
  llavesSecretasDeLaRuta,
  MutationAuditInterceptor,
  normalizarRutaParaBitacora,
  omiteCuerpoEnBitacora,
  sanitizarCuerpoParaBitacora,
} from './mutation-audit.interceptor';

describe('bitácora de mutaciones · lo que queda de la petición (changes.request)', () => {
  it('las coordenadas no se guardan: la tabla de ubicaciones ya es su registro', () => {
    expect(
      sanitizarCuerpoParaBitacora({
        latitude: 19.0414,
        longitude: -98.2063,
        latitud: 19.04,
        longitud: -98.2,
        accuracy: 12.5,
        lat: 19.04,
        lng: -98.2,
        titulo: 'Visita a sucursal',
      }),
    ).toEqual({
      latitude: '[ubicación]',
      longitude: '[ubicación]',
      latitud: '[ubicación]',
      longitud: '[ubicación]',
      accuracy: '[ubicación]',
      lat: '[ubicación]',
      lng: '[ubicación]',
      titulo: 'Visita a sucursal',
    });
  });

  it('una foto en base64, sea cual sea su llave, queda como [archivo]', () => {
    const foto = 'data:image/jpeg;base64,' + '/9j/4AAQSkZJRgABAQ'.repeat(1000);
    expect(
      sanitizarCuerpoParaBitacora({
        photoUrl: foto,
        photoBase64: '/9j/4AAQSkZJRg',
        fotoBase64: '/9j/4AAQSkZJRg',
        foto: 'cualquier-cosa',
        comprobante: foto,
        notas: '  DATA:text/plain;base64,QUJD',
      }),
    ).toEqual({
      photoUrl: '[archivo]',
      photoBase64: '[archivo]',
      fotoBase64: '[archivo]',
      foto: '[archivo]',
      comprobante: '[archivo]',
      notas: '[archivo]',
    });
  });

  it('contraseñas, códigos y datos personales se tachan, también con otras mayúsculas', () => {
    const cuerpo = sanitizarCuerpoParaBitacora({
      password: 'a',
      passwordHash: 'b',
      newPassword: 'c',
      currentPassword: 'd',
      confirmPassword: 'e',
      contrasena: 'f',
      code: '123456',
      pin: '0000',
      curp: 'XXXX000000HXXXXX00',
      rfc: 'XXXX000000XXX',
      nss: '12345678901',
      clabe: '012345678901234567',
      apiKey: 'k',
      REFRESHTOKEN: 'r',
      MfaCode: '654321',
      otp: '1',
      secret: 's',
      token: 't',
      confirm: 'c',
      access_token: 'at',
    });
    expect(Object.values(cuerpo!).every((v) => v === '[redacted]')).toBe(true);
    expect(Object.keys(cuerpo!)).toHaveLength(20);
  });

  it('también se tachan por el nombre: portalPassword, counterpartyClabe y los RFC de las facturas', () => {
    // Campos reales de los DTO y controladores que la lista de nombres exactos dejaba pasar.
    const cuerpo = sanitizarCuerpoParaBitacora({
      portalPassword: 'ClaveSucursal#1',
      counterpartyClabe: '012345678901234567',
      counterpartyRfc: 'XAXX010101000',
      receptorRfc: 'XAXX010101000',
      emisorRfc: 'XAXX010101000',
      companyRfc: 'XAXX010101000',
      rfcEmisor: 'XAXX010101000',
      taxId: 'XAXX010101000',
      cardNumber: '4111111111111111',
      accountNumber: '0123456789',
      Portal_Password: 'x',
      clientSecret: 's',
      webhookToken: 't',
      accessToken: 'a',
      passwd: 'p',
      contraseña: 'c',
      empleado_nss: '12345678901',
      CURP_titular: 'XXXX000000HXXXXX00',
    });
    expect(Object.keys(cuerpo!)).toHaveLength(18);
    expect(Object.values(cuerpo!).every((v) => v === '[redacted]')).toBe(true);
    expect(JSON.stringify(cuerpo)).not.toMatch(/ClaveSucursal|012345678901234567|XAXX|4111|0123456789/);
  });

  it('un nombre que solo se parece a un secreto no se tacha (secretaria, rfc dentro de otra palabra)', () => {
    expect(
      sanitizarCuerpoParaBitacora({
        secretaria: 'Laura',
        secretario: 'Luis',
        nombre: 'Marfcom',
        cantidad: 2,
      }),
    ).toEqual({ secretaria: 'Laura', secretario: 'Luis', nombre: 'Marfcom', cantidad: 2 });
  });

  it('los campos de negocio quedan intactos y el texto largo se corta a 200 caracteres', () => {
    const cuerpo = sanitizarCuerpoParaBitacora({
      titulo: 'Instalación de cámaras',
      ticketType: 'SOPORTE',
      cantidad: 3,
      urgente: false,
      nota: null,
      detalle: 'x'.repeat(500),
      lista: [1, 2],
      anidado: { a: 1 },
    });
    expect(cuerpo).toEqual({
      titulo: 'Instalación de cámaras',
      ticketType: 'SOPORTE',
      cantidad: 3,
      urgente: false,
      nota: null,
      detalle: `${'x'.repeat(200)}…`,
    });
  });

  it('un cuerpo vacío, un arreglo o algo que no es un objeto da null', () => {
    expect(sanitizarCuerpoParaBitacora(undefined)).toBeNull();
    expect(sanitizarCuerpoParaBitacora(null)).toBeNull();
    expect(sanitizarCuerpoParaBitacora([{ a: 1 }])).toBeNull();
    expect(sanitizarCuerpoParaBitacora('texto')).toBeNull();
    expect(sanitizarCuerpoParaBitacora({ lista: [1] })).toBeNull();
  });

  it('una foto vacía o nula no se marca como archivo', () => {
    expect(sanitizarCuerpoParaBitacora({ foto: null, photoUrl: '' })).toEqual({ foto: null, photoUrl: '' });
  });

  it('una petición de fichaje queda en la fila sin coordenadas ni foto', async () => {
    const log = jest.fn().mockResolvedValue(undefined);
    const interceptor = new MutationAuditInterceptor({ log } as any);
    const contexto = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          originalUrl: '/api/attendance/check-in',
          headers: {},
          user: { id: 9 },
          body: {
            latitude: 19.04,
            longitude: -98.2,
            photoUrl: 'data:image/jpeg;base64,' + 'A'.repeat(5000),
            titulo: 'Entrada',
          },
        }),
      }),
    } as any;
    await lastValueFrom(interceptor.intercept(contexto, { handle: () => of({ id: 1 }) } as any));
    await new Promise((listo) => setImmediate(listo));
    const fila = log.mock.calls[0]![0];
    expect(fila.changes.request).toEqual({
      latitude: '[ubicación]',
      longitude: '[ubicación]',
      photoUrl: '[archivo]',
      titulo: 'Entrada',
    });
    expect(JSON.stringify(fila.changes)).not.toContain('AAAA');
  });
});

describe('bitácora de mutaciones · la conversación con el asistente no se copia', () => {
  it('lo que alguien le pregunta al asistente (privado, en grupo o desde el sitio) queda fuera', () => {
    expect(omiteCuerpoEnBitacora('/api/chat/asistente')).toBe(true);
    expect(omiteCuerpoEnBitacora('/api/chat/asistente/')).toBe(true);
    expect(omiteCuerpoEnBitacora('/api/asistente-publico')).toBe(true);
  });

  it('el cambio de contraseña propia tampoco copia lo que traía (actual y nueva no son llaves «password»)', () => {
    expect(omiteCuerpoEnBitacora('/api/me/contrasena')).toBe(true);
    expect(omiteCuerpoEnBitacora('/api/me/contrasena/')).toBe(true);
    // El resto de «me» sigue guardando su petición.
    expect(omiteCuerpoEnBitacora('/api/me/avisos')).toBe(false);
    expect(omiteCuerpoEnBitacora('/api/me/dispositivos/4')).toBe(false);
  });

  it('lo demás del asistente y del resto de la plataforma sigue guardando su petición', () => {
    for (const ruta of [
      '/api/chat/asistente/conocimiento',
      '/api/chat/asistente/conocimiento/3',
      '/api/chat/asistente/casos/4',
      '/api/asistente-publico/contacto',
      '/api/chat/channels/3/messages',
      '/api/attendance',
    ]) {
      expect(`${ruta}: ${omiteCuerpoEnBitacora(ruta)}`).toBe(`${ruta}: false`);
    }
  });

  it('la fila conserva ruta, resultado y duración (sirven para soporte), sin el texto de la pregunta', async () => {
    const log = jest.fn().mockResolvedValue(undefined);
    const interceptor = new MutationAuditInterceptor({ log } as any);
    const contexto = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          originalUrl: '/api/chat/asistente',
          headers: {},
          user: { id: 9 },
          body: { modo: 'privado', texto: '¿Cuántos días de vacaciones me quedan?' },
        }),
      }),
    } as any;
    await lastValueFrom(interceptor.intercept(contexto, { handle: () => of({ texto: 'respuesta' }) } as any));
    await new Promise((listo) => setImmediate(listo));
    const fila = log.mock.calls[0]![0];
    expect(fila.action).toBe('POST_OK');
    expect(fila.changes).toMatchObject({ path: '/api/chat/asistente', method: 'POST', status: 'ok' });
    expect(fila.changes.request).toBeUndefined();
    expect(JSON.stringify(fila)).not.toContain('vacaciones');
  });
});

describe('bitácora de mutaciones · el cambio de contraseña propia no deja la contraseña escrita', () => {
  const contexto = () =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          originalUrl: '/api/me/contrasena',
          headers: {},
          user: { id: 9 },
          body: { actual: 'ViejaClave123', nueva: 'NuevaClave456' },
        }),
      }),
    }) as any;

  it('al cambiarla queda la fila (ruta, resultado, duración) sin «actual» ni «nueva»', async () => {
    const log = jest.fn().mockResolvedValue(undefined);
    const interceptor = new MutationAuditInterceptor({ log } as any);
    await lastValueFrom(interceptor.intercept(contexto(), { handle: () => of({ ok: true, sesionesCerradas: 2 }) } as any));
    await new Promise((listo) => setImmediate(listo));
    const fila = log.mock.calls[0]![0];
    expect(fila.action).toBe('POST_OK');
    expect(fila.changes).toMatchObject({ path: '/api/me/contrasena', method: 'POST', status: 'ok' });
    expect(fila.changes.request).toBeUndefined();
    const texto = JSON.stringify(fila);
    expect(texto).not.toContain('ViejaClave123');
    expect(texto).not.toContain('NuevaClave456');
  });

  it('si la rechazan (contraseña actual incorrecta) tampoco se copia lo que escribió', async () => {
    const log = jest.fn().mockResolvedValue(undefined);
    const interceptor = new MutationAuditInterceptor({ log } as any);
    const rechazo = new Error('La contraseña actual no es correcta.');
    await expect(
      lastValueFrom(interceptor.intercept(contexto(), { handle: () => throwError(() => rechazo) } as any)),
    ).rejects.toBe(rechazo);
    await new Promise((listo) => setImmediate(listo));
    const fila = log.mock.calls[0]![0];
    expect(fila.action).toBe('POST_FAIL');
    expect(fila.changes.request).toBeUndefined();
    const texto = JSON.stringify(fila);
    expect(texto).not.toContain('ViejaClave123');
    expect(texto).not.toContain('NuevaClave456');
  });

  it('Express enruta sin distinguir mayúsculas: /api/Me/Contrasena, /API/ME/CONTRASENA/, con query o con letras codificadas', () => {
    for (const ruta of [
      '/api/Me/Contrasena',
      '/API/ME/CONTRASENA',
      '/API/ME/CONTRASENA/',
      '/api/me/contrasena//',
      '/api/me/contrasena?x=1',
      '/api/me/contrase%6Ea',
      '/api/ME/Contrase%4Ea/',
    ]) {
      expect(`${ruta}: ${omiteCuerpoEnBitacora(ruta)}`).toBe(`${ruta}: true`);
    }
    // El asistente tampoco se escapa por las mayúsculas.
    expect(omiteCuerpoEnBitacora('/api/Chat/Asistente')).toBe(true);
    expect(omiteCuerpoEnBitacora('/API/ASISTENTE-PUBLICO/')).toBe(true);
    // Lo parecido que no es esa ruta sigue guardando su petición.
    expect(omiteCuerpoEnBitacora('/api/me/contrasena-olvidada')).toBe(false);
    expect(omiteCuerpoEnBitacora('/api/me/contrasena/otra')).toBe(false);
    expect(omiteCuerpoEnBitacora('/api/Me/Avisos')).toBe(false);
  });

  it('normalizarRutaParaBitacora no lanza con un % suelto ni con valores raros', () => {
    expect(normalizarRutaParaBitacora('/api/Me/100%')).toBe('/api/me/100%');
    expect(normalizarRutaParaBitacora('')).toBe('');
    expect(normalizarRutaParaBitacora(undefined as any)).toBe('');
  });

  it('con mayúsculas en la ruta tampoco queda la contraseña escrita en la bitácora', async () => {
    for (const url of ['/api/Me/Contrasena', '/API/ME/CONTRASENA/', '/api/me/Contrasena?de=prueba']) {
      const log = jest.fn().mockResolvedValue(undefined);
      const interceptor = new MutationAuditInterceptor({ log } as any);
      const ctx = {
        switchToHttp: () => ({
          getRequest: () => ({
            method: 'POST',
            originalUrl: url,
            headers: {},
            user: { id: 9 },
            body: { actual: 'ViejaClave123', nueva: 'NuevaClave456' },
          }),
        }),
      } as any;
      await lastValueFrom(interceptor.intercept(ctx, { handle: () => of({ ok: true }) } as any));
      await new Promise((listo) => setImmediate(listo));
      const fila = log.mock.calls[0]![0];
      expect(fila.changes.request).toBeUndefined();
      const texto = JSON.stringify(fila);
      expect(`${url}: ${texto.includes('ViejaClave123')}`).toBe(`${url}: false`);
      expect(`${url}: ${texto.includes('NuevaClave456')}`).toBe(`${url}: false`);
    }
  });

  it('defensa en profundidad: en esa ruta «actual» y «nueva» salen tachadas aunque el cuerpo se llegara a guardar', () => {
    const extra = llavesSecretasDeLaRuta('/API/Me/Contrasena/');
    expect(extra).toEqual(['actual', 'nueva']);
    expect(
      sanitizarCuerpoParaBitacora({ actual: 'ViejaClave123', nueva: 'NuevaClave456', Actual: 'x', otro: 'visible' }, extra),
    ).toEqual({ actual: '[redacted]', nueva: '[redacted]', Actual: '[redacted]', otro: 'visible' });
  });

  it('«actual» y «nueva» solo se tachan en esa ruta: en el resto de la plataforma son campos normales', () => {
    expect(llavesSecretasDeLaRuta('/api/attendance')).toEqual([]);
    expect(llavesSecretasDeLaRuta('/api/me/avisos')).toEqual([]);
    expect(sanitizarCuerpoParaBitacora({ actual: 3, nueva: 'sí' })).toEqual({ actual: 3, nueva: 'sí' });
  });
});
