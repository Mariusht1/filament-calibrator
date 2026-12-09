<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/img/banner-oscuro.svg">
  <img src="docs/img/banner-claro.svg" alt="Filament Calibrator: a filament line and a plate with the five tests" width="100%">
</picture>

# Filament Calibrator

[Español](README.md) · **English**

**One print. Five filament settings.**

Temperature · flow · K (pressure advance) · max volumetric flow · retraction

<p align="center">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0--only-blue" alt="License AGPL-3.0-only"></a>
<a href="#printers-and-slicers"><img src="https://img.shields.io/badge/status-experimental-orange" alt="Status: experimental"></a>
<a href="https://filament-calibrator.pages.dev/en/"><img src="https://img.shields.io/website?url=https%3A%2F%2Ffilament-calibrator.pages.dev&label=web%20app&up_message=online&down_message=down" alt="Web app status"></a>
</p>

<p align="center">
<a href="https://www.linkedin.com/in/mariomartinvera/"><img src="https://img.shields.io/badge/LinkedIn-0A66C2" alt="LinkedIn"></a>
<a href="mailto:mario.mv133@gmail.com"><img src="https://img.shields.io/badge/Email-555555" alt="Email"></a>
</p>

<p align="center">
<a href="https://buymeacoffee.com/mariusht1"><img src="docs/img/buymeacoffee.png" alt="Buy me a coffee" width="200"></a>
</p>

