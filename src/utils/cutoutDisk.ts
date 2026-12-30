/**
 * Web: freigestellte Bilder werden nicht dauerhaft abgelegt (der Browser-Speicher ist dafür zu klein).
 * Handy: cutoutDisk.native.ts.
 */
export async function readCutout(_key: string): Promise<string | null> {
  return null;
}

export async function writeCutout(_key: string, _uri: string): Promise<void> {}

export async function cleanCutouts(_keep: Set<string>): Promise<void> {}
