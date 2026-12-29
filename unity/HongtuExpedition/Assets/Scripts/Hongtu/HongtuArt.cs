using System.Collections.Generic;
using UnityEngine;

namespace Sanguoverse.Hongtu
{
    public static class HongtuArt
    {
        // 1.44 rectangular overworld: G/S/F/H/W/X are square natural tiles. R is a
        // transparent stone-road overlay drawn over grass (see RoadSprite).
        private static readonly Dictionary<char, string> Terrain = new Dictionary<char, string>
        {
            {'G', "grass"}, {'S', "sand"}, {'F', "forest"}, {'H', "hill"},
            {'W', "water"}, {'X', "rock"}, {'R', "grass"}
        };

        public static Sprite TerrainSprite(char cell)
        {
            string file;
            return Terrain.TryGetValue(cell, out file) ? Sprite(file) : null;
        }

        public static Sprite SiteSprite(HtSite site, string factionKey, int chapter)
        {
            if (site == null) return null;
            string file;
            switch (site.kind)
            {
                case "town": file = "town_" + factionKey; break;
                case "mine": file = "mine_" + site.res; break;
                case "artifact": file = "artifact_" + chapter; break;
                case "boss": file = "boss_" + chapter; break;
                default: file = site.kind; break;
            }
            return Sprite("sites/" + file);
        }

        public static Sprite HeroStack(string factionKey) { return Sprite("stacks/hero_" + factionKey); }
        /// <summary>Transparent 64×64 road overlay: bit 1=E, 2=S, 4=W, 8=N (same as the web mask).</summary>
        public static Sprite RoadSprite(int mask) { return Sprite("overworld/road_" + mask); }
        private static Sprite Sprite(string relative)
        {
            var sprite = Resources.Load<Sprite>("Hongtu/" + relative);
            if (sprite == null) Debug.LogWarning("宏图远征 missing sprite: Resources/Hongtu/" + relative + ".png (check the import is Sprite, filter Point, PPU 64).");
            return sprite;
        }
    }
}
