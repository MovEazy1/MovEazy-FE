/**
 * The Share button on a flat.
 *
 * The link goes inside the message, not only beside it: several apps on the
 * phone's share sheet take the text and drop a separate `url`, so a shared flat
 * arrived as an address with no link at all. Where there is no share sheet
 * (most in-app browsers, a laptop) the link is copied, and where copying is
 * refused too, WhatsApp opens with it typed.
 *
 * → "shared" | "copied" | "whatsapp" | "cancelled" | "" (no flat)
 */
import { propertyLink, shareVia } from "./crmSettings";

/** "2 BHK in HSR Layout · ₹45,000/month on MovEazy" and the flat's own link under it. */
export function shareMessage(listing, url) {
  const rent = Number(listing?.monthlyRent) || 0;
  const what = [listing?.bhk || "Home", listing?.location].filter(Boolean).join(" in ");
  return `${what}${rent ? ` · ₹${rent.toLocaleString("en-IN")}/month` : ""} on MovEazy\n${url}`;
}

export async function shareListing(listing) {
  const id = String(listing?.code || listing?.id || listing?.property_id || "").trim();
  if (!id) return "";
  if (navigator.share) {
    try {
      await navigator.share({ title: listing.title || "A flat on MovEazy", text: shareMessage(listing, propertyLink(id, shareVia("listing", "native"))) });
      return "shared";
    } catch (e) {
      if (e?.name === "AbortError") return "cancelled"; // they closed the sheet
    }
  }
  const url = propertyLink(id, shareVia("listing", "copy"));
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    window.location.assign(`https://wa.me/?text=${encodeURIComponent(shareMessage(listing, url))}`);
    return "whatsapp";
  }
}
