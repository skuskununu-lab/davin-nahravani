/**
 * Adresse der Server-Routen. In der App leer (die Routen laufen unter derselben Adresse wie die App);
 * Tests gegen den echten Server setzen hier die Server-Adresse.
 */
export const apiConfig = { base: '' };

export const api = (path: string) => `${apiConfig.base}${path}`;
