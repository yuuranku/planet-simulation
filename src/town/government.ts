  // 星球推演 · 城市生成器源码/src/government.ts
interface PoliticalRealm {
    form?: string;
    government?: string;
    formLabel?: string;
    imperial?: boolean;
}

  function politicalSeat(realm: PoliticalRealm | null | undefined, culture: string | null | undefined): "townhall" | "palace" | "yamen" | "castle" | null {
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
  function politicalSeatTitle(role: string, realm: PoliticalRealm | null | undefined, grade: number, countryName: string = ""): string {
    if (role === "palace") {
      if (realm?.government === "theo" || realm?.form === "theocracy")
        return /哈里发/.test((realm?.formLabel || "") + " " + countryName) ? "\u54C8\u91CC\u53D1\u5BAB" : "\u6559\u6743\u5BAB";
      return grade === 3 ? "\u7687\u57CE" : "\u738B\u57CE";
    }
    if (role === "castle") return realm?.government === "rebel" ? "\u4E49\u519B\u9A7B\u5730" : "\u9886\u4E3B\u57CE\u5821";
    if (role === "townhall") return realm?.government === "city" || realm?.form === "cityRepublic" || realm?.form === "league" ? "\u8BAE\u4E8B\u5385" : "\u5E02\u653F\u5385";
    if (realm?.government === "nomad" || realm?.form === "nomadic") return "\u6C57\u5EF7";
    if (realm?.government === "tribal" || realm?.form === "chiefdom" || realm?.form === "tribal" || realm?.form === "primitive") return "\u914B\u957F\u5385";
    if (realm?.government === "city" || realm?.form === "cityRepublic" || realm?.form === "league") return "\u8BAE\u4E8B\u5385";
    return "\u653F\u6743\u9A7B\u5730";
  }
