/** The Priority closures sheet's look: a spreadsheet's grid, header and frozen name column. */
import { C } from "./crmUi";

const HEAD = "#A9CBCF";
const GRID = "#D5DDDB";

export const SHEET_CSS = `
.ps-root { display:flex; flex-direction:column; flex:1; min-height:0; min-width:0; }
.crm--phone .crm-ph-main > .ps-root { height:100%; }
.ps-bar { flex:none; display:flex; align-items:center; gap:8px; padding:8px 12px; flex-wrap:wrap; }
.ps-filters { gap:6px; padding-top:0; border-bottom:1px solid ${C.line}; }
.ps-bulk { background:${C.accentSoft}; border-bottom:1px solid ${C.line}; }
.ps-sep { width:1px; height:18px; background:${C.line}; margin:0 4px; flex:none; }
.ps-bar .ps-search { width:250px; }
.ps-sr { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }

.ps-wrap { flex:1; min-height:0; overflow:auto; position:relative; background:${C.surface}; overscroll-behavior:contain; }
.ps { border-collapse:separate; border-spacing:0; table-layout:fixed; font-size:12.5px; background:${C.bg}; }
.ps th, .ps td { border-right:1px solid ${GRID}; border-bottom:1px solid ${GRID}; padding:0 7px; height:31px; text-align:left;
  overflow:hidden; white-space:nowrap; text-overflow:ellipsis; position:relative; }
.ps th { position:sticky; top:0; z-index:3; background:${HEAD}; color:${C.text}; font-weight:700; height:32px; }
.ps th.ps-hl { background:#8FBBC0; }
.ps th.ps-today { background:#F3D9A4; }
.ps td { background:${C.bg}; }
.ps td.ps-today { background:#FFFAEF; }
.ps tbody tr:hover td { background:${C.surface}; }
.ps tbody tr.ps-ticked td { background:${C.accentSoft}; }
.ps .ps-n { position:sticky; left:0; z-index:2; text-align:center; padding:0 3px; color:${C.textMute}; font-size:11px; background:${C.surface}; }
.ps .ps-name { position:sticky; left:44px; z-index:2; font-weight:600; box-shadow:2px 0 0 ${GRID}; }
.ps th.ps-n, .ps th.ps-name { z-index:4; }
.ps th.ps-n { background:${HEAD}; }
.ps .ps-n label { display:flex; align-items:center; justify-content:center; gap:4px; cursor:pointer; }
.ps input[type=checkbox] { accent-color:${C.accent}; margin:0; width:13px; height:13px; }
.crm .ps-th-btn { display:inline-flex; align-items:center; gap:3px; font-weight:700; max-width:100%; }

.ps-cell { height:30px; line-height:30px; margin:0 -7px; padding:0 7px; overflow:hidden; text-overflow:ellipsis; cursor:cell; }
.ps-cell:focus-visible, .ps-cell:focus { outline:2px solid ${C.accent}; outline-offset:-2px; }
.ps-guess { color:${C.textMute}; font-style:italic; }
.ps td.ps-edit { overflow:visible; padding:0; z-index:5; }
.ps .ps-in { width:100%; height:30px; border:0; padding:0 6px; background:${C.bg}; color:${C.text}; font:inherit; outline:2px solid ${C.accent}; outline-offset:-2px; }
.ps textarea.ps-in { position:absolute; left:0; top:0; width:260px; height:96px; padding:6px; z-index:6; box-shadow:0 8px 24px rgba(16,34,30,.2); resize:both; }
.ps .ps-add td { background:${C.surface}; padding:0; }
.ps .ps-add .ps-in { background:transparent; outline:0; }
.ps .ps-add .ps-in:focus { background:${C.bg}; outline:2px solid ${C.accent}; }
.ps td.ps-gap { background:${C.surface}; }
.ps td.ps-more { position:sticky; left:0; text-align:left; padding:6px 10px; height:40px; }

.ps-acts { display:flex; gap:4px; align-items:center; }
.crm .ps-acts button { display:inline-flex; align-items:center; justify-content:center; gap:4px; height:24px; border-radius:6px; font-weight:700; font-size:12px; }
.crm .ps-wa { background:${C.wa}; color:#fff; min-width:34px; padding:0 8px; }
.crm .ps-wa:hover { background:#0E7A40; }
.crm .ps-call { border:1px solid ${C.accent}; color:${C.accent}; width:28px; }
.crm .ps-dots { width:22px; color:${C.textDim}; }
.crm .ps-dots:hover, .crm .ps-call:hover { background:${C.accentSoft}; }
.ps-fresh { background:#D7F2DD; color:#1B6B2E; border-radius:5px; padding:2px 6px; font-weight:700; font-size:11px; }
.crm .ps-drop { width:100%; height:24px; display:flex; align-items:center; justify-content:space-between; gap:4px; padding:0 7px; border:1px solid ${C.line}; border-radius:6px; background:${C.bg}; color:${C.textDim}; }
.crm .ps-drop:hover:not(:disabled) { border-color:${C.accent}; }
.crm .ps-drop--on { border-color:${C.accent}; background:${C.accentSoft}; color:${C.accent}; font-weight:700; }
.ps .ps-sel { width:100%; height:25px; border:0; background:transparent; color:inherit; font:inherit; outline:0; cursor:pointer; text-overflow:ellipsis; }
.ps .ps-sel:focus-visible { outline:2px solid ${C.accent}; border-radius:5px; }
.ps .ps-status { border-radius:6px; padding:0 4px; font-weight:700; font-size:12px; }
.ps td.ps-late .ps-cell { color:${C.coral}; font-weight:700; }
.ps td.ps-due .ps-cell { color:${C.gold}; font-weight:700; }
.crm .ps-day { width:100%; height:30px; text-align:left; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:${C.accent}; font-weight:600; font-size:12px; }
.crm .ps-day:hover { text-decoration:underline; }
.ps-empty { position:sticky; left:0; width:min(100%, 100vw); }

.ps-pop { position:fixed; z-index:75; background:${C.bg}; border:1px solid ${C.line}; border-radius:10px; box-shadow:0 14px 40px rgba(16,34,30,.22);
  display:flex; flex-direction:column; overflow:hidden; font-size:12.5px; }
.ps-pop-body { overflow-y:auto; min-height:0; }
.ps-menu { display:flex; flex-direction:column; gap:6px; padding:10px; }
.crm .ps-menu .crm-btn { justify-content:flex-start; }
.ps-flat { display:flex; align-items:center; gap:8px; padding:7px 10px; border-bottom:1px solid ${C.lineSoft}; }
.ps-flat label { display:flex; align-items:center; gap:8px; flex:1; min-width:0; cursor:pointer; }
.ps-flat input { accent-color:${C.accent}; width:15px; height:15px; flex:none; }
.ps-flat img, .ps-flat .ps-noimg { width:44px; height:36px; border-radius:6px; object-fit:cover; background:${C.surfaceAlt}; flex:none; }
.ps-flat b, .ps-flat small { display:block; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ps-flat small { color:${C.textMute}; font-size:11px; }
.crm .ps-flame { width:30px; height:30px; display:grid; place-items:center; border-radius:7px; color:#C3CFCC; flex:none; }
.crm .ps-flame:hover { background:${C.surfaceAlt}; }
.crm .ps-flame--on { color:${C.coral}; }
.ps-flame--on svg { fill:${C.coral}; }
.ps-sub { padding:7px 10px 4px; font-size:10.5px; font-weight:700; letter-spacing:.06em; text-transform:uppercase; color:${C.textMute}; }
.ps-opt { display:flex; align-items:center; gap:8px; padding:6px 10px; cursor:pointer; }
.ps-opt:hover { background:${C.surface}; }
.ps-opt input { accent-color:${C.accent}; }
.ps-opt span:nth-child(2) { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ps-scrim { position:fixed; inset:0; z-index:74; }

.crm--phone .ps-scrim { background:rgba(16,34,30,.35); }
.crm--phone .ps-pop { left:0 !important; right:0; top:auto !important; bottom:0; width:100% !important; max-height:78dvh !important; border-radius:14px 14px 0 0; z-index:95; }
.crm--phone .ps-scrim { z-index:94; }
.crm--phone .ps-bar { flex-wrap:nowrap; overflow-x:auto; padding:7px 10px; scrollbar-width:none; }
.crm--phone .ps-bar::-webkit-scrollbar { display:none; }
.crm--phone .ps-bar > * { flex:none; }
.crm--phone .ps-bar .ps-title { display:none; }
.crm--phone .ps-bar .ps-hot { order:-1; }
.crm--phone .ps-bar .ps-search { width:170px; }
.crm--phone .ps-in { font-size:16px; }
.crm--phone .ps-wrap { -webkit-overflow-scrolling:touch; }
`;
