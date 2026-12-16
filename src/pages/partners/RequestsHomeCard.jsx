/**
 * Home: "MovEazy needs N flats" when there are open inventory requests for this
 * partner (city_inventory_head.sql). Read after the page has drawn; nothing shows
 * when there are none.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, PackageSearch } from "lucide-react";
import { pp } from "../../lib/partners";
import { fetchMyInventoryRequests } from "../../lib/inventoryHeads";

export default function RequestsHomeCard() {
  const [open, setOpen] = useState([]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      fetchMyInventoryRequests().then((r) => { if (live) setOpen(r.filter((x) => x.open && !x.added && x.response !== "none")); }, () => {});
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, []);
  if (!open.length) return null;
  return (
    <Link to={pp("/requests")} className="ph-ref" style={{ background: "#FFF8E6", borderColor: "rgba(212,164,55,.45)" }}>
      <PackageSearch size={24} color="#8A6419" />
      <span style={{ flex: 1 }}>
        <b>MovEazy needs {open.length === 1 ? "a flat" : `${open.length} flats`}</b>
        <span>{open[0].line}{open.length > 1 ? ` + ${open.length - 1} more` : ""}</span>
      </span>
      <ChevronRight size={18} />
    </Link>
  );
}
