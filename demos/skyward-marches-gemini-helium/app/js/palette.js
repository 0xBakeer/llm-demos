// Material & color palette registry for The Skyward Marches.
// Index 0 is empty air. Up to 255 materials.
// matClass encodes shader micro-detail & lighting:
//   0 = matte stone/soil/wood
//   1 = ashlar masonry / ivory castle stone
//   2 = deep blue / glazed roof tiles (shingle pattern + crisp sheen)
//   3 = grass / foliage / blossom (organic subtle variation)
//   4 = warm glowing window / lantern (emissive amber, mullions)
//   5 = crystal / astral / glowing mineral (pulsing cyan/gold emissive + sheen)
//   6 = water (animated ripple + Fresnel + translucency)
//   7 = brass / gold / copper / metal (crisp specular glint)
//   8 = banner / sail / awning / cloth (soft matte woven texture + flag wave flag)
//   9 = snow / ice (crisp bright sparkle)
//  10 = dark basalt / ember stone

export const MAT = {
  AIR: 0,
  // Castle ivory & marble
  IVORY: 1,
  IVORY_DARK: 2,
  MARBLE: 3,
  STONE_TRIM: 4,
  COBBLESTONE: 5,
  SLATE_FLOOR: 6,
  MOSS_STONE: 7,
  // Deep blue & kingdom roofs
  ROOF_BLUE: 8,
  ROOF_BLUE_DARK: 9,
  ROOF_BLUE_LIGHT: 10,
  ROOF_TERRACOTTA: 11,
  ROOF_OCHRE: 12,
  ROOF_TEAL: 13,
  ROOF_INDIGO: 14,
  ROOF_COPPER: 15,
  // Windows & lights
  WIN_WARM: 16,
  WIN_GOLD: 17,
  LANTERN: 18,
  BEACON_GOLD: 19,
  CRYSTAL_CYAN: 20,
  CRYSTAL_GOLD: 21,
  CRYSTAL_AMETHYST: 22,
  EMBER_GLOW: 23,
  // Terrain & cliffs
  GRASS: 24,
  GRASS_LIGHT: 25,
  GRASS_DARK: 26,
  WHEAT: 27,
  WHEAT_GOLD: 28,
  DIRT: 29,
  DIRT_DARK: 30,
  CLIFF_LIME: 31,
  CLIFF_SAND: 32,
  CLIFF_OCHRE: 33,
  CLIFF_SLATE: 34,
  BASALT: 35,
  SAND_ROSE: 36,
  SAND_GOLD: 37,
  SAND_LIGHT: 38,
  SNOW: 39,
  ICE: 40,
  ICE_DARK: 41,
  // Mineral seams & roots
  ORE_GOLD: 42,
  ORE_COPPER: 43,
  ROOT: 44,
  ROOT_DARK: 45,
  VINE: 46,
  VINE_LIGHT: 47,
  // Wood & plaster
  WOOD: 48,
  WOOD_DARK: 49,
  WOOD_LIGHT: 50,
  PLASTER_CREAM: 51,
  PLASTER_WARM: 52,
  PLASTER_ROSE: 53,
  PLASTER_SAGE: 54,
  PLASTER_OCHRE: 55,
  // Foliage
  LEAF_OAK: 56,
  LEAF_OAK_LIGHT: 57,
  LEAF_PINE: 58,
  LEAF_PINE_DARK: 59,
  LEAF_CYPRESS: 60,
  LEAF_BLOSSOM: 61,
  LEAF_BLOSSOM_LIGHT: 62,
  LEAF_AUTUMN: 63,
  LEAF_EMERALD: 64,
  // Metals & trims
  GOLD: 65,
  BRASS: 66,
  IRON: 67,
  COPPER: 68,
  // Banners, awnings & sails
  BANNER_RED: 69,
  BANNER_GOLD: 70,
  BANNER_BLUE: 71,
  BANNER_TEAL: 72,
  BANNER_WHITE: 73,
  BANNER_SAFFRON: 74,
  BANNER_GREEN: 75,
  // Water (meshed in translucent pass)
  WATER: 76,
  WATER_FOAM: 77,
  WATER_DEEP: 78,
  WATER_TEAL: 79,
  // Extra detail
  BARK: 80,
  FLOWER_RED: 81,
  FLOWER_GOLD: 82,
  FLOWER_BLUE: 83,
  SHROOM_GLOW: 84,
  CLOUD_SOLID: 85,
  BALLOON_CREAM: 86,
  BALLOON_RED: 87,
  BALLOON_BLUE: 88,
  BALLOON_GOLD: 89,
  BALLOON_TEAL: 90,
  STONE_DARK: 91,
  RUST_IRON: 92,
  MOSS_CARPET: 93,
  PATH_WARM: 94,
  BRIDGE_PLANK: 95,
  GLASS_DARK: 96,
  RUNE_STONE: 97,
  ASTRAL_CORE: 98,
  SOIL_RED: 99,
  ROOF_CRIMSON: 100,
  ROOF_CRIMSON_LIGHT: 101,
  DRAGON_EMERALD: 102,
  DRAGON_EMERALD_DARK: 103,
  DRAGON_BELLY: 104,
  DRAGON_MEMBRANE: 105,
  DRAGON_MEMBRANE_LIGHT: 106,
};

