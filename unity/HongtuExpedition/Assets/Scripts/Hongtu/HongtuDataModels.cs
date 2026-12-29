// 宏图远征 Unity bridge data models.
// These field names intentionally mirror hongtu-data.json / hongtu-chapters.json,
// which are generated from 五阵营兵种表.xlsx and the live web data. JsonUtility
// matches fields by exact name, so keep the lowercase JSON names.
using System;

namespace Sanguoverse.Hongtu
{
    [Serializable]
    public class HtCost
    {
        public int gold;
        public int wood;
        public int stone;
        public int gem;
        public int alch;
    }

    [Serializable]
    public class HtBonus
    {
        public int atk;
        public int def;
        public int mp;
    }

    [Serializable]
    public class HtLevel
    {
        public int hp;
        public int atk;
        public int def;
        public int spd;
        public int dodge;
        public bool ranged;
        public int range;
        public int retaliate;
        public HtCost cost;
        public string role;
        public string tier;
        public int weekly;
        public int cap;
        public string level;
    }

    [Serializable]
    public class HtUnit
    {
        public string id;
        public string name;
        public string tier;
        public int weekly;
        public int cap;
        public string role;
        public HtLevel[] levels;
    }

    [Serializable]
    public class HtFaction
    {
        public string key;
        public string name;
        public string sub;
        public string theme;
        public string anchors;
        public string play;
        public string buildings;
        public string accent;
        public string emblem;
        public HtUnit[] units;
    }

    [Serializable]
    public class HtHero
    {
        public string id;
        public string artId;
        public string name;
        public string title;
        public string role;
        public string roleCode;
        public string faction;
        public string specialty;
        public string specialtyDesc;
        public string tendency;
        public string skillLine;
        public string bio;
    }

    [Serializable]
    public class HtData
    {
        public string source;
        public HtFaction[] factions;
        public HtHero[] heroes;
    }

    [Serializable]
    public class HtPoint
    {
        public int c;
        public int r;
    }

    [Serializable]
    public class HtSite
    {
        public string kind;
        public int c;
        public int r;
        public string name;
        public string tileName;
        public string civ;
        public string rank;
        public string artifact;
        public HtBonus bonus;
        public HtBonus effect;
        public HtCost reward;
        public string desc;
        public string res;
        public int income;
    }

    [Serializable]
    public class HtChapter
    {
        public string num;
        public string title;
        public string goal;
        public string story;
        public string say;
        public HtPoint start;
        public string[] terrain;
        public HtSite[] sites;
    }

    [Serializable]
    public class HtChapterFile
    {
        public HtChapter[] chapters;
    }
}
