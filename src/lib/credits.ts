/** One work by someone else that a game uses. */
export interface Credit {
  title: string;
  author: string;
  /** Left out while its terms are being confirmed. */
  license?: string;
  licenseUrl?: string;
  /** Where it comes from. */
  url?: string;
  /** What we changed, or anything else its author asks us to say. */
  note?: { en: string; es: string };
  /** The full licence, when it must travel with the work. */
  text?: string;
  /** Each file, when there are many. */
  files?: Array<{ name: string; url: string }>;
}

const OPEN_FONT_LICENSE = `Digitized data copyright (c) 2010 Google Corporation
	with Reserved Font Arimo, Tinos and Cousine.
Copyright (c) 2012 Red Hat, Inc.
	with Reserved Font Name Liberation.

This Font Software is licensed under the SIL Open Font License, Version 1.1.
This license is copied below, and is also available with a FAQ at: http://scripts.sil.org/OFL

-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide development of collaborative font projects, to support the font creation efforts of academic and linguistic communities, and to provide a free and open framework in which fonts may be shared and improved in partnership with others.

The OFL allows the licensed fonts to be used, studied, modified and redistributed freely as long as they are not sold by themselves. The fonts, including any derivative works, can be bundled, embedded, redistributed and/or sold with any software provided that any reserved names are not used by derivative works. The fonts and derivatives, however, cannot be released under any other type of license. The requirement for fonts to remain under this license does not apply to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright Holder(s) under this license and clearly marked as such. This may include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the copyright statement(s).

"Original Version" refers to the collection of Font Software components as distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting, or substituting -- in part or in whole -- any of the components of the Original Version, by changing formats or by porting the Font Software to a new environment.

"Author" refers to any designer, engineer, programmer, technical writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining a copy of the Font Software, to use, study, copy, merge, embed, modify, redistribute, and sell modified and unmodified copies of the Font Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components, in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled, redistributed and/or sold with any software, provided that each copy contains the above copyright notice and this license. These can be included either as stand-alone text files, human-readable headers or in the appropriate machine-readable metadata fields within text or binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font Name(s) unless explicit written permission is granted by the corresponding Copyright Holder. This restriction only applies to the primary font name as presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font Software shall not be used to promote, endorse or advertise any Modified Version, except to acknowledge the contribution(s) of the Copyright Holder(s) and the Author(s) or with their explicit written permission.

5) The Font Software, modified or unmodified, in part or in whole, must be distributed entirely under this license, and must not be distributed under any other license. The requirement for fonts to remain under this license does not apply to any document created using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM OTHER DEALINGS IN THE FONT SOFTWARE.`;

const PENNER_LICENSE = `Copyright © 2001 Robert Penner

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`;

const LIBERATION: Credit = {
  title: "Liberation Sans",
  author: "Google Corporation, Red Hat, Inc.",
  license: "SIL Open Font License 1.1",
  url: "https://github.com/liberationfonts/liberation-fonts",
  text: OPEN_FONT_LICENSE,
};

const itch = (title: string, page: string, license?: string): Credit => ({
  title,
  author: "nacl1234",
  url: `https://nacl1234.itch.io/${page}`,
  license,
});
const NACL_TERMS = "Free to use in commercial games, without resale or redistribution";

