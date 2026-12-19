/** A flat's code (BLR-HSR-00142) from its property_id — the id itself until the code is known (lib/flatCodes.js). */
import { useEffect, useSyncExternalStore } from "react";
import { codesVersion, flatCode, subscribeCodes, wantCodes } from "../lib/flatCodes";

export default function FlatCode({ id }) {
  useSyncExternalStore(subscribeCodes, codesVersion, codesVersion);
  useEffect(() => { wantCodes([id]); }, [id]);
  return flatCode(id);
}
