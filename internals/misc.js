import "dotenv/config";
import { createHash } from "node:crypto";
import { access, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { DEFAULT_HEADERS, sessionFetch } from "./net.js";

export const CUSTOM_ICONS_DIR = path.resolve(
  process.env.CUSTOM_ICONS_DIR || path.join(import.meta.dirname, "..", "icons"),
);
export const CUSTOM_ICON_PROXY_FOLDER =
  process.env.CUSTOM_ICON_PROXY_FOLDER || "usericon";

const PNG_SIGNATURE = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

export function processToProxy(url_string) {
  const baseUrl = (process.env.PROXY_URL || "").replace(/\/+$/, "");
  if (!url_string) return `${baseUrl}/Icon/`;

  const match = url_string.match(
    /\/(?<folder>[^\/]+)\/(?<filename>[^\/?]+\.png)(?<query>\?.*)?$/,
  );
  if (!match) return `${baseUrl}/Icon/`;

  const { folder, filename, query } = match.groups;
  return `${baseUrl}${folder !== "img" ? `/${folder}` : ""}/${filename}${query ? query : ""}`;
}

export async function getCustomUserIcon(iconUrl, cookies, agent, options = {}) {
  const {
    iconsDir = CUSTOM_ICONS_DIR,
    referer = "https://maimaidx-eng.com/maimai-mobile/home/",
  } = options;

  const headers = {
    ...DEFAULT_HEADERS,
    Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
    Cookie: `${cookies}`,
    Referer: referer,
  };

  let res = await sessionFetch(
    iconUrl,
    { method: "GET", headers, redirect: "manual" },
    agent,
  );
  let buffer = Buffer.from(await res.arrayBuffer());
  if (
    (res.status === 404 || (res.status === 200 && buffer.length === 0)) &&
    agent
  ) {
    // Retry once on a fresh connection when a SEGA load-balancer node returns an empty 200/404.
    res = await sessionFetch(iconUrl, {
      method: "GET",
      headers,
      redirect: "manual",
    });
    buffer = Buffer.from(await res.arrayBuffer());
  }
  if (res.status !== 200 || buffer.length === 0) {
    throw new Error(
      `Custom icon fetch failed: HTTP ${res.status} (${buffer.length} bytes)`,
    );
  }

  const metadata = await sharp(buffer).metadata();
  const pngBuffer =
    metadata.format === "png" &&
    buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(PNG_SIGNATURE)
      ? buffer
      : await sharp(buffer).png().toBuffer();

  const hash = createHash("sha256").update(pngBuffer).digest("hex");
  const filename = `${hash}.png`;
  await mkdir(iconsDir, { recursive: true });
  const filePath = path.join(iconsDir, filename);

  const exists = await access(filePath).then(
    () => true,
    () => false,
  );
  if (!exists) {
    await writeFile(filePath, pngBuffer);
  }

  return processToProxy(`/${CUSTOM_ICON_PROXY_FOLDER}/${filename}`);
}

//idk where to put this lol
export async function updateWidget(data, userID) {
  console.log(data);
  const a = await sessionFetch(
    `https://discord.com/api/v10/applications/${process.env.BOT_ID}/users/${userID}/identities/0/profile`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bot ${process.env.BOT_TOKEN}`,
        "User-Agent": "DiscordBot",
      },
      body: JSON.stringify({
        data: {
          dynamic: [
            {
              type: 3,
              name: "Rating Block",
              value: {
                url: data.rating_icon,
              },
            },
            {
              type: 1,
              name: "Rating",
              value: data.rating,
            },
            {
              type: 1,
              name: "Stars",
              value: data.stars,
            },
            {
              type: 3,
              name: "Course Block",
              value: {
                url: data.course_icon,
              },
            },
            {
              type: 1,
              name: "Course",
              value: data.course,
            },
            {
              type: 3,
              name: "Class Block",
              value: {
                url: data.class_icon,
              },
            },
            {
              type: 1,
              name: "Class",
              value: data.class,
            },
            {
              type: 3,
              name: "Icon",
              value: {
                url: data.icon,
              },
            },
            {
              type: 1,
              name: "Player Name",
              value: data.name,
            },
            {
              type: 1,
              name: "Preview Player Name",
              value: data.name,
            },
            {
              type: 3,
              name: "Preview Icon",
              value: {
                url: data.icon,
              },
            },
            {
              type: 1,
              name: "Title",
              value: `${data.title_color}${data.title}${data.title_color}`,
            },
          ],
        },
      }),
    },
  );

  console.log(data.name, "updated their widget with status code: ", a.status);
}
