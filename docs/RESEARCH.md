# Research: Bangkok buildable-envelope rules (zone พ.3, condominium)

Research date: 2026-12-09 (session 1, hours 0–2 of the 48h clock). No application code written.

## 0. How to read this file

| Tag | Meaning | Allowed in code? |
|---|---|---|
| **CONFIRMED** | Seen in the legal text (or a faithful consolidation of it), and cross-checked by a second, independent route (another document, the BMA GIS attributes, or a second agent reading a different copy). | Yes, with citation shown in UI |
| **SOURCED** | Seen in one copy of the legal text only (single route). | Yes, flagged "verify" in UI |
| **INTERPRETATION** | Our reading where the text is silent or ambiguous. | Only as a labelled, toggleable assumption |
| **UNVERIFIED** | Not seen in any source (memory/snippet). | **No** — listed in §6 |

### Source access — important limitation
The Royal Gazette (ratchakitcha.soc.go.th) and BMA's own PDF of the 2544 ordinance returned **HTTP 403** to automated fetches. Legal text was therefore read from:

| Key | Document | URL | Nature |
|---|---|---|---|
| **[CP56]** | กฎกระทรวงให้ใช้บังคับผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖ — Royal Gazette เล่ม ๑๓๐ ตอนที่ ๔๑ ก, ๑๖ พ.ค. ๒๕๕๖, incl. erratum เล่ม ๑๓๐ ตอนที่ ๙๑ ก, ๙ ต.ค. ๒๕๕๖ | https://download.asa.or.th/03media/04law/cpa/mr56-bma.pdf (Gazette original: https://www.ratchakitcha.soc.go.th/DATA/PDF/2556/A/041/1.PDF) | Scan of the Gazette pages hosted by the Association of Siamese Architects (ASA) |
| **[R33]** | กฎกระทรวง ฉบับที่ ๓๓ (พ.ศ. ๒๕๓๕) as amended by ฉบับที่ ๕๐ (พ.ศ. ๒๕๔๐) and ฉบับที่ ๖๙ (พ.ศ. ๒๕๖๔) | https://download.asa.or.th/03media/04law/cba/mr/mr35-33-upd69.pdf · also https://download.asa.or.th/03media/04law/fubr/a3_bcmr33-64.pdf | ASA consolidation, with Gazette footnotes |
| **[R55]** | กฎกระทรวง ฉบับที่ ๕๕ (พ.ศ. ๒๕๔๓) as amended to ฉบับที่ ๖๘ (พ.ศ. ๒๕๖๓) | https://download.asa.or.th/03media/04law/cba/mr/mr43-55-upd68.pdf | ASA consolidation |
| **[BKK44]** | ข้อบัญญัติกรุงเทพมหานคร เรื่อง ควบคุมอาคาร พ.ศ. ๒๕๔๔ | https://lawplayer.com/th/act/pythainlp_913eb25903dfb0d1 | Aggregator (secondary); BMA PDF blocked |
| **[R07]** | กฎกระทรวง ฉบับที่ ๗ (พ.ศ. ๒๕๑๗) as amended to ฉบับที่ ๖๔ (พ.ศ. ๒๕๕๕) — parking | https://download.asa.or.th/03media/04law/cba/mr/mr17-07-upd64.pdf | ASA consolidation |
| **[BMC]** | BMA Council special-committee report 48/2562 (quotes Reg. 33 ข้อ 1–3, 5) | https://bmc.go.th/wp-content/uploads/2020/06/48_2562.pdf | Official, quotes the rule |
| **[OCS90]**, **[OCS101]** | Office of the Council of State opinions 90/2551 and 101/2543 | https://comment.ocs.go.th/main/download/dlf/pdf/เรื่องเสร็จที่%20090-2551 · …101-2543 | Official, quotes the Act and Reg. 33 |
| **[GIS]** | BMA City Planning ArcGIS Server (ผังเมืองรวม 2556 land-use layer; ROAD_BMA road layer) | https://cpudgiapp.bangkok.go.th/arcgis/rest/services | Official dataset, queried live |

**Action for the candidate (manual, ~15 min):** open the two Gazette PDFs above in a normal browser (403 is likely bot-blocking) and spot-check ข้อ ๒๐ of CP56 and ข้อ ๒–๖ of R33. This upgrades the core rules from "consolidation" to "primary".

---

## 1. Q1 — Which comprehensive plan is in force (Dec 2026)?

**Answer: the 2013 plan (ผังเมืองรวมกรุงเทพมหานคร พ.ศ. ๒๕๕๖). The 4th revision is a draft, not in force.** Status: CONFIRMED (multiple independent sources, but status evidence is secondary/official-GIS, not a Gazette notice).

