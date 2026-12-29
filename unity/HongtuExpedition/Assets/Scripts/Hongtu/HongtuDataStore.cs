// Loads the same workbook-derived JSON the web 宏图远征 mode uses.
// Unity compiles only Assets/, and Resources/ is loaded without serialized inspector refs,
// so the board can boot from any empty scene with no manual asset wiring.
using System.Collections.Generic;
using UnityEngine;

namespace Sanguoverse.Hongtu
{
    public static class HongtuDataStore
    {
        public static HtData Data { get; private set; }
        public static HtChapter[] Chapters { get; private set; }
        public static HtHero DefaultHero { get; private set; }

        public static void Load()
        {
            if (Data != null && Chapters != null) return;

            var dataAsset = Resources.Load<TextAsset>("Hongtu/hongtu-data");
            var chapterAsset = Resources.Load<TextAsset>("Hongtu/hongtu-chapters");
            if (dataAsset == null || chapterAsset == null)
            {
                Debug.LogError("宏图远征: Resources/Hongtu/hongtu-data.json or hongtu-chapters.json missing.");
                return;
            }

            Data = JsonUtility.FromJson<HtData>(dataAsset.text);
            Chapters = JsonUtility.FromJson<HtChapterFile>(chapterAsset.text).chapters;
            DefaultHero = null;
            if (Data.heroes != null)
            {
                foreach (var hero in Data.heroes)
                    if (hero.id == "zhudi") { DefaultHero = hero; break; }
                if (DefaultHero == null && Data.heroes.Length > 0) DefaultHero = Data.heroes[0];
            }
            string message;
            if (!Validate(out message)) Debug.LogError("宏图远征 data validation: " + message);
            else Debug.Log("宏图远征 Unity bridge: " + message);
        }

        /// <summary>Parity checks against the shape of the workbook output. Returns true when valid.</summary>
        public static bool Validate(out string message)
        {
            var errors = new List<string>();
            if (Data == null || Chapters == null) errors.Add("data or chapters not loaded");
            else
            {
                if (Data.factions == null || Data.factions.Length != 5) errors.Add("expected 5 factions");
                if (Data.heroes == null || Data.heroes.Length != 15) errors.Add("expected 15 heroes");
                int units = 0;
                foreach (var faction in Data.factions)
                {
                    if (faction.units == null || faction.units.Length != 7) errors.Add(faction.key + ": expected 7 unit tiers");
                    if (faction.units != null) foreach (var unit in faction.units)
                    {
                        units++;
                        if (unit.levels == null || unit.levels.Length != 2) errors.Add(unit.id + ": expected two levels");
                        if (unit.levels != null && unit.levels.Length > 0 && unit.levels[0].hp <= 0) errors.Add(unit.id + ": no level-I hp");
                    }
                }
                if (units != 35) errors.Add("expected 35 unit archetypes, got " + units);
                if (Chapters.Length != 3) errors.Add("expected 3 chapters");
                foreach (var chapter in Chapters)
                {
                    if (chapter.terrain == null || chapter.terrain.Length != 12) { errors.Add(chapter.title + ": expected 12 rows"); continue; }
                    for (int r = 0; r < chapter.terrain.Length; r++)
                        if (chapter.terrain[r] == null || chapter.terrain[r].Length != 18) errors.Add(chapter.title + ": row " + r + " is not 18 tiles");
                    if (chapter.sites != null) foreach (var site in chapter.sites)
                        if (site.c < 0 || site.c >= 18 || site.r < 0 || site.r >= 12) errors.Add(site.name + ": outside 18x12 overworld");
                }
            }
            if (errors.Count > 0) { message = string.Join("; ", errors); return false; }
            message = "5 factions, 15 heroes, 35 unit archetypes, 3 chapters, 216 square overworld tiles/chapter — OK";
            return true;
        }
    }
}