| [Open the web app](https://filament-calibrator.pages.dev/en/) | [How to use it](#how-to-use-it) | [Compatibility](#printers-and-slicers) |
|:---:|:---:|:---:|

</div>


> [!WARNING]
> **Experimental tool, barely tested on a printer.** It produces G-code that moves and heats a real machine: wrong G-code can damage your printer. Check the preview in your slicer and stay by the printer during the start and the first layers. No warranty of any kind.

---

## Contents

- [What it is](#what-it-is)
- [The path](#the-path)
- [How to use it](#how-to-use-it)
- [The five tests](#the-five-tests)
- [The retraction tower](#the-retraction-tower)
- [Printers and slicers](#printers-and-slicers)
- [Safety](#safety)
- [Privacy](#privacy)
- [Install and develop](#install-and-develop)
- [Architecture](#architecture)
- [Contributing and bug reports](#contributing-and-bug-reports)
- [License and credits](#license-and-credits)
- [Author](#author)

---

## What it is

A static web app (and a command line) that turns one of your sliced files into a **calibration plate** for your printer, nozzle and filament. It is for people who want to tune a filament profile without writing G-code or running a separate calibration for every value.

- **Nothing to fill in.** Printer, nozzle, filament and your machine start and end G-code come from the file. No bundled profiles, no model picker.
- **It refuses what it does not understand.** It expands your start and end templates again and compares them line by line with the file. If they differ, there is no download.
- **It validates its output.** It simulates the G-code body and blocks the download on leaving the bed, collisions, exceeding a known limit, unbalanced retraction or an unknown command.
- **Everything happens in your browser.**

Built around Bambu Lab. Plain-text `.gcode` is accepted too, with the level of checking shown in [the table](#printers-and-slicers).

The repository documentation under `docs/` is in Spanish.

---

## The path

```mermaid
flowchart TD
    A["1 · Your sliced file"] --> B{"Does it reproduce your start and end?"}
    B -- "No" --> X["Rejected: no download"]
    B -- "Yes" --> C["2 · Plate generated"]
    C --> D{"Does it pass the validator?"}
    D -- "No" --> Y["Download blocked"]
    D -- "Yes" --> E["3 · Check in your slicer and print"]
    E --> F["4 · Read: mark the best of each test"]
    F --> G["5 · Adjust your filament profile"]
    G -. "optional" .-> H["Fine-tuning plate"]
    H -.-> E
```

---

## How to use it

<p align="center"><img src="docs/img/web-inicio-en.webp" alt="Web app start page: drop zone for the sliced file and three steps to get it" width="760"></p>

1. **Slice a small part** (a cube) with your printer, nozzle, build plate and the filament you want to calibrate. In Bambu Studio: “Export plate sliced file” (`.gcode.3mf`).
2. **Drop it** on [filament-calibrator.pages.dev](https://filament-calibrator.pages.dev/en/). The plate is generated with values proposed from your profile.
3. **Adjust if you like**: temperatures (one row per value), which tests to print and their ranges.
4. **Check the preview** and download. Open it in your slicer before sending it.
5. **Print.** On Bambu Lab, with “Flow Dynamics Calibration” unticked and timelapse off.
6. **Read the result**: mark what came out best and copy the values into your filament profile. Optionally, prepare a second fine-tuning plate.

Screenshots use a made-up test template, not a file from a real printer, and may not match the published app in every detail.

<p align="center"><img src="docs/img/web-placa-en.webp" alt="Plate preview: five temperature rows with flow patches, K chevrons and flow bars, the tower on the right and a side view" width="560"></p>

---

## The five tests

<p align="center"><img src="docs/img/placa.svg" alt="Animation: three rows are built, each at one temperature, with flow patches, K chevrons and flow bars; the retraction tower rises beside them" width="480"></p>

Each row is one temperature (row 1 is the closest to the front). Flow, K, volumetric flow and retraction can be turned on separately. In the drawings, ✓ is what you want and ✗ what you discard. They are sketches: a real print is less obvious.

### 1. Temperature

<p align="center"><img src="docs/img/temperatura.svg" alt="Three samples: poorly bonded layers (bad), even layers (good) and stringing (bad)" width="480"></p>

| ✗ Poor bonding | ✓ Good | ✗ Stringing |
|---|---|---|
| Layers come apart | Good surface and layer bonding | Strings hang |

Pick the **row** that came out best. Its temperature is labelled on the left.

### 2. Flow

<p align="center"><img src="docs/img/flujo.svg" alt="Three patches: gaps between lines (bad), smooth top (good) and rough ridges (bad)" width="480"></p>

| ✗ Gaps: too little | ✓ Smooth | ✗ Ridges: too much |
|---|---|---|

Run your finger over the top surface. Each patch label is the multiplier ×100.

### 3. K (pressure advance)

<p align="center"><img src="docs/img/k.svg" alt="Three corners: bulging (bad), sharp (good) and with a gap (bad)" width="480"></p>

| ✗ Bulge at the tip | ✓ Sharp | ✗ Gap or rounded |
|---|---|---|

Pick the chevron with the cleanest corner. Labels are K ×1000. In Bambu Studio the value is entered on the printer, in the flow dynamics profile of the slot.

### 4. Max volumetric flow

<p align="center"><img src="docs/img/caudal.svg" alt="Bars with increasing flow from left to right: pick the last even one, before those with gaps" width="480"></p>

From left to right, find **the last even bar** before gaps or matte areas show up. The app proposes that value minus 15%. If every bar is fine, the test has not found the limit: try higher flows.

### 5. Retraction

<p align="center"><img src="docs/img/retraccion.svg" alt="Tower with eight bands: stringing at the bottom and top, clean bands in the middle (example)" width="480"></p>

Find the band with the **least stringing** between the two pillars. The bands in the drawing are an example, not a result.

From your marks, the app gives the values and the internal name of each setting:

<p align="center"><img src="docs/img/web-lectura-en.webp" alt="Step 4 of the web app: chips to mark the best of each test and values for the filament profile" width="760"></p>

---

## The retraction tower

<p align="center"><img src="docs/img/torre.svg" alt="Animation: the nozzle climbs, crossing from one pillar to the other, as eight bands stack up, one per retraction" width="480"></p>

- **A single tower**, at one of the listed temperatures (the first by default), printed after all rows.
- Two 8 × 8 mm pillars on a 1 mm base; **one 4 mm band per retraction**, bottom to top, separated by a groove.
- Eight bands by default: one to eight quarters of your profile retraction (0.2 to 1.6 mm for 0.8 mm). At 0.2 mm layers it is 33 mm tall.
- The reading sheet gives the Z height of each band.

**Not verified on a printer:** that the pillars hold and the bands can be told apart. The tower also ignores the profile's fan-off layers; whether that affects base adhesion (ABS or ASA, for instance) is unknown.

---

## Printers and slicers

Three levels that are never mixed ([docs/VALIDACION.md](docs/VALIDACION.md)): **tested with automated tests**, **tried in a slicer with a real file** and **verified on a printer**.

> [!IMPORTANT]
> The **current** plate (single tower) has not been printed or opened in a slicer. The slicer and printer columns refer to an earlier version. No value measured with the plate has been checked against another method.

| Printer or file | Tests | Reproduces a real file | Opened in Bambu Studio | Printed |
|---|---|---|---|---|
| Bambu Lab P1S (`.gcode.3mf`) | Yes | Yes | Yes (earlier version) | One plate of an earlier version, no incidents; does not show it measures well |
| Bambu Lab H2D (`.gcode.3mf`) | Yes | Yes | Yes (earlier version) | One plate from an earlier version on nozzle 1, no problems; this does not show that it measures well. Nozzle 2: no |
| Other Bambu Lab models | Core and synthetic templates only | No | No | No |
| Prusa XL, one tool (`.gcode` from PrusaSlicer 2.x) | Yes | Yes (one file) | Not applicable; not opened in PrusaSlicer | No |
| PrusaSlicer 3.0 `.gcode` (read in 3.0.0-alpha15) | Synthetic only | No | No | No |
| Plain-text `.gcode` from OrcaSlicer and Bambu Studio | Synthetic only | No | No | No |

Accepted formats: `.gcode.3mf` from Bambu Studio and OrcaSlicer, and plain-text `.gcode` from PrusaSlicer (2.x, and 3.0 as read in 3.0.0-alpha15, synthetic files only), OrcaSlicer and Bambu Studio. `.bgcode` is not accepted. Rejected, among others: plain-text `.gcode` with several nozzles or filaments, absolute extrusion, non-rectangular beds, unsupported firmwares, belt and pellet printers, and profiles that push extra filament on deretraction (`retract_restart_extra` other than 0).

### Bambu Lab profile coverage

Generating a plate says nothing about the slicer or the printer: no generated plate has been opened in Bambu Studio with this version or printed.

> [!IMPORTANT]
> In an earlier batch measurement, **258 plates retracted at a speed other than the filament asks for** (239 with TPU: 30 mm/s instead of 10). Since then the tool uses the retraction and deretraction speed the filament asks for, and the validator blocks faster moves. This is **tested with automated tests** only; the batch measurement was not repeated and nothing was printed. Be careful with TPU: not verified on a printer. For OrcaSlicer and PrusaSlicer the rule was only partly read ([details](docs/INVESTIGACION.md), §13 quater, in Spanish: marked `SIN VERIFICAR`).

---

## Safety

- Wrong G-code **can damage your printer**. The validator lowers the risk; it does not remove it.
- The validator simulates the plate body. Your machine start and end come from your template and are not simulated step by step.
- Always open the file in your slicer, check filament and build plate, and stay by the printer at the start, ready to pause.
- If the tool rejects your file, it generates nothing. Do not edit the file to force it.

---

## Privacy

- Your file is processed **in your browser**: it is not uploaded to any server. No accounts, no Bambu cloud, no credentials.
- So you can reload the page, the whole file **is kept in your browser for up to 30 days** (after that, it is deleted the next time you open the app). Your choices and marks, and the history of recent plates (up to 20), are kept there too and **do not expire by themselves**, unless the browser deletes them: Safari deletes a site's data after 7 days of use without visiting it ([WebKit](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)). “Forget my data” erases everything but language and theme: press it on a shared computer.
- The command line only works with local files.

---

## Install and develop

Requires Node.js 22.18 or later (the command line runs TypeScript directly); the 23 and 25 lines do not work for the tests.

```sh
git clone https://github.com/Mariusht1/filament-calibrator.git
cd filament-calibrator
npm install
npm run dev        # http://127.0.0.1:5173
```

<details>
<summary><b>Development commands</b></summary>

| Command | What it does |
|---|---|
| `npm test` | Tests (Vitest) |
| `npm run typecheck` | Type check |
| `npm run build` | Types, tests and static site in `dist/` |
| `npm run e2e` | Browser tests; first `npx playwright install chromium firefox webkit` |
| `npm run check:private` | Maintainer only: needs specific real files in `fixtures/private/`, which are not published |

</details>

### Command line

There is also a generic mode (`--printer`, `--material`) with provisional data, for development only. **Do not print its output on a Bambu Lab.**

<details>
<summary><b>Command line examples</b></summary>

The command line speaks Spanish.

```sh
# From one of your sliced files
node cli/calib.ts --template part.gcode.3mf -o plate.gcode.3mf --svg preview.svg --legend sheet.md

# Retraction tower only
node cli/calib.ts --template part.gcode.3mf --tests retract --temps 230,220,210 --tower-temp 230 -o tower.gcode.3mf

# All options
node cli/calib.ts --help
```

</details>

---

## Architecture

<details>
<summary><b>Internal pipeline and folders</b></summary>

```
sliced file ─> parsing ─> self-check ─> generator ─> validator ─> download
                         (stops if it fails)        (blocks if it fails)
```

| Folder | Contents |
|---|---|
| `core/` | Generator, template interpreter, validator and packaging. DOM-free TypeScript shared by web and command line |
| `web/` | Interface (Vite, no framework). Decisions in [DESIGN.md](DESIGN.md) |
| `cli/` | Command line |
| `docs/` | [Plate design](docs/DISEÑO_PLACA.md), [research](docs/INVESTIGACION.md), [sources](docs/FUENTES.md), [validation](docs/VALIDACION.md), [backlog](docs/PENDIENTE.md) |

</details>

---

## Contributing and bug reports

Open an [issue](https://github.com/Mariusht1/filament-calibrator/issues) with printer, nozzle, filament, slicer and version, and the exact message.

A file that reproduces the problem helps a lot, but **without personal data**: a sliced file may contain your profile and part names, thumbnails and settings. Slice a new cube with stock profiles and check its contents before attaching it (a `.gcode.3mf` is a ZIP). If in doubt, do not post it: send an email.

A report of a real print (with photos) is the most useful contribution. For code: `npm run build` must pass, and no printer or slicer fact without its source noted in `docs/`; anything unchecked is marked `SIN VERIFICAR`.

---

## License and credits

Copyright (C) 2026 Mario Martin. Free software under the [GNU AGPL v3](LICENSE) (AGPL-3.0-only), with no warranty of any kind. The Buy Me a Coffee button and cup (`docs/img/buymeacoffee.png`, `web/src/bmc-cup.svg`) are trademarks of their owner, are excluded from the AGPL and are used under its terms.

- Dependencies: fflate, js-md5 and qrcode-generator (MIT).
- Development: Vite, Vitest, fast-check and @types/node (MIT); TypeScript and Playwright (Apache-2.0).
- Sources consulted ([docs/FUENTES.md](docs/FUENTES.md)): the code of [Bambu Studio](https://github.com/bambulab/BambuStudio), [OrcaSlicer](https://github.com/OrcaSlicer/OrcaSlicer) and [PrusaSlicer](https://github.com/prusa3d/PrusaSlicer), and the calibration guides by OrcaSlicer and [Ellis](https://ellis3dp.com/Print-Tuning-Guide/).

Independent project, not affiliated with Bambu Lab or Prusa Research. Brand names only indicate compatibility.

---

## Author

**Mario Martin** · [mario.mv133@gmail.com](mailto:mario.mv133@gmail.com)

---

<div align="center">

<a href="https://buymeacoffee.com/mariusht1"><img src="docs/img/buymeacoffee.png" alt="Buy me a coffee" width="160"></a>

Experimental tool, no warranty. Made by Mario Martin.

[Open the web app](https://filament-calibrator.pages.dev/en/) · [Issues](https://github.com/Mariusht1/filament-calibrator/issues) · [Back to top](#filament-calibrator)

</div>
