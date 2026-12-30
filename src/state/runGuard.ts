/**
 * Immer nur eine KI-Anfrage gleichzeitig (Davin 22.12., Phase 3): Ein Doppeltipp darf nie zwei bezahlte Runden starten,
 * und das Ergebnis einer alten Anfrage (abgemeldet, alles gelöscht) darf nie mehr in der App landen.
 */
export interface RunGuard {
  /** Nummer der neuen Anfrage, oder 0, wenn schon eine läuft */
  begin(): number;
  /** Nummer der laufenden Anfrage (0 = keine) */
  current(): number;
  isCurrent(run: number): boolean;
  end(run: number): void;
  /** laufende Anfrage verwerfen: ihr Ergebnis zählt nicht mehr */
  drop(): void;
}

export function createRunGuard(onBusy: (busy: boolean) => void): RunGuard {
  let last = 0;
  let running = 0;
  return {
    begin() {
      if (running) return 0;
      running = ++last;
      onBusy(true);
      return running;
    },
    current: () => running,
    isCurrent: (run) => run !== 0 && run === running,
    end(run) {
      if (run !== running) return;
      running = 0;
      onBusy(false);
    },
    drop() {
      running = 0;
      onBusy(false);
    },
  };
}