/** The file names in https://polyfork.dev/cdn, without .glb. The last part is only an id. */
const POLYFORK = `
one-person-submarine-0b9d14
scuba-diver-bdd1c8
coral-reef-terrain-282969
coral-bommie-772b22
coral-pinnacle-0d9756
table-coral-193fa6
reef-rock-pavement-tile-879f47
encrusted-reef-boulder-972d95
admiralty-anchor-bd6882
reef-swim-through-arch-648930
sunken-fishing-boat-061c70
giant-clam-6408ba
staghorn-coral-422d23
soft-coral-tree-450af0
sea-fan-bafd49
sea-anemone-9c2a94
brain-coral-head-7db21a
small-reef-rock-99062d
reef-fish-d35766
stingray-1ba637
fern-covered-boulder-2e0375
river-stone-cluster-0b55bc
wooden-wreck-stern-section-2a2ed4
steel-wreck-hull-section-b3132a
encrusted-cargo-crate-ce0760
broad-algae-frond-88a644
sea-whip-e56668
seagrass-tuft-862cc5
fossil-ribcage-b243c5
coral-rubble-seabed-tile-772a1f
clay-amphora-098d94
reef-grouper-964612
moon-jellyfish-0fa43c
basalt-column-outcrop-f1339d
volcanic-boulder-cluster-7e29ea
lava-rock-pile-d56d19
fumarole-vent-8280ba
surface-pipe-run-62c4b3
corroded-drum-fc75cf
geyser-cone-2b5033
seabed-bubble-vent-cfa541
underwater-research-habitat-5d9100
core-drill-rig-3b355e
carved-grave-stele-a1359c
moai-kavakava-006be0
obsidian-shard-cluster-c8f5d3
mineral-geode-cluster-299927
tube-sponge-df576b
skunk-cleaner-shrimp-95e351
dungeon-wall-module-a537b3
fallen-ashlar-block-87824e
burial-niche-wall-1b937f
fallen-marble-fragment-318114
column-run-018da3
standing-brazier-c9e4ee
propylon-gateway-8ce9dd
stone-altar-8f3a0a
loose-faceted-gem-d88a5b
mushroom-cluster-18dc1d
giant-mushroom-cluster-868de6
`.trim().split("\n");

/** What each game uses, by its slug. A game goes public only with its full list here. */
export const CREDITS: Record<string, Credit[]> = {
  "abyssal-relics": [
    {
      title: "Polyfork, 60 3D models",
      author: "Lucas Martinic",
      license: "CC BY 4.0",
      licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
      url: "https://polyfork.dev",
      note: { en: "Recoloured and simplified.", es: "Con otros colores y simplificados." },
      files: POLYFORK.map((file) => ({
        name: file.replace(/-[0-9a-f]{6}$/, "").replaceAll("-", " "),
        url: `https://polyfork.dev/cdn/${file}.glb`,
      })),
    },
    {
      title: "Roboto Bold",
      author: "Google",
      license: "Apache License 2.0",
      licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
    },
  ],
  sands: [LIBERATION],
  housemates: [
    itch("Modern Apartment 2D Top-Down Props Pack", "top-down-modern-apartment-2d-props-pack"),
    itch("Modern Office 2D Top-Down Props Pack", "top-down-modern-office-2d-asset-pack"),
    itch("Top-Down Feudal Japan Complete 2D Mega Pack", "top-down-feudal-japan-complete-2d-mega-pack", NACL_TERMS),
    itch("Top-Down Dungeon & Castle 2D Mega Pack", "top-down-dungeon-castle-2d-mega-pack", NACL_TERMS),
    itch("Top-Down Sci-Fi Spaceship & Station 2D Mega Pack", "top-down-sci-fi-spaceship-station-2d-mega-pack", NACL_TERMS),
    LIBERATION,
  ],
};

/** What every game uses. */
export const SHARED_CREDITS: Credit[] = [
  {
    title: "PrimeTween 1.5.2",
    author: "Kyrylo Kuzyk",
    license: "Copyright Kyrylo Kuzyk 2023, PrimeTween licence",
    licenseUrl: "https://github.com/KyryloKuzyk/PrimeTween",
    url: "https://github.com/KyryloKuzyk/PrimeTween",
  },
  {
    title: "Easing equations",
    author: "Robert Penner",
    license: "Copyright © 2001 Robert Penner",
    url: "http://robertpenner.com/easing/",
    text: PENNER_LICENSE,
  },
  {
    title: "FEEL sounds",
    author: "More Mountains",
    url: "https://feel.moremountains.com",
    note: { en: "Some are modified.", es: "Algunos están modificados." },
  },
];
