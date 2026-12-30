/**
 * Android: Speicher der App (AsyncStorage) von 6 MB auf 64 MB erhöhen (Davin 17.12., Fehler F2).
 * Gespeicherte Outfits, Schrank-Fotos und Am-Model-Fotos brauchen zusammen schnell mehr als 6 MB.
 * Wirkt erst in einer neuen App-Version aus dem Store (EAS Build), nicht per Update.
 */
const { withGradleProperties } = require('expo/config-plugins');

const KEY = 'AsyncStorage_db_size_in_MB';

module.exports = function withAsyncStorageSize(config, sizeMb = 64) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter((item) => !(item.type === 'property' && item.key === KEY));
    cfg.modResults.push({ type: 'property', key: KEY, value: String(sizeMb) });
    return cfg;
  });
};
