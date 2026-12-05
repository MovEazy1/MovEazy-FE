/** The rental guide's look: the site's green band and cream page, a big map, simple white cards. */
export const GUIDE_CSS = `
.rg-band { position: relative; overflow: hidden; color: #F1F6F4;
  background: radial-gradient(90% 80% at 80% 20%, #0B463D 0%, #052723 45%, #04211D 100%); }
.rg-band-in { position: relative; z-index: 1; padding-top: 104px; padding-bottom: 24px; }
.rg-kicker { font-size: 12.5px; font-weight: 800; letter-spacing: .18em; text-transform: uppercase; color: #5EEAD4; margin: 0 0 12px; }
.rg-h1 { font-size: clamp(30px, 3.4vw, 50px); line-height: 1.06; letter-spacing: -.035em; font-weight: 800; margin: 0; color: #F1F6F4; max-width: 1240px; }
.rg-h1 em { font-style: normal; color: #5EEAD4; }
.rg-sub { font-size: clamp(15px, 1.15vw, 17px); line-height: 1.5; color: #A9C2BC; max-width: 860px; margin: 12px 0 0; }
.rg-facts { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 0; padding: 0; list-style: none; }
.rg-facts li { font-size: 13px; font-weight: 700; color: #CFE3DE; background: rgba(94,234,212,.08); border: 1px solid rgba(94,234,212,.22); padding: 7px 12px; border-radius: 999px; }
.rg-fallback { margin: 14px 0 0; font-size: 14px; color: #FDE68A; font-weight: 700; }

.rg-main { padding-top: 22px; padding-bottom: 64px; }
/* The area finder: a heading, then the dark question panel and the map, one screen tall. */
.rg-finder { --finder-h: clamp(560px, calc(100vh - 210px), 980px); scroll-margin-top: 84px; }
.rg-finder-head { margin: 0 0 16px; }
.rg-finder-kicker { margin: 0 0 8px; font-size: 12.5px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; color: var(--acc); }
.rg-finder-h { margin: 0; font-size: clamp(28px, 2.6vw, 42px); line-height: 1.08; letter-spacing: -.03em; font-weight: 800; color: var(--ink); }
.rg-finder-sub { margin: 10px 0 0; font-size: clamp(15px, 1.1vw, 17px); line-height: 1.5; color: var(--dim); max-width: 760px; }
.rg-finder-note { margin: 10px 0 0; }
.rg-tool { display: grid; grid-template-columns: minmax(360px, 430px) minmax(0, 1fr); grid-template-areas: "panel map"; gap: 16px; align-items: stretch; }
.rg-panel { grid-area: panel; position: relative; height: var(--finder-h); overflow-y: auto; overscroll-behavior: contain; border-radius: 26px; padding: 0 16px 16px;
  background: radial-gradient(120% 60% at 100% 0%, #0B463D 0%, #052723 55%, #04211D 100%); color: #E4F6F1; box-shadow: 0 18px 40px rgba(4,33,29,.22);
  display: flex; flex-direction: column; gap: 12px; scrollbar-width: thin; scrollbar-color: rgba(94,234,212,.35) transparent; }
.rg-start { grid-area: start; min-width: 0; }
.rg-rest { grid-area: rest; display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.rg-mapcol { grid-area: map; position: relative; min-width: 0; }
.rg-panel .rg-card { box-shadow: none; border-color: transparent; color: var(--ink); }
.rg-panel .rg-q { color: #0B1A17; }
.rg-note--panel { color: #A9C2BC; }
.rg-intro { border-radius: 20px; padding: 16px; border: 1px solid rgba(94,234,212,.18); background: rgba(255,255,255,.03); }
.rg-intro-h { margin: 0 0 10px; font-size: 11.5px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: #5EEAD4; }
.rg-intro ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.rg-intro li { display: flex; gap: 10px; align-items: flex-start; }
.rg-intro li svg { flex: none; color: #5EEAD4; margin-top: 2px; }
.rg-intro li span { font-size: 13.5px; line-height: 1.45; color: #A9C2BC; }
.rg-intro li b { display: block; font-size: 14.5px; color: #F1F6F4; }
.rg-intro-tip { margin: 14px 0 0; padding-top: 12px; border-top: 1px solid rgba(94,234,212,.15); font-size: 13px; color: #CFE3DE; display: flex; gap: 8px; align-items: center; }

/* Step 1: what matters — one tap per factor, then the weightage. */
.rg-prios { display: grid; gap: 6px; }
.rg-prio { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; align-items: center; padding: 4px 0; border-bottom: 1px solid #F1EEE7; }
.rg-prio-l { font-size: 14px; font-weight: 700; color: var(--ink); line-height: 1.25; }
.rg-seg { display: inline-flex; background: #F4F2ED; border-radius: 999px; padding: 3px; gap: 2px; }
.rg-seg-b { border: 0; background: none; border-radius: 999px; padding: 6px 9px; font: inherit; font-size: 12px; font-weight: 800; color: #6B7A76; cursor: pointer; white-space: nowrap; }
.rg-seg-b.is-on.is-l0 { background: #fff; color: #5C6B67; box-shadow: 0 1px 3px rgba(0,0,0,.12); }
.rg-seg-b.is-on.is-l1 { background: #E4F6F1; color: #0E5E50; }
.rg-seg-b.is-on.is-l2 { background: #0E7C68; color: #fff; }
.rg-seg-b.is-on.is-l3 { background: #04211D; color: #5EEAD4; }
.rg-wts { margin-top: 16px; padding: 14px; border-radius: 16px; background: #FBFAF6; border: 1px solid var(--line); display: grid; gap: 8px; }
.rg-wts-head { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.rg-wts-head b { font-size: 15px; }
.rg-wts-head span { font-size: 12.5px; color: var(--dim); flex: 1; }
.rg-wt { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(40px, 1fr) auto; gap: 8px; align-items: center; }
.rg-wt-l { font-size: 13px; font-weight: 700; color: var(--ink); }
.rg-wt-bar { height: 8px; border-radius: 99px; background: #ECE8DF; overflow: hidden; }
.rg-wt-bar i { display: block; height: 100%; background: linear-gradient(90deg, #0E7C68, #5EEAD4); border-radius: 99px; }
.rg-wt-n { display: inline-flex; align-items: center; gap: 2px; }
.rg-wt-n input { width: 34px; text-align: center; border: 1.5px solid var(--line); border-radius: 8px; padding: 4px 2px; font: inherit; font-size: 13px; font-weight: 800; color: var(--ink); background: #fff; }
.rg-wt-n b { font-size: 12px; color: var(--dim); margin-right: 2px; }
.rg-wt-n button { width: 24px; height: 24px; border-radius: 8px; border: 1px solid var(--line); background: #fff; font: inherit; font-weight: 800; color: var(--ink); cursor: pointer; line-height: 1; }
.rg-wt-n button:disabled { opacity: .35; cursor: default; }
.rg-learnt { margin: 0; padding: 9px 11px; border-radius: 12px; background: #FFF7E6; color: #7A4F00; font-size: 13px; font-weight: 700; display: flex; gap: 6px; align-items: flex-start; }
.rg-learnt svg { flex: none; margin-top: 2px; }

/* Step 1: pick your top 3 — one screen of tiles. */
.rg-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.rg-tile { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; min-height: 66px; padding: 8px 6px;
  border: 1.5px solid var(--line); border-radius: 16px; background: #FBFAF6; font: inherit; font-size: 13px; font-weight: 800; color: var(--ink); cursor: pointer; text-align: center; line-height: 1.2; }
.rg-tile svg { color: var(--acc); flex: none; }
.rg-tile.is-on { border-color: #04211D; background: #04211D; color: #fff; }
.rg-tile.is-on svg { color: #5EEAD4; }
.rg-tile.is-full { opacity: .45; }
.rg-tile-n { position: absolute; top: 6px; left: 6px; width: 20px; height: 20px; border-radius: 99px; background: #5EEAD4; color: #04211D; font-size: 11.5px; font-weight: 800; display: grid; place-items: center; }
.rg-count { color: var(--ink); white-space: nowrap; margin-left: 4px; }
.rg-adv { display: inline-flex; align-items: center; gap: 5px; margin-top: 12px; }
.rg-note--warn { color: #8A5A00; font-weight: 700; margin-top: 8px; }
.rg-custom { border-radius: 16px; background: #FBFAF6; border: 1px solid var(--line); padding: 12px 14px; display: grid; gap: 4px; }
.rg-custom p { margin: 0; font-size: 14px; }
.rg-custom .rg-custom-l { color: var(--dim); font-size: 13px; }
.rg-custom-acts { display: flex; gap: 12px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
.rg-modal { position: fixed; inset: 0; z-index: 5000; background: rgba(4,33,29,.55); display: grid; place-items: center; padding: 16px; }
.rg-modal-box { width: min(560px, 100%); max-height: min(88vh, 820px); box-sizing: border-box; background: #fff; border-radius: 22px; padding: 18px; display: flex; flex-direction: column;
  box-shadow: 0 30px 80px rgba(0,0,0,.35); }
.rg-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 4px; }
.rg-modal-head h2 { margin: 0; font-size: 20px; font-weight: 800; color: var(--ink); }
.rg-modal-body { overflow-y: auto; flex: 1; min-height: 0; padding-right: 4px; overscroll-behavior: contain; }
.rg-modal-foot { display: flex; gap: 10px; margin-top: 12px; }
/* After the results: the weightage, folded. */
.rg-wrow { margin: 0 0 12px; border-radius: 14px; border: 1px solid var(--line); background: #FBFAF6; }
.rg-wrow-btn { width: 100%; display: flex; align-items: center; gap: 8px; border: 0; background: none; padding: 10px 12px; font: inherit; font-size: 13px; color: var(--ink); text-align: left; cursor: pointer; }
.rg-wrow-btn span { flex: 1; min-width: 0; line-height: 1.4; }
.rg-wrow-btn em { font-style: normal; font-weight: 800; color: var(--acc); display: inline-flex; align-items: center; gap: 2px; white-space: nowrap; }
.rg-wrow .rg-wts { margin: 0; border: 0; border-top: 1px solid var(--line); border-radius: 0 0 14px 14px; background: none; }
/* Phone: the best areas as swipe cards along the bottom of the map. */
.rg-swipe-h { margin: 0; font-size: 13px; font-weight: 800; color: var(--ink); }
.rg-swipe-h span { color: var(--dim); font-weight: 700; }
.rg-swipe { display: flex; gap: 10px; overflow-x: auto; scroll-snap-type: x mandatory; scrollbar-width: none; margin: 0 -12px; padding: 2px 12px 4px; scroll-padding: 0 12px; }
.rg-swipe::-webkit-scrollbar { display: none; }
.rg-swipe-c { flex: 0 0 84%; scroll-snap-align: start; display: grid; gap: 5px; text-align: left; border: 1.5px solid var(--line); border-radius: 16px; background: #fff; padding: 10px 12px;
  font: inherit; color: var(--ink); cursor: pointer; }
.rg-swipe-c.is-on { border-color: #0E7C68; box-shadow: 0 0 0 3px rgba(14,124,104,.12); }
.rg-swipe-c .rg-rentline { margin: 0; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rg-swipe-c .rg-area-name { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rg-swipe-c .rg-rank { width: 26px; height: 26px; font-size: 13px; }
.rg-swipe-c .rg-area-top { gap: 8px; }
.rg-swipe-mins { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 12px; font-weight: 700; color: var(--dim); }
.rg-swipe-mins span { display: inline-flex; align-items: center; gap: 4px; }

/* Step 5: results ranked by everything that matters. */
.rg-area-btn { display: block; width: 100%; border: 0; background: none; padding: 13px 14px; text-align: left; font: inherit; color: inherit; cursor: pointer; }
.rg-area.is-on { border-color: #0E7C68; box-shadow: 0 0 0 3px rgba(14,124,104,.12); }
.rg-area > .rg-facts-box, .rg-area > .rg-gmaps { padding: 0 14px 12px; margin: 0; }
.rg-match { font-weight: 800; font-size: 12.5px; color: #0E5E50; background: #E4F6F1; padding: 5px 9px; border-radius: 999px; white-space: nowrap; }
.rg-rentline { margin: 7px 0 0; font-size: 13.5px; font-weight: 700; color: #04211D; }
.rg-hl { display: flex; flex-wrap: wrap; gap: 5px; margin: 8px 0 0; }
.rg-hl span { font-size: 12px; font-weight: 800; padding: 4px 8px; border-radius: 999px; }
.rg-hl .is-good { background: #E4F6F1; color: #0E5E50; }
.rg-hl .is-bad { background: #FDECEA; color: #B42318; }
.rg-must { margin: 8px 0 0; font-size: 12.5px; font-weight: 800; color: #B42318; }
.rg-facts-box { display: grid; gap: 8px; }
.rg-tags { display: flex; flex-wrap: wrap; gap: 5px; }
.rg-tags span { font-size: 11.5px; font-weight: 800; padding: 4px 8px; border-radius: 999px; background: #F4F2ED; color: #4A5A56; }
.rg-dotlist { margin: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 12px; }
.rg-dotlist div { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.rg-dotlist dt { font-size: 12px; color: var(--dim); font-weight: 700; }
.rg-dotlist dd { margin: 0; display: inline-flex; align-items: center; gap: 4px; }
.rg-dotlist small { font-size: 11px; color: var(--dim); font-weight: 800; }
.rg-dots { display: inline-flex; gap: 2px; }
.rg-dots i { width: 7px; height: 7px; border-radius: 99px; background: #E4E1D8; }
.rg-dots i.is-on { background: #0E7C68; }
.rg-areanote { margin: 0; font-size: 13.5px; line-height: 1.5; color: #26332F; }
.rg-alts { margin: 0; font-size: 13px; color: var(--dim); }
.rg-stretches { display: grid; gap: 8px; margin-top: 4px; }
.rg-stretch { display: flex; gap: 10px; align-items: center; padding: 12px; border-radius: 16px; border: 1.5px dashed #E0B354; background: #FFFAEE; }
.rg-stretch-main { flex: 1; min-width: 0; border: 0; background: none; padding: 0; text-align: left; font: inherit; color: inherit; cursor: pointer; display: grid; gap: 2px; }
.rg-stretch-main b { font-size: 15px; }
.rg-stretch-main span { font-size: 13px; color: #5C4A1E; line-height: 1.4; }
.rg-stretch-main small { font-size: 12px; font-weight: 700; color: #04211D; }
.rg-stretch .rg-btn { flex: none; min-height: 38px; font-size: 13px; }
.rg-areapop { display: grid; gap: 6px; min-width: 250px; }
.rg-areapop .rg-match { justify-self: start; }
.rg-stepper.rg-stepper--5 { grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; }
.rg-stepper.rg-stepper--5 button { flex-direction: column; align-items: flex-start; gap: 4px; padding: 7px 7px; }
.rg-stepper--5 .rg-stepper-t b { font-size: 11.5px; }
.rg-stepper--5 .rg-stepper-t small { font-size: 10.5px; }

/* The panel's progress: 1 → 2 → 3, the current step lit, done ones ticked (tap to go back). */
.rg-stepper { list-style: none; margin: 0 -16px; padding: 16px 16px 12px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px;
  background: linear-gradient(#052723 75%, rgba(5,39,35,0)); }
.rg-stepper button { width: 100%; display: flex; align-items: flex-start; gap: 8px; border: 0; background: rgba(255,255,255,.05); border-radius: 14px; padding: 9px 9px; font: inherit; color: inherit; text-align: left; cursor: pointer; }
.rg-stepper button:disabled { cursor: default; }
.rg-stepper-n { width: 24px; height: 24px; border-radius: 99px; flex: none; display: grid; place-items: center; font-size: 12.5px; font-weight: 800; background: rgba(255,255,255,.1); color: #CFE3DE; }
.rg-stepper-t { min-width: 0; display: flex; flex-direction: column; }
.rg-stepper-t b { font-size: 12.5px; line-height: 1.25; font-weight: 800; color: #CFE3DE; }
.rg-stepper-t small { font-size: 11.5px; color: #5EEAD4; font-weight: 700; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rg-stepper-i.is-on button { background: #5EEAD4; }
.rg-stepper-i.is-on .rg-stepper-n { background: #04211D; color: #5EEAD4; }
.rg-stepper-i.is-on .rg-stepper-t b { color: #04211D; }
.rg-stepper-i.is-done .rg-stepper-n { background: rgba(94,234,212,.2); color: #5EEAD4; }
.rg-stepper-i.is-next { opacity: .55; }

.rg-card { background: #fff; border: 1px solid var(--line); border-radius: 22px; padding: 18px; box-shadow: 0 10px 28px rgba(4,33,29,.06); }
.rg-step { font-size: 12px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: var(--acc); margin: 0 0 6px; }
.rg-q { font-size: 20px; font-weight: 800; letter-spacing: -.02em; color: var(--ink); margin: 0 0 12px; }
.rg-hint { font-size: 13.5px; color: var(--dim); margin: 0 0 12px; line-height: 1.45; }
.rg-groups { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.rg-group { border: 1.5px solid var(--line); background: #FBFAF6; border-radius: 16px; padding: 14px 8px; font: inherit; font-weight: 800; font-size: 14px; color: var(--ink); cursor: pointer;
  display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; }
.rg-group svg { color: var(--acc); }
.rg-group.is-on { border-color: #04211D; background: #04211D; color: #fff; }
.rg-group.is-on svg { color: #5EEAD4; }

.rg-person { border: 1.5px solid var(--line); border-radius: 18px; padding: 14px; display: flex; flex-direction: column; gap: 12px; background: #fff; }
.rg-person-head { display: flex; align-items: center; gap: 8px; }
.rg-dot { width: 12px; height: 12px; border-radius: 99px; flex: none; }
.rg-name { flex: 1; min-width: 0; border: 0; border-bottom: 1.5px dashed transparent; font: inherit; font-weight: 800; font-size: 16px; color: var(--ink); background: none; padding: 2px 0; }
.rg-name:focus { outline: none; border-bottom-color: var(--acc); }
.rg-x { border: 0; background: #F4F2ED; color: #8A8270; width: 30px; height: 30px; border-radius: 99px; display: grid; place-items: center; cursor: pointer; flex: none; }
.rg-label { font-size: 12px; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; color: var(--dim); margin: 0 0 6px; }
.rg-search { position: relative; }
.rg-input { width: 100%; box-sizing: border-box; border: 1.5px solid var(--line); border-radius: 12px; padding: 11px 12px 11px 36px; font: inherit; font-size: 15px; color: var(--ink); background: #fff; }
.rg-input:focus { outline: none; border-color: var(--acc); }
.rg-search > svg { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: var(--dim); }
.rg-drop { position: absolute; z-index: 1200; left: 0; right: 0; top: calc(100% + 4px); background: #fff; border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 16px 40px rgba(4,33,29,.16); max-height: 260px; overflow: auto; }
.rg-drop button { display: block; width: 100%; text-align: left; border: 0; background: none; padding: 10px 12px; font: inherit; font-size: 14px; cursor: pointer; color: var(--ink); }
.rg-drop button:hover, .rg-drop button:focus { background: #F4F2ED; outline: none; }
.rg-drop small { display: block; color: var(--dim); font-size: 12px; }
.rg-picked { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 12px; background: #E4F6F1; color: #0E5E50; font-weight: 700; font-size: 14px; }
.rg-picked span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rg-link { border: 0; background: none; padding: 0; font: inherit; font-weight: 800; font-size: 13px; color: var(--acc); cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.rg-chips { display: flex; flex-wrap: wrap; gap: 6px; }
.rg-chip { border: 1.5px solid var(--line); background: #fff; color: var(--ink); border-radius: 999px; padding: 7px 12px; font: inherit; font-weight: 700; font-size: 13px; cursor: pointer; white-space: nowrap; }
.rg-chip.is-on { background: #04211D; border-color: #04211D; color: #fff; }
.rg-chip:disabled { opacity: .45; cursor: default; }
.rg-chip--soft { background: #F4F2ED; border-color: #F4F2ED; }
.rg-row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.rg-select { width: 100%; border: 1.5px solid var(--line); border-radius: 12px; padding: 10px; font: inherit; font-size: 14.5px; background: #fff; color: var(--ink); }
.rg-range { display: flex; align-items: center; gap: 10px; }
.rg-range input { flex: 1; accent-color: #0E7C68; }
.rg-range b { min-width: 64px; text-align: right; font-size: 15px; }
.rg-add { border: 1.5px dashed #B9C9C4; background: none; border-radius: 14px; padding: 11px; font: inherit; font-weight: 800; color: var(--acc); cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; }
.rg-go { width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 0; border-radius: 999px; min-height: 52px; padding: 0 20px;
  font: inherit; font-weight: 800; font-size: 16px; background: #04211D; color: #fff; cursor: pointer; }
.rg-go:disabled { background: #C9C3B5; cursor: default; }
.rg-go--mint { background: #5EEAD4; color: #04211D; }
.rg-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; border-radius: 999px; font: inherit; font-weight: 800; font-size: 14px; min-height: 42px; padding: 0 14px; cursor: pointer; border: 1.5px solid var(--line); background: #fff; color: var(--ink); text-decoration: none; }
.rg-btn--wa { background: #E7F7EE; border-color: #E7F7EE; color: #128C4A; }
.rg-err { color: #B42318; font-size: 13.5px; font-weight: 700; margin: 0; }
.rg-note { font-size: 12.5px; color: var(--dim); line-height: 1.45; margin: 0; }

.rg-results { display: flex; flex-direction: column; gap: 10px; }
.rg-area { border: 1.5px solid var(--line); border-radius: 18px; background: #fff; width: 100%; }
.rg-area.is-on { border-color: #0E7C68; box-shadow: 0 0 0 3px rgba(14,124,104,.12); }
.rg-area-top { display: flex; align-items: center; gap: 10px; }
.rg-rank { width: 30px; height: 30px; border-radius: 99px; background: #04211D; color: #5EEAD4; display: grid; place-items: center; font-weight: 800; font-size: 14px; flex: none; }
.rg-area-name { font-weight: 800; font-size: 16.5px; flex: 1; min-width: 0; }
.rg-rent { font-weight: 800; font-size: 13.5px; color: #04211D; background: #F4F2ED; padding: 5px 9px; border-radius: 999px; white-space: nowrap; }
.rg-mins { display: flex; flex-wrap: wrap; gap: 6px; margin: 9px 0 0; }
.rg-min { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; padding: 5px 9px; border-radius: 999px; background: #F4F2ED; color: var(--ink); }
.rg-min.is-ok { background: #E4F6F1; color: #0E5E50; }
.rg-min.is-over { background: #FDECEA; color: #B42318; }
.rg-verdict { margin: 8px 0 0; font-size: 13px; font-weight: 700; color: var(--dim); }
.rg-verdict.is-ok { color: #0E7C68; }
.rg-gmaps { display: flex; flex-wrap: wrap; gap: 10px; margin: 8px 0 0; }
.rg-gmaps a { font-size: 12.5px; font-weight: 800; color: #0369A1; text-decoration: none; }
.rg-split { border-radius: 18px; padding: 14px; background: #FFF7E6; border: 1px solid #F5D9A6; }
.rg-split b { color: #8A5A00; }
.rg-done { border-radius: 18px; padding: 16px; background: #E4F6F1; color: #0E5E50; font-weight: 700; display: flex; gap: 10px; align-items: flex-start; }

.rg-mapbox { position: relative; border-radius: 26px; overflow: hidden; border: 1px solid var(--line); background: #E8EEEC; height: var(--finder-h); box-shadow: 0 18px 40px rgba(4,33,29,.12); }
.rg-mapbox .leaflet-container { width: 100%; height: 100%; font: inherit; background: #E8EEEC; }
.rg-mapbox .leaflet-tile-pane { filter: saturate(.45) brightness(1.04) contrast(.92); }
/* The site's base styles cap every canvas at max-width: 100% — inside Leaflet's 0×0 panes that is 0. */
.rg-mapbox .leaflet-pane canvas { max-width: none !important; max-height: none !important; }
.rg-mapwait { position: absolute; inset: 0; display: grid; place-items: center; color: var(--dim); font-weight: 700; font-size: 14px;
  background: linear-gradient(135deg, #E8EEEC 0%, #DCE7E3 100%); }
.rg-pickbar { position: absolute; z-index: 1002; left: 50%; bottom: 84px; transform: translateX(-50%); background: #04211D; color: #fff; border-radius: 999px; padding: 9px 14px; font-weight: 800; font-size: 13.5px;
  display: flex; gap: 10px; align-items: center; box-shadow: 0 8px 24px rgba(0,0,0,.25); white-space: nowrap; }
.rg-pickbar button { border: 0; background: #5EEAD4; color: #04211D; border-radius: 999px; padding: 4px 10px; font: inherit; font-weight: 800; cursor: pointer; }
.rg-clock { display: flex; align-items: center; gap: 10px; background: rgba(255,255,255,.96); border: 1px solid var(--line); border-radius: 999px; padding: 6px 14px 6px 6px; min-width: 330px; box-shadow: 0 6px 18px rgba(4,33,29,.14); }
.rg-clock b { font-size: 14.5px; min-width: 150px; }
.rg-clock input { flex: 1; accent-color: #DC2626; }
.rg-play { border: 0; width: 38px; height: 38px; border-radius: 99px; background: #04211D; color: #5EEAD4; display: grid; place-items: center; cursor: pointer; flex: none; }
/* The map's controls: what to see (chips) with its meaning in words under it, and one Layers button. */
.rg-mc { position: absolute; z-index: 1001; top: 12px; left: 56px; right: 12px; display: flex; flex-direction: column; align-items: flex-start; gap: 8px; pointer-events: none; }
.rg-mc-top { width: 100%; display: flex; gap: 8px; align-items: flex-start; }
.rg-mc-top > *, .rg-mc-under > * { pointer-events: auto; }
.rg-lenses { display: flex; flex-wrap: wrap; gap: 6px; flex: 1; min-width: 0; padding: 2px; }
.rg-lenses::-webkit-scrollbar { display: none; }
.rg-lensb, .rg-layers-btn { flex: none; display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 999px; padding: 8px 13px; font: inherit; font-weight: 800; font-size: 13px;
  background: #fff; color: #04211D; box-shadow: 0 4px 14px rgba(4,33,29,.16); cursor: pointer; white-space: nowrap; }
.rg-lensb svg { color: #0E7C68; }
.rg-lensb.is-on, .rg-layers-btn.is-on { background: #04211D; color: #fff; }
.rg-lensb.is-on svg { color: #5EEAD4; }
.rg-layers { position: relative; flex: none; padding-top: 2px; }
.rg-layers-pop { position: absolute; right: 0; top: calc(100% + 8px); width: 330px; max-width: calc(100vw - 40px); background: #fff; border-radius: 18px; padding: 12px 14px 14px;
  box-shadow: 0 18px 44px rgba(4,33,29,.25); display: grid; gap: 4px; }
.rg-layers-head { display: flex; align-items: center; justify-content: space-between; }
.rg-layers-head b { font-size: 15px; }
.rg-layers-pop .rg-label { margin: 8px 0 4px; }
.rg-layers-pop .rg-clock { min-width: 0; box-shadow: none; }
.rg-mc-under { display: grid; gap: 8px; justify-items: start; max-width: min(620px, 100%); }
.rg-legend { display: grid; gap: 3px; font-size: 12.5px; font-weight: 700; color: #26332F; background: rgba(255,255,255,.95); border-radius: 14px; padding: 8px 12px;
  box-shadow: 0 6px 18px rgba(4,33,29,.12); pointer-events: none !important; }
.rg-legend-key { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; }
.rg-legend-key > i.sq { margin-right: -8px; }
.rg-legend-key > i.sq:nth-of-type(3) { margin-right: 0; }
.rg-legend-names { color: #5C6B67; font-size: 12px; }
.rg-legend-i { display: inline-flex; align-items: center; }
.rg-legend i { display: inline-block; width: 18px; height: 6px; border-radius: 3px; margin-right: 6px; vertical-align: middle; }
.rg-legend i.sq { width: 12px; height: 12px; border-radius: 3px; }
.rg-sheet-handle, .rg-swipewrap { display: none; }
.rg-sheet-top { position: sticky; top: 0; z-index: 2; }

.rg-choke { width: 16px; height: 16px; border-radius: 99px; background: #94A3B8; border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.35); position: relative; }
.rg-choke.is-on { background: #DC2626; }
.rg-choke.is-on::after { content: ""; position: absolute; inset: -8px; border-radius: 99px; border: 3px solid rgba(220,38,38,.55); animation: rgPulse 1.4s ease-out infinite; }
@keyframes rgPulse { 0% { transform: scale(.5); opacity: 1; } 100% { transform: scale(1.5); opacity: 0; } }
.rg-office { width: 30px; height: 30px; border-radius: 99px 99px 99px 4px; transform: rotate(-45deg); border: 2.5px solid #fff; box-shadow: 0 3px 10px rgba(0,0,0,.35); display: grid; place-items: center; }
.rg-office span { transform: rotate(45deg); color: #fff; font-weight: 800; font-size: 13px; }
.rg-arealabel { background: rgba(255,255,255,.92); border: 1px solid rgba(4,33,29,.12); border-radius: 8px; padding: 2px 7px; font-size: 11.5px; font-weight: 800; color: #04211D; white-space: nowrap; transform: translate(-50%, -50%); width: max-content; }
.rg-arealabel small { display: block; font-size: 10.5px; color: #0E7C68; font-weight: 800; }
.rg-badge { width: 28px; height: 28px; border-radius: 99px; background: #04211D; color: #5EEAD4; border: 2.5px solid #5EEAD4; display: grid; place-items: center; font-weight: 800; font-size: 13px; box-shadow: 0 3px 10px rgba(0,0,0,.3); }
.rg-heat { image-rendering: auto; }
.rg-spin { animation: rgSpin 1s linear infinite; }
@keyframes rgSpin { to { transform: rotate(360deg); } }
.rg-pop { font: 600 13px/1.4 Manrope, Inter, system-ui, sans-serif; }
.rg-pop b { display: block; font-size: 14px; }
.rg-pop a { color: #0E7C68; font-weight: 800; }

/* The page: a contents rail on the left (laptop), the map tool and the article on the right. */
.rg-wrap { max-width: 1840px; margin-left: auto; margin-right: auto; padding-left: 24px; padding-right: 24px; }
.rg-page { display: grid; grid-template-columns: 212px minmax(0, 1fr); gap: 24px; align-items: start; }
.rg-content { min-width: 0; }
.rg-railcol { position: sticky; top: 92px; }
.rg-rail { background: #fff; border: 1px solid var(--line); border-radius: 20px; padding: 14px 10px 10px; box-shadow: 0 10px 28px rgba(4,33,29,.05); }
.rg-rail-h { font-size: 11.5px; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; color: var(--acc); margin: 0 8px 8px; }
.rg-rail ol { list-style: none; margin: 0; padding: 0; display: grid; gap: 2px; }
.rg-rail a { display: flex; gap: 9px; align-items: baseline; padding: 8px 8px; border-radius: 12px; color: var(--ink); text-decoration: none; font-weight: 700; font-size: 13.5px; line-height: 1.3; }
.rg-rail a span { font-size: 11px; font-weight: 800; color: #9AA9A5; min-width: 16px; }
.rg-rail a:hover { background: #F4F2ED; }
.rg-rail a.is-on { background: #04211D; color: #fff; }
.rg-rail a.is-on span { color: #5EEAD4; }
.rg-bar { display: none; }

/* The article: every section open; words left, its picture or tool right. */
.rg-article { display: flex; flex-direction: column; gap: 16px; }
.rg-tips-head { margin: 44px 0 4px; }
.rg-h2 { font-size: clamp(26px, 3vw, 40px); line-height: 1.1; letter-spacing: -.03em; font-weight: 800; margin: 0; color: var(--ink); }
.rg-sec { background: #fff; border: 1px solid var(--line); border-radius: 24px; padding: 26px 28px; box-shadow: 0 10px 28px rgba(4,33,29,.05); scroll-margin-top: 96px; }
.rg-sec-head { display: flex; gap: 14px; align-items: flex-start; margin: 0 0 16px; }
.rg-tip-ic { width: 44px; height: 44px; border-radius: 14px; background: #E4F6F1; color: #0E7C68; display: grid; place-items: center; flex: none; }
.rg-sec-num { margin: 0; font-size: 11.5px; font-weight: 800; letter-spacing: .14em; color: var(--acc); }
.rg-sec h3 { margin: 2px 0 4px; font-size: clamp(21px, 1.9vw, 27px); line-height: 1.2; letter-spacing: -.02em; font-weight: 800; color: var(--ink); }
.rg-sec-short { margin: 0; font-size: 15px; color: var(--dim); }
.rg-sec.has-side .rg-sec-body { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(300px, .85fr); gap: 28px; align-items: start; }
.rg-sec-text { font-size: 16px; line-height: 1.65; color: #26332F; max-width: 72ch; }
.rg-sec-text p { margin: 0 0 12px; }
.rg-points { list-style: none; margin: 0 0 12px; padding: 0; display: grid; gap: 10px; }
.rg-sec:not(.has-side) .rg-points { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.rg-points li { padding: 12px 14px; background: #FBFAF6; border: 1px solid var(--line); border-radius: 14px; line-height: 1.5; font-size: 15px; }
.rg-points b { color: #04211D; }
.rg-sec-side { position: sticky; top: 96px; }
.rg-side-card, .rg-sec-side .rg-calc { background: #FBFAF6; border: 1px solid var(--line); border-radius: 20px; padding: 16px; }
.rg-side-kicker { margin: 0 0 10px; font-size: 11.5px; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; color: var(--acc); }
.rg-glance { margin: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.rg-glance div { background: #fff; border: 1px solid var(--line); border-radius: 14px; padding: 10px 12px; }
.rg-glance dt { font-size: 12px; font-weight: 700; color: var(--dim); }
.rg-glance dd { margin: 3px 0 0; font-size: 15.5px; font-weight: 800; color: var(--ink); }
.rg-take { margin: 10px 0 0; padding: 11px 13px; border-radius: 14px; background: #04211D; color: #E4F6F1; font-weight: 700; font-size: 14.5px; }
.rg-take b { color: #5EEAD4; }
.rg-calc { display: grid; gap: 10px; margin: 0; }
.rg-calc label { display: grid; gap: 6px; font-size: 13px; font-weight: 800; color: var(--dim); }
.rg-calc input { border: 1.5px solid var(--line); border-radius: 12px; padding: 11px 12px; font: inherit; font-size: 16px; font-weight: 700; color: var(--ink); }
.rg-calc-out { border-radius: 16px; background: #E4F6F1; padding: 14px; color: #0E5E50; }
.rg-calc-out b { display: block; font-size: 26px; color: #04211D; letter-spacing: -.02em; }
.rg-check { display: grid; gap: 6px; margin: 4px 0 0; padding: 0; list-style: none; }
.rg-check label { display: flex; gap: 10px; align-items: center; font-weight: 600; cursor: pointer; padding: 6px 0; }
.rg-check input { width: 20px; height: 20px; accent-color: #0E7C68; flex: none; }
.rg-check .is-done { color: var(--dim); text-decoration: line-through; }
.rg-timeline { width: 100%; height: auto; display: block; margin: 0; }

@media (max-width: 1179px) {
  .rg-page { grid-template-columns: 1fr; }
  .rg-railcol { display: none; }
  .rg-bar { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; position: sticky; top: var(--rg-top, 70px); z-index: 950;
    margin: 0 -24px 12px; padding: 10px 24px; background: rgba(244,242,237,.94); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); border-bottom: 1px solid var(--line); }
  .rg-bar::-webkit-scrollbar { display: none; }
  .rg-bar-chip { flex: none; padding: 8px 13px; border-radius: 999px; border: 1.5px solid var(--line); background: #fff; color: var(--ink); text-decoration: none; font-weight: 800; font-size: 13px; white-space: nowrap; }
  .rg-bar-chip.is-on { background: #04211D; border-color: #04211D; color: #fff; }
  .rg-sec, .rg-finder { scroll-margin-top: 140px; }
}
@media (max-width: 980px) {
  /* Phone: the map fills one screen; the questions and results live in a bottom sheet over it. */
  .rg-finder-sub, .rg-intro { display: none; }
  .rg-finder-head { margin-bottom: 12px; }
  .rg-tool { position: relative; display: block; height: calc(100svh - 136px); min-height: 520px; max-height: 920px; scroll-margin-top: 136px;
    border-radius: 22px; overflow: hidden; border: 1px solid var(--line); box-shadow: 0 14px 34px rgba(4,33,29,.12); }
  .rg-mapcol { position: absolute; inset: 0; }
  .rg-mapbox { height: 100%; border-radius: 0; border: 0; box-shadow: none; }
  .rg-panel { position: absolute; left: 0; right: 0; bottom: 0; z-index: 1100; height: 64%; border-radius: 22px 22px 0 0; padding: 0 12px 16px; gap: 10px;
    background: #F4F2ED; color: var(--ink); box-shadow: 0 -10px 30px rgba(4,33,29,.2); transition: height .25s ease; overscroll-behavior: auto; }
  .rg-panel[data-sheet="peek"] { height: 192px; }
  .rg-panel [data-area] { scroll-margin-top: 78px; }
  .rg-panel[data-sheet="full"] { height: calc(100% - 54px); }
  .rg-sheet-top { margin: 0 -12px; padding: 0 12px 2px; background: #F4F2ED; }
  .rg-sheet-handle { display: grid; place-items: center; width: 100%; height: 26px; border: 0; background: none; cursor: grab; touch-action: none; padding: 0; }
  .rg-sheet-handle i { width: 44px; height: 5px; border-radius: 99px; background: #C2BBAA; }
  .rg-stepper.rg-stepper--5 { margin: 0; padding: 0 0 6px; background: none; gap: 6px; }
  .rg-stepper.rg-stepper--5 button { flex-direction: row; justify-content: center; align-items: center; padding: 5px; background: rgba(4,33,29,.06); border-radius: 12px; }
  .rg-stepper--5 .rg-stepper-t { display: none; }
  .rg-stepper-n { width: 22px; height: 22px; background: rgba(4,33,29,.1); color: #04211D; }
  .rg-stepper-i.is-done .rg-stepper-n { background: #E4F6F1; color: #0E7C68; }
  .rg-panel[data-sheet="peek"] .rg-stepper { display: none; }
  .rg-swipewrap { display: grid; gap: 6px; }
  .rg-panel:not([data-sheet="peek"]) .rg-swipewrap, .rg-panel[data-step="5"][data-sheet="peek"] .rg-rest { display: none; }
  .rg-panel .rg-card { border-color: var(--line); box-shadow: none; padding: 14px; }
  .rg-note--panel { color: var(--dim); }
  .rg-tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
  .rg-tile { min-height: 66px; padding: 8px 3px; font-size: 11.5px; border-radius: 14px; gap: 4px; }
  .rg-tile-n { top: 4px; left: 4px; width: 17px; height: 17px; font-size: 10.5px; }
  .rg-mc { top: 8px; left: 8px; right: 8px; gap: 6px; }
  .rg-mc-top { gap: 6px; }
  .rg-lenses { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; margin: -2px; padding: 2px 2px 6px; }
  .rg-lenses::-webkit-scrollbar { display: none; }
  .rg-mc-under { width: 100%; max-width: none; }
  .rg-lensb, .rg-layers-btn { padding: 7px 11px; font-size: 12.5px; }
  .rg-layers-btn span { display: none; }
  .rg-legend { font-size: 11.5px; padding: 6px 10px; border-radius: 12px; }
  .rg-legend-names { font-size: 11px; }
  .rg-tool:not([data-sheet="peek"]) .rg-legend-names, .rg-tool[data-sheet="full"] .rg-mc-under { display: none; }
  .rg-mc { z-index: 1150; }
  .rg-layers-pop { max-height: calc(100svh - 300px); overflow-y: auto; }
  .rg-mc-under .rg-clock { width: 100%; box-sizing: border-box; min-width: 0; padding: 4px 12px 4px 4px; }
  .rg-clock b { min-width: 0; font-size: 13px; }
  .rg-seg-b { padding: 6px 7px; font-size: 11.5px; }
  .rg-pickbar { bottom: auto; top: 100px; }
  .rg-modal { place-items: end center; padding: 0; }
  .rg-modal-box { border-radius: 22px 22px 0 0; max-height: 92vh; }
  .rg-sec.has-side .rg-sec-body { grid-template-columns: 1fr; gap: 16px; }
  .rg-sec-side { position: static; }
  .rg-sec:not(.has-side) .rg-points { grid-template-columns: 1fr; }
}
@media (max-width: 900px) {
  /* The site's fixed bottom bar (70 px) shows from here down: the map + sheet fit above it. */
  .rg-tool { height: calc(100svh - 206px - env(safe-area-inset-bottom, 0px)); min-height: 470px; }
  .rg-panel { height: 66%; }
}
@media (max-width: 640px) {
  .rg-band-in { padding-top: 88px; padding-bottom: 20px; }
  .rg-facts { display: none; }
  .rg-sub { font-size: 14.5px; margin-top: 10px; }
  .rg-main { padding-top: 14px; }
  .rg-card { padding: 15px; border-radius: 18px; }
  .rg-clock b { min-width: 0; font-size: 13.5px; }
  .rg-wrap { padding-left: 16px; padding-right: 16px; }
  .rg-bar { margin: 0 -16px 10px; padding: 9px 16px; }
  .rg-sec { padding: 18px 16px; border-radius: 20px; }
  .rg-sec-text { font-size: 15.5px; }
}
`;