| Date | Event | Source |
|---|---|---|
| 9 May 2013 | Signed. ข้อ ๑: "กฎกระทรวงนี้ให้ใช้บังคับได้มีกำหนดห้าปี" (5-year term) | [CP56] |
| 16 May 2013 | Published, Gazette เล่ม ๑๓๐ ตอน ๔๑ ก | [CP56] |
| 9 Oct 2013 | Erratum, incl. ข้อ ๓๖ (road-width definitions) | [CP56] appendix |
| 2019 | Town Planning Act B.E. 2562 มาตรา ๑๑๑: plans in force on the Act's start date "ให้มีผลใช้บังคับได้ต่อไปจนกว่าจะมี…ผังเมืองรวมใช้บังคับในพื้นที่เดียวกัน" — stay in force until replaced | yotathai.com/yotanews/town-planning-act62 (secondary quote; primary Act text not opened) |
| 9 Apr 2026 | Bangkok planning committee approves the 4th-revision draft; calls 2013 plan current | policywatch.thaipbs.or.th/article/agriculture-62 (secondary) |
| 10 Aug – 9 Nov 2026 | 90-day public posting / objections of the draft | plan4bangkok.com/process (consultant-run project site); BMA GIS service name `Plan4BKK/ร่างผังเมืองรวมกรุงเทพมหานคร_ปิดประกาศ90วัน_20260818` |
| Nov 2026 | ≈5,000 objections; step 11 of 18; "คาดว่าจะประกาศบังคับใช้ได้ประมาณปลายปี 2570" (expected late 2027) | thansettakij.com/real-estate/673416 (secondary) |

Additional evidence: BMA's live GIS layer `GI_Platform/BMAGI_Planing/MapServer/1` is described as the 2556 regulation and returns 2556 FAR/OSR values (verified by us, §1b).

**Open points**
- The 2018 expiry of the 5-year term: the extension instrument (if any) before มาตรา ๑๑๑ took over was **not found** (UNVERIFIED). Doesn't change the conclusion: every 2026 source treats the 2013 plan as operative.
- A 2023 report of a มาตรา ๓๕ amendment to the 2013 plan (dailynews, 403) — effect unknown. May explain the พ.3-16 GIS anomaly (§5, C1).

**Design decision (⚖️):** Rules engine uses the 2013 plan. The draft (new zone codes, e.g. พ.7/พ.8, and different FAR/OSR) is shown only as a labelled "draft 2027 preview" if time allows — it is machine-readable in the same GIS server.

## 1b. FAR / OSR — 2013 plan

**Definitions** ([CP56] ข้อ ๔) — CONFIRMED:
- FAR — "อัตราส่วนพื้นที่อาคารรวมทุกชั้นของอาคารทุกหลังต่อพื้นที่ดินที่ใช้เป็นที่ตั้งอาคาร" → total floor area of all floors of all buildings ÷ site area.
- OSR — "อัตราส่วนของที่ว่างอันปราศจากสิ่งปกคลุมของพื้นที่ดินที่ใช้เป็นที่ตั้งอาคารต่อพื้นที่อาคารรวมทุกชั้นของอาคารทุกหลัง" → uncovered open land on the site ÷ total floor area, as %.

**Zone table** ([CP56], read by agent; พ.3 row read again directly by us from the text; all values match BMA GIS attributes LUP_FAR/LUP_OSR at sampled points):

| Zone | Clause | Max FAR | Min OSR | Status |
|---|---|---|---|---|
| ย.8 | ข้อ ๑๕ | 6:1 | 5% | SOURCED |
| ย.9 | ข้อ ๑๖ | 7:1 | 4.5% | CONFIRMED (text + GIS) |
| ย.10 | ข้อ ๑๗ | 8:1 | 4% | SOURCED |
| พ.3 | ข้อ ๒๐ | **7:1** | **4.5%** | **CONFIRMED** (text read twice + GIS, 43/44 sub-zones) |
| พ.4 | ข้อ ๒๑ | 8:1 | 4% | SOURCED |
| พ.5 | ข้อ ๒๒ | 10:1 | 3% | CONFIRMED (text + GIS) |

(ย.5–ย.7, พ.1–พ.2 also in agent report: 4/7.5, 4.5/6.5, 5/6, 5/6, 6/5 — SOURCED.)

**พ.3 clause ข้อ ๒๐, the parts that bind the envelope** — CONFIRMED, quoted from the Gazette text:
> "การใช้ประโยชน์ที่ดินประเภทนี้ที่ไม่ใช่เพื่อการอยู่อาศัยประเภทบ้านเดี่ยวและบ้านแฝดให้เป็นไปดังต่อไปนี้ (๑) มีอัตราส่วนพื้นที่อาคารรวมต่อพื้นที่ดินไม่เกิน ๗ : ๑ … (๒) มีอัตราส่วนของที่ว่างต่อพื้นที่อาคารรวมไม่น้อยกว่าร้อยละสี่จุดห้า แต่อัตราส่วนของที่ว่างต้องไม่ต่ำกว่าเกณฑ์ขั้นต่ำของที่ว่างอันปราศจากสิ่งปกคลุมตามกฎหมายว่าด้วยการควบคุมอาคาร … และให้มีพื้นที่น้ำซึมผ่านได้เพื่อปลูกต้นไม้ไม่น้อยกว่าร้อยละห้าสิบของพื้นที่ว่าง"

