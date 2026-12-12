interface WeaponInfo {
  // The item definition index in
  // https://raw.githubusercontent.com/SteamDatabase/GameTracking-CS2/master/game/csgo/pak01_dir/scripts/items/items_game.txt
  index: number;
  displayName: string;
}

// The weapons with recoil only.
const weapons: Record<string, WeaponInfo> = {
  weapon_deagle: { index: 1, displayName: 'Desert Eagle' },
  weapon_elite: { index: 2, displayName: 'Dual Berettas' },
  weapon_fiveseven: { index: 3, displayName: 'Five-SeveN' },
  weapon_glock: { index: 4, displayName: 'Glock-18' },
  weapon_ak47: { index: 7, displayName: 'AK-47' },
  weapon_aug: { index: 8, displayName: 'AUG' },
  weapon_awp: { index: 9, displayName: 'AWP' },
  weapon_famas: { index: 10, displayName: 'FAMAS' },
  weapon_g3sg1: { index: 11, displayName: 'G3SG1' },
  weapon_galilar: { index: 13, displayName: 'Galil AR' },
  weapon_m249: { index: 14, displayName: 'M249' },
  weapon_m4a1: { index: 16, displayName: 'M4A4' },
  weapon_mac10: { index: 17, displayName: 'MAC-10' },
  weapon_p90: { index: 19, displayName: 'P90' },
  weapon_mp5sd: { index: 23, displayName: 'MP5-SD' },
  weapon_ump45: { index: 24, displayName: 'UMP-45' },
  weapon_xm1014: { index: 25, displayName: 'XM1014' },
  weapon_bizon: { index: 26, displayName: 'PP-Bizon' },
  weapon_mag7: { index: 27, displayName: 'MAG-7' },
  weapon_negev: { index: 28, displayName: 'Negev' },
  weapon_sawedoff: { index: 29, displayName: 'Sawed-Off' },
  weapon_tec9: { index: 30, displayName: 'Tec-9' },
  weapon_hkp2000: { index: 32, displayName: 'P2000' },
  weapon_mp7: { index: 33, displayName: 'MP7' },
  weapon_mp9: { index: 34, displayName: 'MP9' },
  weapon_nova: { index: 35, displayName: 'Nova' },
  weapon_p250: { index: 36, displayName: 'P250' },
  weapon_scar20: { index: 38, displayName: 'SCAR-20' },
  weapon_sg556: { index: 39, displayName: 'SG 553' },
  weapon_ssg08: { index: 40, displayName: 'SSG 08' },
  weapon_m4a1_silencer: { index: 60, displayName: 'M4A1-S' },
  weapon_usp_silencer: { index: 61, displayName: 'USP-S' },
  weapon_cz75a: { index: 63, displayName: 'CZ75-Auto' },
  weapon_revolver: { index: 64, displayName: 'R8 Revolver' },
};

let weaponNameByIndex: Map<number, string> | undefined;

// Returns undefined for a weapon without recoil.
export function weaponIndexFromName(weaponName: string): number | undefined {
  return weapons[weaponName]?.index;
}

// Returns undefined for a weapon without recoil.
export function weaponNameFromIndex(weaponIndex: number | string): string | undefined {
  weaponNameByIndex ??= new Map(Object.entries(weapons).map(([weaponName, { index }]) => [index, weaponName]));

  return weaponNameByIndex.get(Number(weaponIndex));
}

export function displayName(weaponName: string): string {
  return weapons[weaponName]?.displayName ?? weaponName;
}
