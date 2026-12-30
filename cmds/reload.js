import {
  SlashCommandBuilder,
  SlashCommandStringOption,
  MessageFlags,
} from "discord.js";

import { createLoginAgent, sid_login, NET_login } from "../internals/net.js";
import { updateWidget } from "../internals/misc.js";
import { parse_user_main } from "../internals/user.js";
import { extractCircleData } from "../internals/circle.js";
import { parse_user_stats } from "../internals/stats.js";

const segaID_option = new SlashCommandStringOption();
segaID_option.setRequired(true);
segaID_option.setName("segaid");
segaID_option.setDescription("your segaID");

const pw_option = new SlashCommandStringOption();
pw_option.setRequired(true);
pw_option.setName("password");
pw_option.setDescription("password");

class WidgetSetup {
  constructor(name = "placeholder", description = "placeholder") {
    this.name = name;
    this.description = description;
  }

  createCommand(params) {
    this.build = new SlashCommandBuilder();
    this.build.setName(this.name);
    this.build.setDescription(this.description);

    this.build.addStringOption(segaID_option);
    this.build.addStringOption(pw_option);
  }

  async runScraper(label, scraper, user_cookies, agent, interaction) {
    const data = await scraper(user_cookies, agent);
    await interaction.editReply(`finished ${label}`);
    return data;
  }

  async execute(interaction) {
    await interaction.reply({
      content: "Credentials received, Logging in",
      flags: MessageFlags.Ephemeral,
    });

    const { cookie } = await sid_login(
      interaction.options.get("segaid"),
      interaction.options.get("password"),
    );

    if (!cookie) {
      return await interaction.editReply({
        content: "Cookie extraction failed, please try again",
        flags: MessageFlags.Ephemeral,
      });
    }

    const agent = createLoginAgent();
    try {
      let user_cookies = await NET_login(cookie, agent);
      if (!user_cookies) {
        return await interaction.editReply({
          content: "Updating failed, unable to get user cookie",
          flags: MessageFlags.Ephemeral,
        });
      }

      await interaction.editReply({
        content: "Getting Player Data",
        flags: MessageFlags.Ephemeral,
      });

      const [user, circle, stats] = await Promise.all([
        this.runScraper("./internals/user.js", parse_user_main, user_cookies, agent, interaction),
        this.runScraper("./internals/circle.js", extractCircleData, user_cookies, agent, interaction),
        this.runScraper("./internals/stats.js", parse_user_stats, user_cookies, agent, interaction),
      ]);

      await interaction.editReply({
        content: "Updating Widget",
        flags: MessageFlags.Ephemeral,
      });
      await updateWidget(
        {
          ...user,
          ...circle,
          ...stats,
        },
        interaction.user.id,
      );

      user_cookies = null;

      await interaction.editReply({
        content: "Update Complete!",
        flags: MessageFlags.Ephemeral,
      });
    } finally {
      await agent.close();
    }
  }
}

export default new WidgetSetup("reload", "For reloading your widget");