English: for everything except detached/semi-detached houses: (1) FAR ≤ 7; (2) OSR ≥ 4.5% of total floor area, and never less than the Building Control Act's open-space minimum; and ≥ 50% of the open space must be permeable planted ground. FAR/OSR are preserved across later subdivision of the plot.

Effective: 16 May 2013. In force Dec 2026: **yes**.

---

## 2. Q2 — Setbacks (high-rise residential)

Definitions first — CONFIRMED ([R33] ข้อ 1; Act s.4 via [OCS90]; [BKK44] ข้อ 5(110)):
- **อาคารสูง (high-rise)**: "ความสูงตั้งแต่ 23.00 เมตรขึ้นไป … วัดจากระดับพื้นดินที่ก่อสร้างถึงพื้นดาดฟ้า สำหรับอาคารทรงจั่วหรือปั้นหยาให้วัดจากระดับพื้นดินที่ก่อสร้างถึงยอดผนังของชั้นสูงสุด" — ≥ 23 m, ground to roof-deck slab (to top of top-storey wall for gable/hip roofs).
- **อาคารขนาดใหญ่พิเศษ (special large building)**: ≥ 10,000 m² total floor area (Reg. 33 adds "or any one floor"). No height test.
- **อาคารขนาดใหญ่ (large building)** [R55] ข้อ 1: > 2,000 m², or ≥ 15 m high and > 1,000 m².

| ID | Rule | Thai (quoted) | English | Source | Dates | In force | Status | Geometry |
|---|---|---|---|---|---|---|---|---|
| **S1** | High-rise / special-large: **6.00 m from every boundary and public road**, above **and below** ground | "ส่วนที่เป็นขอบเขตนอกสุดของอาคารสูงหรืออาคารขนาดใหญ่พิเศษไม่ว่าจะอยู่ในระดับเหนือพื้นดินหรือต่ำกว่าระดับพื้นดิน ต้องห่างจากเขตที่ดินของผู้อื่นหรือถนนสาธารณะไม่น้อยกว่า 6.00 เมตร ทั้งนี้ไม่รวมถึงส่วนที่เป็นฐานรากของอาคาร" | Outermost part of the building (incl. balconies, cantilevers, basement), not foundations, ≥ 6 m from others' land and from public roads | [R33] ข้อ 4 (text substituted by Reg. 50) | Reg. 33: Gazette 109/11, 17 Feb 1992; Reg. 50: Gazette 114/67ก, 11 Nov 1997 | Yes (Reg. 69/2564 did not touch ข้อ 2–6) | **CONFIRMED** (two agents, two ASA files) | Inward offset 6 m on all edges |
| **S2** | **6 m fire-engine road around the building**, open to the sky | "ต้องจัดให้มีถนนที่มีผิวการจราจรกว้างไม่น้อยกว่า 6.00 เมตร ที่ปราศจากสิ่งปกคลุมโดยรอบอาคาร เพื่อให้รถดับเพลิงสามารถเข้าออกได้โดยสะดวก" | ≥ 6 m uncovered traffic surface all round the building | [R33] ข้อ 3; quoted in [BMC] | as S1 | Yes | **CONFIRMED** | Checklist: 6 m ring around tower must lie inside plot and be uncovered. INTERPRETATION: may sit in the S1 band; podium overhangs over it not allowed |
| S3 | Road setback, building > 2 storeys / > 8 m | "(1) …ถนนสาธารณะนั้นมีความกว้างน้อยกว่า 10 เมตร ให้ร่นแนวอาคารห่างจากกึ่งกลางถนนสาธารณะอย่างน้อย 6 เมตร (2) …ตั้งแต่ 10 เมตรขึ้นไป แต่ไม่เกิน 20 เมตร … อย่างน้อย 1 ใน 10 ของความกว้างของถนนสาธารณะ (3) …เกิน 20 เมตรขึ้นไป … อย่างน้อย 2 เมตร" | Road < 10 m: 6 m from centreline; 10–20 m: W/10 from road boundary; > 20 m: 2 m from boundary | [R55] ข้อ 41; same in [BKK44] ข้อ 50 | Reg. 55: Gazette 117/75ก, 7 Aug 2000 | Yes | **SOURCED** (+BKK aggregator) | Front-edge offset = max(S1, S3). For a high-rise S1 always governs; S3 matters only for < 23 m designs |
| S4 | Side/rear distance of walls with openings/balconies | "(1) อาคารที่มีความสูงไม่เกิน 9 เมตร …ไม่น้อยกว่า 2 เมตร (2) …เกิน 9 เมตร แต่ไม่ถึง 23 เมตร …ไม่น้อยกว่า 3 เมตร" | ≤ 9 m: 2 m; 9–23 m: 3 m (blank walls may be closer, ≥ 0.5 m) | [R55] ข้อ 50; [BKK44] ข้อ 54 | as S3 | Yes | SOURCED | Only for non-high-rise designs; superseded by S1 at ≥ 23 m |
| S5 | Buildings > 15 m: 2 m clear all round | "อาคารที่มีความสูงเกิน ๑๕ เมตร ต้องมีที่ว่างโดยรอบอาคารไม่น้อยกว่า ๒ เมตร" | | [BKK44] ข้อ 55 | 2001 | Likely | SOURCED (aggregator) | Superseded by S1 |
| S6 | Watercourse setback | "…แหล่งน้ำสาธารณะนั้นมีความกว้างน้อยกว่า 10 เมตร ต้องร่นแนวอาคารให้ห่างจากเขตแหล่งน้ำสาธารณะนั้นไม่น้อยกว่า 3 เมตร แต่ถ้า…ตั้งแต่ 10 เมตรขึ้นไป …ไม่น้อยกว่า 6 เมตร"; lakes/sea ≥ 12 m | Canal < 10 m: 3 m; ≥ 10 m: 6 m | [R55] ข้อ 42 | as S3 | Yes | SOURCED | Optional edge type "canal"; offset max(S1, S6). Demo site has no canal → low priority |