// Table entry: [r, g, b, matClass, emissive(0..255), alpha(0..255)]
export const PALETTE = new Array(128).fill(null);

function def(id, hex, matClass = 0, emissive = 0, alpha = 255) {
  const n = parseInt(hex.slice(1), 16);
  PALETTE[id] = [(n >> 16) & 255, (n >> 8) & 255, n & 255, matClass, emissive, alpha];
}

// Castle ivory & masonry (warm sunlit limestone palette)
def(MAT.IVORY, '#f3e5c7', 1);
def(MAT.IVORY_DARK, '#dbc49a', 1);
def(MAT.MARBLE, '#fbf1dd', 1);
def(MAT.STONE_TRIM, '#c2b49c', 1);
def(MAT.COBBLESTONE, '#9c9385', 1);
def(MAT.SLATE_FLOOR, '#7a7e86', 1);
def(MAT.MOSS_STONE, '#87936e', 1);
def(MAT.STONE_DARK, '#565963', 1);
def(MAT.PATH_WARM, '#d6c29c', 1);
def(MAT.RUNE_STONE, '#6d7b8c', 5, 42);

// Roofs (enriched deep cobalt & Prussian blue tiles)
def(MAT.ROOF_BLUE, '#1a4280', 2);
def(MAT.ROOF_BLUE_DARK, '#112c59', 2);
def(MAT.ROOF_BLUE_LIGHT, '#2a62ad', 2);
def(MAT.ROOF_TERRACOTTA, '#b8533d', 2);
def(MAT.ROOF_OCHRE, '#c98836', 2);
def(MAT.ROOF_TEAL, '#2d767e', 2);
def(MAT.ROOF_INDIGO, '#2e3a66', 2);
def(MAT.ROOF_COPPER, '#488d82', 2);
def(MAT.ROOF_CRIMSON, '#7f1f26', 2);
def(MAT.ROOF_CRIMSON_LIGHT, '#a62f37', 2);
def(MAT.DRAGON_EMERALD, '#1f8a5b', 2);
def(MAT.DRAGON_EMERALD_DARK, '#12543a', 2);
def(MAT.DRAGON_BELLY, '#dfca8a', 1);
def(MAT.DRAGON_MEMBRANE, '#df6d30', 8);
def(MAT.DRAGON_MEMBRANE_LIGHT, '#f4b952', 8);

// Emissive lights & crystals
def(MAT.WIN_WARM, '#f8b959', 4, 210);
def(MAT.WIN_GOLD, '#ffda83', 4, 235);
def(MAT.LANTERN, '#ffe092', 4, 250);
def(MAT.BEACON_GOLD, '#ffeaad', 4, 255);
def(MAT.CRYSTAL_CYAN, '#5ee7ec', 5, 210);
def(MAT.CRYSTAL_GOLD, '#ffd562', 5, 220);
def(MAT.CRYSTAL_AMETHYST, '#b487e6', 5, 195);
def(MAT.EMBER_GLOW, '#ff7d38', 4, 230);
def(MAT.SHROOM_GLOW, '#6ff2d0', 5, 200);
def(MAT.ASTRAL_CORE, '#b8ffff', 5, 255);
def(MAT.GLASS_DARK, '#2f455c', 2);

// Terrain & stratified cliffs (richer sunlit emerald-olive meadows)
def(MAT.GRASS, '#54923d', 3);
def(MAT.GRASS_LIGHT, '#72b046', 3);
def(MAT.GRASS_DARK, '#3d712d', 3);
def(MAT.MOSS_CARPET, '#5e8e49', 3);
def(MAT.WHEAT, '#d6b24d', 3);
def(MAT.WHEAT_GOLD, '#e7c962', 3);
def(MAT.DIRT, '#8c6443', 0);
def(MAT.DIRT_DARK, '#6d4b31', 0);
def(MAT.SOIL_RED, '#a85e40', 0);
def(MAT.CLIFF_LIME, '#b9ab94', 1);
def(MAT.CLIFF_SAND, '#a68766', 0);
def(MAT.CLIFF_OCHRE, '#b98f55', 0);
def(MAT.CLIFF_SLATE, '#6c727d', 0);
def(MAT.BASALT, '#444852', 10);
def(MAT.SAND_ROSE, '#dfb18d', 1);
def(MAT.SAND_GOLD, '#dfc07c', 1);
def(MAT.SAND_LIGHT, '#ecd9b5', 1);
def(MAT.SNOW, '#eff4fa', 9);
def(MAT.ICE, '#9fd4ed', 9);
def(MAT.ICE_DARK, '#65a2c6', 9);

