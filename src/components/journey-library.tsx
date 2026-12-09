import { useEffect, useState } from "react";
import { addRecent, readJourneys, type JourneyReference } from "@/lib/journey-library";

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
      setLibrary({
        owner: userId,
        saved: readJourneys(localStorage.getItem(`railtrack:${userId}:saved`)),
        recent: readJourneys(localStorage.getItem(`railtrack:${userId}:recent`)),
      });
    } catch {
      setLibrary({ owner: userId, saved: [], recent: [] });
      setStorageError(
        "Browser storage is unavailable; favourites will last only while this page stays open.",
      );
    }
  }, [userId]);
  const visible =
    library.owner === userId ? library : { owner: userId ?? "", saved: [], recent: [] };
  function update(kind: "saved" | "recent", values: JourneyReference[]) {
    if (!userId) return;
    setLibrary({ ...visible, [kind]: values });
    try {
      localStorage.setItem(`railtrack:${userId}:${kind}`, JSON.stringify(values));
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
      update(
        "saved",
        visible.saved.some((item) => item.number === journey.number)
          ? visible.saved.filter((item) => item.number !== journey.number)
          : [...visible.saved, journey],
      ),
    remove: (number: string) =>
      update(
        "saved",
        visible.saved.filter((item) => item.number !== number),
      ),
    clearRecent: () => update("recent", []),
  };
}