---

## 3. Q3 — Height vs road width

| ID | Rule | Thai (quoted) | English | Source | Status |
|---|---|---|---|---|---|
| **H1** | Height ≤ 2 × horizontal distance to the **far side** of the nearest public road | "ความสูงของอาคารไม่ว่าจากจุดหนึ่งจุดใด ต้องไม่เกินสองเท่าของระยะราบ วัดจากจุดนั้นไปตั้งฉากกับแนวเขตด้านตรงข้ามของถนนสาธารณะที่อยู่ใกล้อาคารนั้นที่สุด" | At any point P: h(P) ≤ 2·d(P), d = perpendicular distance from P to the opposite boundary of the nearest public road. So with road right-of-way W and setback s from the near boundary: h ≤ 2(W + s) | [R55] ข้อ 44 ¶1; [BKK44] ข้อ 49 (same rule) | **SOURCED** (two separate texts, same wording) |
| H2 | How height is measured | "ให้วัดแนวดิ่งจากระดับถนนหรือระดับพื้นดินที่ก่อสร้างขึ้นไปถึงส่วนของอาคารที่สูงที่สุด" + (Reg. 68, 2020) rooftop structures that are themselves buildings are not counted | From road/ground level to highest part | [R55] ข้อ 44 ¶2–3 | SOURCED |
| H3 | Two roads (unequal, ≤ 60 m apart, building ≤ 60 m along wider) / corner plots: measure to far side of the **wider** road | "…แนวเขตถนนสาธารณะด้านตรงข้ามของสายที่กว้างกว่า" | | [R55] ข้อ 45, 46 | SOURCED |
| H4 | Bangkok bonus: within 100 m of a road ≥ 80 m wide with ≥ 12 m access → height computed from that road | "กรณีอาคารตั้งอยู่ริมหรือห่างไม่เกิน ๑๐๐ เมตร จากถนนสาธารณะที่กว้างไม่น้อยกว่า ๘๐ เมตร…" | | [BKK44] ข้อ 49 | SOURCED (aggregator). Not relevant to demo site (Rama IV = 30 m) |
| H5 | **No absolute metre cap** in R33/R55/BKK44 outside special areas | — | Narrow roads cap height indirectly via R1 below (no high-rise on < 10 m road) | absence in texts read | INTERPRETATION (absence of evidence) |

**Geometry:** a sloped half-space — plane rising at 2:1 (63.4°) from the far edge of the governing road at road level. Height of the envelope over a footprint point = 2·d(P). Demo numbers: Rama IV W = 30 m, s = 6 m → h ≤ 72 m at the front face, rising 2 m per metre deeper into the plot.

Airport obstacle surfaces (Suvarnabhumi/Don Mueang), Rattanakosin/riverside 16 m limits: **UNVERIFIED and out of scope** — demo site is far from both; to be stated in the write-up.

---

## 4. Q4 — Road-width prerequisites

