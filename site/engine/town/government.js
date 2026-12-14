"use strict";
function politicalSeat(realm, culture) {
  const form = realm?.form;
  const government = realm?.government;
  if (government === "republic" || !government && form === "republic") return "townhall";
  if (government === "theo" || !government && form === "theocracy") return "palace";
  if (government === "city" || form === "cityRepublic" || form === "league") return "townhall";
  if (government === "nomad" || government === "tribal" || !government && (form === "nomadic" || form === "chiefdom" || form === "tribal" || form === "primitive")) return "yamen";
  if (government === "rebel" || form === "duchy" || form === "vassal" || government === "vassal" || /(?:公国|封臣国)$/.test(realm?.formLabel || "")) return "castle";
  if (form === "monarchy" || form === "empire" || government === "feudal" || government === "clan") {
    if (government === "feudal") return "castle";
    return form === "empire" || realm?.imperial || culture === "east" ? "palace" : "castle";
  }
  return null;
}
function politicalSeatTitle(role, realm, grade, countryName = "") {
  if (role === "palace") {
    if (realm?.government === "theo" || realm?.form === "theocracy")
      return /哈里发/.test((realm?.formLabel || "") + " " + countryName) ? "哈里发宫" : "教权宫";
    return grade === 3 ? "皇城" : "王城";
  }
  if (role === "castle") return realm?.government === "rebel" ? "义军驻地" : "领主城堡";
  if (role === "townhall") return realm?.government === "city" || realm?.form === "cityRepublic" || realm?.form === "league" ? "议事厅" : "市政厅";
  if (realm?.government === "nomad" || realm?.form === "nomadic") return "汗廷";
  if (realm?.government === "tribal" || realm?.form === "chiefdom" || realm?.form === "tribal" || realm?.form === "primitive") return "酋长厅";
  if (realm?.government === "city" || realm?.form === "cityRepublic" || realm?.form === "league") return "议事厅";
  return "政权驻地";
}
