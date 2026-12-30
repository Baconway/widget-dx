import { JSDOM } from "jsdom";
import { DEFAULT_HEADERS, sessionFetch } from "./net.js";

const CIRCLE_PAGE = "https://maimaidx-eng.com/maimai-mobile/circle/";

export async function extractCircleData(cookies, agent) {
  try {
    const userFetch = await sessionFetch(
      CIRCLE_PAGE,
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
      const circle = dom.window.document.querySelector("#circleProfile");

      const infoSetup = {
        circle: "",
        code: "",
      };

      infoSetup.circle = circle
        .querySelector(".circle_profile_circle_name :not([class])")
        .textContent.trim();
      infoSetup.code = circle
        .querySelector(".circle_profile_circle_code :not([class])")
        ?.textContent.trim();

      return infoSetup;
    } finally {
      dom.window.close();
    }
  } catch (error) {
    console.log("something went wrong while fetching, error: ", error);
    return {};
  }
}