### 4a. Building-control law (all zones)
**R1** — [R33] ข้อ 2 (substituted by Reg. 50 2540), quoted in [BMC] and [OCS101] — **CONFIRMED**:
> "ที่ดินที่ใช้เป็นที่ตั้งของอาคารสูงหรืออาคารขนาดใหญ่พิเศษที่มีพื้นที่อาคารรวมกันทุกชั้นไม่เกิน 30,000 ตารางเมตร ต้องมีด้านหนึ่งด้านใดของที่ดินนั้นยาวไม่น้อยกว่า 12.00 เมตร ติดถนนสาธารณะที่มีเขตทางกว้างไม่น้อยกว่า 10.00 เมตร ยาวต่อเนื่องกันโดยตลอดจนไปเชื่อมต่อกับถนนสาธารณะอื่นที่มีเขตทางกว้างไม่น้อยกว่า 10.00 เมตร" … (> 30,000 m²: "…เขตทางกว้างไม่น้อยกว่า 18.00 เมตร…") … "ที่ดินด้านที่ติดถนนสาธารณะ…ต้องมีความกว้างไม่น้อยกว่า 12.00 เมตร ยาวต่อเนื่องกันโดยตลอดจนถึงบริเวณที่ตั้งของอาคาร…"

| Total floor area of high-rise / ≥ 10,000 m² building | Frontage | Road right-of-way | Road continues to |
|---|---|---|---|
| ≤ 30,000 m² | ≥ 12 m | ≥ 10 m | another public road ≥ 10 m |
| > 30,000 m² | ≥ 12 m | ≥ 18 m | another public road ≥ 18 m |

