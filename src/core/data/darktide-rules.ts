/*
 * 社区规则表（生成文件，别手改）。
 *
 * 来源：暗潮社区维护的一份规则清单（Servo-Modquisitor, xsSplater, Nexus #139
 * 随包分发的 mandatory_obsolete_incompatible_dependencies.json）。
 *
 * 这里只保留「事实性字段」：模组目录名、排序约束、互斥组合、依赖关系。
 * 上游 JSON 里每条规则自带的多语言说明文字一条都没有复制（text 统一为 null），
 * 界面上的中文提示由 core/modRules.ts 按模板自己拼。
 *
 * 为什么这么切：目录名与依赖关系是功能性事实，别人写的那段说明才是有独创性的表达；
 * 分发事实数据风险低，搬运文案风险高。需要更完整的说明时，让用户自己导入上游文件。
 *
 * 写成 .ts 而不是 .json，是因为主进程和 node --test 两边都要能直接 import，
 * 走 JSON import attributes 会在其中一个环境里报错。
 */
export const DARKTIDE_RULES: unknown = {
  "version": "4.0.0",
  "obsolete_mods": [
    "ads_crosshair",
    "AimSensitivity",
    "ammo_med_markers",
    "barter_at_once",
    "barter_with_hadron",
    "book_finder",
    "BossHealthFix",
    "bugfix_loc_markers",
    "Cameleoline",
    "CaptainShield",
    "CharWallets",
    "chest_markers",
    "CircumstanceFix",
    "CollectibleFinder",
    "CombatEvolved",
    "consistent_flamer_backpacks",
    "contracts_overlay",
    "crosshairs_old_remap",
    "CThruShields",
    "CurioEvaluator",
    "CustomResolutions",
    "DarkCache",
    "DiscordRichPresence",
    "DMFKeybindFix",
    "emote_wheel_fix",
    "EnemyAudioReplacer",
    "ENLocalizationFIX",
    "ENLocalizationFIXAIO",
    "ENLocalizationFIXBlessings",
    "ENLocalizationFIXCurios",
    "ENLocalizationFIXTalents",
    "ENLocalizationFIXTraits",
    "fancy_bots",
    "ForTheBloodGod",
    "graphics_options",
    "height_changer",
    "heretical_idol_marker",
    "HoldFire",
    "IgnorePsykerGrenades",
    "InventoryStats",
    "Jukebox",
    "LessAnnoyingIndicators",
    "limit_background_fps",
    "LoadingFix",
    "LocalizationFixForKOAllinone",
    "material_markers",
    "MissionDataViewer",
    "ModificationIconColor",
    "MultipleKeybinds",
    "MuteInBackground",
    "MutePerilSounds",
    "Nakedtide",
    "no_chitchat",
    "NoLetterbox",
    "NoSkull",
    "NPCLookLoadouts",
    "OpenSteamProfile",
    "PenanceDetails",
    "peril_fx",
    "PlasmaGunLagFix",
    "player_voice_popup",
    "PreferAuric",
    "PreventPlayerFade",
    "PsykaniumDefaultDifficulty",
    "PsykaniumInvHotkey",
    "PsykerCriticalPerilQuiet",
    "RejectInvitesWhileInMission",
    "ReorderChars",
    "reroll_until_rarity",
    "RestoreRagdollInteraction",
    "RetainSelection",
    "reveal_blessings",
    "RULocalizationFIX",
    "RULocalizationFIXAchievements",
    "RULocalizationFIXBlessings",
    "RULocalizationFIXBlessnTalentsNames",
    "RULocalizationFIXCurios",
    "RULocalizationFIXEnemies",
    "RULocalizationFIXMenus",
    "RULocalizationFIXStores",
    "RULocalizationFIXTalents",
    "RULocalizationFIXTitles",
    "RULocalizationFIXTraits",
    "RULocalizationFIXWeaponnames",
    "ScoreboardAmmos",
    "ScoreboardDamage",
    "settings_extension",
    "show_cjk_glyphs",
    "sorted_mission_grid",
    "soulblaze_vfx_toggle",
    "SpaceToContinue",
    "SpectatorHUD",
    "stimm_markers",
    "StoryReplay",
    "strategium_ru",
    "stuff_searcher",
    "TaintedDevices_markers",
    "tome_markers",
    "TransparentShield",
    "TruePeril",
    "UnlimitedPower",
    "valkyrie_dog",
    "ViewModelTweaker",
    "volleyfiretimer",
    "weapon_customization",
    "weapon_customization_chains",
    "weapon_customization_mt_stuff",
    "weapon_customization_no_scope",
    "weapon_customization_owo",
    "weapon_customization_plugin",
    "weapon_customization_plugin_xsSythes",
    "weapon_customization_syn_edits",
    "which_book",
    "WhichMissions",
    "x_Enhanced_RU_Localization",
    "ZipIt"
  ],
  "mandatory_order": [
    "ModPerformanceMonitor",
    "ErrorTracker",
    "LogMeIn",
    "Reconnect",
    "strategium",
    "psych_ward",
    "CharacterGrid",
    "Alfs_DMF_Extensions",
    "animation_events",
    "CustomAssets",
    "DarktideLocalServer",
    "Audio",
    "DarkMode",
    "CustomUIColors",
    "master_item_community_patch",
    "SimpleAssets",
    "SimpleAudio",
    "STC",
    "visual_loadout_customization_community_patch"
  ],
  "load_order": [
    {
      "before": "Alfs_DMF_Extensions",
      "after": [
        "dynamic_settings"
      ]
    },
    {
      "before": "ChatBlock",
      "after": [
        "guarantee_ability_activation",
        "guarantee_special_action",
        "guarantee_weapon_swap",
        "hybrid_sprint"
      ]
    },
    {
      "before": "crosshairs_fix",
      "after": [
        "custom_hud"
      ]
    },
    {
      "before": "crosshair_remap",
      "after": [
        "CrosshairSwitcher",
        "CustomCrosshairs"
      ]
    },
    {
      "before": "custom_hud",
      "after": [
        "DivisionHUD",
        "SquadHud"
      ]
    },
    {
      "before": "GlobalStore",
      "after": [
        "FilterTrash"
      ]
    },
    {
      "before": "MultiBind",
      "after": [
        "guarantee_ability_activation",
        "guarantee_special_action",
        "guarantee_weapon_swap",
        "hybrid_sprint"
      ]
    },
    {
      "before": "NumericUI",
      "after": [
        "SkitariiUIFix"
      ]
    },
    {
      "before": "RecolorStimms",
      "after": [
        "DivisionHUD"
      ]
    },
    {
      "before": "Servo_Lexmechanicus",
      "after": [
        "SortModMenu"
      ]
    },
    {
      "before": "Skitarius",
      "after": [
        "guarantee_ability_activation",
        "guarantee_special_action",
        "guarantee_weapon_swap",
        "KeepYourHead"
      ]
    },
    {
      "before": "StickySprint",
      "after": [
        "ToggleAltFire"
      ]
    },
    {
      "before": "StimmCountdown",
      "after": [
        "DivisionHUD"
      ]
    },
    {
      "before": "ToggleAltFire",
      "after": [
        "guarantee_special_action",
        "hybrid_sprint"
      ]
    },
    {
      "before": "true_level",
      "after": [
        "teammate_tracker",
        "ColorSelection",
        "i_purge_thy_name"
      ]
    },
    {
      "before": "who_are_you",
      "after": [
        "ColorSelection"
      ]
    },
    {
      "before": "Vox Manifold",
      "after": [
        "Servo Mortis"
      ]
    },
    {
      "before": "extended_weapon_customization",
      "after": [
        "enhanced_character_selection",
        "for_the_drip",
        "GoToMastery",
        "guarantee_special_action",
        "transonic_stance_colors"
      ]
    },
    {
      "before": "extended_weapon_customization_no_gun",
      "after": [
        "extended_weapon_customization"
      ]
    },
    {
      "before": "extended_weapon_customization_base_additions",
      "after": [
        "extended_weapon_customization_owo",
        "extended_weapon_customization_syn_edits",
        "extended_weapon_customization_more_dakka"
      ]
    },
    {
      "before": "extended_weapon_customization_owo",
      "after": [
        "extended_weapon_customization_syn_edits",
        "extended_weapon_customization_more_dakka"
      ]
    },
    {
      "before": "extended_weapon_customization_syn_edits",
      "after": [
        "extended_weapon_customization_more_dakka"
      ]
    }
  ],
  "incompatible_pairs": [
    {
      "mod1": "AnotherScoreboard",
      "mod2": "vt2_scoreboard",
      "type": "same",
      "text": null
    },
    {
      "mod1": "Ammonia",
      "mod2": "i_need_ammo",
      "type": null,
      "text": null
    },
    {
      "mod1": "Archivum Messelina",
      "mod2": "ImprovedPenanceTracking",
      "type": null,
      "text": null
    },
    {
      "mod1": "auspex_vitals",
      "mod2": "CustomDamageNumbers",
      "type": null,
      "text": null
    },
    {
      "mod1": "auspex_vitals",
      "mod2": "DamageNumbers",
      "type": null,
      "text": null
    },
    {
      "mod1": "AuspexHelper",
      "mod2": "Decode_Helper",
      "type": null,
      "text": null
    },
    {
      "mod1": "AuspexHelper",
      "mod2": "DecodeMinigameSolver",
      "type": null,
      "text": null
    },
    {
      "mod1": "AuspexHelper",
      "mod2": "MatchingMinigameSolver",
      "type": null,
      "text": null
    },
    {
      "mod1": "AutoBackup",
      "mod2": "swagger",
      "type": "same",
      "text": null
    },
    {
      "mod1": "AutoBackup",
      "mod2": "mod_shrine",
      "type": "same",
      "text": null
    },
    {
      "mod1": "AutoLoot",
      "mod2": "auto_rations",
      "type": null,
      "text": null
    },
    {
      "mod1": "AutoMark",
      "mod2": "AutoPing",
      "type": "same",
      "text": null
    },
    {
      "mod1": "AutoMark",
      "mod2": "AutoTag",
      "type": "same",
      "text": null
    },
    {
      "mod1": "AutoMark",
      "mod2": "AutoTag_Survey",
      "type": "same",
      "text": null
    },
    {
      "mod1": "AutoMark",
      "mod2": "DogWhistle",
      "type": null,
      "text": null
    },
    {
      "mod1": "AutoMark",
      "mod2": "LessAnnoyingArbites",
      "type": null,
      "text": null
    },
    {
      "mod1": "AutoPing",
      "mod2": "AutoTag",
      "type": "same",
      "text": null
    },
    {
      "mod1": "AutoPing",
      "mod2": "AutoTag_Survey",
      "type": "same",
      "text": null
    },
    {
      "mod1": "AutoPing",
      "mod2": "DogWhistle",
      "type": null,
      "text": null
    },
    {
      "mod1": "AutoPing",
      "mod2": "LessAnnoyingArbites",
      "type": null,
      "text": null
    },
    {
      "mod1": "AutoTag",
      "mod2": "AutoTag_Survey",
      "type": "same",
      "text": null
    },
    {
      "mod1": "AutoTag",
      "mod2": "DogWhistle",
      "type": null,
      "text": null
    },
    {
      "mod1": "AutoTag",
      "mod2": "LessAnnoyingArbites",
      "type": null,
      "text": null
    },
    {
      "mod1": "background_fps_limiter",
      "mod2": "limit_background_fps",
      "type": "same",
      "text": null
    },
    {
      "mod1": "BetterBrainer",
      "mod2": "AuspexHelper",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterBrainer",
      "mod2": "Decode_Helper",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterBrainer",
      "mod2": "DecodeMinigameSolver",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterBrainer",
      "mod2": "MatchingMinigameSolver",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterBrainer",
      "mod2": "Tree_Helper",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterEnemyTag",
      "mod2": "RemoveTagSkulls",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterInventory",
      "mod2": "AccurateCurioNames",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterLoadouts",
      "mod2": "colourloadouts",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterLoadouts",
      "mod2": "LoadoutMoveButtons",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "AutoVault",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "DefaultSprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "DodgeSlide",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "Grace",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "hybrid_sprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "keep_dodging",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "MeSecurumFacio",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "no_dodge_jump",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "SimpleMovement",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "StickySprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "TraversalAssist",
      "type": null,
      "text": null
    },
    {
      "mod1": "BetterMovement",
      "mod2": "Walk",
      "type": null,
      "text": null
    },
    {
      "mod1": "BossKillFeed",
      "mod2": "CaptainKillFeed",
      "type": null,
      "text": null
    },
    {
      "mod1": "ChatGremlin",
      "mod2": "CustomColorChat",
      "type": "same",
      "text": null
    },
    {
      "mod1": "strip_chat_colors",
      "mod2": "NoChatColours",
      "type": "same",
      "text": null
    },
    {
      "mod1": "ChatGremlin",
      "mod2": "NoChatColours",
      "type": null,
      "text": null
    },
    {
      "mod1": "ChatGremlin",
      "mod2": "strip_chat_colors",
      "type": null,
      "text": null
    },
    {
      "mod1": "CleanKills",
      "mod2": "NoCorpses",
      "type": null,
      "text": null
    },
    {
      "mod1": "ColorSelection",
      "mod2": "CareerColourOutlines",
      "type": null,
      "text": null
    },
    {
      "mod1": "ColorSelection",
      "mod2": "cyber_mastiff_outline_colors",
      "type": null,
      "text": null
    },
    {
      "mod1": "ColorSelection",
      "mod2": "simplecolorselector",
      "type": null,
      "text": null
    },
    {
      "mod1": "confetti_blood",
      "mod2": "no_more_impact_vfx",
      "type": null,
      "text": null
    },
    {
      "mod1": "confetti_blood",
      "mod2": "ShenheFriendly",
      "type": null,
      "text": null
    },
    {
      "mod1": "creature_spawner",
      "mod2": "CombatDummies",
      "type": "same",
      "text": null
    },
    {
      "mod1": "CuriosChecker",
      "mod2": "RequisitionAuspex",
      "type": "same",
      "text": null
    },
    {
      "mod1": "CustomColorChat",
      "mod2": "NoChatColours",
      "type": null,
      "text": null
    },
    {
      "mod1": "CustomColorChat",
      "mod2": "strip_chat_colors",
      "type": null,
      "text": null
    },
    {
      "mod1": "custom_hud",
      "mod2": "hud_warnings_extreme",
      "type": null,
      "text": null
    },
    {
      "mod1": "custom_hud",
      "mod2": "NoneHUD",
      "type": null,
      "text": null
    },
    {
      "mod1": "custom_hud",
      "mod2": "ToggleHUD",
      "type": null,
      "text": null
    },
    {
      "mod1": "CustomDamageNumbers",
      "mod2": "DamageNumbers",
      "type": null,
      "text": null
    },
    {
      "mod1": "CustomUIColors",
      "mod2": "DarkMode",
      "type": "same",
      "text": null
    },
    {
      "mod1": "CustomFlames",
      "mod2": "PsykerFlameTint",
      "type": "same",
      "text": null
    },
    {
      "mod1": "DarktideNetworkMonitor",
      "mod2": "DisplayPing",
      "type": null,
      "text": null
    },
    {
      "mod1": "DarktideNetworkMonitor",
      "mod2": "PingMonitor",
      "type": null,
      "text": null
    },
    {
      "mod1": "Decode_Helper",
      "mod2": "DecodeMinigameSolver",
      "type": null,
      "text": null
    },
    {
      "mod1": "DecodeMinigameSolver",
      "mod2": "MatchingMinigameSolver",
      "type": null,
      "text": null
    },
    {
      "mod1": "default_to_strike_team",
      "mod2": "PartyChatFix",
      "type": "same",
      "text": null
    },
    {
      "mod1": "DialogueCodex",
      "mod2": "Valkyrie",
      "type": null,
      "text": null
    },
    {
      "mod1": "DisableScreenEffects",
      "mod2": "NoPerilFX",
      "type": null,
      "text": null
    },
    {
      "mod1": "DisplayPing",
      "mod2": "PingMonitor",
      "type": null,
      "text": null
    },
    {
      "mod1": "DogWhistle",
      "mod2": "HoldToDogAttack",
      "type": "same",
      "text": null
    },
    {
      "mod1": "dps_tracker",
      "mod2": "DPSMeter",
      "type": "same",
      "text": null
    },
    {
      "mod1": "DumpStatFinder",
      "mod2": "extended_weapon_customization",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "AttackerOutlines",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "auspex_vitals",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "BossOutline",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "enemy_outlines",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "ColorCodedHealthbars",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "crusher_attack_indicator",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "CustomDamageNumbers",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "DamageNumbers",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "debuff_indicator",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "Field_Awareness",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "GoodOldOutlines",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "Healthbars",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "HostileVitals",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "mauler_attack_indicator",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "MoarDots",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "noobline",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "outline_colours",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "QIangIQsGeneralEnemyOutliner",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "RecolorBossHealthBars",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "simple_healthbars",
      "type": null,
      "text": null
    },
    {
      "mod1": "enemies_improved",
      "mod2": "simple_indicators",
      "type": null,
      "text": null
    },
    {
      "mod1": "extra_keybindings",
      "mod2": "MultiBind",
      "type": "same",
      "text": null
    },
    {
      "mod1": "flame_fx_reducer",
      "mod2": "i_wanna_see",
      "type": null,
      "text": null
    },
    {
      "mod1": "FpsDoctor",
      "mod2": "MemLeakFix",
      "type": null,
      "text": null
    },
    {
      "mod1": "FpsDoctor",
      "mod2": "SMOG",
      "type": "same",
      "text": null
    },
    {
      "mod1": "FPS_FIX",
      "mod2": "unlock_ui_fps",
      "type": null,
      "text": null
    },
    {
      "mod1": "GetOutOfTheWay",
      "mod2": "InvisibleOgryns",
      "type": null,
      "text": null
    },
    {
      "mod1": "GoToMastery",
      "mod2": "DirectToHadron",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "AutoSwing",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "AutoVault",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "DefaultSprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "DodgeSlide",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "hybrid_sprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "keep_dodging",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "KeepSwinging",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "no_dodge_jump",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "SimpleMovement",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "StickySprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "TraversalAssist",
      "type": null,
      "text": null
    },
    {
      "mod1": "Grace",
      "mod2": "Walk",
      "type": null,
      "text": null
    },
    {
      "mod1": "GuaranteeQuell",
      "mod2": "TapQuell",
      "type": null,
      "text": null
    },
    {
      "mod1": "hideprompts",
      "mod2": "HideYoKeybinds",
      "type": "same",
      "text": null
    },
    {
      "mod1": "hybrid_sprint",
      "mod2": "StickySprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "i_purge_thy_name",
      "mod2": "AnonPlayers",
      "type": null,
      "text": null
    },
    {
      "mod1": "i_purge_thy_name",
      "mod2": "shorten_usernames",
      "type": null,
      "text": null
    },
    {
      "mod1": "ImprovedMeatGrinder",
      "mod2": "CombatDummies",
      "type": "same",
      "text": null
    },
    {
      "mod1": "ImprovedSpeechBubbles",
      "mod2": "ChatBubble",
      "type": "same",
      "text": null
    },
    {
      "mod1": "Input_Mod",
      "mod2": "AutoSwing",
      "type": null,
      "text": null
    },
    {
      "mod1": "Input_Mod",
      "mod2": "FullAuto",
      "type": null,
      "text": null
    },
    {
      "mod1": "Input_Mod",
      "mod2": "KeepSwinging",
      "type": null,
      "text": null
    },
    {
      "mod1": "Input_Mod",
      "mod2": "SimpleSequencer",
      "type": null,
      "text": null
    },
    {
      "mod1": "Input_Mod",
      "mod2": "Skitarius",
      "type": null,
      "text": null
    },
    {
      "mod1": "Input_Mod",
      "mod2": "UngaBunga",
      "type": null,
      "text": null
    },
    {
      "mod1": "KeepSwinging",
      "mod2": "AutoSwing",
      "type": "same",
      "text": null
    },
    {
      "mod1": "keystone_blitz_bars",
      "mod2": "blitzbar",
      "type": null,
      "text": null
    },
    {
      "mod1": "Killfeed_Reborn",
      "mod2": "Killfeed Details",
      "type": "same",
      "text": null
    },
    {
      "mod1": "KillfeedImprovements",
      "mod2": "Killfeed Details",
      "type": "same",
      "text": null
    },
    {
      "mod1": "KillfeedUnhinged",
      "mod2": "Killfeed_Reborn",
      "type": "same",
      "text": null
    },
    {
      "mod1": "KillfeedUnhinged",
      "mod2": "Killfeed Details",
      "type": "same",
      "text": null
    },
    {
      "mod1": "LessAnnoyingArbites",
      "mod2": "DogWhistle",
      "type": null,
      "text": null
    },
    {
      "mod1": "LessAnnoyingArbites",
      "mod2": "LessAnnoyingDog",
      "type": null,
      "text": null
    },
    {
      "mod1": "Many Mission Terminal",
      "mod2": "BoardScan",
      "type": null,
      "text": null
    },
    {
      "mod1": "Many Mission Terminal",
      "mod2": "MissionGrid",
      "type": null,
      "text": null
    },
    {
      "mod1": "markers_aio",
      "mod2": "CollectibleFinder",
      "type": null,
      "text": null
    },
    {
      "mod1": "markers_aio",
      "mod2": "CollectiblesPing",
      "type": null,
      "text": null
    },
    {
      "mod1": "markers_aio",
      "mod2": "FoundYa",
      "type": null,
      "text": null
    },
    {
      "mod1": "markers_aio",
      "mod2": "LightweightMarkers",
      "type": null,
      "text": null
    },
    {
      "mod1": "markers_aio",
      "mod2": "Ration Pack",
      "type": null,
      "text": null
    },
    {
      "mod1": "markers_aio",
      "mod2": "simple_buff_indicator",
      "type": null,
      "text": null
    },
    {
      "mod1": "markers_aio",
      "mod2": "StimmsPickupIcon",
      "type": null,
      "text": null
    },
    {
      "mod1": "MemLeakFix",
      "mod2": "MemLeakFixNoHUD",
      "type": "same",
      "text": null
    },
    {
      "mod1": "menu_hotkeys",
      "mod2": "ExpeditionsHotkey",
      "type": null,
      "text": null
    },
    {
      "mod1": "menu_hotkeys",
      "mod2": "hub_hotkey_menus",
      "type": null,
      "text": null
    },
    {
      "mod1": "menu_hotkeys",
      "mod2": "MourningstarExpress",
      "type": null,
      "text": null
    },
    {
      "mod1": "MenuUIHider",
      "mod2": "InventoryHider",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "AutoVault",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "DefaultSprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "DodgeSlide",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "Grace",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "guarantee_ability_activation",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "guarantee_special_action",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "guarantee_weapon_swap",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "hybrid_sprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "keep_dodging",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "no_dodge_jump",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "SimpleMovement",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "StickySprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSecurumFacio",
      "mod2": "Walk",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSeeEnemyNow",
      "mod2": "LetThereBeLight",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSeeEnemyNow",
      "mod2": "machine_gods_beacon",
      "type": null,
      "text": null
    },
    {
      "mod1": "MeSeeEnemyNow",
      "mod2": "TransparentModSettings",
      "type": null,
      "text": null
    },
    {
      "mod1": "MissionGrid",
      "mod2": "BoardScan",
      "type": null,
      "text": null
    },
    {
      "mod1": "mod_shrine",
      "mod2": "swagger",
      "type": "same",
      "text": null
    },
    {
      "mod1": "modular_menu_buttons",
      "mod2": "hub_shortcuts",
      "type": "same",
      "text": null
    },
    {
      "mod1": "no_more_impact_vfx",
      "mod2": "ShenheFriendly",
      "type": "same",
      "text": null
    },
    {
      "mod1": "NumericUI",
      "mod2": "RemoveTagSkulls",
      "type": null,
      "text": null
    },
    {
      "mod1": "ParticlePicker",
      "mod2": "no_more_impact_vfx",
      "type": null,
      "text": null
    },
    {
      "mod1": "ParticlePicker",
      "mod2": "ShenheFriendly",
      "type": null,
      "text": null
    },
    {
      "mod1": "Phantom_Arsenal",
      "mod2": "SeeThruShield",
      "type": null,
      "text": null
    },
    {
      "mod1": "Phantom_Arsenal",
      "mod2": "ServoSkullTransparency",
      "type": null,
      "text": null
    },
    {
      "mod1": "Phantom_Arsenal",
      "mod2": "veil_shield",
      "type": null,
      "text": null
    },
    {
      "mod1": "PenanceAdvisor",
      "mod2": "PenancesForTheMission",
      "type": null,
      "text": null
    },
    {
      "mod1": "Perspectives",
      "mod2": "ThirdPerson",
      "type": null,
      "text": null
    },
    {
      "mod1": "PewPew",
      "mod2": "UltraStubber",
      "type": null,
      "text": null
    },
    {
      "mod1": "prophet_safe_zone",
      "mod2": "ProphetSafeRing",
      "type": "same",
      "text": null
    },
    {
      "mod1": "prophet_safe_zone",
      "mod2": "Painted Prophet",
      "type": "same",
      "text": null
    },
    {
      "mod1": "ProphetSafeRing",
      "mod2": "Painted Prophet",
      "type": "same",
      "text": null
    },
    {
      "mod1": "QuickMissionLoad",
      "mod2": "valkyrie",
      "type": null,
      "text": null
    },
    {
      "mod1": "Radar",
      "mod2": "minimap",
      "type": null,
      "text": null
    },
    {
      "mod1": "RainbowBlood",
      "mod2": "no_more_impact_vfx",
      "type": null,
      "text": null
    },
    {
      "mod1": "RainbowBlood",
      "mod2": "ShenheFriendly",
      "type": null,
      "text": null
    },
    {
      "mod1": "RainbowBlood",
      "mod2": "confetti_blood",
      "type": "same",
      "text": null
    },
    {
      "mod1": "RememberDifficulty",
      "mod2": "RememberDifficultyUpdated",
      "type": "same",
      "text": null
    },
    {
      "mod1": "resized_talents",
      "mod2": "smaller_talent_tree",
      "type": null,
      "text": null
    },
    {
      "mod1": "rich_chat",
      "mod2": "ChatGremlin",
      "type": null,
      "text": null
    },
    {
      "mod1": "rich_chat",
      "mod2": "CustomColorChat",
      "type": null,
      "text": null
    },
    {
      "mod1": "rich_chat",
      "mod2": "NoChatColours",
      "type": null,
      "text": null
    },
    {
      "mod1": "rich_chat",
      "mod2": "strip_chat_colors",
      "type": null,
      "text": null
    },
    {
      "mod1": "scoreboard",
      "mod2": "AnotherScoreboard",
      "type": "same",
      "text": null
    },
    {
      "mod1": "scoreboard",
      "mod2": "scoreboard_byRaiko",
      "type": "same",
      "text": null
    },
    {
      "mod1": "scoreboard",
      "mod2": "simple_scoreboard",
      "type": "same",
      "text": null
    },
    {
      "mod1": "scoreboard",
      "mod2": "SimplySimpleScoreboard",
      "type": "same",
      "text": null
    },
    {
      "mod1": "scoreboard",
      "mod2": "vt2_scoreboard",
      "type": "same",
      "text": null
    },
    {
      "mod1": "shorten_usernames",
      "mod2": "AnonPlayers",
      "type": null,
      "text": null
    },
    {
      "mod1": "ShowEquippedInLobby",
      "mod2": "Mission Lobby - Show Ranged Weapons",
      "type": null,
      "text": null
    },
    {
      "mod1": "simple_healthbars",
      "mod2": "ColorCodedHealthbars",
      "type": "same",
      "text": null
    },
    {
      "mod1": "simple_healthbars",
      "mod2": "Healthbars",
      "type": "same",
      "text": null
    },
    {
      "mod1": "simple_healthbars",
      "mod2": "HostileVitals",
      "type": "same",
      "text": null
    },
    {
      "mod1": "simple_scoreboard",
      "mod2": "AnotherScoreboard",
      "type": "same",
      "text": null
    },
    {
      "mod1": "simple_scoreboard",
      "mod2": "SimplySimpleScoreboard",
      "type": "same",
      "text": null
    },
    {
      "mod1": "simple_scoreboard",
      "mod2": "vt2_scoreboard",
      "type": "same",
      "text": null
    },
    {
      "mod1": "SimpleCharging",
      "mod2": "PlasmaChargebar",
      "type": null,
      "text": null
    },
    {
      "mod1": "SimpleMovement",
      "mod2": "AutoVault",
      "type": null,
      "text": null
    },
    {
      "mod1": "SimpleMovement",
      "mod2": "DefaultSprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "SimpleMovement",
      "mod2": "DodgeSlide",
      "type": null,
      "text": null
    },
    {
      "mod1": "SimpleMovement",
      "mod2": "keep_dodging",
      "type": null,
      "text": null
    },
    {
      "mod1": "SimpleMovement",
      "mod2": "StickySprint",
      "type": null,
      "text": null
    },
    {
      "mod1": "SimpleMovement",
      "mod2": "Walk",
      "type": null,
      "text": null
    },
    {
      "mod1": "SimplySimpleScoreboard",
      "mod2": "AnotherScoreboard",
      "type": "same",
      "text": null
    },
    {
      "mod1": "SimplySimpleScoreboard",
      "mod2": "vt2_scoreboard",
      "type": "same",
      "text": null
    },
    {
      "mod1": "Skitarius",
      "mod2": "AutoSwing",
      "type": null,
      "text": null
    },
    {
      "mod1": "Skitarius",
      "mod2": "FullAuto",
      "type": null,
      "text": null
    },
    {
      "mod1": "Skitarius",
      "mod2": "KeepSwinging",
      "type": null,
      "text": null
    },
    {
      "mod1": "Skitarius",
      "mod2": "SimpleSequencer",
      "type": null,
      "text": null
    },
    {
      "mod1": "Skitarius",
      "mod2": "UngaBunga",
      "type": null,
      "text": null
    },
    {
      "mod1": "SoloPlay",
      "mod2": "prologue",
      "type": null,
      "text": null
    },
    {
      "mod1": "SortModMenu",
      "mod2": "NoModNameColours",
      "type": null,
      "text": null
    },
    {
      "mod1": "SprintVault",
      "mod2": "AutoVault",
      "type": "same",
      "text": null
    },
    {
      "mod1": "SprintVault",
      "mod2": "TraversalAssist",
      "type": "same",
      "text": null
    },
    {
      "mod1": "stamina_dodge_bars",
      "mod2": "ColorMyStamina",
      "type": null,
      "text": null
    },
    {
      "mod1": "stamina_dodge_bars",
      "mod2": "show_remaining_dodges",
      "type": null,
      "text": null
    },
    {
      "mod1": "stamina_dodge_bars",
      "mod2": "StaminaVis",
      "type": null,
      "text": null
    },
    {
      "mod1": "state_your_name",
      "mod2": "current_havoc",
      "type": null,
      "text": null
    },
    {
      "mod1": "state_your_name",
      "mod2": "InspectFromPartyFinder",
      "type": null,
      "text": null
    },
    {
      "mod1": "state_your_name",
      "mod2": "InspectFromSocial",
      "type": null,
      "text": null
    },
    {
      "mod1": "state_your_name",
      "mod2": "teammate_tracker",
      "type": null,
      "text": null
    },
    {
      "mod1": "state_your_name",
      "mod2": "true_level",
      "type": null,
      "text": null
    },
    {
      "mod1": "state_your_name",
      "mod2": "who_are_you",
      "type": null,
      "text": null
    },
    {
      "mod1": "strategium",
      "mod2": "CustomUIColors",
      "type": null,
      "text": null
    },
    {
      "mod1": "strategium",
      "mod2": "psych_ward",
      "type": null,
      "text": null
    },
    {
      "mod1": "Targeter",
      "mod2": "crosshair_remap",
      "type": null,
      "text": null
    },
    {
      "mod1": "ToggleQuell",
      "mod2": "TapQuell",
      "type": null,
      "text": null
    },
    {
      "mod1": "teammate_tracker",
      "mod2": "Do I Know You",
      "type": "same",
      "text": null
    },
    {
      "mod1": "ToggleAltFire",
      "mod2": "hybrid_alt_fire",
      "type": "same",
      "text": null
    },
    {
      "mod1": "ToggleHUD",
      "mod2": "NoneHUD",
      "type": "same",
      "text": null
    },
    {
      "mod1": "transonic_stance_colors",
      "mod2": "transonic_colors",
      "type": "same",
      "text": null
    },
    {
      "mod1": "transonic_stance_colors",
      "mod2": "transonic_slayer",
      "type": "same",
      "text": null
    },
    {
      "mod1": "transonic_slayer",
      "mod2": "transonic_colors",
      "type": "same",
      "text": null
    },
    {
      "mod1": "TraversalAssist",
      "mod2": "AutoVault",
      "type": "same",
      "text": null
    },
    {
      "mod1": "UniformInfantryAiming",
      "mod2": "MDV Sensitivity",
      "type": "same",
      "text": null
    },
    {
      "mod1": "valkyrie",
      "mod2": "MuteAnnoyingSpeakers",
      "type": null,
      "text": null
    },
    {
      "mod1": "vaxis_physics_mod",
      "mod2": "CleanKills",
      "type": null,
      "text": null
    },
    {
      "mod1": "vaxis_physics_mod",
      "mod2": "NoCorpses",
      "type": null,
      "text": null
    },
    {
      "mod1": "VoxFilter",
      "mod2": "VoxMask",
      "type": null,
      "text": null
    },
    {
      "mod1": "ZipIt2",
      "mod2": "MuteAnnoyingSpeakers",
      "type": null,
      "text": null
    },
    {
      "mod1": "zServo_Lexmechanicus",
      "mod2": "NoModNameColours",
      "type": null,
      "text": null
    }
  ],
  "dependencies": [
    {
      "required": "animation_events",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/21",
      "dependents": [
        "what_stats"
      ]
    },
    {
      "required": "Archivum Messelina",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/355",
      "dependents": [
        "penances_improved"
      ]
    },
    {
      "required": "Audio",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/196",
      "dependents": [
        "Clang",
        "DraculaHost",
        "HeKnew",
        "IMGONNAPUKE",
        "jeanne-oscour",
        "Kickstart_My_Reject",
        "LeeroyJenkins",
        "LMS-AudioTool",
        "mike_block",
        "MutantTom",
        "OgrynFart",
        "pox_hound_audio_replacer",
        "PsykerAneurysm",
        "SpecialSpawnAnnouncer",
        "ThunderBell",
        "USCH",
        "Welcome_To_Catachan"
      ]
    },
    {
      "required": "BetterBots",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/745",
      "dependents": [
        "CustomCharacterBots"
      ]
    },
    {
      "required": "ChaosWastesAtHome",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/253",
      "dependents": [
        "ChaosWastesChoiceKit",
        "CwahBuffsPlus"
      ]
    },
    {
      "required": "CustomAssets",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1200",
      "dependents": [
        "Creeper",
        "curve_your_hud",
        "ExcaliburAlterForceSword",
        "ExcaliburRelicSword",
        "HaydeeHumans",
        "McHeresy",
        "MourningstarPets",
        "QIangIQsBayonet",
        "QIangIQsBismuthRelicBlade",
        "QIangIQsBismuthSword",
        "QIangIQsBowieKnife",
        "QIangIQsButterflyKnife",
        "QIangIQsCitlali",
        "QIangIQsCitrinePrime",
        "QIangIQsCrossbow",
        "QIangIQsDeagle",
        "QIangIQsDiamondSword",
        "QIangIQsDvaMech",
        "QIangIQsEmber",
        "QIangIQsFlamerPistol",
        "QIangIQsGlock",
        "QIangIQsGoldenBloodSword",
        "QIangIQsHorizonMaulShields",
        "QIangIQsHorizonStaffs",
        "QIangIQsKarambit",
        "QIangIQsMakimaBean",
        "QIangIQsOctaviaPrime",
        "QIangIQsOraxia",
        "QIangIQsPaimon",
        "QIangIQsPrototype",
        "QIangIQsShardStaff",
        "QIangIQsSpearArsenal",
        "QIangIQsStaffOfHoma",
        "QIangIQsStiletto",
        "QIangIQsTorid",
        "QIangIQsZhuangFangyi",
        "robert_attachments",
        "Teletubbies",
        "TF2ExampleMod",
        "ThomasOfNurgle",
        "Vermintide2font",
        "vitalsigns",
        "WarpEffects"
      ]
    },
    {
      "required": "DarktideBrowser",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1311",
      "dependents": [
        "Subhive Surfers"
      ]
    },
    {
      "required": "DarktideLocalServer",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/211",
      "dependents": [
        "Audio",
        "Coal",
        "CustomLoadingBackground",
        "MiniAudioAddon",
        "ScrubsVermin"
      ]
    },
    {
      "required": "extended_weapon_customization",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/277",
      "dependents": [
        "extended_weapon_customization_base_additions",
        "extended_weapon_customization_empty_scopes",
        "extended_weapon_customization_more_dakka",
        "extended_weapon_customization_omnissiah",
        "extended_weapon_customization_owo",
        "extended_weapon_customization_syn_edits",
        "extended_weapon_customization_xsscythe",
        "robert_attachments"
      ]
    },
    {
      "required": "extended_weapon_customization_base_additions",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/277",
      "dependents": [
        "extended_weapon_customization_empty_scopes"
      ]
    },
    {
      "required": "for_the_drip",
      "url": "https://github.com/Adspartan/For_the_Drip/releases",
      "dependents": [
        "for_the_drip_extra"
      ]
    },
    {
      "required": "hud_studio",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1263",
      "dependents": [
        "CompactHexagonHud",
        "CrosshairHexagonHudByHudStudio",
        "cyberpunk_hud",
        "grimpunk_hud",
        "halo_HUD_at_home",
        "HavocMinimalHUD",
        "hud_studio_glow_cooldown",
        "hud_studio_owo",
        "hud_studio_growing_peril",
        "hud_studio_psyker_hud",
        "IndicaHUD",
        "mankind_divided",
        "Omnissian Arsenal",
        "Omnissian Crit Widget",
        "Omnissian DPS Widget",
        "peis_hud",
        "utilitarium_gullehestii"
      ]
    },
    {
      "required": "IconBrowser",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/820",
      "dependents": [
        "coherence_hud"
      ]
    },
    {
      "required": "markers_aio",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/447",
      "dependents": [
        "mod_settings_ui"
      ]
    },
    {
      "required": "master_item_community_patch",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/409",
      "dependents": [
        "extended_weapon_customization",
        "visible_equipment",
        "weapon_cosmetics_view_improved"
      ]
    },
    {
      "required": "MiniAudioAddon",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/665",
      "dependents": [
        "ElevatorMusic"
      ]
    },
    {
      "required": "ops_scoreboard",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1352",
      "dependents": [
        "ops_scoreboard_live"
      ]
    },
    {
      "required": "PlayerOutlines",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/734",
      "dependents": [
        "outline_colours",
        "CareerColourOutlines"
      ]
    },
    {
      "required": "QIangIQsLegacyTalents",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1478",
      "dependents": [
        "QIangIQsScumHook",
        "QIangIQsZealotDeflect"
      ]
    },
    {
      "required": "QIangIQsSourceMovement",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1416",
      "dependents": [
        "QIangIQsWarframeMovement"
      ]
    },
    {
      "required": "ParticlePicker",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1186",
      "dependents": [
        "ParticlePickerGroundFx",
        "ParticlePickerSmokeTimer"
      ]
    },
    {
      "required": "Power_DI",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/281",
      "dependents": [
        "Do I Know You"
      ]
    },
    {
      "required": "Perspectives",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/111",
      "dependents": [
        "PerspectivesExtras"
      ]
    },
    {
      "required": "Realms",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1223",
      "dependents": [
        "ChaosWastesAtHome",
        "Deathwish",
        "DTRealmsGhostHost",
        "HavocAscension",
        "Onslaught",
        "prophunt",
        "QuickClassSwapRealms",
        "realms_CustomDataPackLoader",
        "Realms Connect",
        "Realms Latency",
        "RealmsEvent",
        "TheHangedHeretic",
        "VersusMode"
      ]
    },
    {
      "required": "realms_loadout",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1272",
      "dependents": [
        "QIangIQsOutroWeaponFix"
      ]
    },
    {
      "required": "ResourceLoader",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1134",
      "dependents": [
        "NPCLook"
      ]
    },
    {
      "required": "scoreboard",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/22",
      "dependents": [
        "ovenproof_scoreboard_plugin",
        "RealmScoreboardExtend",
        "scoreboard_enhanced_defense_plugin",
        "scoreboard_example_plugin",
        "scoreboard_vermintide_plugin",
        "ScoreboardExplosive",
        "ScoreboardTagCounter"
      ]
    },
    {
      "required": "scores",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/872",
      "dependents": [
        "improve-yourself",
        "scores-awards-plugin"
      ]
    },
    {
      "required": "servo_friend",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/504",
      "dependents": [
        "servo_friend_audio_server_plugin",
        "servo_friend_example_addon",
        "servo_friend_plugin_hat_cables",
        "servo_friend_plugin_hat_commissar",
        "servo_friend_plugin_hat_diadem"
      ]
    },
    {
      "required": "SimpleAssets",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1008",
      "dependents": [
        "1 in x chance foxy jumpscare mod",
        "7-Sense",
        "abilityicons",
        "AuspexChess",
        "Blackjack",
        "CompactHexagonHud",
        "Crosshair Confirmation",
        "CustomCrosshairs",
        "cyberpunk_hud",
        "DOOMPortrait",
        "Hit_Kill_Sounds",
        "improved_loading_screens",
        "ImprovedMeatGrinder",
        "Spidey Sense",
        "VersusMode",
        "Vox Semaphore"
      ]
    },
    {
      "required": "SimpleAudio",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/929",
      "dependents": [
        "1 in x chance foxy jumpscare mod",
        "AncestorsGuidance",
        "audible_ability_recharge",
        "audible_full_bore",
        "audible_retaliatory_defence",
        "AudioReplacer",
        "BackstabEarDestruction",
        "BangYouTide",
        "Cover Charge",
        "darktideRightVersion",
        "Disco Aquila",
        "Disco Inferno",
        "ExcaliburAlterForceSword",
        "funny_hammer",
        "GetsugaTenshou",
        "haymaker_bonk",
        "HelboreBolt",
        "Hit_Kill_Sounds",
        "HitmarkerSFX",
        "hive_scum_bazooka",
        "I_AM_THE_LEX",
        "Killsounds Unlocked",
        "loudgarand",
        "M1GalvanicRifle",
        "Meower",
        "Metal Gear Plasma",
        "MourningSong",
        "MusicSelector",
        "MuteImpacts",
        "nanerpeel",
        "OgrynFartTaunt",
        "QIangIQsBayonet",
        "QIangIQsBowieKnife",
        "QIangIQsDeagle",
        "QIangIQsGlock",
        "QIangIQsStiletto",
        "Rock",
        "ScannerSuccessSound",
        "Signal Repeater",
        "SimpleAudioTacticalSounds",
        "ultrakill_parry",
        "Wheeeee",
        "yippee",
        "YuAiLastStand"
      ]
    },
    {
      "required": "SlotFix",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/982",
      "dependents": [
        "ColorSelection"
      ]
    },
    {
      "required": "SoloPlay",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/176",
      "dependents": [
        "ArtificialLatency",
        "automatic_brain_rupture",
        "BetterBots",
        "ChaosWastesAtHomeMB",
        "CompanyOfRejects",
        "CustomCharacterBots",
        "DatatideTestSpawner",
        "Deathwish",
        "DrainageBossQueue",
        "GrandfathersTarot",
        "HavocConditionManager",
        "HavocEnemyDirector",
        "Mechanization",
        "MortisBuffManager",
        "PenitentDrills",
        "QIangIQsCustomModifierOne",
        "QIangIQsHavocOperations",
        "QIangIQsLegacyTalents",
        "QIangIQsOgrynRide",
        "QIangIQsUltraHavoc",
        "Randomizer",
        "Realms",
        "RealmsPsykerCombatRollback",
        "SoloPlayMoreHavoc",
        "SoloPlayPurpleStimms",
        "SoloPlayStratagems",
        "SoloSandbox",
        "STC",
        "STCArchitect",
        "TalentPointManager",
        "Tertium4Or5",
        "TheEmperorsFadingLight III",
        "TrueSoloQoL",
        "TwitchVersus",
        "VoxPopuli"
      ]
    },
    {
      "required": "Spidey Sense",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/268",
      "dependents": [
        "mod_settings_ui"
      ]
    },
    {
      "required": "STC",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1408",
      "dependents": [
        "STCMapTest1",
        "TheHangedHeretic"
      ]
    },
    {
      "required": "true_level",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/156",
      "dependents": [
        "Do I Know You",
        "teammate_tracker"
      ]
    },
    {
      "required": "ua_font_patch",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/630",
      "dependents": [
        "UkrainianLocalization"
      ]
    },
    {
      "required": "visible_equipment",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/852",
      "dependents": [
        "visible_equipment_uwu"
      ]
    },
    {
      "required": "Vox Manifold",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/1117",
      "dependents": [
        "Havoc Auspex",
        "Realms Connect",
        "wkc"
      ]
    },
    {
      "required": "WhatTheLocalization",
      "url": "https://www.nexusmods.com/warhammer40kdarktide/mods/163",
      "dependents": [
        "FenyaTitleZ",
        "ImprovedKoreanLocalization",
        "LocalizationFixForKOAllinone",
        "LocalizationFixForZH",
        "RevertRenamesUnlockedAndLoaded",
        "UkrainianLocalization"
      ]
    }
  ]
};
