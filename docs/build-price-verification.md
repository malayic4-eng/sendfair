# Nairobi build prices: verification list

**16 December 2026:** Sand, ballast, windows, blocks and day rates below were updated from Nairobi sellers on Jiji and JengaHub. Current figures are in `data/build-costs.json`: sand KES 2,909 a m³, ballast KES 2,500 a m³, blocks KES 55, windows KES 10,500. The table keeps the November status. Written quotes are still needed, above all for roof timber.

The 15 lines below are 86% of the Kenya 3-bedroom estimate (110 m², checked 21 Nov 2026). Verifying them
with dated, written quotes is what makes the calculator trustworthy and lets Quote Check open.

How to verify one line: get a written price (WhatsApp message, receipt, quote or a shop's price list) from a
Nairobi supplier, with the date, the unit (bag, kg, m, m², each, day), and whether delivery or labour is
included. Send it to Claude; Claude updates `data/build-costs.json` with the source, date and range.

| # | Line | Share of total | Price now | Status (21 Nov 2026) | What to ask for |
|---|---|---|---|---|---|
| 1 | Roof timber | 3.2% | KES 570 per m² of roof (lighter 280, heavier 960) | **Corrected 19 Dec 2026, still a guide.** Was KES 2,500 per m² (~KES 510,000, 4× the sheets). Now worked out from Mabati.com's 3-bed roof guide (whole roof KES 280,000–420,000 basic, 420,000–650,000 mid-range; trusses 20–30%) spread over the calculator's 204 m² of roof: ~KES 116,000. | A truss supplier's written quote for a 110 m² bungalow gable roof (trusses + purlins, supply and fix), and whether it's per m² of plan or of roof |
| 2 | Cement | 11.9% | KES 780 per bag | Checked: Construction Kenya list (accurate as of 1 Jan 2026) Simba 32.5R 735, Blue Triangle 755, Bamburi Fundi 780, Tembo 800, Nguvu 855. Options added. | One hardware shop's current price for a 32.5 general-purpose bag |
| 3 | Boundary wall | 10.2% | KES 6,000 per m | Now tagged "All-in rate" (built, materials and labour). | A fundi's or contractor's per-metre quote for a machine-cut stone wall |
| 4 | Steel | 8.6% | KES 123 per kg (KES 1,305 per 12 mm bar) | **Updated 16 Dec 2026:** middle of KES 1,250–1,360 at four Nairobi sellers (October 2026). Earlier, 21 Nov 2026: was KES 1,350 per bar; sources put Y12 at KES 1,000–1,350, typical 1,200 (BeyondForest, June 2026); Construction Kenya average 1,335. | Hardware price for a 12 m Y12 bar |
| 5 | Kitchen cupboards | 7.7% | KES 67,550 per m | Guide; now tagged "All-in rate" (supply and fit). | A carpenter's or kitchen maker's quote per running metre |
| 6 | Wardrobes | 4.8% | KES 25,000 per m | Now tagged "All-in rate" (supply and fit). | Same as kitchen |
| 7 | Masons | 4.6% | KES 1,600 per day | Market range KES 1,200–2,000; KeNHA artisan rate KES 1,700–2,200. | What 2–3 Nairobi fundis charge per day |
| 8 | Floor tiles | 4.4% | KES 1,500 per m² | KES 800–2,200 range, Aug 2026. | Price per m² (or per box with m² per box) for a mid-range ceramic tile |
| 9 | Sand | 4.3% | KES 3,910 per m³ | Lorry KES 38,000–48,000 (18 t), volume assumed 11 m³. | A supplier's lorry price **and the volume in m³** |
| 10 | Septic tank | 3.5% | KES 140,000 | Now tagged "All-in rate". | A fundi's quote for a standard 3-bed concrete septic tank |
| 11 | Windows | 3.3% | KES 13,250 each | Aluminium, Aug 2026. | Price per window opening (size) |
| 12 | Labourers | 3.0% | KES 800 per day | KES 600–1,000. | Casual rate on a Nairobi site |
| 13 | Roofing sheets | 2.9% | KES 580 per m² | Gauge 30 box profile. | Price per metre or per sheet, gauge and width |
| 14 | Blocks | 2.9% | KES 35 each | KES 25–42. | Price per 6-inch block, delivered |
| 15 | Gate | 2.8% | KES 115,000 | KES 80,000–150,000. | A welder's quote for a 4 m vehicle gate |
