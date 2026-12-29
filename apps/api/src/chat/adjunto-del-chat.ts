/** ¿Es un archivo que guardó este servidor en el chat (también los de videos y stickers)? */
export const esArchivoDelChat = (url: unknown): boolean =>
  typeof url === 'string' && /^\/uploads\/chat\/(?:videos\/|stickers\/)?[A-Za-z0-9][A-Za-z0-9._-]*$/.test(url);