// Mineral seams & hanging roots
def(MAT.ORE_GOLD, '#e8bc4b', 7, 45);
def(MAT.ORE_COPPER, '#c47548', 7);
def(MAT.ROOT, '#6b4e36', 0);
def(MAT.ROOT_DARK, '#4d3726', 0);
def(MAT.VINE, '#457b3d', 3);
def(MAT.VINE_LIGHT, '#5e994b', 3);

// Wood & town plaster
def(MAT.WOOD, '#855f3e', 0);
def(MAT.WOOD_DARK, '#513928', 0);
def(MAT.WOOD_LIGHT, '#aa7e52', 0);
def(MAT.BRIDGE_PLANK, '#9b744d', 0);
def(MAT.BARK, '#604531', 0);
def(MAT.PLASTER_CREAM, '#ede0ca', 0);
def(MAT.PLASTER_WARM, '#e3cb9f', 0);
def(MAT.PLASTER_ROSE, '#dfb9aa', 0);
def(MAT.PLASTER_SAGE, '#c6d4c4', 0);
def(MAT.PLASTER_OCHRE, '#ddb578', 0);

// Trees & foliage
def(MAT.LEAF_OAK, '#4f823e', 3);
def(MAT.LEAF_OAK_LIGHT, '#6aa14b', 3);
def(MAT.LEAF_PINE, '#335d42', 3);
def(MAT.LEAF_PINE_DARK, '#244532', 3);
def(MAT.LEAF_CYPRESS, '#3a6b43', 3);
def(MAT.LEAF_BLOSSOM, '#eb99b2', 3);
def(MAT.LEAF_BLOSSOM_LIGHT, '#f7c8d6', 3);
def(MAT.LEAF_AUTUMN, '#d97d32', 3);
def(MAT.LEAF_EMERALD, '#3c8e63', 3);

// Flowers
def(MAT.FLOWER_RED, '#d94d45', 3);
def(MAT.FLOWER_GOLD, '#f0be3d', 3);
def(MAT.FLOWER_BLUE, '#4f86d6', 3);

// Metals
def(MAT.GOLD, '#e6b84c', 7);
def(MAT.BRASS, '#c69445', 7);
def(MAT.IRON, '#4e555e', 7);
def(MAT.COPPER, '#be7045', 7);
def(MAT.RUST_IRON, '#735042', 7);

// Cloth, banners, awnings & airships
def(MAT.BANNER_RED, '#c93a32', 8);
def(MAT.BANNER_GOLD, '#e8ae38', 8);
def(MAT.BANNER_BLUE, '#2d5c9a', 8);
def(MAT.BANNER_TEAL, '#2d8a8a', 8);
def(MAT.BANNER_WHITE, '#f0ece1', 8);
def(MAT.BANNER_SAFFRON, '#df8a2d', 8);
def(MAT.BANNER_GREEN, '#4b8a52', 8);
def(MAT.BALLOON_CREAM, '#efe4cc', 8);
def(MAT.BALLOON_RED, '#bf3831', 8);
def(MAT.BALLOON_BLUE, '#2b558a', 8);
def(MAT.BALLOON_GOLD, '#d99e34', 8);
def(MAT.BALLOON_TEAL, '#2f7f82', 8);

// Water
def(MAT.WATER, '#3b9cc8', 6, 0, 210);
def(MAT.WATER_FOAM, '#eaf6fc', 6, 30, 232);
def(MAT.WATER_DEEP, '#286fa1', 6, 0, 224);
def(MAT.WATER_TEAL, '#47b8c4', 6, 20, 216);

// Clouds
def(MAT.CLOUD_SOLID, '#f7f3eb', 8);

export function isWater(id) {
  return id >= MAT.WATER && id <= MAT.WATER_TEAL;
}

export function isOpaque(id) {
  return id !== 0 && !isWater(id);
}

// Color packing helper for vertex attributes
export function getMat(id) {
  return PALETTE[id] || PALETTE[MAT.IVORY];
}
