using UnityEngine;

namespace Sanguoverse.Hongtu
{
    /// <summary>
    /// Unity 6.3 LTS bridge for 宏图远征. Press Play in any scene: the runtime bootstrap builds
    /// the 1.44 rectangular, hero-centred 18×12 adventure map from the workbook-derived JSON
    /// and the generated overworld PNGs. Hex visuals remain for the battle mode in the web game.
    /// This is an engine-facing visual/data bridge; full movement and rules remain in the web mode.
    /// </summary>
    [DisallowMultipleComponent]
    public class HongtuExpeditionView : MonoBehaviour
    {
        private static HongtuExpeditionView instance;
        private GameObject boardRoot;
        private int chapterIndex;
        private const float PixelsPerUnit = 64f;
        private const int OverworldWidth = 18;
        private const int OverworldHeight = 12;
        private const float SightRadius = 4.7f;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void AutoBoot()
        {
            if (FindFirstObjectByType<HongtuExpeditionView>() != null) return;
            var go = new GameObject("Hongtu Expedition · 2.5D Overworld Bridge");
            go.AddComponent<HongtuExpeditionView>();
        }

        private void Awake()
        {
            if (instance != null && instance != this) { Destroy(gameObject); return; }
            instance = this;
        }

        private void Start()
        {
            HongtuDataStore.Load();
            if (HongtuDataStore.Data == null || HongtuDataStore.Chapters == null) return;
            EnsureCamera();
            BuildChapter(0);
        }

        private void OnDestroy()
        {
            if (instance == this) instance = null;
            if (boardRoot != null) Destroy(boardRoot);
        }

        private void EnsureCamera()
        {
            Camera cam = Camera.main;
            if (cam == null)
            {
                var go = new GameObject("Hongtu Overworld Camera");
                go.tag = "MainCamera";
                cam = go.AddComponent<Camera>();
            }
            cam.orthographic = true;
            cam.orthographicSize = 4.3f;
            cam.transform.rotation = Quaternion.identity;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = new Color32(6, 19, 16, 255);
            cam.nearClipPlane = 0.1f;
            cam.farClipPlane = 100f;
        }

        private void Update()
        {
            if (HongtuDataStore.Chapters == null) return;
            if (Input.GetKeyDown(KeyCode.Alpha1)) BuildChapter(0);
            if (Input.GetKeyDown(KeyCode.Alpha2) && HongtuDataStore.Chapters.Length > 1) BuildChapter(1);
            if (Input.GetKeyDown(KeyCode.Alpha3) && HongtuDataStore.Chapters.Length > 2) BuildChapter(2);
        }

        private Vector3 WorldPos(int c, int r)
        {
            // 64 px per unit → one square tile is exactly one world unit.
            return new Vector3(c + 0.5f, OverworldHeight - r - 0.5f, 0f);
        }

        private void BuildChapter(int index)
        {
            chapterIndex = Mathf.Clamp(index, 0, HongtuDataStore.Chapters.Length - 1);
            if (boardRoot != null) Destroy(boardRoot);
            boardRoot = new GameObject("Hongtu overworld · " + HongtuDataStore.Chapters[chapterIndex].title);
            boardRoot.transform.SetParent(transform, false);

            HtChapter chapter = HongtuDataStore.Chapters[chapterIndex];
            HtFaction faction = null;
            HtHero hero = HongtuDataStore.DefaultHero;
            if (hero != null) foreach (var f in HongtuDataStore.Data.factions) if (f.key == hero.faction) { faction = f; break; }
            if (faction == null) faction = HongtuDataStore.Data.factions[0];
            if (hero == null) hero = HongtuDataStore.Data.heroes[0];

            for (int r = 0; r < OverworldHeight; r++)
            for (int c = 0; c < OverworldWidth; c++)
            {
                char cell = chapter.terrain[r][c];
                Vector3 pos = WorldPos(c, r);
                int order = 10 + r * 20 + c;
                Spawn(HongtuArt.TerrainSprite(cell), pos, order);
                if (cell == 'R') Spawn(HongtuArt.RoadSprite(RoadMask(chapter, c, r)), pos, order + 1);
            }

            if (chapter.sites != null) foreach (var site in chapter.sites)
            {
                float d = Mathf.Sqrt((site.c - chapter.start.c) * (site.c - chapter.start.c) + (site.r - chapter.start.r) * (site.r - chapter.start.r));
                if (d > SightRadius) continue; // the bridge starts with the same initial fog as the web map
                Vector3 pos = WorldPos(site.c, site.r);
                Spawn(HongtuArt.SiteSprite(site, faction.key, chapterIndex), pos + new Vector3(0f, 0.05f, 0f), 10 + site.r * 20 + site.c + 2);
            }

            // One raised hero+soldiers stack sits at the centre of the orthographic camera.
            Vector3 heroPos = WorldPos(chapter.start.c, chapter.start.r);
            Spawn(HongtuArt.HeroStack(faction.key), heroPos + new Vector3(0f, 0.06f, 0f), 1000);

            Camera cam = Camera.main;
            if (cam != null) cam.transform.position = new Vector3(heroPos.x, heroPos.y, -10f);
        }

        private static int RoadMask(HtChapter chapter, int c, int r)
        {
            int mask = 0;
            if (c + 1 < OverworldWidth && chapter.terrain[r][c + 1] == 'R') mask |= 1; // E
            if (r + 1 < OverworldHeight && chapter.terrain[r + 1][c] == 'R') mask |= 2; // S
            if (c - 1 >= 0 && chapter.terrain[r][c - 1] == 'R') mask |= 4; // W
            if (r - 1 >= 0 && chapter.terrain[r - 1][c] == 'R') mask |= 8; // N
            return mask;
        }

        private void Spawn(Sprite sprite, Vector3 position, int sortingOrder)
        {
            if (sprite == null) return;
            var go = new GameObject(sprite.name);
            go.transform.SetParent(boardRoot.transform, false);
            go.transform.position = position;
            var sr = go.AddComponent<SpriteRenderer>();
            sr.sprite = sprite;
            sr.sortingOrder = sortingOrder;
        }

        private void OnGUI()
        {
            if (HongtuDataStore.Chapters == null) return;
            HtChapter chapter = HongtuDataStore.Chapters[chapterIndex];
            var titleStyle = new GUIStyle(GUI.skin.label) { fontSize = 22, richText = true };
            titleStyle.normal.textColor = new Color32(255, 226, 164, 255);
            GUI.Label(new Rect(18f, 10f, 1000f, 32f), "<b>宏图远征 · Unity 2.5D Overworld Bridge</b>", titleStyle);

            var subStyle = new GUIStyle(GUI.skin.label) { fontSize = 14, richText = true };
            subStyle.normal.textColor = new Color32(179, 221, 187, 255);
            GUI.Label(new Rect(19f, 40f, 1120f, 48f),
                chapter.num + " · " + chapter.title + "   |   18×12 square tile world · 7 terrains / stone roads · hero-centred camera · keys 1–3 switch chapter",
                subStyle);

            var hintStyle = new GUIStyle(GUI.skin.label) { fontSize = 13, richText = true };
            hintStyle.normal.textColor = new Color32(121, 228, 211, 255);
            GUI.Label(new Rect(19f, Screen.height - 31f, 1150f, 26f),
                "Web source of truth: game/public/js/hongtu.js · 18×12 terrain + workbook data from hongtu-chapters.json · fog preview shown at 4.7-tile starting sight", hintStyle);
        }
    }
}
