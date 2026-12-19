/** A saved note or alert, each flat's id in it shown as its code (lib/flatCodes.js). What is stored doesn't change. */
import { useEffect, useSyncExternalStore } from "react";
import { codesVersion, idsInText, subscribeCodes, wantCodes, withCodes } from "../lib/flatCodes";

export default function CodeText({ text }) {
  useSyncExternalStore(subscribeCodes, codesVersion, codesVersion);
  useEffect(() => { wantCodes(idsInText(text)); }, [text]);
  return withCodes(text);
}