Also [R33] ข้อ 5: FAR ≤ 10:1 (looser than พ.3's 7:1); ข้อ 6: residential high-rise open space ≥ **30% of site area** ("ที่ว่างไม่น้อยกว่าร้อยละ 30 ของพื้นที่ดินที่ใช้เป็นที่ตั้งอาคาร") — CONFIRMED.
- "Public road" = open to public use, whether or not owned privately or tolled ([R33] definition). Width = right-of-way as it physically exists (Supreme Admin. Court อ.588/2557, via [BMC]). Private sois: manual-check flag. — SOURCED.
- No road/frontage rule for อาคารขนาดใหญ่ (non-high-rise) in Reg. 55 was found; the frequently cited "Reg. 4 (2526)" was not located — UNVERIFIED, not modelled.

### 4b. City plan, zone พ.3 (condo = "อาคารอยู่อาศัยรวม") — **CONFIRMED** ([CP56] ข้อ ๒๐ (๙), read directly)
> "(๙) การอยู่อาศัยประเภทอาคารอยู่อาศัยรวมที่มีพื้นที่อาคารรวมเกิน ๕,๐๐๐ ตารางเมตร เว้นแต่ (ก) …เกิน ๕,๐๐๐ ตารางเมตรแต่ไม่เกิน ๑๐,๐๐๐ ตารางเมตร ที่ตั้งอยู่ริมถนนสาธารณะที่มีขนาดเขตทางไม่น้อยกว่า ๑๖ เมตร หรือตั้งอยู่ภายในระยะ ๕๐๐ เมตรจากบริเวณโดยรอบสถานีรถไฟฟ้าขนส่งมวลชน (ข) …เกิน ๑๐,๐๐๐ ตารางเมตรที่ตั้งอยู่ริมถนนสาธารณะที่มีขนาดเขตทางไม่น้อยกว่า ๓๐ เมตร หรือตั้งอยู่ภายในระยะ ๕๐๐ เมตรจากบริเวณโดยรอบสถานีรถไฟฟ้าขนส่งมวลชน"

| Condo total floor area | Allowed in พ.3 if… |
|---|---|
| ≤ 5,000 m² | always |
| 5,000–10,000 m² | road right-of-way ≥ 16 m **or** ≤ 500 m from a mass-transit station |
| > 10,000 m² | road right-of-way ≥ 30 m **or** ≤ 500 m from a mass-transit station |

- "On a road of width X" ([CP56] ข้อ ๓๖ as corrected by erratum): for 16 m — one side ≥ 16 m fronting the road used as access, road continues to another public road; site within 300 m of the road; for 30 m — frontage ≥ 30 m, within 500 m. — SOURCED (one agent; exact frontage wording to re-read).
- Station distance "ให้วัดระยะจากแนวเขตชานชาลาสถานีรถไฟฟ้าขนส่งมวลชน" — measured from the **platform edge** ([CP56] ข้อ ๓๗). — SOURCED.
- In ย.8–ย.10, พ.4, พ.5 the plan imposes **no** condo restriction (agent searched full text for "อาคารอยู่อาศัยรวม"). — SOURCED.

---

## 5. Q5 — FAR bonuses (2013 plan, ข้อ ๕๑–๕๗) — SOURCED

| Clause | Condition | Bonus | Usable by a condo? |
|---|---|---|---|
| ๕๒ | Affordable housing for low-income households / relocated residents | ≤ +20%, extra GFA ≤ 4× housing area provided | Yes |
| ๕๓ | Public open space on site (ย.8–10, พ.2–5), "อาคารสาธารณะ" | ≤ +20%, ≤ 5× open area | Doubtful — condo is probably not a public building (INTERPRETATION) |
| ๕๔ | Public park-and-ride near 8 named outer stations | ≤ +20% | No (public building; demo not near those stations) |
| ๕๕ | Rainwater retention ≥ 1 m³ / 50 m² of site | +5%, pro-rata up to +20% | Yes |
| ๕๖ | Thai green-building certification (levels 1–4) | +5 / 10 / 15 / 20% | Yes |
| ๕๗ | **Cap on all bonuses combined** | ≤ +20% total | — |

**There is no general "near a station" FAR bonus in the 2013 plan** (contrary to the assumption in PLAN v0). Station proximity only relaxes use/road conditions (§4b).
**Decision (⚖️):** bonuses are out of the core engine; offered as an optional toggle (rainwater / green level) clearly labelled, capped at +20%. Max FAR in พ.3 with bonus = 8.4.

---

## 6. Q6 — What counts as floor area / open space

| Item | Rule | Source | Status |
|---|---|---|---|
| "พื้นที่อาคาร" (floor area) | "พื้นที่ของพื้นของอาคารแต่ละชั้นที่บุคคลเข้าอยู่หรือเข้าใช้สอยได้ภายในขอบเขตด้านนอกของคานหรือภายในพื้นนั้น หรือภายในขอบเขตด้านนอกของผนังของอาคาร และหมายความรวมถึงเฉลียงหรือระเบียงด้วย แต่ไม่รวมพื้นดาดฟ้า และบันไดนอกหลังคา" — measured to outer face of walls/beams; **balconies included**; roof deck and roof stairs excluded | [R33] ข้อ 1 (Reg. 50) | CONFIRMED |
| Indoor/structured parking, corridors, basements, plant rooms | Not excluded by the definition ⇒ **counted** if people can enter/use them | [R33] ข้อ 1 + ONEP EIA guidance consistent | INTERPRETATION (strong) |
| FAR's "พื้นที่อาคารรวม" in the city plan | Not separately defined in CP56; we apply the R33 definition | [CP56] ข้อ ๔ | INTERPRETATION — state in UI |
| "ที่ว่าง" (open space) | "พื้นที่อันปราศจากหลังคาหรือสิ่งก่อสร้างปกคลุม … อาจจะจัดให้เป็นบ่อน้ำ สระว่ายน้ำ … หรือที่จอดรถ ที่อยู่ภายนอกอาคารก็ได้ และให้หมายความรวมถึงพื้นที่ของสิ่งก่อสร้างหรืออาคารที่สูงจากระดับพื้นดินไม่เกิน 1.20 เมตร และไม่มีหลังคาหรือสิ่งก่อสร้างปกคลุม" — uncovered area; outdoor parking, pools count; structures ≤ 1.20 m with nothing above count; **area under overhangs/balconies does not** | [R33]/[R55] ข้อ 1 | CONFIRMED |
| Permeable planted area | ≥ 50% of open space (พ.3 ข้อ ๒๐ (๒)) | [CP56] | CONFIRMED |

**Consequences for the model ("floor areas add up")**
- GFA = Σ floor plates (outer wall line, balconies included) incl. podium parking floors.
- Open space = site area − covered footprint (largest projection incl. overhangs) — at grade.
- Binding open-space rule = max( OSR × GFA , 30% × site [R33 ข้อ 6] ). Worked: พ.3 at full FAR 7 → 4.5% × 7 = **31.5% of site** > 30% ⇒ the city-plan OSR binds; max footprint ≈ 68.5% of site — but the 6 m setback (S1) usually binds harder on small plots.

### Checklist-only items (not envelope)
| Item | Rule | Source | Status |
|---|---|---|---|
| Parking | Condo with units ≥ 60 m² (or any large building): **1 space per unit**; large building: max(sum of uses, **1 per 120 m²** floor area) — Bangkok former municipal area. Elsewhere 1/2 units, 1/240 m². Driveways ≥ 6 m (two-way). | [R07] ข้อ 2–3, 8 | SOURCED; which rate applies to Khlong Toei district — UNVERIFIED (assume inner rate, labelled) |
| EIA | "อาคารอยู่อาศัยรวม … ที่มีจำนวนห้องชุดหรือห้องพักตั้งแต่ 80 ห้องขึ้นไป หรือมีพื้นที่ใช้สอยตั้งแต่ 4,000 ตารางเมตรขึ้นไป" → EIA required | MNRE notice 2566 (20 Dec 2023), row 31; via ASA summary + ONEP | SOURCED; possible 2568 amendment to row 31 — UNVERIFIED. Shown as info, not pass/fail |

---

## 7. Q7 — Data sources

| Need | Source | Verified | Notes |
|---|---|---|---|
| **Zone polygons (2013 plan)** | `https://cpudgiapp.bangkok.go.th/arcgis/rest/services/GI_Platform/BMAGI_Planing/MapServer/1` — fields LUP_ZONE, LUP_SUBZON (Thai numerals, e.g. `พ.๓-๒๗`), LUP_FAR, LUP_OSR, LAW_URL; 607 features; `f=geojson`, `outSR=4326` | **Yes — queried by us**; CORS echoes the request origin | Snapshot to static GeoJSON at build time + live fallback. Licence not stated → attribute "สำนักผังเมือง กรุงเทพมหานคร". LUP setback/height fields are all 0 → do not use. |
| Draft 4th-revision zones | `…/Plan4BKK/ร่างผังเมืองรวมกรุงเทพมหานคร_ปิดประกาศ90วัน_20260818/MapServer/7` | Agent | Optional "draft" overlay only |
| **Road right-of-way widths (official)** | `https://cpudgiapp.bangkok.go.th/arcgis/rest/services/ROAD/ROAD_BMA/MapServer/0` — ROAD_NAME, **ROAD_WIDTH (ความกว้างเขตถนน, m)**, SURFACE_WIDTH, ROAD_LANE, pavements | **Yes — queried by us** | e.g. ถนนพระรามที่ 4 (Khlong Toei section) = **30.0 m**; ซอยสุขุมวิท 22 = 11.0 m; ซอยสุขุมวิท 26 = 11.4 m. Removes the need to guess width from OSM lanes. User can still override. |
| Surrounding buildings | OSM (via OSM API extract; public Overpass instances failed/banned in testing). Height coverage: Asok 47% tagged, Rama 9 4%, Silom 9% | Agent measured | Pre-bake GeoJSON for the demo area. Untagged height default: levels×3.2 m, else 4 levels (≈12 m) — ⚖️ assumption, shown in UI legend. Overture/Google footprints as possible fill-in (not verified). BMA `BMA_Parcel`/`Taxmap`/`BMA3D` services exist — not inspected (follow-up). |
| Roads geometry | OSM ways (+ BMA ROAD_BMA polylines for widths) | Yes | |
| Rail stations | OSM `railway=station` / subway entrances. Rule measures from **platform edge** — OSM rarely maps underground platforms → use station/entrance nodes as proxy (⚖️ INTERPRETATION, flag) | Partly | Note: my first site scan wrongly counted a **bus depot** (อู่คลองเตย) as a station; fixed by filtering to rail tags. |
| Basemap | OpenFreeMap (no key, commercial OK, OSM attribution) | Agent (terms page) | Satellite: Esri World Imagery terms UNVERIFIED; MapTiler free = non-commercial |

---

## 8. Conflicts and anomalies

| # | Conflict | Resolution |
|---|---|---|
| C1 | BMA GIS sub-zone **พ.๓-๑๖ shows FAR 8 / OSR 4**, while ข้อ ๒๐ says 7 / 4.5 for all พ.3 | Unresolved. Possibly the มาตรา ๓๕ amendment (2023) or a data error. Demo avoids พ.3-16; engine reads FAR/OSR **from the clause table**, and flags any GIS mismatch in the UI. |
| C2 | Reg. 33 ข้อ 5 FAR ≤ 10 vs plan FAR 7 | Both apply → strictest (7). |
| C3 | Reg. 33 ข้อ 6 open space ≥ 30% of site vs plan OSR 4.5% of GFA | Both apply → max of the two (plan explicitly says it may not go below BCA minimum). |
| C4 | Special-large building: Act "all floors ≥ 10,000 m²" vs Reg. 33 "all floors **or any one floor**" | For condos the total-floor test governs; apply both (strictest). |
| C5 | BKK44 vs Reg. 55 setbacks | Same values; BKK adds the 80 m-road height bonus (not relevant to demo). Apply strictest. |
| C6 | ArcGIS/OSM disagree on road widths: OSM has almost no `width`; lanes-based estimates differ from BMA ROAD_WIDTH | Use BMA ROAD_WIDTH (official right-of-way); OSM only for geometry. |

## 9. Unresolved / UNVERIFIED (must NOT become code requirements)
1. Primary Gazette check of CP56 ข้อ ๒๐ / ๓๖ / ๓๗ and R33 ข้อ 2–6 (blocked; consolidations used). → candidate manual check.
2. Any amendments after Reg. 68 (2563) / Reg. 69 (2564) to Reg. 55/33 clauses used; a reported draft Reg. 33 fire-safety amendment.
3. 2018–2019 extension instrument of the 2013 plan; the 2023 มาตรา ๓๕ amendment's content (may explain C1).
4. Exact frontage wording of ข้อ ๓๖ (16 m / 30 m road definition) — re-read.
5. Whether a condo is an "อาคารสาธารณะ" (affects bonus ข้อ ๕๓).
6. Parking rate applicable to Khlong Toei (inner vs outer); EIA row 31 after 2568 amendment.
7. Airport height surfaces; Rattanakosin/riverside caps (out of scope, stated).
8. Whether the demo plots are still vacant in Dec 2026 (OSM can be stale) → check imagery.
9. Licence of BMA GIS data (none stated).

---

## 10. Recommendation — zone and demo site

### Zone: **พ.3 (commercial, "ศูนย์พาณิชยกรรมของเมือง"), clause ข้อ ๒๐**
Why the evidence supports it:
1. **Road width changes the answer twice.** It is the only dense zone where the plan ties condo size to road right-of-way (≤ 5,000 / 16 m / 30 m tiers, §4b), on top of Reg. 33's 10 m / 18 m gate (§4a). In ย.8–10/พ.4/พ.5 the road input would barely matter — weak demo of "each rule visibly changes it".
2. **The station exception is a real, spatial rule** (500 m from platform) → moving the plot visibly flips the outcome.
3. **Every number is CONFIRMED**: FAR 7, OSR 4.5%, 50% permeable, condo tiers read directly from the Gazette text, and FAR/OSR match BMA's GIS in 43 of 44 sub-zones.
4. **Official machine-readable data exists**: zone polygons and official road right-of-way widths from the same BMA server, CORS-enabled.

### Demo site A (primary): surface car park on Rama IV, Khlong Toei — sub-zone **พ.๓-๒๗**
- OSM way **500230825**, centroid ≈ **13.72008, 100.56726**; irregular 20-vertex polygon, **≈ 9,043 m²**, perimeter ≈ 566 m (good "real plots aren't rectangles" case).
- Nearest roads: Rama IV (OSM primary, ≈ 35 m from polygon to carriageway centreline — frontage to be confirmed on imagery), Kasem Rat Rd, and unnamed sois.
- Official right-of-way: **Rama IV, Khlong Toei section = 30.0 m** (BMA ROAD_BMA).
- Nearest rail station: MRT Queen Sirikit National Convention Centre ≈ **820 m** (station/entrance nodes) → **no station exemption**, so road width decides.
- Why it's a great demo: max GFA = 7 × 9,043 ≈ **63,300 m²** → > 30,000 m² ⇒ Reg. 33 needs an **18 m** road; > 10,000 m² ⇒ plan needs **30 m** road.
  - Fronting **Rama IV (30 m)**: both pass → full FAR possible; H1 height ≤ 2(30+6) = 72 m at the front face.
  - Switch the frontage to a **soi (≈ 11 m)**: condo capped at **5,000 m²** by the plan (and high-rise still allowed by Reg. 33 since ≥ 10 m but only ≤ 30,000 m²) → envelope and designs collapse visibly. That is exactly the "change the road, everything updates" moment.
- Caveats: vacancy, exact frontage and ownership UNVERIFIED (imagery check); land likely institutional (Port/State) — irrelevant to a feasibility demo, mentioned.

### Demo site B (contrast): brownfield at Ratchadaphisek × Rama III/Duang Phithak, Khlong Toei — also **พ.๓-๒๗**
- OSM way **1186804687**, ≈ **13.72217, 100.55811**, ≈ **15,672 m²**, 18 vertices, fronts Ratchadaphisek Rd (primary).
- ≈ 150–200 m from MRT Queen Sirikit station entrances → **station exemption applies** — shows the other branch of ข้อ ๒๐ (๙).
- Ratchadaphisek right-of-way: to be read from ROAD_BMA (not yet queried).

Rejected: Asok car park (พ.๕-๓, FAR 10) — zone with no condo road condition; Silom car park (พ.๕-๖) — fronts a 3 m soi; Rama 9 sites (ย.๙) — no plan road condition, 4% building-height coverage.

---

## 11. What changed vs PLAN v0 (AI assumptions that were wrong or incomplete)
Recorded for the transcript note (candidate writes the note itself):
1. PLAN v0 assumed a "near transit" FAR bonus — **none exists** in the 2013 plan; proximity relaxes use limits only.
2. PLAN v0 put side setbacks under Reg. 55 — for high-rise the governing rule is **Reg. 33 ข้อ 4: 6 m everywhere, including basements**.
3. PLAN v0 suggested ย.8–ย.10 / พ.3 as equal candidates — in ย.8–10 road width has **no** city-plan effect on condos; only พ.3 makes the road input meaningful.
4. PLAN v0 planned to derive road width from OSM `width`/`lanes` — OSM `width` is ~0% populated; **BMA publishes official right-of-way widths**.
5. PLAN v0 omitted the Reg. 33 30%-of-site open space and the 50% permeable rule, and the fact that OSR (×FAR) binds before it in พ.3.
6. Site scan bug: bus depot counted as a "station" — caught by checking names of the nearest "stations"; filtered to rail.
7. GIS anomaly พ.3-16 (FAR 8) — the GIS layer is not a substitute for the legal text.
