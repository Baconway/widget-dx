import { JSDOM } from "jsdom";
import { DEFAULT_HEADERS, sessionFetch } from "./net.js";

const STATS_USER_PAGE = "https://maimaidx-eng.com/maimai-mobile/playerData/";
const pc_regex =
  /version：(?<current>\d+)maimaiDX total play count：(?<total>[\d,]+)/;

export async function parse_user_stats(cookies, agent) {
  try {
    const userFetch = await sessionFetch(
      STATS_USER_PAGE,
      {
        method: "GET",
        headers: {
          ...DEFAULT_HEADERS,
          Cookie: `${cookies}`,
        },
      },
      agent,
    );

    const dom = new JSDOM(await userFetch.text());
    try {
      const stats_profile = dom.window.document.querySelector(
        ".see_through_block.m_15.m_t_0.m_b_15.p_10.p_r.t_l.f_0",
      );

      const playcountMatch = stats_profile
        .querySelector(".m_5.m_b_5.t_r.f_12")
        .textContent.match(pc_regex);

      if (playcountMatch) {
        const version = parseInt(
          playcountMatch.groups.current.replace(/,/g, ""),
          10,
        );
        const total = parseInt(
          playcountMatch.groups.total.replace(/,/g, ""),
          10,
        );

        return { version, total };
      }

      return {};
    } finally {
      dom.window.close();
    }
  } catch (error) {
    console.log("something went wrong while fetching, error: ", error);
    return {};
  }
}
