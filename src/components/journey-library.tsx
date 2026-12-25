import { useEffect, useState } from "react";
import {
  addRecent,
  readJourneys,
  removeSaved,
  toggleSaved as toggleSavedJourney,
  type JourneyReference,
} from "@/lib/journey-library";

export function useJourneyLibrary(userId: string | undefined) {
  const [library, setLibrary] = useState<{
    owner: string;
    saved: JourneyReference[];
    recent: JourneyReference[];
  }>({ owner: "", saved: [], recent: [] });
  const [storageError, setStorageError] = useState("");
  useEffect(() => {
    setStorageError("");
    if (!userId) {
      setLibrary({ owner: "", saved: [], recent: [] });
      return;
    }
    try {
      const readStored = (kind: "saved" | "recent") => {
        const currentKey = `railstar:${userId}:${kind}`;
        const current = localStorage.getItem(currentKey);
        if (current !== null) return readJourneys(current);
        // Migrate the previous app namespace without deleting the old value.
        const legacy = localStorage.getItem(`railtrack:${userId}:${kind}`);
        if (legacy !== null) localStorage.setItem(currentKey, legacy);
        return readJourneys(legacy);
      };
      setLibrary({
        owner: userId,
        saved: readStored("saved"),
        recent: readStored("recent"),
      });
    } catch {
      setLibrary({ owner: userId, saved: [], recent: [] });
      setStorageError(
        "Browser storage is unavailable; journey lists will last only while this page stays open.",
      );
    }
  }, [userId]);
  const visible =
    library.owner === userId ? library : { owner: userId ?? "", saved: [], recent: [] };
  function update(kind: "saved" | "recent", values: JourneyReference[]) {
    if (!userId) return;
    setLibrary({ ...visible, [kind]: values });
    try {
      localStorage.setItem(`railstar:${userId}:${kind}`, JSON.stringify(values));
      setStorageError("");
    } catch {
      setStorageError(
        "Unable to save on this browser. Your list is available until you leave this page.",
      );
    }
  }
  return {
    saved: visible.saved,
    recent: visible.recent,
    storageError,
    remember: (journey: JourneyReference) => update("recent", addRecent(visible.recent, journey)),
    toggle: (journey: JourneyReference) =>
      update("saved", toggleSavedJourney(visible.saved, journey)),
    remove: (journey: JourneyReference) => update("saved", removeSaved(visible.saved, journey)),
    clearRecent: () => update("recent", []),
  };
}
